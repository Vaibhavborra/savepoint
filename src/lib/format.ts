export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

// Dates without time are stored as YYYY-MM-DD; parse as local, never UTC.
export const localDate = (d: string) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day); };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const longDate = (d: string) => localDate(d).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

export const name = (p?: { display_name: string | null; username: string } | null) => p?.display_name || p?.username || 'Someone';

export function errMsg(e: unknown) {
  const m = (e as { message?: string })?.message ?? '';
  if (/duplicate key.*username/i.test(m)) return 'That username is taken.';
  if (/logs_one_review/.test(m)) return 'You’ve already reviewed this game. Edit your existing review instead.';
  if (/profiles_username_check/.test(m)) return 'Usernames are 3–20 lowercase letters, numbers or underscores.';
  if (/check constraint/i.test(m)) return 'Some of that input is too long or not allowed.';
  if (/JWT|not signed in/i.test(m)) return 'Please sign in again.';
  return m || 'Something went wrong. Please try again.';
}
