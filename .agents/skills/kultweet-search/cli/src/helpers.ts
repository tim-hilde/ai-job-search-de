// Data source: kultweet.de/jobs.php, a job board for humanities, culture and
// social-science graduates. No authentication. The operator disallows job
// agents by name in robots.txt, so every search reads robots.txt first and
// stops if it is unreadable or forbids the path. Only the first result page is
// read; nothing the page links to is ever requested.

import { closeSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

export const BASE_URL = "https://www.kultweet.de"
export const USER_AGENT = "Mozilla/5.0 (compatible; kultweet-cli/1.0)"
export const AGENT_TOKEN = "kultweet-cli"
const SEARCH_PATH = "/jobs.php"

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

/** Bundesland ids of the portal's own filter links (`/jobs.php?bl_id=3&Bundesland=Berlin`). */
export const BUNDESLAND_IDS: Record<string, number> = {
  "Baden-Württemberg": 1,
  Bayern: 2,
  Berlin: 3,
  Brandenburg: 4,
  Bremen: 5,
  Hamburg: 6,
  Hessen: 7,
  "Mecklenburg-Vorpommern": 8,
  Niedersachsen: 9,
  "Nordrhein-Westfalen": 10,
  "Rheinland-Pfalz": 11,
  Saarland: 12,
  Sachsen: 13,
  "Sachsen-Anhalt": 14,
  "Schleswig-Holstein": 15,
  Thüringen: 16,
  remote: 17,
  Ausland: 18,
}

function transliterate(s: string): string {
  return s
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
}

function bundeslandId(location: string): number {
  const wanted = transliterate(location)
  for (const [name, id] of Object.entries(BUNDESLAND_IDS)) {
    if (transliterate(name) === wanted) return id
  }
  throw new CliError(
    `Unknown --location "${location}". kultweet filters by Bundesland only; for a city pass its Bundesland. Valid values: ${Object.keys(BUNDESLAND_IDS).join(", ")}`,
    "LOCATION_NOT_FOUND",
  )
}

/**
 * GET /jobs.php. `suchbegriffe` is only applied together with `apply_search`
 * (the form's submit button); without it the portal returns the unfiltered
 * page. `bl_id` and `zeitraum` combine with it (verified 2026-12-01).
 */
export function searchUrl(opts: { query?: string; location?: string; jobage?: number }): string {
  const params = new URLSearchParams()
  if (opts.query) {
    params.set("suchbegriffe", opts.query)
    params.set("apply_search", "")
  }
  if (opts.location) params.set("bl_id", String(bundeslandId(opts.location)))
  if (opts.jobage !== undefined && opts.jobage > 0) {
    if (opts.jobage <= 2) params.set("zeitraum", "2tage")
    else if (opts.jobage <= 7) params.set("zeitraum", "woche")
  }
  const qs = params.toString()
  return `${BASE_URL}${SEARCH_PATH}${qs ? `?${qs}` : ""}`
}

// --- robots.txt (RFC 9309), ported from tools/robots_check.py -------------------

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
 * the full product string ("kultweet-cli/1.0") counts. That is more cautious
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
 * One request, retried at most once after a short pause on a 5xx or a network
 * error. A 429 is not retried: the operator is hostile to job bots, so a
 * rate limit ends the run. Returns the last response, even a 5xx.
 */
async function fetchPolitely(
  url: string,
  headers: Record<string, string>,
  redirect: RequestRedirect = "follow",
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let response: Response | undefined
    let failure: unknown
    try {
      response = await fetch(url, { headers, redirect, signal: AbortSignal.timeout(15000) })
    } catch (e) {
      failure = e
    }
    if (response?.status === 429) {
      throw new CliError("kultweet.de answered 429 (rate limited); not retrying, try again later", "RATE_LIMITED")
    }
    if (response && response.status < 500) return response
    if (attempt === 1) {
      if (response) return response
      throw failure
    }
    await new Promise((r) => setTimeout(r, 500 + Math.floor(Math.random() * 500)))
  }
}

// --- serialization across processes ------------------------------------------

const LOCK_STALE_MS = 180_000
const LOCK_WAIT_MS = 300_000
const LOCK_POLL_MS = 250

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** True when the pid in the lock file belongs to no process. An unreadable pid or EPERM proves nothing. */
function holderIsDead(lockPath: string): boolean {
  const pid = Number.parseInt(readFileSync(lockPath, "utf8"), 10)
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ESRCH"
  }
}

/**
 * Run `fn` as the only kultweet search on this machine. The operator blocks
 * job bots and /scrape starts portal CLIs in parallel, so searches queue on a
 * lock file and keep MIN_GAP_MS between the end of one and the start of the next.
 */
export async function withSearchLock<T>(fn: () => Promise<T>): Promise<T> {
  const dir = process.env.KULTWEET_CLI_STATE_DIR ?? tmpdir()
  const lockPath = join(dir, "kultweet-cli.lock")
  const lastPath = join(dir, "kultweet-cli.last")
  const minGap = Number(process.env.KULTWEET_CLI_MIN_GAP_MS ?? 3000)
  const deadline = Date.now() + LOCK_WAIT_MS
  for (;;) {
    try {
      const fd = openSync(lockPath, "wx")
      try {
        writeFileSync(fd, String(process.pid))
      } finally {
        closeSync(fd)
      }
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e
    }
    try {
      if (holderIsDead(lockPath) || Date.now() - statSync(lockPath).mtimeMs > LOCK_STALE_MS) {
        unlinkSync(lockPath)
        continue
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") continue
      throw e
    }
    if (Date.now() >= deadline) {
      throw new CliError(`another kultweet search holds the lock; gave up waiting after ${LOCK_WAIT_MS / 1000} s`, "BUSY")
    }
    await sleep(LOCK_POLL_MS)
  }
  try {
    let last = 0
    try {
      last = Number(readFileSync(lastPath, "utf8").trim())
    } catch {}
    if (!Number.isFinite(last)) last = 0
    const wait = minGap - (Date.now() - last)
    if (wait > 0) await sleep(wait)
    return await fn()
  } finally {
    try {
      writeFileSync(lastPath, String(Date.now()))
    } catch {}
    try {
      unlinkSync(lockPath)
    } catch {}
  }
}

/** Read /robots.txt once and stop the search unless it permits the request target (path and query). */
export async function checkRobots(target: string = SEARCH_PATH): Promise<void> {
  const unavailable = (why: string) =>
    new CliError(`robots.txt of kultweet.de is not readable (${why}); not searching without it`, "ROBOTS_UNAVAILABLE")
  let response: Response
  try {
    response = await fetchPolitely(`${BASE_URL}/robots.txt`, { "User-Agent": USER_AGENT, Accept: "text/plain,*/*" })
  } catch (e) {
    if (e instanceof CliError) throw e
    throw unavailable(e instanceof Error ? e.message : String(e))
  }
  if (response.status === 404) return
  if (response.status !== 200) throw unavailable(`HTTP ${response.status}`)
  const text = await response.text()
  if (!isRobotsBody(text)) throw unavailable("the answer is not a robots.txt")
  if (hasUndecodableRule(text)) throw unavailable("a rule is not valid UTF-8")
  if (!robotsAllows(text, AGENT_TOKEN, target)) {
    throw new CliError(
      `robots.txt of kultweet.de forbids ${target} for ${AGENT_TOKEN}; the search is not run`,
      "ROBOTS_DISALLOWED",
    )
  }
}

/** Fetch HTML without following redirects (UNEXPECTED_REDIRECT); a 5xx or network error is retried once, a 429 is not (RATE_LIMITED). Returns "" on a 404. */
export async function htmlFetch(url: string): Promise<string> {
  const response = await fetchPolitely(
    url,
    {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "de-DE,de;q=0.9",
    },
    "manual",
  )
  if (response.status >= 300 && response.status < 400) {
    throw new CliError(
      `kultweet.de answered ${response.status} (redirect) to the search; the redirect target is not requested`,
      "UNEXPECTED_REDIRECT",
    )
  }
  if (response.status === 404) return ""
  if (!response.ok) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
  return response.text()
}

export interface JobCard {
  id: string
  title: string
  company: string | null
  location: string | null
  date: null
  deadline: string | null
  url: string
  summary: string | null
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

function clean(html: string): string {
  return stripInvisible(decodeHtmlEntities(stripTags(html)))
}

/** Drop utm_*, fbclid and gclid parameters so the same posting dedupes whatever campaign link kultweet added. */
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

/** Resolve like a browser against BASE_URL; only http(s) results, otherwise null. */
function resolveHttpUrl(href: string): string | null {
  try {
    const url = new URL(href, BASE_URL)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null
  } catch {
    return null
  }
}

function isBotTrap(url: string): boolean {
  const { hostname, pathname } = new URL(url)
  return /(?:^|\.)kultweet\.de$/i.test(hostname) && pathname.startsWith("/bot-trap-")
}

function fieldHtml(card: string, className: string): string | null {
  return card.match(new RegExp(`<div class="${className}"[^>]*>([\\s\\S]*?)</div>`, "i"))?.[1] ?? null
}

function isoDate(germanDate: string): string | null {
  const m = germanDate.match(/(\d{2})\.(\d{2})\.(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

/**
 * Parse the result cards: each `<li class="box …">` (Premium, "row_n") on its
 * own, so one malformed card cannot break the rest. The sidebar's
 * "Beliebteste Jobs" are `<li class="box">` without a modifier and are not results.
 */
export function parseJobCards(html: string): JobCard[] {
  const results: JobCard[] = []
  for (const chunk of html.split(/<li class="box /).slice(1)) {
    const card = stripInvisible(chunk.split("</li>", 1)[0])
    const id = card.match(/id="job-link-(\d+)"/)?.[1]
    const jobLink = card.match(new RegExp(`<a\\s${ATTRS}\\sid="job-link-\\d+"${ATTRS}>|<a\\sid="job-link-\\d+"${ATTRS}>`, "i"))?.[0]
    const href = jobLink?.match(/\shref="([^"]+)"/i)?.[1]
    const titleHtml = fieldHtml(card, "jobtitle")
    if (!id || !href || titleHtml === null) continue
    const title = clean(titleHtml)
    if (!title) continue

    const firma = fieldHtml(card, "firma")
    const company =
      firma === null
        ? null
        : clean(firma.replace(/<span\b[^>]*>[\s\S]*?<\/span>/gi, " ")).replace(/^Arbeitgeber:\s*/i, "") || null

    const under = fieldHtml(card, "undertitle")
    const ortHtml = fieldHtml(card, "ort")
    const ort = ortHtml === null ? "" : clean(ortHtml)
    const [place, frist] = ort.replace(/^Ort:\s*/i, "").split(/\s*\|\s*Frist:\s*/i)

    const url = resolveHttpUrl(withoutTracking(decodeHtmlEntities(href)))
    if (url === null || isBotTrap(url)) continue
    results.push({
      id,
      title,
      company,
      location: place?.trim() || null,
      date: null,
      deadline: frist ? isoDate(frist) : null,
      url,
      summary: under === null ? null : clean(under) || null,
    })
  }
  return results
}

/** The result count in `<h2>N aktuelle Stellenangebote …</h2>`. */
export function parseTotal(html: string): number | null {
  const m = html.match(/<h2>\s*(\d[\d.]*)\s+aktuelle Stellenangebote/i)
  return m ? parseInt(m[1].replace(/\./g, ""), 10) : null
}
