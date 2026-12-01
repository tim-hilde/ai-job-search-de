# stepstone-cli

CLI for searching jobs on StepStone.de's public result pages (Germany).

**Data source**: the server-rendered result page `/jobs/<term>[/in-<place>]` (inline `app-unifiedResultlist` state) and the posting page's JobPosting JSON-LD.
**Authentication**: None required.
**Dependencies**: None (plain `bun` + `fetch`). `bun install` only pulls dev type defs.
**Limit**: first result page only (25 hits). Paging needs a query string, which StepStone's robots.txt disallows.

> **Personal use only.** Keep volume low, don't use it commercially or for bulk data
> collection, and run it on your own responsibility.

## Installation

```bash
cd .agents/skills/stepstone-search/cli
bun install   # optional — only installs TypeScript dev types
```

## Commands

| Command | Description |
|---------|-------------|
| `search` | Search for job listings (`--query` required) |
| `detail` | Fetch the full text of one posting by its `url` |

`search` accepts `--format json|table|plain` (default `json`); `detail` accepts `--format json|plain`.
All errors are written to **stderr** as `{ "error": "...", "code": "..." }` with exit code `1`.

## Quick examples

```bash
bun run src/cli.ts search -q kulturmanagement -l berlin --format table
bun run src/cli.ts search -q "wissenschaftliche Mitarbeiterin" -l Leipzig --jobage 14
bun run src/cli.ts detail "https://www.stepstone.de/stellenangebote--...-13688027-inline.html" --format plain
```

## Search flags

| Flag | Alias | Description |
|------|-------|-------------|
| `--query` | `-q` | **Required.** One term; becomes a URL path slug (no quoting, no OR). |
| `--location` | `-l` | One place name. |
| `--jobage` | | Keep postings from the last N days (client-side). |
| `--page` | | Only `1`; larger values fail with `PAGE_UNSUPPORTED`. |
| `--limit` | `-n` | Cap results emitted. |
| `--format` | | `json` \| `table` \| `plain`. |

## Tests

`bun run test` runs network-free: fixtures in `tests/fixtures/` (see its README) are served by a local server in a child process, and `tests/no-network.ts` blocks every other request. `bun run typecheck` runs `tsc --noEmit`.

See `../SKILL.md` for the skill reference and `../url-reference.md` for the page structure.
