---
name: stepstone-search
version: 1.0.0
description: >
  Use this skill whenever the user wants to search for jobs on StepStone.de, the
  German job board, or look up a StepStone posting. Covers open positions across
  Germany in any sector, e.g. culture and museum jobs, academic and research
  positions, administration. Trigger phrases: StepStone, find a job in Germany,
  job search Germany, German job listings, open positions in Berlin, Stellenangebote,
  Stellensuche, Jobsuche, offene Stellen, Stellenanzeigen, Stelle finden, Jobs in
  Berlin, Kulturmanagement Stellen, wissenschaftliche Mitarbeiterin Stelle,
  Stellenanzeige ansehen.
context: fork
enabled: false  # ships opt-in: read "Personal use only" below, then set true
allowed-tools: Bash(bun run .agents/skills/stepstone-search/cli/src/cli.ts *)
---

# StepStone Search Skill

Search live job listings from StepStone.de's public result pages (Germany; postings
mostly in German). No authentication, no API key, and **zero runtime dependencies** —
it runs with just `bun`.

## ⚠️ Personal use only

This reads StepStone's public pages. Keep volume low, do not use it commercially or
for bulk data collection, and run it on your own responsibility. The CLI only requests
the path-form search URL (`/jobs/<term>/in-<place>`) and posting pages without any
query string, because StepStone's robots.txt disallows `/jobs/*?*`. It identifies
itself honestly (`stepstone-cli/1.0`) and does not imitate a browser.

## When to use this skill

- Search StepStone for open positions by term and, optionally, one place
- Keep only recent postings (`--jobage`)
- Get the full text of one posting

## Commands

### Search job listings

```bash
bun run .agents/skills/stepstone-search/cli/src/cli.ts search --query "<term>" [flags]
```

Query syntax: no phrase quoting or OR - the query becomes a URL path slug.

The term is lowercased and reduced to letters and digits joined by hyphens, so
`Referent:in` searches `referent-in` and `wissenschaftliche Mitarbeiterin` searches
`wissenschaftliche-mitarbeiterin`. Umlauts stay as typed (`Museumspädagogik` is not the same
search as `Museumspaedagogik`). Send one plain term per call.

Only the **first result page (25 hits)** is available. Further pages need a `?page=`
query string, which robots.txt disallows, so `--page 2` fails with `PAGE_UNSUPPORTED`.
`meta.total` shows how many hits StepStone has; when the page also carries unrelated
fallback postings, all real matches fit on it and `meta.total` equals `count`. Otherwise narrow
the search with `--location` or a more specific term to reach the rest.

Flags:
- `--query <text>` / `-q <text>` — **required.** One search term.
- `--location <text>` / `-l <text>` — one place name (`Berlin`, `Leipzig`, `Frankfurt am Main`). Optional; without it the search covers Germany.
- `--jobage <days>` — keep postings from the last N days, today counting as day 1. Filtered client-side on the posting date, within the 25 hits.
- `--page <n>` — only `1`.
- `--limit <n>` / `-n <n>` — cap results emitted (client-side).
- `--format json|table|plain` — default `json`.

### Fetch full job detail

```bash
bun run .agents/skills/stepstone-search/cli/src/cli.ts detail <url> [--format json|plain]
```

`<url>` is the `url` of a search result (`https://www.stepstone.de/stellenangebote--...-<id>-inline.html`). A bare id is rejected with `BAD_ID`: StepStone has no id-only URL. Returns the description as text, plus title, company, location and date.

## Usage examples

```bash
# Culture management in Berlin
bun run .agents/skills/stepstone-search/cli/src/cli.ts search -q kulturmanagement -l berlin --format table

# Academic positions in Leipzig, posted in the last two weeks
bun run .agents/skills/stepstone-search/cli/src/cli.ts search -q "wissenschaftliche Mitarbeiterin" -l Leipzig --jobage 14 --format table

# Museum education anywhere in Germany, top 10
bun run .agents/skills/stepstone-search/cli/src/cli.ts search -q Museumspädagogik --limit 10 --format table

# Gendered title in Köln
bun run .agents/skills/stepstone-search/cli/src/cli.ts search -q "Referent:in" -l Köln --format table

# Archive roles in Munich as JSON
bun run .agents/skills/stepstone-search/cli/src/cli.ts search -q Archivar -l München

# Full text of one posting
bun run .agents/skills/stepstone-search/cli/src/cli.ts detail "https://www.stepstone.de/stellenangebote--<title>--<id>-inline.html" --format plain
```

## Output

JSON: `{ "meta": { "count", "page", "total" }, "results": [...] }`. Each result has `id`, `title`, `company`, `location`, `date` (`YYYY-MM-DD`), `url`, `snippet` and `remote`; missing values are `null`. `detail` adds `description`.

| Format | Best for |
|--------|----------|
| `json` | Default — programmatic use, passing `url` to `detail` |
| `table` | Quick human-readable scanning |
| `plain` | Reading a posting's full detail |

All errors are written to **stderr** as `{ "error": "...", "code": "..." }` with exit code `1`.
Codes: `MISSING_QUERY`, `BAD_ARG`, `UNKNOWN_FLAG`, `BAD_CMD`, `PAGE_UNSUPPORTED`, `PARSE_ERROR`, `BAD_ID`, `NO_ID`, `NOT_FOUND`, `ROBOTS_DISALLOWED`, `UNEXPECTED_REDIRECT`, `RATE_LIMITED`, `SEARCH_FAILED`, `DETAIL_FAILED`, `INTERNAL_ERROR`.
`ROBOTS_DISALLOWED`: the query would build a path robots.txt forbids (a query that is just `Teilzeit`, `Vollzeit`, `Home Office` or `application`); no request is made, so search for the topic (e.g. `Kulturmanagement`) and read the employment type in the posting. `UNEXPECTED_REDIRECT`: StepStone answered 3xx; redirects are never followed. `RATE_LIMITED`: StepStone answered 429; not retried.

## Notes

- StepStone never shows an empty page: with no match it pads the list with unrelated `"section": "semantic"` fallback postings. Only `"main"` items are returned, so a search without a match gives `count: 0` and `meta.total: 0` (exit 0).
- A 200 response without result data (bot wall, consent page, changed markup) is a `PARSE_ERROR`, never an empty result.
- Result `url`s are shortened to the path (no `?rltr=...` tracking), so the same posting always has the same URL.
- `location` is StepStone's own text and can list several cities (`bundesweit, Berlin, Köln`).
- `remote` is `true`/`false` when StepStone says so, otherwise `null`.
- StepStone may rate-limit; a 429 ends at once with `RATE_LIMITED` (no retry; back off before searching again), while a 5xx or a network error is retried once after a short pause. Keep volume low.
- Parsing anchors and field mapping: `url-reference.md`.
