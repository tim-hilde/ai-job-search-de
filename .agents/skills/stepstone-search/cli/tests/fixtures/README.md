# StepStone fixtures

Both files come from live pages fetched on 2026-12-01 with
`User-Agent: Mozilla/5.0 (compatible; stepstone-cli/1.0)` and were trimmed. The
full pages (~1.2 MB and ~650 KB) are not committed.

## `search-kulturmanagement-berlin.html`

Source: `https://www.stepstone.de/jobs/kulturmanagement/in-berlin`.

Kept: the `window.__PRELOADED_STATE__["app-unifiedResultlist"] = {...};` assignment inside a minimal HTML shell. The object is reduced to `searchResults.items` (first 3 of 25, unmodified apart from `<` written as `\u003c`, which is the same JSON value) and `searchResults.resultFilterInfo` (unchanged, so `numberOfResults` is the live 524). Filters, meta and all other state were removed.

Expected values used by the tests:

| What | Value |
|------|-------|
| `total` | 524 |
| `items.length` | 3 |
| `items[0].id` | `13688027` |
| `items[0].title` | `Manager Managementberatung Bundesverwaltung/ Förderwesen (m/w/d)` |
| `items[0].company` | `Sopra Steria Next` |
| `items[0].date` | `2026-11-21` (from `2026-11-21T11:03:07.957Z`) |
| `items[0].url` | the item's `url` without `?rltr=1_1_25_seorl_m_0_0_0_0_0_0` |
| `items[1].title` | `Abteilungsleitung (w/m/d) Organisation & Prozesse` (source has a trailing space) |

## `search-no-match.html`

Hand-built, not fetched: the state shape the controller saw live on 2026-12-01 for `/jobs/xqzvbnmwqq/in-berlin` (a nonsense term). Three invented postings, all `"section": "semantic"`, with `numberOfResults: 100`. Expected: no result, `total` 0. The real kulturmanagement fixture above has `"section": "main"` on all three items and was left unchanged; the mixed main/semantic case is built inline in `parse.test.ts`.

## `detail.html`

Source: the posting `https://www.stepstone.de/stellenangebote--Manager-Managementberatung-Bundesverwaltung-Foerderwesen-m-w-d-bundesweit-Berlin-Frankfurt-Hamburg-Koeln-Leipzig-Muenchen-Sopra-Steria-Next--13688027-inline.html` (requested without query string).

Kept: the `<title>` and the `application/ld+json` JobPosting script, verbatim (description HTML included). All other scripts, styles and markup were removed.

Expected: `id` `13688027`, company `Sopra Steria Next`, date `2026-11-21`, description starting with `Wer wir sind`.

The tests serve these files from a local server in a child process and make no request to stepstone.de.
