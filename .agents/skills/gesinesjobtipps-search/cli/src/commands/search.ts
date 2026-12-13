import {
  CliError,
  MAX_PAGES,
  PER_PAGE,
  apiFetch,
  assertRobotsAllows,
  parseVacancies,
  readRobots,
  regionIds,
  requestTarget,
  searchUrl,
  stripInvisible,
  writeError,
  type JobCard,
} from "../helpers.js"

export interface SearchOpts {
  regions: string[]
  jobage: number
  query?: string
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
    const date = (c.date || "—").padEnd(10)
    return `${c.id.padEnd(7)} ${title} ${company} ${loc} ${date} ${c.deadline || "—"}`
  })
  const header =
    "ID".padEnd(7) +
    " " +
    "TITLE".padEnd(42) +
    " " +
    "COMPANY".padEnd(26) +
    " " +
    "LOCATION".padEnd(24) +
    " " +
    "DATE".padEnd(10) +
    " DEADLINE"
  return [header, "-".repeat(header.length), ...rows].join("\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    if (opts.page !== 1) {
      throw new CliError(
        `gesinesjobtipps-search returns all pages of the age window (up to ${MAX_PAGES * PER_PAGE} postings) in one call; narrow it with --region, --jobage or --query instead.`,
        "PAGE_UNSUPPORTED",
      )
    }
    const ids = regionIds(opts.regions)
    const robots = await readRobots()
    const fetchPage = (page: number) => {
      const url = searchUrl({ regionIds: ids, jobage: opts.jobage, query: opts.query, page })
      assertRobotsAllows(robots, requestTarget(url))
      return apiFetch(url)
    }
    const first = await fetchPage(1)
    let cards = parseVacancies(first.body)
    const lastPage = Math.min(first.totalPages ?? 1, MAX_PAGES)
    for (let page = 2; page <= lastPage; page++) {
      cards.push(...parseVacancies((await fetchPage(page)).body))
    }
    cards = stripInvisible(cards)
    if (opts.limit !== undefined) cards = cards.slice(0, opts.limit)

    if (opts.format === "table") {
      process.stdout.write(renderTable(cards) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(
        cards
          .map(
            (c) =>
              `${c.title}\n  ${c.company || "—"} · ${c.location || "—"} · ${c.date || "—"} · Frist: ${c.deadline || "—"}\n  id: ${c.id}\n  ${c.url}`,
          )
          .join("\n\n") + "\n",
      )
    } else {
      process.stdout.write(
        JSON.stringify({ meta: { count: cards.length, page: opts.page, total: first.total }, results: cards }, null, 2) + "\n",
      )
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), e instanceof CliError ? e.code : "SEARCH_FAILED")
    return 1
  }
}