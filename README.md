# ModWarden website

The source of [modwarden.org](https://modwarden.org), the website for [ModWarden](https://github.com/AlphaRomeoMike/modwarden): a free, open source password manager that works with the Bitwarden apps.

It is plain static HTML, published with GitHub Pages. There is no framework and nothing to install.

## Edit a page

Each page is one HTML file in [`pages/`](./pages). The file starts with a short header (address, title, description) and then holds the page's content. The shared header, footer and `<head>` are added by the build.

| Path | What it holds |
|---|---|
| `pages/*.html` | One file per page |
| `public/` | Copied as it is: styles, scripts, images, fonts, `robots.txt`, `llms.txt`, `security.txt` |
| `site.json` | The site's address, the repository link and the Google tag |
| `scripts/build.mjs` | Wraps the pages, bundles the stylesheet, writes `sitemap.xml` |
| `scripts/check.mjs` | Checks links, the sitemap, titles and the safety rules below |

To add a page, add a file to `pages/`. It appears in the sitemap by itself.

## Preview and check

```bash
npm run preview
```

Then open http://127.0.0.1:4173. Before pushing:

```bash
npm run check
```

Both need only Node 20 or newer (and Python 3 for the preview server).

## Publishing

Every push to `main` runs [`.github/workflows/pages.yml`](./.github/workflows/pages.yml): it builds the site, runs the checks, and publishes to GitHub Pages only if they pass. Pull requests are built and checked but not published.

The domain `modwarden.org` is set in the repository's Pages settings and in `site.json`. Its DNS records at Cloudflare point to GitHub Pages and are not proxied, so GitHub issues and renews the HTTPS certificate.

Two things to know when changing that setup:

- The `github-pages` environment only accepts deployments from `main`.
- If the certificate does not appear after the DNS records change, remove the custom domain in **Settings, Pages**, save, and add it again.

## Safety rules

- **No inline code.** Every page carries a Content-Security-Policy that allows scripts and styles from this site only, plus Google's tag when a visitor allows analytics. Inline `<script>`, `<style>`, `style=""` and `onclick=""` would be blocked by the browser, so the check refuses them.
- **Nothing from other companies.** Fonts, scripts and images are served from this repository.
- **HTTPS only.** GitHub Pages redirects `http://` to `https://`.
- **Pinned actions.** The workflow pins each GitHub Action to a commit, and Dependabot proposes updates.
- **No secrets.** The repository needs none. The Google tag ID is public by nature.

## Analytics

The events the site sends to Google Analytics 4, and when the tag is allowed to load, are listed in [ANALYTICS.md](./ANALYTICS.md).

## Screens

The screenshots in `public/assets/img/screens/` were captured from the ModWarden web vault in demo mode (`npm run dev:demo` in the main repository), which uses sample data and no server.

## Credits

Set in [Inter](https://rsms.me/inter/), used under the SIL Open Font License (`public/assets/fonts/OFL.txt`). ModWarden is not affiliated with Bitwarden Inc.
