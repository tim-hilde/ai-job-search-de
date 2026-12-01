# kultweet.de URL Reference

> Personal use only. The operator disallows job agents by name in robots.txt; the CLI reads it before every search and stops if `/jobs.php` is forbidden or the file is unreadable. Verified live on 2026-12-01 with the honest User-Agent `Mozilla/5.0 (compatible; kultweet-cli/1.0)`.

## robots.txt

```
GET https://www.kultweet.de/robots.txt
```

One group naming many bots (`job-agent-mvp`, `bewerber-crawler`, `jobsearch`, `python-requests`, `Python-urllib`, `python-httpx` …) with `Disallow: /`, a `node` group disallowing `/jobs/`, `/jobs.php`, `/jobs-test.php`, `/load_more_jobs.php`, `/job.php`, and `User-agent: *` with `Allow: /`. `kultweet-cli` is not named, so it falls under `*`. Handling: 404 → allowed; 200 with robots content → rules decide (token group *and* `*` group, longest match, tie → Disallow); anything else (5xx, network error, HTML with 200) → `ROBOTS_UNAVAILABLE` (a 5xx or network error is retried once first; a 429 is `RATE_LIMITED`, not retried). The rules are tested against the real request target, path and query string (`/jobs.php?suchbegriffe=…`). Saved copy: `cli/tests/fixtures/robots.txt`.

## Search

```
GET https://www.kultweet.de/jobs.php?suchbegriffe=<term>&apply_search=&bl_id=<id>&zeitraum=<2tage|woche>
```

| Param | Meaning | Notes |
|-------|---------|-------|
| `suchbegriffe` | Free-text term | **Only applied together with `apply_search`.** Without it the page is the unfiltered list (1001 postings on 2026-12-01 for `?suchbegriffe=museum`). |
| `apply_search` | The search form's submit button | Send it empty (`apply_search=`). |
| `bl_id` | Bundesland | 1 Baden-Württemberg, 2 Bayern, 3 Berlin, 4 Brandenburg, 5 Bremen, 6 Hamburg, 7 Hessen, 8 Mecklenburg-Vorpommern, 9 Niedersachsen, 10 Nordrhein-Westfalen, 11 Rheinland-Pfalz, 12 Saarland, 13 Sachsen, 14 Sachsen-Anhalt, 15 Schleswig-Holstein, 16 Thüringen, 17 Home-Office/flexibel/remote, 18 Ausland. The portal's own links add `&Bundesland=<name>`; not needed. |
| `zeitraum` | Posting age | `2tage`, `woche`; omitted = all. |

Combination test (3 requests to `/jobs.php`, 2026-12-01):

| Request | `<h2>` total | Cards |
|---------|-------------|-------|
| `?suchbegriffe=museum` | 1001 | unfiltered |
| `?suchbegriffe=museum&apply_search=&bl_id=3` | 6 `[" museum "]` | all in Berlin, museum-related |
| `?suchbegriffe=museum&apply_search=&bl_id=3&zeitraum=woche` | 2 | subset of the 6 |

So GET combines query, Bundesland and age; no POST is needed. The page also has a POST form `id="filterForm"` (`bl_ids[]`, `af_ids[]`, `ag_ids[]`, `pos_ids[]`, `av_ids[]`, `zeitraum`, `tt_ids[]`, `apply_filter`) that the CLI does not use. A search without a query sends only `bl_id` / `zeitraum`, as the portal's own single-filter links do (`/jobs.php?bl_id=3&Bundesland=Berlin`, `/jobs.php?zeitraum=woche`); that form was not tested live.

## Response structure

- `<h2>N aktuelle Stellenangebote</h2>` (search pages: `<h2>6 aktuelle Stellenangebote [" museum "]</h2>`). `parseTotal` reads N.
- One result per `<li class="box …">`: `box row_N`, or `box premium-jobs` in a Premium block above the list on the unfiltered page. The "Beliebteste Jobs" sidebar uses a bare `<li class="box">` with a `jobtitle2` div; it is not a result and is skipped.
- Card: `<a href="URL" id="job-link-<ID>" … title="…">`, then
  - `<div class="firma">` [`<span class="premium">Premium</span>` or `<span class="neu">Neu</span>`] ` Arbeitgeber: <Company></div>`
  - `<div class="jobtitle">…</div>`
  - `<div class="undertitle">…</div>` (summary)
  - `<div class="ort">Ort: <place> | Frist: DD.MM.YYYY</div>` (`Frist: ohne Bewerbungsfrist` happens)
- `href` is an external employer page or a PDF under `https://www.kultweet.de/jobs/*.pdf`, sometimes with `utm_*` parameters (stripped).
- Titles and the `title` attribute contain zero-width watermark sequences (U+200B/U+200C runs); stripped.
- The page holds the first ~30 cards (plus Premium cards on the unfiltered page). More load through `load_more_jobs.php` / `?page=2`: **not used**, so `--page` > 1 is refused.
- A hidden `<a href="/bot-trap-<hex>" style="display:none">` sits at the end of every page. The CLI follows no link from the page and never requests it.

## Never requested

`/bot-trap-*`, `/load_more_jobs.php`, `/job.php`, `/jobs/*.pdf`, `?page=N`.
