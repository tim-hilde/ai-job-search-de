---
name: kultweet-search
version: 1.0.0
description: >
  Use this skill whenever the user wants to search for jobs on kultweet.de, the German
  job board for humanities, culture, education and social-science graduates
  (Geistes-, Kultur-, Sozialwissenschaften). Typical fields: museum, archive, library,
  Kulturvermittlung, Lektorat, Verlag, Journalismus, Wissenschaft, Stiftungen, Verbände.
  Trigger phrases: find a job on kultweet, kultweet jobs, cultural jobs in Germany,
  humanities jobs Germany, museum jobs, Stellen bei kultweet, Stellenangebote Kultur,
  Jobs für Geisteswissenschaftler, Kulturjobs, Museumsstellen, Archivstellen,
  Volontariat Kultur, wissenschaftliche Mitarbeit, Stelle suchen in Kultur und Wissenschaft.
context: fork
enabled: false  # kultweet's operator blocks job agents by name in robots.txt - ships opt-in; read "Personal use only" below before setting true
allowed-tools: Bash(bun run .agents/skills/kultweet-search/cli/src/cli.ts *)
---

# kultweet Search Skill

Search the first page of live job listings on [kultweet.de](https://www.kultweet.de), a
curated German job board for graduates of the humanities, cultural and social sciences.
No authentication, no API key, and **zero runtime dependencies**: it runs with just `bun`.

## ⚠️ Personal use only

kultweet's operator blocks job agents by name: its `robots.txt` disallows many named bots
(`job-agent-mvp`, `bewerber-crawler`, `jobsearch`, `python-requests`, `node` …) and the pages carry
a hidden bot-trap link. This CLI identifies itself honestly as `kultweet-cli`, reads
`robots.txt` before **every** search, and stops with `ROBOTS_DISALLOWED` or `ROBOTS_UNAVAILABLE`
if it forbids `/jobs.php` or cannot be read. Do not work around that stop. It makes two requests
per search (`/robots.txt`, `/jobs.php`), follows no link from the page and never loads more
results. A 429 ends the run with `RATE_LIMITED` (no retry); a 5xx or network error is retried once, then fails. So **keep volume low and use it only for your own job search.** Run it on your own
responsibility.

## When to use this skill

- Search kultweet.de for postings by term, Bundesland and posting age
- Get a first page of cultural, educational and academic jobs in Germany

## Commands

### Search job listings

```bash
bun run .agents/skills/kultweet-search/cli/src/cli.ts search [flags]
```

Query syntax: not verified for phrase quoting, word order or `OR` (live testing here is capped at three requests to `/jobs.php`); `-q` takes one plain term per call, which the portal matches in its own full-text search (`museum` found `Museolog*in` postings too).

Key flags:
- `--query <text>` / `-q <text>` — search term (title, employer, topic). Recommended.
- `--location <name>` / `-l <name>` — a **Bundesland** or `remote` (`Home-Office/flexibel/remote`) or `Ausland`. kultweet filters by Bundesland, not by city: for a city pass its Bundesland (Köln → `Nordrhein-Westfalen`). Case-insensitive; an unknown value fails with `LOCATION_NOT_FOUND` and lists the valid names.
- `--jobage <days>` — `1`–`2` = last 2 days, `3`–`7` = last week. Larger values apply **no** age filter (the portal offers nothing wider).
- `--page <n>` — only `1`. Any other page fails with `PAGE_UNSUPPORTED`; the first page holds about 30 postings, the rest of the portal's total is out of reach by design. Narrow with `--query`, `--location`, `--jobage`.
- `--limit <n>` / `-n <n>` — cap results emitted (client-side).
- `--format json|table|plain` — default `json`.

Each result has `id`, `title`, `company`, `location`, `date`, `url`, `deadline` (ISO date or `null`) and `summary`. `date` is always `null`: kultweet shows no publication date. `meta.total` is the portal's own count for the whole search, usually larger than `meta.count`.

### Detail

There is **no `detail` command**: `detail` exits 1 with `DETAIL_UNSUPPORTED`. The posting lives on the employer's site or as a PDF under `kultweet.de/jobs/`. `/scrape` and `/apply` load the result's `url` with WebFetch.

## Usage examples

```bash
# Museum jobs in Berlin
bun run .agents/skills/kultweet-search/cli/src/cli.ts search -q museum -l berlin --format table

# Kulturvermittlung, posted in the last week, any Bundesland
bun run .agents/skills/kultweet-search/cli/src/cli.ts search -q Kulturvermittlung --jobage 7 --format table

# Archive jobs in Bayern
bun run .agents/skills/kultweet-search/cli/src/cli.ts search -q Archiv -l Bayern --format table

# Lektorat, fully remote
bun run .agents/skills/kultweet-search/cli/src/cli.ts search -q Lektorat -l remote --format table
```

## Output formats

| Format | Best for |
|--------|----------|
| `json` | Default: programmatic use, passing `url` to WebFetch |
| `table` | Quick human-readable scanning |
| `plain` | Reading titles, employer, place, deadline and URL one block per job |

All errors are written to **stderr** as `{ "error": "...", "code": "..." }` and the process exits with code `1`. Codes: `ROBOTS_DISALLOWED`, `ROBOTS_UNAVAILABLE`, `RATE_LIMITED`, `BUSY` (another search held the lock for 120 s), `UNEXPECTED_REDIRECT` (the search answered with a redirect; its target is never requested), `PAGE_UNSUPPORTED`, `LOCATION_NOT_FOUND`, `DETAIL_UNSUPPORTED`, `PARSE_ERROR` (200 without postings, or with a count above 0 but no parsable card: markup change or block page), `BAD_ARG`, `UNKNOWN_FLAG`, `SEARCH_FAILED`.

## Notes

- Job titles on kultweet carry hidden zero-width watermark characters; the CLI strips them from every field.
- Tracking parameters (`utm_*`, `fbclid`, `gclid`) are removed from `url`, so the same posting dedupes across runs.
- `url` points at the employer's page or at a PDF on kultweet.de; the CLI never fetches it.
- Premium postings are included; the Premium and "Neu" labels are not part of `company`.
- A location inside a title (`… | Berlin`) is the employer's text; `location` is kultweet's `Ort` field, which can be free text ("überwiegend Homeoffice …").
- Health check (/scrape Step 4.75): result URLs point at employer sites or kultweet PDFs by design, and detail always returns DETAIL_UNSUPPORTED. Neither is degradation.
- The CLI serializes its own searches (lock file plus a 3 s gap between searches), so parallel calls are safe but queue up; the operator blocks job bots, and each search is robots.txt + one listing request.
- Endpoint and parameter notes: `url-reference.md`.
