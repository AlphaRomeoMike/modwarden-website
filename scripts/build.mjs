#!/usr/bin/env node
// Builds the static site into dist/. No dependencies: Node 20 or newer is all it needs.
//
//   pages/*.html   one file per page: a JSON header in an HTML comment, then the page's <main> content
//   public/        copied as it is (styles, scripts, images, robots.txt, ...)
//   site.json      the site's address, name and Google tag
//
// The script wraps every page in the shared header and footer, bundles the three stylesheets into one,
// and writes sitemap.xml from the list of pages, so the sitemap can never fall out of step.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const site = JSON.parse(readFileSync(join(root, 'site.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (m, key) => (key in site ? site[key] : m));

// Scripts and styles come only from this site, plus Google's tag when the visitor allows analytics.
const csp = [
  "default-src 'self'",
  "script-src 'self' https://*.googletagmanager.com",
  "style-src 'self'",
  "img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com",
  "font-src 'self'",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ') + ';';

const wordmark = 'M7 73 L7 7 L37 52 L67 7 L67 73 M93 54 a19 19 0 1 0 38 0 a19 19 0 1 0 -38 0 M157 54 a19 19 0 1 0 38 0 a19 19 0 1 0 -38 0 M195 7 L195 73 M223 7 L241 73 L261 22 L281 73 L299 7 M325 54 a19 19 0 1 0 38 0 a19 19 0 1 0 -38 0 M363 35 L363 73 M389 73 L389 56 A21 21 0 0 1 410 35 L414 35 M438 54 a19 19 0 1 0 38 0 a19 19 0 1 0 -38 0 M476 7 L476 73 M502 54 L540 54 A19 19 0 1 0 534.4 67.4 M566 35 L566 73 M566 56 A19 19 0 0 1 604 56 L604 73';
const wordmarkSvg = (cls, label) => `<svg class="${cls}" viewBox="0 0 611 80" fill="none" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}><path d="${wordmark}" stroke="currentColor" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const nav = [
  ['features', '/features/', 'Features'],
  ['apps', '/apps/', 'Apps'],
  ['security', '/security/', 'Security'],
  ['self-host', '/self-host/', 'Self-host'],
  ['faq', '/faq/', 'FAQ'],
];

function lastModified(file) {
  try {
    const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (date) return date;
  } catch {}
  return new Date().toISOString().slice(0, 10);
}

function readPage(name) {
  const file = join('pages', name);
  const raw = readFileSync(join(root, file), 'utf8');
  const match = raw.match(/^<!--\s*(\{[\s\S]*?\})\s*-->\s*/);
  if (!match) throw new Error(`${file}: missing the JSON header comment`);
  const meta = JSON.parse(match[1]);
  for (const key of ['path', 'title', 'description']) if (!meta[key]) throw new Error(`${file}: header needs "${key}"`);
  return { ...meta, file, body: fill(raw.slice(match[0].length)), modified: lastModified(file) };
}

function structuredData(page) {
  const url = site.origin + page.path;
  const graph = [];
  if (page.path === '/') {
    graph.push(
      { '@type': 'WebSite', '@id': `${site.origin}/#website`, url: `${site.origin}/`, name: site.name, description: page.description, inLanguage: 'en' },
      { '@type': 'Organization', '@id': `${site.origin}/#project`, name: site.name, url: `${site.origin}/`, logo: `${site.origin}/icon-512.png`, sameAs: [site.repo] },
      {
        '@type': 'SoftwareApplication', '@id': `${site.origin}/#software`, name: site.name, url: `${site.origin}/`,
        description: page.description, applicationCategory: 'SecurityApplication', applicationSubCategory: 'Password manager',
        operatingSystem: 'Web, iOS, Android, Windows, macOS, Linux', isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        license: 'https://www.gnu.org/licenses/lgpl-3.0.html', downloadUrl: `${site.repo}/releases`,
        screenshot: `${site.origin}/assets/img/screens/vault-light.webp`, publisher: { '@id': `${site.origin}/#project` },
      },
    );
  } else if (!page.noindex) {
    graph.push({ '@type': 'WebPage', '@id': `${url}#page`, url, name: page.title, description: page.description, isPartOf: { '@id': `${site.origin}/#website` }, inLanguage: 'en' });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${site.origin}/` },
        { '@type': 'ListItem', position: 2, name: page.crumb || page.title, item: url },
      ],
    });
  }
  // Questions and answers are read from the page itself, so the markup and the data cannot disagree.
  const questions = [...page.body.matchAll(/<details class="qa"[^>]*>\s*<summary>([\s\S]*?)<\/summary>\s*<div class="qa__a">([\s\S]*?)<\/div>\s*<\/details>/g)];
  if (page.faq && questions.length) {
    const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    graph.push({ '@type': 'FAQPage', mainEntity: questions.map((q) => ({ '@type': 'Question', name: text(q[1]), acceptedAnswer: { '@type': 'Answer', text: text(q[2]) } })) });
  }
  return graph.length ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>` : '';
}

function layout(page) {
  const url = site.origin + page.path;
  const lead = (location) => `data-ev="generate_lead" data-ev-params='{"lead_source":"github_repo","cta_location":"${location}"}'`;
  return `<!doctype html>
<html lang="en" data-google-tag="${esc(site.googleTag || '')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
<meta name="robots" content="${page.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1'}">
${page.noindex ? '' : `<link rel="canonical" href="${url}">\n`}<meta name="theme-color" content="#000000">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site.origin}/assets/img/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="ModWarden: a free password manager for your Bitwarden apps">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/assets/img/mark.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
<script src="/assets/js/boot.js"></script>
<script src="/assets/js/site.js" defer></script>
<script src="/assets/js/analytics.js" defer></script>
${structuredData(page)}
</head>
<body${page.page ? ` data-page="${esc(page.page)}"` : ''}>
<a class="skip" href="#main">Skip to content</a>
<header class="nav">
  <div class="container nav__bar">
    <a class="brand" href="/" aria-label="ModWarden home">
      <img class="brand__mark" src="/assets/img/mark.svg" width="32" height="32" alt="">
      ${wordmarkSvg('brand__word')}
    </a>
    <nav class="nav__menu" aria-label="Main">
      <ul class="nav__links">
${nav.map(([id, href, label]) => `        <li><a href="${href}"${page.nav === id ? ' aria-current="page"' : ''}>${label}</a></li>`).join('\n')}
      </ul>
    </nav>
    <a class="btn" href="/self-host/" data-ev="cta_click" data-ev-params='{"cta_id":"deploy_free","cta_location":"nav"}'>Deploy free</a>
  </div>
</header>
<main id="main">
${page.body.trim()}
</main>
<footer class="footer on-ink">
  <div class="container">
    ${wordmarkSvg('footer__word', 'ModWarden')}
    <ul class="footer__links">
${nav.map(([, href, label]) => `      <li><a href="${href}">${label}</a></li>`).join('\n')}
      <li><a href="/privacy/">Privacy</a></li>
      <li><a href="${site.repo}" ${lead('footer')}>Source on GitHub</a></li>
      <li><a href="${site.repo}/releases">Releases</a></li>
      <li><a href="${site.repo}/security/advisories/new">Report a vulnerability</a></li>
    </ul>
    <p class="footer__legal">ModWarden is an independent open source project under the LGPL-3.0 licence. It is not affiliated with or endorsed by Bitwarden Inc. Bitwarden is a trademark of Bitwarden Inc. The screens on this site show the web vault in demo mode with sample data. <a href="/privacy/#choices">Analytics choices</a></p>
  </div>
</footer>
<div class="consent on-ink" id="consent" role="region" aria-label="Analytics choice" hidden>
  <p>May this site count your visit with Google Analytics? It sets cookies. <a href="/privacy/">Privacy policy</a></p>
  <div class="actions">
    <button class="btn" type="button" data-consent="granted">Allow</button>
    <button class="btn btn--quiet" type="button" data-consent="denied">No thanks</button>
  </div>
</div>
</body>
</html>
`;
}

// ---- build ----
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'public'), out, { recursive: true });

// One stylesheet: the stamp, then the tokens and base rules, then the page rules.
const cssDir = join(out, 'assets', 'css');
const page = readFileSync(join(cssDir, 'site.css'), 'utf8');
const bundled = page.replace('/*! bundle */', `${readFileSync(join(cssDir, 'tokens.css'), 'utf8')}\n${readFileSync(join(cssDir, 'base.css'), 'utf8')}`);
if (bundled === page) throw new Error('site.css: the bundle marker is missing');
writeFileSync(join(cssDir, 'site.css'), bundled);
rmSync(join(cssDir, 'tokens.css'));
rmSync(join(cssDir, 'base.css'));

const pages = readdirSync(join(root, 'pages')).filter((f) => f.endsWith('.html')).sort().map(readPage);
for (const p of pages) {
  const target = p.path.endsWith('/') ? join(out, p.path, 'index.html') : join(out, p.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, layout(p));
}

const listed = pages.filter((p) => !p.noindex).sort((a, b) => a.path.localeCompare(b.path));
writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listed.map((p) => `  <url><loc>${site.origin}${p.path}</loc><lastmod>${p.modified}</lastmod></url>`).join('\n')}
</urlset>
`);

for (const file of ['robots.txt', 'llms.txt', join('.well-known', 'security.txt')]) {
  const path = join(out, file);
  if (existsSync(path)) writeFileSync(path, fill(readFileSync(path, 'utf8')));
}
writeFileSync(join(out, 'CNAME'), `${new URL(site.origin).hostname}\n`);
writeFileSync(join(out, '.nojekyll'), '');

console.log(`built ${pages.length} pages into dist/ (${listed.length} in the sitemap)`);
