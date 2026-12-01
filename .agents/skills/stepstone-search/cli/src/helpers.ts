// Data source: StepStone.de's public search result pages. No authentication required.
// The first result page is server-rendered; its hits sit in an inline script as
// window.__PRELOADED_STATE__["app-unifiedResultlist"] = {...}. A posting page
// carries a schema.org JobPosting as JSON-LD. Both are parsed without a DOM library.

export const BASE_URL = "https://www.stepstone.de"
export const USER_AGENT = "Mozilla/5.0 (compatible; stepstone-cli/1.0)"

export class ParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ParseError"
  }
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

/** A failure with a stable error code for the CLI's stderr JSON. */
export class CliError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message)
    this.name = "CliError"
  }
}

export class RobotsDisallowedError extends CliError {
  constructor(message: string) {
    super(message, "ROBOTS_DISALLOWED")
    this.name = "RobotsDisallowedError"
  }
}

/** Exit code for a thrown error: its own code if it has one, else the command's fallback. */
export function errorCode(e: unknown, fallback: string): string {
  if (e instanceof CliError) return e.code
  return e instanceof ParseError ? "PARSE_ERROR" : fallback
}

/** Fetch HTML, retrying once after a short pause on a 5xx or a network error; a 429 fails at once as RATE_LIMITED. Returns "" on a 404. Redirects are never followed. */
export async function htmlFetch(url: string): Promise<string> {
  const maxRetries = 1
  // STEPSTONE_CLI_BACKOFF_MS exists so tests do not wait out the real backoff.
  const base = Number(process.env.STEPSTONE_CLI_BACKOFF_MS) > 0 ? Number(process.env.STEPSTONE_CLI_BACKOFF_MS) : 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response
    try {
      response = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "de-DE,de;q=0.9,en;q=0.5",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
      })
    } catch (e) {
      if (attempt === maxRetries) throw e
      await new Promise((r) => setTimeout(r, base + Math.floor(Math.random() * base)))
      continue
    }
    if (response.status >= 300 && response.status < 400) {
      throw new CliError(
        `StepStone answered ${response.status} for ${url}; redirects are not followed`,
        "UNEXPECTED_REDIRECT",
      )
    }
    if (response.status === 429) {
      throw new CliError(`Request failed: ${response.status} ${response.statusText}`, "RATE_LIMITED")
    }
    if (response.status >= 500) {
      if (attempt === maxRetries) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
      await new Promise((r) => setTimeout(r, base + Math.floor(Math.random() * base)))
      continue
    }
    if (response.status === 404) return ""
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    }
    return response.text()
  }
  throw new Error("Request failed after max retries")
}

export interface JobCard {
  id: string
  title: string
  company: string | null
  location: string | null
  date: string | null
  url: string
  snippet: string | null
  remote: boolean | null
}

export type JobDetail = JobCard & { description: string | null }

/**
 * Lowercase and reduce a term to its letters and digits joined by single
 * hyphens. Umlauts stay as they are: "museumspädagogik" and "museumspaedagogik"
 * are different searches on StepStone.
 */
export function slugify(term: string): string {
  return term
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
}

const DISALLOWED_PATH_START = /^\/jobs\/(?:teilzeit|vollzeit|home-office)(?:\/|$)/

/**
 * Path-form search URL, never with a query string: robots.txt disallows
 * /jobs/*?* for every user agent.
 */
export function searchUrl(query: string, location?: string): string {
  const term = slugify(query)
  if (!term) throw new Error("the search term has no letters or digits")
  let path = `/jobs/${term}`
  if (location !== undefined) {
    const place = slugify(location)
    if (!place) throw new Error("the location has no letters or digits")
    path += `/in-${place}`
  }
  if (
    DISALLOWED_PATH_START.test(path) ||
    path.includes("/application/") ||
    path.endsWith("/application")
  ) {
    throw new RobotsDisallowedError(
      "StepStone's robots.txt disallows this search path; drop the words teilzeit, vollzeit, home office and application from the query (search e.g. \"Kulturmanagement\" and read the employment type in the posting)",
    )
  }
  return BASE_URL + path.split("/").map(encodeURIComponent).join("/")
}

/**
 * Convert a Unicode code point to a string. Uses `fromCodePoint` (not
 * `fromCharCode`) so supplementary-plane code points (e.g. emoji, U+1F600)
 * decode correctly, and drops out-of-range values instead of throwing.
 */
function numericEntity(cp: number): string {
  return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ""
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  bdquo: "„",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  sbquo: "‚",
  laquo: "«",
  raquo: "»",
  euro: "€",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  eacute: "é",
  egrave: "è",
  agrave: "à",
  ccedil: "ç",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
}

/** Decodes in one pass, so `&amp;lt;` becomes the literal text `&lt;` and never `<`. */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z]+));/g, (match, dec, hex, name) => {
    if (dec !== undefined) return numericEntity(parseInt(dec, 10))
    if (hex !== undefined) return numericEntity(parseInt(hex, 16))
    if (name === "amp") return "&"
    return NAMED_ENTITIES[name] ?? match
  })
}

/**
 * Characters a reader of the posting never sees but a model reading this
 * output does: C0/C1 controls other than tab, newline and carriage return, the
 * soft hyphen, bidi marks/embeddings/overrides/isolates, zero-width characters
 * and invisible operators, the BOM, variation selectors, and Unicode tag
 * characters (U+E0000-E007F), which can spell out a whole hidden instruction.
 * Listing text is third-party data, and these arrive raw in a portal's JSON or
 * markup as easily as through a numeric entity.
 */
const INVISIBLE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu

/** Strip INVISIBLE_CHARS from every string in a result, recursively: the CLI's output boundary. */
export function stripInvisible<T>(value: T): T {
  if (typeof value === "string") return value.replace(INVISIBLE_CHARS, "") as T
  if (Array.isArray(value)) return value.map(stripInvisible) as T
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripInvisible(v)])) as T
  }
  return value
}

// Quoted attribute values may hold `>` or a close-tag string; neither ends the tag.
const ATTRS = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"])

/** Whether an opening tag's attributes keep it from rendering: `hidden`, or an inline style that hides it. */
function isHiddenTag(attrs: string): boolean {
  for (const m of attrs.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = m[1].toLowerCase()
    const value = m[2] ?? m[3] ?? m[4] ?? ""
    if (name === "hidden") return true
    if (name === "style" && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)\b/i.test(value)) {
      return true
    }
  }
  return false
}

/**
 * Drop markup a browser never renders - comments (including Word's
 * conditional ones), <script>/<style>/<template> blocks, and elements marked
 * hidden - before tags are stripped. A plain tag strip keeps their text, which
 * hands the model words the posting's reader never saw. CSS-only tricks
 * (off-screen, zero font size) need a renderer and are not caught here.
 */
export function visibleHtml(html: string): string {
  const src = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
  // One pass, collecting what is kept: slicing the string per hidden element
  // would make a page full of them quadratic.
  const open = new RegExp(`<([a-zA-Z][a-zA-Z0-9-]*)(\\s${ATTRS})?>`, "g")
  const kept: string[] = []
  let from = 0
  let m: RegExpExecArray | null
  while ((m = open.exec(src)) !== null) {
    if (!m[2] || !isHiddenTag(m[2])) continue
    const tag = m[1].toLowerCase()
    let end = open.lastIndex
    if (!VOID_TAGS.has(tag)) {
      // Skip to the matching close tag, counting nested same-name elements. An
      // unclosed hidden element runs to the end: failing closed drops visible
      // text, failing open would leak the hidden text.
      // Every tag is matched whole, so a close tag inside a quoted attribute is skipped.
      const same = new RegExp(`<(/?)([a-zA-Z][a-zA-Z0-9-]*)${ATTRS}>`, "g")
      same.lastIndex = end
      end = src.length
      let depth = 1
      let s: RegExpExecArray | null
      while ((s = same.exec(src)) !== null) {
        if (s[2].toLowerCase() !== tag) continue
        if (s[1]) depth--
        else depth++
        if (depth === 0) {
          end = same.lastIndex
          break
        }
      }
    }
    kept.push(src.slice(from, m.index))
    from = end
    open.lastIndex = end
  }
  kept.push(src.slice(from))
  return kept.join("")
}

function stripTags(html: string): string {
  return visibleHtml(html).replace(new RegExp(`<${ATTRS}>`, "g"), " ").replace(/\s+/g, " ").trim()
}

function clean(html: string): string {
  return decodeHtmlEntities(stripTags(html))
}

function collapse(value: unknown): string | null {
  if (typeof value !== "string") return null
  return stripInvisible(value).replace(/\s+/g, " ").trim() || null
}

/** Absolute http(s) URL on a stepstone.de host (relative ones resolve against it), without query or fragment (tracking parameters, robots.txt). */
function canonicalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  let url: URL
  try {
    url = new URL(raw.trim(), BASE_URL)
  } catch {
    return null
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null
  if (url.hostname !== "stepstone.de" && !url.hostname.endsWith(".stepstone.de")) return null
  url.search = ""
  url.hash = ""
  return url.href
}

function isoDay(raw: unknown): string | null {
  return typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null
}

const STATE_START = /window\.__PRELOADED_STATE__\["app-unifiedResultlist"\]\s*=\s*/

/**
 * The text of the first {...} after the state assignment. Other state blobs on
 * the page are not valid JSON (they contain `undefined`), so the object is cut
 * out with a brace scan that skips JSON strings instead of parsing the script.
 */
function extractStateObject(html: string): string {
  const start = STATE_START.exec(html)
  if (!start) throw new ParseError("StepStone returned no result data (page layout changed, consent or bot page?)")
  const from = start.index + start[0].length
  if (html[from] !== "{") throw new ParseError("StepStone result state is not an object")
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = from; i < html.length; i++) {
    const c = html[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === "\\") escaped = true
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === "{") depth++
    else if (c === "}" && --depth === 0) return html.slice(from, i + 1)
  }
  throw new ParseError("StepStone result state is truncated")
}

function toCard(raw: unknown): JobCard | null {
  if (raw === null || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = typeof r.id === "number" || typeof r.id === "string" ? String(r.id).trim() : ""
  const title = collapse(r.title)
  const url = canonicalUrl(r.url)
  if (!id || !title || !url) return null
  return {
    id,
    title,
    company: collapse(r.companyName),
    location: collapse(r.location),
    date: isoDay(r.datePosted),
    url,
    snippet: collapse(r.textSnippet),
    remote: typeof r.workFromHome === "boolean" ? r.workFromHome : null,
  }
}

/**
 * Parse the first result page. A page without the state object is an error,
 * not an empty result: a bot wall or a markup change must not look like "0 hits".
 */
export function parseSearchState(html: string): { total: number | null; items: JobCard[] } {
  let state: any
  try {
    state = JSON.parse(extractStateObject(html))
  } catch (e) {
    if (e instanceof ParseError) throw e
    throw new ParseError("StepStone result state is not valid JSON")
  }
  const rawItems = state?.searchResults?.items
  if (!Array.isArray(rawItems)) throw new ParseError("StepStone result state has no searchResults.items")
  const total = state.searchResults.resultFilterInfo?.numberOfResults
  // StepStone never renders an empty page: without a match it pads the list with
  // unrelated "semantic" fallback postings and still reports a total. Only
  // "main" items are matches. An empty list or items without any section key
  // mean the layout changed.
  if (rawItems.length === 0) throw new ParseError("StepStone result state has no items (page layout changed?)")
  if (!rawItems.some((r) => typeof r?.section === "string")) {
    throw new ParseError("StepStone result items carry no section marker (page layout changed?)")
  }
  const matches = rawItems.filter((r) => r?.section === "main")
  if (matches.length === 0 && rawItems.some((r) => typeof r?.section === "string" && r.section !== "semantic")) {
    throw new ParseError("StepStone result items have no main section (page layout changed?)")
  }
  const cards = matches.map(toCard).filter((c): c is JobCard => c !== null)
  if (matches.length > 0 && cards.length === 0) {
    throw new ParseError("StepStone main items could not be read (page layout changed?)")
  }
  const hasSemantic = rawItems.some((r) => r?.section === "semantic")
  return {
    total: matches.length === 0 || hasSemantic ? cards.length : typeof total === "number" ? total : null,
    items: cards,
  }
}

/** Keep cards posted within the last `days` calendar days (UTC), today counting as day 1; undated cards stay. */
export function filterByAge(items: JobCard[], days: number, now: Date): JobCard[] {
  const cutoff = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10)
  return items.filter((c) => c.date === null || c.date >= cutoff)
}

const POSTING_PATH = /^\/stellenangebote--.*--(\d+)-inline\.html$/

/**
 * Canonical posting URL and id from a StepStone posting URL, or null. Other
 * hosts are rejected; the query string is dropped because robots.txt
 * disallows it and it only carries tracking.
 */
export function parsePostingUrl(input: string): { url: string; id: string } | null {
  let parsed: URL
  try {
    parsed = new URL(input.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null
  if (parsed.hostname !== "www.stepstone.de" && parsed.hostname !== "stepstone.de") return null
  const m = POSTING_PATH.exec(parsed.pathname)
  return m ? { url: `${BASE_URL}${parsed.pathname}`, id: m[1] } : null
}

function findJobPosting(html: string): Record<string, any> | null {
  const scripts = html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)
  for (const m of scripts) {
    let data: unknown
    try {
      data = JSON.parse(m[1])
    } catch {
      continue
    }
    const nodes = [data].flat().flatMap((n: any) => (Array.isArray(n?.["@graph"]) ? n["@graph"] : [n]))
    const posting = nodes.find((n: any) => n && typeof n === "object" && [n["@type"]].flat().includes("JobPosting"))
    if (posting) return posting
  }
  return null
}

function descriptionText(html: string): string | null {
  // Hidden markup goes before the line split: a hidden element can span the
  // breaks, and cleaning line by line would only see half of it.
  const withBreaks = visibleHtml(html)
    .replace(/\s+/g, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, "\n")
  return (
    stripInvisible(withBreaks.split("\n").map(clean).join("\n"))
      .replace(/\n{3,}/g, "\n\n")
      .trim() || null
  )
}

/** Parse a posting page from its schema.org JobPosting JSON-LD. `url` is the canonical posting URL. */
export function parseJobDetail(html: string, url: string): JobDetail {
  const posting = findJobPosting(html)
  if (!posting) throw new ParseError("StepStone posting page has no JobPosting data (page layout changed, consent or bot page?)")
  const canonical = parsePostingUrl(url)
  const title = collapse(posting.title)
  if (!canonical || !title) throw new ParseError("StepStone JobPosting has no title")

  const place = [posting.jobLocation].flat()[0]?.address
  return {
    id: canonical.id,
    title,
    company: collapse(posting.hiringOrganization?.name),
    location: collapse(place?.streetAddress) ?? collapse(place?.addressLocality),
    date: isoDay(posting.datePosted),
    url: canonical.url,
    snippet: null,
    remote: posting.jobLocationType === "TELECOMMUTE" ? true : null,
    description: typeof posting.description === "string" ? descriptionText(posting.description) : null,
  }
}
