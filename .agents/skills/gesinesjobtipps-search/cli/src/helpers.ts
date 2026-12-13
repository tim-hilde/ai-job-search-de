// Data source: the WordPress REST API of gesinesjobtipps.de (post type
// `vacancy`). No authentication. Every search reads robots.txt first and
// stops if it is unreadable or forbids the request; a search reads at most
// MAX_PAGES list pages and requests nothing the postings link to.

export const BASE_URL = "https://gesinesjobtipps.de"
export const USER_AGENT = "Mozilla/5.0 (compatible; gesinesjobtipps-cli/1.0)"
export const AGENT_TOKEN = "gesinesjobtipps-cli"
export const API_PATH = "/wp-json/wp/v2/vacancy"
export const PER_PAGE = 100
export const MAX_PAGES = 3
export const DEFAULT_JOBAGE = 14
export class CliError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message)
  }
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

function unquote(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

type Rule = [isAllow: boolean, pattern: string]

/** user-agent -> one rule list per record naming it. Blank lines do not end a record; one leading BOM is skipped. */
function robotsGroups(text: string): Map<string, Rule[][]> {
  const out = new Map<string, Rule[][]>()
  let rules: Rule[] | null = null
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const line = raw.split("#", 1)[0].trim()
    if (!line || !line.includes(":")) continue
    const i = line.indexOf(":")
    const field = line.slice(0, i).trim().toLowerCase()
    const value = line.slice(i + 1).trim()
    if (field === "user-agent") {
      if (rules === null || rules.length > 0) rules = []
      const agent = value.toLowerCase()
      const records = out.get(agent) ?? []
      out.set(agent, records)
      if (records.length === 0 || records[records.length - 1] !== rules) records.push(rules)
    } else if ((field === "allow" || field === "disallow") && rules !== null) {
      rules.push([field === "allow", value])
    }
  }
  return out
}

/** RFC 9309 wildcard match: the match length, or -1. Greedy search, never a regex (the file is site-controlled). */
function robotsMatch(rawPattern: string, path: string): number {
  if (rawPattern === "") return -1
  const pattern = unquote(rawPattern)
  const endAnchor = pattern.endsWith("$")
  const pieces = (endAnchor ? pattern.slice(0, -1) : pattern).split("*")
  if (!path.startsWith(pieces[0])) return -1
  let pos = pieces[0].length
  let end = path.length
  if (endAnchor) {
    if (pieces.length === 1) return pos === end ? pattern.length : -1
    const tail = pieces.pop() as string
    if (!path.endsWith(tail)) return -1
    end -= tail.length
  }
  for (const piece of pieces.slice(1)) {
    if (pos > end) return -1
    const found = path.slice(0, end).indexOf(piece, pos)
    if (found < 0) return -1
    pos = found + piece.length
  }
  return pos <= end ? pattern.length : -1
}

/** (isAllow, match length) pairs -> the longest match; a tie goes to Disallow. */
function longest(matches: Iterable<[boolean, number]>): [boolean, number] {
  let bestLen = -1
  let bestAllow = true
  for (const [isAllow, n] of matches) {
    if (n > bestLen || (n === bestLen && n >= 0 && !isAllow)) {
      bestLen = n
      bestAllow = isAllow
    }
  }
  return [bestAllow, bestLen]
}

function groupAllows(groups: Map<string, Rule[][]>, agent: string, path: string): boolean {
  const records = groups.get(agent) ?? []
  return longest(records.map((rules) => longest(rules.map(([a, p]) => [a, robotsMatch(p, path)] as [boolean, number])))).at(0) as boolean
}

/**
 * Blocked if any group naming this CLI or the `*` group blocks the path. A
 * group names the CLI when one of its user-agent values contains the token, so
 * the full product string ("gesinesjobtipps-cli/1.0") counts. That is more cautious
 * than RFC 9309 (the token's group would replace `*`) and follows
 * tools/robots_check.py on purpose.
 */
export function robotsAllows(robotsTxt: string, agentToken: string, path: string): boolean {
  const groups = robotsGroups(robotsTxt)
  const token = agentToken.toLowerCase()
  const agents = [...groups.keys()].filter((agent) => agent.includes(token))
  if (!agents.includes("*")) agents.push("*")
  return agents.every((agent) => groupAllows(groups, agent, path))
}

/**
 * A 200 whose body is no robots.txt (an HTML error page) parses to zero rules,
 * which would read as "allowed". An empty body or one of only comments is a
 * valid allow-all.
 */
export function isRobotsBody(text: string): boolean {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\r|\n/)
    .map((raw) => raw.split("#", 1)[0].trim())
  if (!lines.some(Boolean)) return true
  const fields = new Set(["user-agent", "allow", "disallow", "sitemap", "crawl-delay", "host"])
  return lines.some((line) => line.includes(":") && fields.has(line.slice(0, line.indexOf(":")).trim().toLowerCase()))
}

/** U+FFFD in a User-agent/Allow/Disallow line is a byte that was no UTF-8: the rule can never match, so the file is unreadable. */
export function hasUndecodableRule(text: string): boolean {
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const line = raw.split("#", 1)[0]
    if (!line.includes("\uFFFD") || !line.includes(":")) continue
    const field = line.slice(0, line.indexOf(":")).replaceAll("\uFFFD", "").trim().toLowerCase()
    if (["user-agent", "allow", "disallow"].includes(field)) return true
  }
  return false
}

/** The path plus query string of a request URL, percent-decoded, as tools/robots_check.py tests it against the rules. */
export function requestTarget(url: string): string {
  const parsed = new URL(url)
  return unquote(parsed.pathname) + (parsed.search ? `?${unquote(parsed.search.slice(1))}` : "")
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

// One pass, so a decoded `&` is never decoded again: `&amp;lt;` becomes the text `&lt;`.
function decodeHtmlEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]*));/g, (whole, dec, hex, name) => {
    if (dec !== undefined) return numericEntity(parseInt(dec, 10))
    if (hex !== undefined) return numericEntity(parseInt(hex, 16))
    if (name === "amp") return "&"
    return NAMED_ENTITIES[name] ?? whole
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

/** Drop utm_*, fbclid and gclid parameters so the same posting dedupes whatever campaign link the employer added. */
function withoutTracking(href: string): string {
  const hash = href.indexOf("#")
  const fragment = hash === -1 ? "" : href.slice(hash)
  const rest = hash === -1 ? href : href.slice(0, hash)
  const q = rest.indexOf("?")
  if (q === -1) return href
  const kept = rest
    .slice(q + 1)
    .split("&")
    .filter((param) => param && !/^(?:utm_|(?:fbclid|gclid)(?:=|$))/i.test(param))
  return rest.slice(0, q) + (kept.length ? `?${kept.join("&")}` : "") + fragment
}


/**
 * One request that follows no redirect, retried at most once after a short
 * pause on a 5xx or a network error. A 429 is not retried: a rate limit ends
 * the run. Returns the last response, even a 5xx.
 */
async function fetchPolitely(url: string, headers: Record<string, string>): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let response: Response | undefined
    let failure: unknown
    try {
      response = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(15000) })
    } catch (e) {
      failure = e
    }
    if (response?.status === 429) {
      throw new CliError("gesinesjobtipps.de answered 429 (rate limited); not retrying, try again later", "RATE_LIMITED")
    }
    if (response && response.status < 500) return response
    if (attempt === 1) {
      if (response) return response
      throw failure
    }
    await new Promise((r) => setTimeout(r, 500 + Math.floor(Math.random() * 500)))
  }
}

/** The robots.txt text, or null when the site has none (404). Unreadable, redirected or not a robots.txt: the search stops. */
export async function readRobots(): Promise<string | null> {
  const unavailable = (why: string) =>
    new CliError(`robots.txt of gesinesjobtipps.de is not readable (${why}); not searching without it`, "ROBOTS_UNAVAILABLE")
  let response: Response
  try {
    response = await fetchPolitely(`${BASE_URL}/robots.txt`, { "User-Agent": USER_AGENT, Accept: "text/plain,*/*" })
  } catch (e) {
    if (e instanceof CliError) throw e
    throw unavailable(e instanceof Error ? e.message : String(e))
  }
  if (response.status === 404) return null
  if (response.status !== 200) throw unavailable(`HTTP ${response.status}`)
  const text = await response.text()
  if (!isRobotsBody(text)) throw unavailable("the answer is not a robots.txt")
  if (hasUndecodableRule(text)) throw unavailable("a rule is not valid UTF-8")
  return text
}

export function assertRobotsAllows(robotsTxt: string | null, target: string): void {
  if (robotsTxt !== null && !robotsAllows(robotsTxt, AGENT_TOKEN, target)) {
    throw new CliError(
      `robots.txt of gesinesjobtipps.de forbids ${target} for ${AGENT_TOKEN}; the search is not run`,
      "ROBOTS_DISALLOWED",
    )
  }
}

function countHeader(response: Response, name: string): number | null {
  const value = response.headers.get(name)
  const n = value === null ? NaN : Number(value)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** One page of the vacancy list, without following redirects, with WordPress's paging headers. */
export async function apiFetch(url: string): Promise<{ body: unknown; total: number | null; totalPages: number | null }> {
  const response = await fetchPolitely(url, { "User-Agent": USER_AGENT, Accept: "application/json" })
  if (response.status >= 300 && response.status < 400) {
    throw new CliError(
      `gesinesjobtipps.de answered ${response.status} (redirect) to the vacancy list; the redirect target is not requested`,
      "UNEXPECTED_REDIRECT",
    )
  }
  if (!response.ok) {
    throw new CliError(`gesinesjobtipps.de answered ${response.status} to the vacancy list`, "HTTP_ERROR")
  }
  let body: unknown
  try {
    body = JSON.parse(await response.text())
  } catch {
    throw new CliError(
      "the vacancy list is not JSON; gesinesjobtipps.de may have served a maintenance or block page",
      "PARSE_ERROR",
    )
  }
  return { body, total: countHeader(response, "X-WP-Total"), totalPages: countHeader(response, "X-WP-TotalPages") }
}
/** Term ids of the portal's `region` taxonomy (checked 2026-12-13 via /wp-json/wp/v2/region). */
export const REGIONS: Record<string, { id: number; name: string }> = {
  "berlin-und-umgebung": { id: 66, name: "Berlin und Umgebung" },
  "halle-leipzig": { id: 67, name: "Halle-Leipzig" },
  remote: { id: 77, name: "ortsunabhängig" },
}

const REGION_NAMES = new Map(Object.values(REGIONS).map((r) => [r.id, r.name]))

export function regionIds(slugs: string[]): number[] {
  const wanted = slugs.map((s) => s.trim().toLowerCase()).filter(Boolean)
  const unknown = wanted.filter((s) => !(s in REGIONS))
  if (wanted.length === 0 || unknown.length > 0) {
    throw new CliError(
      `unknown region "${unknown.join(", ")}"; use one or more of ${Object.keys(REGIONS).join(", ")}, comma-separated`,
      "BAD_REGION",
    )
  }
  return wanted.map((s) => REGIONS[s].id)
}

export function searchUrl(opts: { regionIds: number[]; jobage: number; query?: string; page: number; now?: Date }): string {
  const since = new Date((opts.now ?? new Date()).getTime() - opts.jobage * 86_400_000)
  const params = new URLSearchParams({
    per_page: String(PER_PAGE),
    page: String(opts.page),
    after: `${since.toISOString().slice(0, 10)}T00:00:00`,
    region: opts.regionIds.join(","),
  })
  if (opts.query) params.set("search", opts.query)
  params.set("_fields", "id,date_gmt,link,title,region")
  return `${BASE_URL}${API_PATH}?${params}`
}

const DEADLINE = /^(?:ohne Bewerbungsfrist|no deadline|\d{1,2}\.\d{1,2}\.(?:\d{2}|\d{4})?)$/

/** Gesine's titles read "Employer: Job, deadline"; employer names may hold commas, job titles may hold ": ". */
export function splitTitle(text: string): { company: string | null; title: string; deadline: string | null } {
  const colon = text.indexOf(": ")
  const company = colon === -1 ? null : text.slice(0, colon)
  let title = colon === -1 ? text : text.slice(colon + 2)
  let deadline: string | null = null
  const comma = title.lastIndexOf(", ")
  if (comma !== -1 && DEADLINE.test(title.slice(comma + 2))) {
    deadline = title.slice(comma + 2)
    title = title.slice(0, comma)
  }
  return { company, title, deadline }
}

/**
 * "T.M." carries no year: it is the first such day on or after the posting
 * date. "ohne Bewerbungsfrist" and "no deadline" mean none.
 */
export function isoDeadline(raw: string | null, posted: string | null): string | null {
  const m = raw?.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?$/)
  if (!m) return null
  const [day, month] = [Number(m[1]), Number(m[2])]
  let year: number
  if (m[3]) {
    year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
  } else if (posted) {
    year = Number(posted.slice(0, 4))
    if (`${year}-${pad(month)}-${pad(day)}` < posted) year++
  } else {
    return null
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString().slice(0, 10)
}

function pad(n: number): string {
  return String(n).padStart(2, "0")
}
export interface JobCard {
  id: string
  title: string
  company: string | null
  location: string | null
  date: string | null
  deadline: string | null
  url: string
}

function clean(html: string): string {
  return stripInvisible(decodeHtmlEntities(stripTags(html))).replace(/\s+/g, " ").trim()
}

function httpUrl(href: unknown): string | null {
  if (typeof href !== "string") return null
  try {
    const url = new URL(href)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null
  } catch {
    return null
  }
}

/** Postings without an id, a title or an http(s) link are skipped; the rest still come through. If none is left, the API has changed. */
export function parseVacancies(body: unknown): JobCard[] {
  if (!Array.isArray(body)) {
    throw new CliError("the vacancy list is not a JSON array; the API may have changed", "PARSE_ERROR")
  }
  const cards: JobCard[] = []
  for (const item of body) {
    const raw = item?.title?.rendered
    const link = httpUrl(item?.link)
    if (typeof item?.id !== "number" || typeof raw !== "string" || link === null) continue
    const { company, title, deadline } = splitTitle(clean(raw))
    const names: string[] = (Array.isArray(item.region) ? item.region : []).flatMap((id: number) => REGION_NAMES.get(id) ?? [])
    const date = typeof item.date_gmt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(item.date_gmt) ? item.date_gmt.slice(0, 10) : null
    cards.push({
      id: String(item.id),
      title,
      company,
      location: names.length ? names.join(", ") : null,
      date,
      deadline: isoDeadline(deadline, date),
      url: withoutTracking(link),
    })
  }
  if (body.length > 0 && cards.length === 0) {
    throw new CliError(`none of the ${body.length} postings has an id, a title and an http(s) link; the API may have changed`, "PARSE_ERROR")
  }
  return cards
}