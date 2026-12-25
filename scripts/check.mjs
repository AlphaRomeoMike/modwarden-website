#!/usr/bin/env node
// Checks the built site in dist/ before it is published. No dependencies.
// Fails the deploy when a link is broken, a page is missing from the sitemap, or a page breaks
// one of the rules that keep the site safe (no inline scripts or styles) and findable.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const site = JSON.parse(readFileSync(join(root, 'site.json'), 'utf8'));
const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(dist);
const pages = files.filter((f) => f.endsWith('.html'));
const urlOf = (file) => file.slice(dist.length).replace(/\\/g, '/').replace(/index\.html$/, '');

function resolves(href) {
  const path = decodeURIComponent(href.split('#')[0].split('?')[0]);
  if (!path) return true;
  const target = join(dist, path);
  return existsSync(target) && (statSync(target).isFile() || existsSync(join(target, 'index.html')));
}

const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const titles = new Map();
const descriptions = new Map();

for (const file of pages) {
  const url = urlOf(file);
  const html = readFileSync(file, 'utf8');
  const noindex = /<meta name="robots" content="noindex/.test(html);

  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const description = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  if (!title) fail(url, 'no <title>');
  if (title.length > 62) fail(url, `title is ${title.length} characters (62 at most)`);
  if (!noindex && (description.length < 70 || description.length > 160)) fail(url, `description is ${description.length} characters (70 to 160)`);
  if (titles.has(title)) fail(url, `same title as ${titles.get(title)}`); else titles.set(title, url);
  if (!noindex && descriptions.has(description)) fail(url, `same description as ${descriptions.get(description)}`); else descriptions.set(description, url);

  if ((html.match(/<h1[\s>]/g) || []).length !== 1) fail(url, 'needs exactly one <h1>');
  if (!/<html lang="en"/.test(html)) fail(url, 'missing lang');
  if (!/<meta http-equiv="Content-Security-Policy"/.test(html)) fail(url, 'missing Content-Security-Policy');

  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  if (noindex) {
    if (listed.includes(site.origin + url)) fail(url, 'noindex page is in the sitemap');
  } else {
    if (canonical !== site.origin + url) fail(url, `canonical is ${canonical}, expected ${site.origin + url}`);
    if (!listed.includes(site.origin + url)) fail(url, 'missing from sitemap.xml');
  }

  // Safety: the Content-Security-Policy allows no inline code, so none may be written.
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const inline = m[2].trim();
    if (!inline) continue;
    if (!/type="application\/ld\+json"/.test(m[1])) fail(url, 'inline <script> (blocked by the Content-Security-Policy)');
    else { try { JSON.parse(inline); } catch { fail(url, 'structured data is not valid JSON'); } }
  }
  if (/<style[\s>]/.test(html)) fail(url, 'inline <style> (blocked by the Content-Security-Policy)');
  if (/\sstyle="/.test(html)) fail(url, 'style="" attribute (blocked by the Content-Security-Policy)');
  if (/\son[a-z]+="/.test(html)) fail(url, 'inline event handler (blocked by the Content-Security-Policy)');
  if (/target="_blank"(?![^>]*rel="[^"]*noopener)/.test(html)) fail(url, 'target="_blank" without rel="noopener"');
  if (/http:\/\//.test(html.replace(/xmlns="http:\/\/www\.w3\.org[^"]*"/g, '').replace(/http:\/\/www\.sitemaps\.org[^"]*/g, ''))) fail(url, 'insecure http:// address');

  for (const m of html.matchAll(/<img\b([^>]*)>/g)) {
    const tag = m[1];
    const src = (tag.match(/\ssrc="([^"]*)"/) || [])[1] || '';
    if (!/\salt="/.test(tag)) fail(url, `image ${src} has no alt`);
    if (!/\swidth="\d+"/.test(tag) || !/\sheight="\d+"/.test(tag)) fail(url, `image ${src} has no width and height`);
  }

  const targets = new Set();
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) targets.add(m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]+)"/g)) m[1].split(',').forEach((part) => targets.add(part.trim().split(/\s+/)[0]));
  for (const target of targets) {
    if (target.startsWith('/')) { if (!resolves(target)) fail(url, `broken link ${target}`); }
    else if (target.startsWith('#')) { if (!new RegExp(`id="${target.slice(1)}"`).test(html)) fail(url, `no element with id ${target}`); }
    else if (!/^(https:\/\/|mailto:)/.test(target)) fail(url, `link should start with / or https:// (${target})`);
  }
  for (const m of html.matchAll(/href="(\/[^"#]*)#([^"]+)"/g)) {
    const other = join(dist, m[1], m[1].endsWith('/') ? 'index.html' : '');
    if (existsSync(other) && !new RegExp(`id="${m[2]}"`).test(readFileSync(other, 'utf8'))) fail(url, `no element with id ${m[2]} on ${m[1]}`);
  }

  for (const m of html.matchAll(/data-ev-params='([^']*)'/g)) { try { JSON.parse(m[1]); } catch { fail(url, `analytics parameters are not valid JSON: ${m[1]}`); } }
  for (const m of html.matchAll(/aria-controls="([^"]+)"/g)) if (!new RegExp(`id="${m[1]}"`).test(html)) fail(url, `tab controls a missing panel ${m[1]}`);
}

for (const loc of listed) {
  if (!loc.startsWith(site.origin + '/')) fail('sitemap.xml', `${loc} is outside ${site.origin}`);
  else if (!resolves(loc.slice(site.origin.length))) fail('sitemap.xml', `${loc} has no page`);
}
const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${site.origin}/sitemap.xml`)) fail('robots.txt', 'does not name the sitemap');
if (/Disallow:\s*\/\s*$/m.test(robots)) fail('robots.txt', 'blocks the whole site');
for (const file of ['CNAME', '.nojekyll', '404.html', 'llms.txt', join('.well-known', 'security.txt'), join('assets', 'img', 'og.png')]) {
  if (!existsSync(join(dist, file))) fail(file, 'missing');
}
const expires = (readFileSync(join(dist, '.well-known', 'security.txt'), 'utf8').match(/^Expires:\s*(.+)$/m) || [])[1];
if (!expires || new Date(expires) < new Date(Date.now() + 30 * 864e5)) fail('security.txt', 'Expires is missing or less than 30 days away');
for (const file of files) if (/\{\{\w+\}\}/.test(/\.(html|txt|xml|webmanifest)$/.test(file) ? readFileSync(file, 'utf8') : '')) fail(urlOf(file), 'unfilled {{placeholder}}');
const css = readFileSync(join(dist, 'assets', 'css', 'site.css'), 'utf8');
if (/@import/.test(css)) fail('site.css', 'still has @import');

if (problems.length) {
  console.error(`${problems.length} problem(s):\n` + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log(`ok: ${pages.length} pages, ${listed.length} sitemap entries, no problems`);
