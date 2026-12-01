#!/usr/bin/env bun
// Self-contained CLI for searching jobs on StepStone.de's public result pages.
// No external CLI framework, so it runs anywhere `bun` is available.
//
// Personal use only. This reads StepStone's public pages; keep volume low and do
// not use it commercially or for bulk data collection. Run it on your own
// responsibility. Only the path-form search URL is requested, never a query
// string, because robots.txt disallows those.

import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail, type DetailOpts } from "./commands/detail.js"
import { slugify } from "./helpers.js"

interface Flags {
  _: string[]
  [k: string]: string | boolean | string[]
}

function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  const alias: Record<string, string> = { q: "query", l: "location", n: "limit" }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("--") || a.startsWith("-")) {
      const key = alias[a.replace(/^-+/, "")] ?? a.replace(/^-+/, "")
      const next = argv[i + 1]
      if (next === undefined || next.startsWith("-")) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    } else {
      ;(flags._ as string[]).push(a)
    }
  }
  return flags
}

const HELP = `stepstone-cli — search jobs on StepStone.de (Germany)

USAGE
  bun run src/cli.ts search --query "<term>" [flags]
  bun run src/cli.ts detail <url> [--format json|plain]

SEARCH FLAGS
  --query, -q <text>      Search term. REQUIRED. Becomes a URL path slug: no phrase quoting, no OR.
  --location, -l <text>   One place name, e.g. "Berlin" or "Leipzig". Optional.
  --jobage <days>         Keep postings from the last N days (client-side). Default: all.
  --page <n>              Only 1 is supported (first 25 hits).
  --limit, -n <n>         Cap results emitted (client-side).
  --format <fmt>          json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search -q kulturmanagement -l berlin --format table
  bun run src/cli.ts search -q "wissenschaftliche Mitarbeiterin" -l Leipzig --jobage 14
  bun run src/cli.ts search -q Museumspädagogik --limit 10
  bun run src/cli.ts detail "https://www.stepstone.de/stellenangebote--...-13688027-inline.html" --format plain

Personal use only — uses StepStone's public pages; keep volume low.
`

const KNOWN_FLAGS: Record<string, Set<string>> = {
  search: new Set(["query", "location", "jobage", "page", "limit", "format", "help", "h"]),
  detail: new Set(["format", "help", "h"]),
}

function fail(error: string, code: string): number {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
  return 1
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  const flags = parseFlags(argv)
  const cmd = (flags._ as string[])[0]

  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }

  // A discarded flag silently changes what the search returns, so unknown flags are errors.
  const knownFlags = KNOWN_FLAGS[cmd]
  if (knownFlags) {
    for (const key of Object.keys(flags)) {
      if (key === "_" || knownFlags.has(key)) continue
      return fail(`unknown flag --${key} for '${cmd}' - see --help for the supported flags`, "UNKNOWN_FLAG")
    }
  }

  if (cmd === "search") {
    if (typeof flags.query !== "string" || !flags.query.trim()) {
      return fail('the --query/-q flag is required, e.g. -q "kulturmanagement"', "MISSING_QUERY")
    }
    if (!slugify(flags.query)) {
      return fail(`--query "${flags.query}" has no letters or digits`, "BAD_ARG")
    }
    if (flags.location !== undefined && (typeof flags.location !== "string" || !slugify(flags.location))) {
      return fail("--location needs one place name with letters, e.g. -l Berlin", "BAD_ARG")
    }
    const fmt = flags.format !== undefined ? String(flags.format) : "json"
    if (!["json", "table", "plain"].includes(fmt)) {
      return fail(`--format must be one of json|table|plain, got "${fmt}"`, "BAD_ARG")
    }

    // Number(), not parseInt(): parseInt("0.5") is 0 and would silently drop the filter.
    const wholeNumber = (name: string, raw: string | boolean | string[] | undefined): number | undefined | null => {
      if (raw === undefined) return undefined
      const val = typeof raw === "string" ? Number(raw.trim()) : NaN
      if (!Number.isInteger(val) || val < 1) {
        fail(`--${name} must be a whole number of at least 1, got "${raw}"`, "BAD_ARG")
        return null
      }
      return val
    }
    const jobage = wholeNumber("jobage", flags.jobage)
    const page = wholeNumber("page", flags.page)
    const limit = wholeNumber("limit", flags.limit)
    if (jobage === null || page === null || limit === null) return 1

    const opts: SearchOpts = {
      query: flags.query,
      location: typeof flags.location === "string" ? flags.location : undefined,
      jobage,
      page: page ?? 1,
      limit,
      format: fmt as SearchOpts["format"],
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    const id = (flags._ as string[])[1]
    if (!id) return fail("detail requires a posting <url>", "NO_ID")
    const fmt = flags.format !== undefined ? String(flags.format) : "json"
    if (!["json", "plain"].includes(fmt)) {
      return fail(`--format must be one of json|plain, got "${fmt}"`, "BAD_ARG")
    }
    const opts: DetailOpts = { id, format: fmt as DetailOpts["format"] }
    return runDetail(opts)
  }

  return fail(`Unknown command "${cmd}"`, "BAD_CMD")
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    process.stderr.write(
      JSON.stringify({
        error: e instanceof Error ? e.message : String(e),
        code: "INTERNAL_ERROR",
      }) + "\n",
    )
    process.exit(1)
  })
