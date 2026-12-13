---
name: gesinesjobtipps-search
version: 1.0.0
description: >
  Use this skill whenever the user wants to search Gesines Jobtipps (gesinesjobtipps.de),
  a hand-picked German job list for education, culture and NGOs in Berlin and surroundings,
  Halle-Leipzig, and location-independent roles. Typical fields: Bildung, Kultur,
  politische Bildung, Projektkoordination, Referent*in, Kommunikation, Stiftungen, Vereine.
  Trigger phrases: Gesines Jobtipps, Gesine jobs, jobs in Berlin culture education NGO,
  Stellen Bildung Kultur NGO Berlin, Jobs Potsdam, Stellen Halle, Stellen Leipzig,
  ortsunabhängige Stellen, Jobtipps, Stellen bei Vereinen und Stiftungen in Berlin.
context: fork
enabled: false  # ships opt-in like every portal in this fork; read "Personal use only" below before setting true
allowed-tools: Bash(bun run .agents/skills/gesinesjobtipps-search/cli/src/cli.ts *)
---

# Gesines Jobtipps Search Skill

Search the live job list of [Gesines Jobtipps](https://gesinesjobtipps.de), a hand-picked
selection of jobs in education, culture and NGOs for **Berlin und Umgebung**, **Halle-Leipzig**
and **ortsunabhängig** (remote). The CLI reads the site's public WordPress REST API.
No authentication, no API key, and **zero runtime dependencies**: it runs with just `bun`.

## ⚠️ Personal use only

Gesine Herrmann curates this list by hand and finances it through voluntary payments
(<https://gesinesjobtipps.de/freiwillige-zahlungen/>). Her `robots.txt` allows the API. This CLI
identifies itself honestly as `gesinesjobtipps-cli`, reads `robots.txt` before **every** search and
stops with `ROBOTS_DISALLOWED` or `ROBOTS_UNAVAILABLE` if it forbids the request or cannot be read.
Do not work around that stop. A search makes at most four requests (`/robots.txt` plus up to three
pages of `/wp-json/wp/v2/vacancy`), follows no redirect and no link from the list. A 429 ends the run
with `RATE_LIMITED` (no retry); a 5xx or network error is retried once, then fails. So **keep volume
low and use it only for your own job search.** Run it on your own responsibility.

## When to use this skill

- List the postings of the last days for Berlin und Umgebung, Halle-Leipzig or remote work
- Feed `/scrape` with education, culture and NGO jobs in those regions

## Use in /scrape

Call this CLI **once per run, without `--query` and without `--limit`**:

```bash
bun run .agents/skills/gesinesjobtipps-search/cli/src/cli.ts search --region <region>,remote --jobage 14 --format json
```

`<region>` is `berlin-und-umgebung` (Berlin, Brandenburg) or `halle-leipzig` (Halle, Leipzig and
surroundings); outside both, pass `--region remote` alone. That returns about 100 postings for 14 days.
The postings carry no ad text, only "employer: job, deadline", so search terms find almost nothing;
pick the promising postings by their titles instead.

## Commands

### Search job listings

```bash
bun run .agents/skills/gesinesjobtipps-search/cli/src/cli.ts search [flags]
```

Query syntax: --query goes to WordPress search and matches only employer and job title (the listing has no ad text).

Key flags:
- `--region <slugs>` / `-r <slugs>` — comma-separated `berlin-und-umgebung`, `halle-leipzig`, `remote`; several regions combine with OR. Default: all three. Case and spaces do not matter; an unknown slug fails with `BAD_REGION`.
- `--jobage <days>` — posted within N days (server-side). Default `14`.
- `--query <text>` / `-q <text>` — optional; see Query syntax above.
- `--page <n>` — only `1`: one call already returns up to three list pages (300 postings). Any other page fails with `PAGE_UNSUPPORTED`.
- `--limit <n>` / `-n <n>` — cap results emitted (client-side).
- `--format json|table|plain` — default `json`.

Each result has `id`, `title`, `company`, `location`, `date`, `deadline` and `url`:
- `company` is the text before the first `": "` of Gesine's title, `title` the job without the deadline.
- `location` is the **region name** ("Berlin und Umgebung", "Halle-Leipzig", "ortsunabhängig", comma-joined when a posting has several). The exact place ("Potsdam", "Halle (Saale) oder remote") is only in the ad.
- `date` is the publication date (`YYYY-MM-DD`).
- `deadline` is an ISO date (`YYYY-MM-DD`) or `null`. Gesine writes `20.12.` without a year; the CLI takes the first such day on or after the publication date (`10.1.` posted on 2026-12-10 → `2027-01-10`). `ohne Bewerbungsfrist` and `no deadline` give `null`.
- `url` is the employer's page or a PDF under `gesinesjobtipps.de/wp-content/uploads/job-pdfs/`, without `utm_*` parameters.

`meta.total` is the API's count for the whole window; it exceeds `meta.count` when more than 300 postings match, `--limit` cut the list, or a posting without an http(s) link was skipped.

### Detail

There is **no `detail` command**: `detail` exits 1 with `DETAIL_UNSUPPORTED`. The posting lives on the employer's site or as a PDF. `/scrape` and `/apply` load the result's `url` with WebFetch.

## Usage examples

```bash
# Health-check probe: no search term needed
bun run .agents/skills/gesinesjobtipps-search/cli/src/cli.ts search --region berlin-und-umgebung --jobage 60 --limit 3 --format json

# Berlin and remote, last 14 days
bun run .agents/skills/gesinesjobtipps-search/cli/src/cli.ts search --region berlin-und-umgebung,remote --format table

# Halle-Leipzig, last week
bun run .agents/skills/gesinesjobtipps-search/cli/src/cli.ts search --region halle-leipzig --jobage 7 --format plain
```

## Output formats

| Format | Best for |
|--------|----------|
| `json` | Default: programmatic use, passing `url` to WebFetch |
| `table` | Quick human-readable scanning |
| `plain` | Reading title, employer, region, date, deadline and URL one block per job |

All errors are written to **stderr** as `{ "error": "...", "code": "..." }` and the process exits with code `1`. Codes: `ROBOTS_DISALLOWED`, `ROBOTS_UNAVAILABLE` (also when robots.txt redirects), `RATE_LIMITED`, `UNEXPECTED_REDIRECT` (the list answered with a redirect; its target is never requested), `HTTP_ERROR`, `PARSE_ERROR` (the answer is no JSON list, or none of its postings could be read: API change or maintenance page), `PAGE_UNSUPPORTED`, `BAD_REGION`, `DETAIL_UNSUPPORTED`, `BAD_ARG`, `UNKNOWN_FLAG`, `SEARCH_FAILED`.

## Notes

- Health check (/scrape Step 4.75): result URLs point at employer sites or PDFs by design, and detail always returns DETAIL_UNSUPPORTED. Neither is degradation.
- Region ids are fixed in the CLI (66, 67, 77, checked 2026-12-13). If Gesine renames her regions, searches return nothing; check `/wp-json/wp/v2/region`.
- Three of 183 titles checked on 2026-12-13 are WILDCARD postings ("WILDCARD: Stelle in Chemnitz (Antidiskriminierungsbüro Sachsen: Antidiskriminierungsberater*in, 10.1.)"): `company` is `WILDCARD` and `deadline` is `null`. Take the employer and the deadline from the text in brackets before storing such a posting.
- Endpoint and parameter notes: `url-reference.md`.