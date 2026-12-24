// GitHub Pages has no rewrites. Give every fixed route its own copy of the app so it is served
// with a 200 (search engines skip pages that answer 404), and make 404.html the app too so
// dynamic links like /game/:slug and /u/:name still open.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SITE = 'https://playlogue.github.io/';
const html = readFileSync('dist/index.html', 'utf8');
// Each copy names its own address, so search engines don't fold every page into the home page.
const at = (url) => html.replaceAll(`href="${SITE}"`, `href="${url}"`).replaceAll(`content="${SITE}"`, `content="${url}"`);

// Public pages only. Sign-in, OAuth/Steam returns and password resets stay on the 404 fallback,
// because GitHub Pages would add a trailing slash (a redirect) to these directory routes.
const routes = ['about', 'privacy', 'terms', 'games', 'lists', 'members', 'reviews'];

for (const r of routes) {
  mkdirSync(`dist/${r}`, { recursive: true });
  writeFileSync(`dist/${r}/index.html`, at(`${SITE}${r}/`));
}
// Dynamic pages (games, profiles) can't be listed here, so the fallback claims no address.
writeFileSync('dist/404.html', html.replace(/\s*<link rel="canonical"[^>]*>/, ''));
console.log(`spa fallback: ${routes.length} routes + 404.html`);
