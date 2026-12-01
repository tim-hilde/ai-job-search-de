# kultweet-cli

CLI for searching [kultweet.de](https://www.kultweet.de), the German job board for humanities,
culture, education and social-science graduates. First result page only.

**Data source**: `GET https://www.kultweet.de/jobs.php` (HTML, parsed with regex per card).
**Authentication**: None.
**Dependencies**: None (plain `bun` + `fetch`). `bun install` only pulls dev type defs.

> **Personal use only.** The operator disallows job agents by name in `robots.txt`. This CLI
> identifies itself as `kultweet-cli`, reads `robots.txt` before every search and stops with
> `ROBOTS_DISALLOWED` / `ROBOTS_UNAVAILABLE` when it forbids `/jobs.php` or cannot be read.
> Two requests per search, no link from the page is followed. A 429 ends the run with
> `RATE_LIMITED` (no retry); a 5xx or network error is retried once. Keep volume low.

## Installation

```bash
cd .agents/skills/kultweet-search/cli
bun install   # optional, dev types only
```

## Commands

| Command | Description |
|---------|-------------|
| `search` | Search the first page of job listings |
| `detail` | Not supported (`DETAIL_UNSUPPORTED`); fetch the result's `url` with WebFetch |

`search` accepts `--format json|table|plain` (default `json`). All errors are written to
**stderr** as `{ "error": "...", "code": "..." }` with exit code `1`.

## Quick examples

```bash
bun run src/cli.ts search -q museum -l berlin --format table
bun run src/cli.ts search -q Kulturvermittlung --jobage 7 --format table
bun run src/cli.ts search -q Archiv -l Bayern --limit 10
```

## Search flags

| Flag | Alias | Description |
|------|-------|-------------|
| `--query` | `-q` | Search term. |
| `--location` | `-l` | Bundesland, `remote` or `Ausland` (not a city). |
| `--jobage` | | `1`–`2`: last 2 days, `3`–`7`: last week, larger: no filter. |
| `--page` | | Only `1`. |
| `--limit` | `-n` | Cap results emitted. |
| `--format` | | `json` \| `table` \| `plain`. |

See `../SKILL.md` for the full reference and `../url-reference.md` for the endpoint notes.

## Tests

```bash
bun run typecheck
bun run test
```

The tests serve saved responses (`tests/fixtures/`) from a loopback server and make no request to kultweet.de.
