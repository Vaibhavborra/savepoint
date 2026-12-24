import { useEffect, useState } from 'react';

// Pulls one characterful colour out of a cover so the interface can take its light from the game.
// IGDB serves CORS headers, so a 90px thumbnail can be read through a canvas. Results are cached
// per image for the session; anything that fails simply leaves the default tint in place.

export type Tint = { r: number; g: number; b: number };
const cache = new Map<string, Tint | null>();
const pending = new Map<string, Promise<Tint | null>>();

function toHsl({ r, g, b }: Tint) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s, l };
}

function fromHsl(h: number, s: number, l: number): Tint {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255) };
}

// Buckets pixels by hue and picks the bucket with the most "colourful weight", so a small vivid
// accent beats a large muddy background, but a lone speck doesn't win.
function pick(data: Uint8ClampedArray): Tint | null {
  const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const c = { r: data[i], g: data[i + 1], b: data[i + 2] };
    const { h, s, l } = toHsl(c);
    if (l < 0.12 || l > 0.92 || s < 0.18) continue;
    const key = Math.round(h / 20) % 18;
    const w = s * s * (1 - Math.abs(l - 0.55) * 1.4);
    const e = buckets.get(key) ?? { w: 0, r: 0, g: 0, b: 0 };
    e.w += w; e.r += c.r * w; e.g += c.g * w; e.b += c.b * w;
    buckets.set(key, e);
  }
  let best: { w: number; r: number; g: number; b: number } | null = null;
  for (const e of buckets.values()) if (!best || e.w > best.w) best = e;
  if (!best || best.w < 1.5) return null;
  const avg = { r: best.r / best.w, g: best.g / best.w, b: best.b / best.w };
  // Normalise into a range that reads on a dark interface: lively but never neon.
  const { h, s } = toHsl(avg);
  return fromHsl(h, Math.min(0.85, Math.max(0.45, s)), 0.64);
}

export function coverTint(imageId: string | null | undefined): Promise<Tint | null> {
  if (!imageId) return Promise.resolve(null);
  if (cache.has(imageId)) return Promise.resolve(cache.get(imageId)!);
  if (pending.has(imageId)) return pending.get(imageId)!;
  const p = new Promise<Tint | null>((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    im.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 24; c.height = 34;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(im, 0, 0, c.width, c.height);
        resolve(pick(ctx.getImageData(0, 0, c.width, c.height).data));
      } catch { resolve(null); }
    };
    im.onerror = () => resolve(null);
    im.src = `https://images.igdb.com/igdb/image/upload/t_thumb/${imageId}.jpg`;
  }).then((t) => { cache.set(imageId, t); pending.delete(imageId); return t; });
  pending.set(imageId, p);
  return p;
}

export const rgb = (t: Tint) => `${t.r} ${t.g} ${t.b}`;

export function useCoverTint(imageId: string | null | undefined, enabled = true) {
  const [t, setT] = useState<Tint | null>(() => (imageId && cache.get(imageId)) || null);
  useEffect(() => {
    if (!enabled || !imageId) return;
    let live = true;
    coverTint(imageId).then((v) => { if (live) setT(v); });
    return () => { live = false; };
  }, [imageId, enabled]);
  return t;
}

// Sets the page-wide tint (focus rings, brand mark, ambient light) while a component is mounted.
export function usePageTint(t: Tint | null) {
  useEffect(() => {
    if (!t) return;
    const root = document.documentElement;
    root.style.setProperty('--tint', rgb(t));
    return () => { root.style.removeProperty('--tint'); };
  }, [t]);
}

// Some IGDB "logos" are flat images with a solid background. Check the corners for transparency
// before laying one over key art; if they're opaque, the caller shows the game's name instead.
const alphaCache = new Map<string, boolean>();
export function logoIsTransparent(url: string): Promise<boolean> {
  if (alphaCache.has(url)) return Promise.resolve(alphaCache.get(url)!);
  return new Promise<boolean>((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 40; c.height = 20;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(im, 0, 0, c.width, c.height);
        const px = ctx.getImageData(0, 0, c.width, c.height).data;
        const at = (x: number, y: number) => px[(y * c.width + x) * 4 + 3];
        const corners = [at(0, 0), at(c.width - 1, 0), at(0, c.height - 1), at(c.width - 1, c.height - 1)];
        resolve(corners.filter((a) => a < 40).length >= 3);
      } catch { resolve(false); }
    };
    im.onerror = () => resolve(false);
    im.src = url;
  }).then((ok) => { alphaCache.set(url, ok); return ok; });
}
