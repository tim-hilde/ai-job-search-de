#!/usr/bin/env bun
// Self-contained CLI for searching Gesines Jobtipps (gesinesjobtipps.de):
// hand-picked jobs in education, culture and NGOs for Berlin and Halle-Leipzig.
// No external CLI framework.
//
// Personal use only. Reads robots.txt before every search and stops if it
// forbids the request; reads at most three pages of the vacancy list and
// follows no link from it.

import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { DEFAULT_JOBAGE, REGIONS } from "./helpers.js"

interface Flags {
  _: string[]
  [k: string]: string | boolean | string[]
}

function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  const alias: Record<string, string> = { q: "query", r: "region", n: "limit" }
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

const HELP = `gesinesjobtipps-cli — search Gesines Jobtipps (education, culture, NGOs; Berlin and Halle-Leipzig)

USAGE
  bun run src/cli.ts search [flags]
  bun run src/cli.ts detail <id>         (not supported: use WebFetch on the result's url)

SEARCH FLAGS
  --region, -r <slugs>    Comma-separated: ${Object.keys(REGIONS).join(", ")}. Default: all three.
  --jobage <days>         Posted within N days. Default: ${DEFAULT_JOBAGE}.
  --query, -q <text>      Optional. Matches employer and job title only (postings carry no ad text).
  --page <n>              Only 1 is supported: one call returns up to three list pages (300 postings).
  --limit, -n <n>         Cap results emitted (client-side).
  --format <fmt>          json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search --region berlin-und-umgebung,remote --format table
  bun run src/cli.ts search --region halle-leipzig --jobage 7
  bun run src/cli.ts search -q Bildung --format plain

Personal use only — checks robots.txt before every search; keep volume low.
`

const KNOWN_FLAGS: Record<string, Set<string>> = {
  search: new Set(["query", "region", "jobage", "page", "limit", "format", "help", "h"]),
  detail: new Set(["format", "help", "h"]),
}

function fail(error: string, code: string): number {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
  return 1
}

async function main(): Promise<number> {
  const flags = parseFlags(process.argv.slice(2))
  const cmd = (flags._ as string[])[0]

  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }

  const knownFlags = KNOWN_FLAGS[cmd]
  if (knownFlags) {
    for (const key of Object.keys(flags)) {
      if (key === "_" || knownFlags.has(key)) continue
      return fail(
        `unknown flag --${key} for '${cmd}' - flags are never silently ignored, because a discarded filter changes what the search returns; see --help for the supported flags`,
        "UNKNOWN_FLAG",
      )
    }
  }

  if (cmd === "search") {
    if (flags.query !== undefined && (typeof flags.query !== "string" || !flags.query.trim())) {
      return fail("--query requires a non-empty value", "BAD_ARG")
    }
    if (flags.region !== undefined && typeof flags.region !== "string") {
      return fail(`--region requires one or more of ${Object.keys(REGIONS).join(", ")}`, "BAD_ARG")
    }
    const fmt = flags.format !== undefined ? String(flags.format) : "json"
    if (!["json", "table", "plain"].includes(fmt)) {
      return fail(`--format must be one of json|table|plain, got "${fmt}"`, "BAD_ARG")
    }

    const wholeNumber = (name: string): number | undefined | null => {
      const raw = flags[name]
      if (raw === undefined) return undefined
      const val = typeof raw === "string" ? Number(raw.trim()) : NaN
      if (!Number.isInteger(val) || val < 1) {
        fail(`--${name} must be a whole number of at least 1, got "${raw}"`, "BAD_ARG")
        return null
      }
      return val
    }
    const jobage = wholeNumber("jobage")
    const page = wholeNumber("page")
    const limit = wholeNumber("limit")
    if (jobage === null || page === null || limit === null) return 1

    const opts: SearchOpts = {
      regions: typeof flags.region === "string" ? flags.region.split(",") : Object.keys(REGIONS),
      jobage: jobage ?? DEFAULT_JOBAGE,
      query: typeof flags.query === "string" ? flags.query : undefined,
      page: page ?? 1,
      limit,
      format: fmt as SearchOpts["format"],
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    return runDetail()
  }

  return fail(`Unknown command "${cmd}"`, "BAD_CMD")
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    process.stderr.write(
      JSON.stringify({ error: e instanceof Error ? e.message : String(e), code: "INTERNAL_ERROR" }) + "\n",
    )
    process.exit(1)
  })