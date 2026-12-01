# StepStone.de URL Reference

Public, unauthenticated pages used by this skill. Checked live on 2026-12-01 with
`User-Agent: Mozilla/5.0 (compatible; stepstone-cli/1.0)`; no browser headers needed.

> Personal use only — keep volume low.

## robots.txt (`User-agent: *`)

Disallowed and relevant: `/jobs/*?*` and `/*?*` (any query string), `/jobs/vollzeit/`,
`/jobs/teilzeit/`, `/jobs/home-office/`, `/search-results`, `/listing`, `*/application/`.
(`Allow: /jobs/*?q=*` exists for a bare `?q=` parameter; the CLI does not use it.)

Not disallowed: `/jobs/<term>`, `/jobs/<term>/in-<place>` and `/stellenangebote--...-inline.html`
(without query). So the CLI requests paths only.

The CLI refuses (`ROBOTS_DISALLOWED`, no request) any built path that starts with `/jobs/teilzeit`, `/jobs/vollzeit` or `/jobs/home-office` (alone or followed by `/`), contains `/application/` or ends with `/application`. In practice that means a query that is only `Teilzeit`, `Vollzeit`, `Home Office` or `application`; `Kulturmanagement Teilzeit` becomes `/jobs/kulturmanagement-teilzeit`, which is not blocked. Search `Kulturmanagement` and read the employment type in the posting instead.

Search and detail requests use `redirect: "manual"`: any 3xx is `UNEXPECTED_REDIRECT` and the `Location` is never requested. A 429 is `RATE_LIMITED` at once, without a retry; a 5xx or a network error is retried once after a short pause, then fails.

Locations with umlauts work in both spellings: /in-k%C3%B6ln and /in-koeln both resolve to where=Köln (checked live 2026-12-01).

## Search

```
GET https://www.stepstone.de/jobs/<term-slug>
GET https://www.stepstone.de/jobs/<term-slug>/in-<place-slug>
```

Slug rule (`slugify`): NFC, lowercase, every run of non-letter/non-digit characters becomes one `-`, leading and trailing `-` removed. Umlauts and ß are kept and percent-encoded in the path.

| Input | Path | Checked live |
|-------|------|--------------|
| `wissenschaftlicher Mitarbeiter` + `Berlin` | `/jobs/wissenschaftlicher-mitarbeiter/in-berlin` | 200, 25 hits |
| `Museumspädagogik` | `/jobs/museumsp%C3%A4dagogik` | 200, 25 hits, total 4167 |
| `Museumspaedagogik` | `/jobs/museumspaedagogik` | 200, 25 hits, total 2415 (a different search; transliterating would change results) |
| `Referent:in` | `/jobs/referent-in` | not requested (budget); follows the rule |

No redirects were observed. There is no way to page without a query string, so only page 1 (25 hits) is reachable.

### Response

The HTML (~1.2 MB) holds one inline script:

```
window.__PRELOADED_STATE__["app-unifiedResultlist"] = {...};
```

Other `__PRELOADED_STATE__` blobs on the page are not valid JSON (`undefined` literals), so only this object is cut out (brace scan that respects JSON strings) and parsed.

| Path in the object | Meaning |
|--------------------|---------|
| `searchResults.items[]` | the 25 hits of page 1 |
| `searchResults.resultFilterInfo.numberOfResults` | total hits (`meta.total`); replaced by the number of `main` cards when the page has any `semantic` item (all real matches fit on the page), so 0 when no item is `main` |

Item fields used:

| Item key | Result field | Notes |
|----------|--------------|-------|
| `id` (number) | `id` | string |
| `title` | `title` | whitespace collapsed |
| `companyName` | `company` | |
| `location` | `location` | may list several cities |
| `datePosted` | `date` | first 10 chars, `YYYY-MM-DD` (UTC) |
| `url` | `url` | made absolute, query (`?rltr=...`) and fragment dropped |
| `textSnippet` | `snippet` | |
| `workFromHome` | `remote` | boolean, otherwise `null` (always `null` in the pages seen) |

Each item has `section`: `main` for real matches, `semantic` for unrelated fallback postings. A nonsense term (`/jobs/xqzvbnmwqq/in-berlin`, checked live by the controller) returns 200 with 25 `semantic` items and `numberOfResults: 100`; the CLI keeps only `main` items, so that search is `count: 0`. An empty `items` list, or items without any `section` key, are a `PARSE_ERROR` (layout changed). Items whose `url` is not on a stepstone.de host are skipped; `main` items that yield no card, or items with a section other than `main`/`semantic` and no `main`, are a `PARSE_ERROR` (never 0 hits).

`salary` and the other keys are not used. A page without this object (bot wall, consent page, markup change) is a `PARSE_ERROR`.

## Detail

```
GET https://www.stepstone.de/stellenangebote--<title-slug>--<id>-inline.html
```

Allowed by robots.txt as long as no query string is appended; the CLI strips `?rltr=...`. Checked live: 200, ~650 KB.

The page carries one `<script type="application/ld+json">` with a schema.org `JobPosting`:

| JSON-LD key | Result field |
|-------------|--------------|
| `title` | `title` |
| `hiringOrganization.name` | `company` |
| `jobLocation.address.streetAddress` (else `addressLocality`) | `location` |
| `datePosted` | `date` |
| `description` (HTML) | `description` (text, paragraph breaks kept) |

`id` comes from the URL (`--<id>-inline.html`). Also present, not used: `validThrough`, `employmentType`, `industry`, `directApply`.

## Query syntax

The term is only a path slug. Phrase quotes, `OR` and other operators do not exist; characters outside letters and digits are turned into hyphens.
