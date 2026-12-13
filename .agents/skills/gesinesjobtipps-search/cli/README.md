# gesinesjobtipps-cli

CLI for searching [Gesines Jobtipps](https://gesinesjobtipps.de), a hand-picked list of jobs in
education, culture and NGOs for Berlin und Umgebung, Halle-Leipzig and remote work.

**Data source**: `GET https://gesinesjobtipps.de/wp-json/wp/v2/vacancy` (WordPress REST API, JSON).
**Authentication**: None.
**Dependencies**: None (plain `bun` + `fetch`). `bun install` only pulls dev type defs.

> **Personal use only.** The CLI identifies itself as `gesinesjobtipps-cli`, reads `robots.txt`
> before every search and stops with `ROBOTS_DISALLOWED` / `ROBOTS_UNAVAILABLE` when it forbids the
> request or cannot be read. At most three list pages per search, no redirect or link is followed.
> A 429 ends the run with `RATE_LIMITED` (no retry); a 5xx or network error is retried once. Keep volume low.

## Installation

```bash
cd .agents/skills/gesinesjobtipps-search/cli
bun install   # optional, dev types only
```

## Commands

| Command | Description |
|---------|-------------|
| `search` | List postings by region and age |
| `detail` | Not supported (`DETAIL_UNSUPPORTED`); fetch the result's `url` with WebFetch |

`search` accepts `--format json|table|plain` (default `json`). All errors are written to
**stderr** as `{ "error": "...", "code": "..." }` with exit code `1`.

## Quick examples

```bash
bun run src/cli.ts search --region berlin-und-umgebung,remote --format table
bun run src/cli.ts search --region halle-leipzig --jobage 7
bun run src/cli.ts search -q Bildung --format plain
```

## Search flags

| Flag | Alias | Description |
|------|-------|-------------|
| `--region` | `-r` | `berlin-und-umgebung`, `halle-leipzig`, `remote`, comma-separated. Default: all. |
| `--jobage` | | Posted within N days. Default `14`. |
| `--query` | `-q` | Optional; matches employer and job title only. |
| `--page` | | Only `1` (one call reads up to three pages). |
| `--limit` | `-n` | Cap results emitted. |
| `--format` | | `json` \| `table` \| `plain`. |

See `../SKILL.md` for the full reference and `../url-reference.md` for the endpoint notes.

## Tests

```bash
bun run typecheck
bun run test
```

The tests serve saved responses (`tests/fixtures/`) from a loopback server and make no request to gesinesjobtipps.de.