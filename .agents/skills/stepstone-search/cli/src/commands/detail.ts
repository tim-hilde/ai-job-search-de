import { ParseError, htmlFetch, parseJobDetail, parsePostingUrl, stripInvisible, writeError } from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const posting = parsePostingUrl(opts.id)
  if (!posting) {
    writeError(
      `Could not read a StepStone posting from "${opts.id}": pass the full stepstone.de/stellenangebote--...-inline.html url from a search result (an id alone has no url)`,
      "BAD_ID",
    )
    return 1
  }
  try {
    const html = await htmlFetch(posting.url)
    if (!html) {
      writeError("Job not found", "NOT_FOUND")
      return 1
    }
    const job = stripInvisible(parseJobDetail(html, posting.url))

    if (opts.format === "plain") {
      const lines = [
        job.title,
        `${job.company || "—"} · ${job.location || "—"} · ${job.date || "—"}`,
        "",
        job.description || "(no description)",
        "",
        `URL: ${job.url}`,
      ]
      process.stdout.write(lines.join("\n") + "\n")
    } else {
      process.stdout.write(JSON.stringify(job, null, 2) + "\n")
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), e instanceof ParseError ? "PARSE_ERROR" : "DETAIL_FAILED")
    return 1
  }
}
