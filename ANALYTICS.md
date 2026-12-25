# Analytics

The site reports to Google Analytics 4 through one Google tag.

| | |
|---|---|
| Google tag | `GTM-KWVJMNHN` (set in `site.json` as `googleTag`; empty turns analytics off) |
| GA4 measurement ID | `G-JG7332L0JB` (linked to the tag inside Google's settings, not in this code) |
| Code | `public/assets/js/analytics.js` |

## When the tag loads

Google's script is requested only when the answer is yes:

| Visitor | Result |
|---|---|
| Browser sends Global Privacy Control or Do Not Track | Never loaded, never asked |
| Saved a choice before (`mw-analytics` in local storage) | That choice |
| No saved choice, browser in a European time zone | Asked first with a small bar; loaded only after **Allow** |
| No saved choice, elsewhere | Loaded; the privacy page has the switch to turn it off |
| Local preview (`localhost`, `127.0.0.1`) | Not loaded, unless the address ends in `?analytics=test` |

Advertising storage, ad user data and ad personalisation are always denied, and Google signals are switched off in code. No event carries a name, an email address or anything a visitor types.

## Events sent by this site

| Event | Sent when | Parameters |
|---|---|---|
| `generate_lead` | A visitor selects a link to the ModWarden repository, its fork page or its README. This is the site's lead: the visitor has left to get the code. | `lead_source`: `github_repo`, `github_fork` or `github_readme` · `cta_location` · `link_url` · `link_text` |
| `cta_click` | A button or link that moves a visitor toward deploying or connecting an app. | `cta_id` · `cta_location` · `link_url` · `link_text` |
| `app_download_click` | A link to an official Bitwarden app download on `/apps/`. | `platform`: `ios`, `android`, `browser`, `desktop` or `cli` · `link_url` · `link_text` |
| `select_content` | An app tab is opened (click or arrow keys). | `content_type`: `app_tab` · `content_id`: `ios`, `android`, `browser`, `desktop` or `cli` |
| `copy_command` | A **Copy** button under a command is used. | `snippet_id`: `cmd-cli-server`, `cmd-cli-login`, `cmd-d1`, `cmd-secret` or `cmd-tag` |
| `faq_open` | A question is expanded. | `question_id`, for example `q-free` |
| `seal_again` | **Seal it again** is selected on the encryption sample. | none |
| `page_not_found` | The 404 page is shown. | `missing_path` |

### Values of `cta_id`

| `cta_id` | Label | Where (`cta_location`) |
|---|---|---|
| `deploy_free` | Deploy free | `nav` (every page) |
| `deploy_vault` | Deploy your vault | `hero`, `close` |
| `connect_app` | Connect a Bitwarden app | `hero` |
| `apps_guide` | Open the full setup guide | `apps` |
| `all_features` | See the full feature list | `features` |
| `deploy_guide` | Follow the deploy guide | `deploy` |
| `all_questions` | Read every answer | `questions` |

`generate_lead` uses `cta_location` too: `hero`, `steps`, `running`, `close` and `footer`.

## Events Google collects by itself

These come from the tag's enhanced measurement, which is switched on in Google's settings:

| Event | Meaning |
|---|---|
| `page_view` | A page was opened |
| `session_start`, `first_visit`, `user_engagement` | Session bookkeeping |
| `scroll` | The visitor reached 90% of a page |
| `click` | An outbound link was selected (`link_url`, `link_domain`, `outbound`) |
| `file_download`, `form_start`, `form_submit`, `video_*` | Enabled, but the site has no downloads, forms or videos |

## Setting up the reports in GA4

Custom parameters only show in reports after they are registered. In GA4, under **Admin, Data display**:

1. **Key events:** add `generate_lead`. Optionally add `app_download_click`.
2. **Custom definitions:** create event-scoped custom dimensions named exactly `cta_id`, `cta_location`, `lead_source`, `platform`, `content_id`, `content_type`, `snippet_id`, `question_id` and `missing_path`.

A useful funnel: `page_view` on `/`, then `cta_click` with `cta_id = deploy_vault`, then `page_view` on `/self-host/`, then `generate_lead`.

## Adding an event

Add two attributes to any link or button. No script change is needed:

```html
<a href="/self-host/" data-ev="cta_click" data-ev-params='{"cta_id":"deploy_vault","cta_location":"hero"}'>Deploy your vault</a>
```

`node scripts/check.mjs` fails if the parameters are not valid JSON. List the new event in this file.

## Testing

Run `npm run preview`, open `http://127.0.0.1:4173/?analytics=test`, and watch **Admin, DebugView** or the **Realtime** report in GA4. Test visits are real hits and show with the host name `127.0.0.1`.
