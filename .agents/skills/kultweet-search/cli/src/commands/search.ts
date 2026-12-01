import {
  CliError,
  checkRobots,
  htmlFetch,
  parseJobCards,
  parseTotal,
  requestTarget,
  searchUrl,
  stripInvisible,
  writeError,
  withSearchLock,
  type JobCard,
} from "../helpers.js"

export interface SearchOpts {
  query?: string
  location?: string
  jobage?: number
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

function renderTable(cards: JobCard[]): string {
  if (cards.length === 0) return "No results."
  const rows = cards.map((c) => {
    const title = (c.title || "").slice(0, 42).padEnd(42)
    const company = (c.company || "—").slice(0, 26).padEnd(26)
    const loc = (c.location || "—").slice(0, 24).padEnd(24)
    return `${c.id.padEnd(7)} ${title} ${company} ${loc} ${c.deadline || "—"}`
  })
  const header =
    "ID".padEnd(7) +
    " " +
    "TITLE".padEnd(42) +
    " " +
    "COMPANY".padEnd(26) +
    " " +
    "LOCATION".padEnd(24) +
    " DEADLINE"
  return [header, "-".repeat(header.length), ...rows].join("\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    if (opts.page !== 1) {
      throw new CliError(
        "kultweet-search reads only the first result page (about 30 postings); more load through a script the CLI does not use. Narrow the search with --query, --location or --jobage instead.",
        "PAGE_UNSUPPORTED",
      )
    }
    const url = searchUrl({ query: opts.query, location: opts.location, jobage: opts.jobage })
    const html = await withSearchLock(async () => {
      await checkRobots(requestTarget(url))
      return htmlFetch(url)
    })
    const total = parseTotal(html)
    let cards = stripInvisible(parseJobCards(html))
    if (cards.length === 0 && (total === null || total > 0)) {
      throw new CliError(
        total === null
          ? "the page has neither postings nor a result count; kultweet may have changed its markup or served a block page"
          : `the page reports ${total} postings but none could be parsed; kultweet may have changed its markup`,
        "PARSE_ERROR",
      )
    }
    if (opts.limit !== undefined && opts.limit >= 0) cards = cards.slice(0, opts.limit)

    if (opts.format === "table") {
      process.stdout.write(renderTable(cards) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(
        cards
          .map(
            (c) =>
              `${c.title}\n  ${c.company || "—"} · ${c.location || "—"} · Frist: ${c.deadline || "—"}\n  id: ${c.id}\n  ${c.url}`,
          )
          .join("\n\n") + "\n",
      )
    } else {
      process.stdout.write(
        JSON.stringify({ meta: { count: cards.length, page: opts.page, total }, results: cards }, null, 2) + "\n",
      )
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), e instanceof CliError ? e.code : "SEARCH_FAILED")
    return 1
  }
}
