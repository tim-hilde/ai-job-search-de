# Gesines Jobtipps URL Reference

> Personal use only. Verified live on 2026-12-13 with the honest User-Agent `Mozilla/5.0 (compatible; gesinesjobtipps-cli/1.0)`.

## robots.txt

```
GET https://gesinesjobtipps.de/robots.txt
```

`User-agent: *` with `Disallow: /wp-admin/` and `Allow: /wp-admin/admin-ajax.php`, plus a sitemap line. The API is allowed. Handling: 404 → allowed; 200 with robots content → rules decide (token group *and* `*` group, longest match, tie → Disallow), tested against every list request's path and query string; anything else (redirect, 5xx, network error, HTML with 200) → `ROBOTS_UNAVAILABLE` (a 5xx or network error is retried once first; a 429 is `RATE_LIMITED`, not retried). Saved copy: `cli/tests/fixtures/robots.txt`.

## Vacancy list

```
GET https://gesinesjobtipps.de/wp-json/wp/v2/vacancy?per_page=100&page=<n>&after=<YYYY-MM-DD>T00:00:00&region=<ids>[&search=<text>]&_fields=id,date_gmt,link,title,region
```

| Param | Meaning | Notes |
|-------|---------|-------|
| `per_page` | Page size | WordPress maximum 100. |
| `page` | 1-based page | A page beyond the last answers 400 `rest_post_invalid_page_number`; the CLI reads `X-WP-TotalPages` and requests at most 3 pages. |
| `after` | Published after | ISO date-time; the CLI sends `now − jobage days`, 00:00. 2026-11-29 returned 109 postings on 2026-12-13. |
| `region` | Region term ids, comma-separated | OR: `region=77,67` returned 25, `67` alone 25, `77` alone 8. |
| `search` | WordPress search | Matches title text only, because `content` is empty: `kultur` matched 2 of 109 postings, both through the employer name. |
| `_fields` | Fields returned | Keeps the answer small. |

Headers: `X-WP-Total` (count for the whole query), `X-WP-TotalPages`.

The list holds only published postings (183 on 2026-12-13, the oldest from 2026-10-22).

## Regions

From `GET /wp-json/wp/v2/region`:

| Slug | Id | Name | Postings on 2026-12-13 |
|------|----|------|------------------------|
| `berlin-und-umgebung` | 66 | Berlin und Umgebung | 170 |
| `halle-leipzig` | 67 | Halle-Leipzig | 25 |
| `remote` | 77 | ortsunabhängig | 8 |

12 postings carry more than one region.

## Posting fields

| Field | Use |
|-------|-----|
| `id` | WordPress id → `id` (string) |
| `date_gmt` | `YYYY-MM-DDTHH:MM:SS` → `date` (`YYYY-MM-DD`) |
| `link` | The employer's page or a PDF under `/wp-content/uploads/job-pdfs/` (6 of 183); 3 of 183 carry `utm_source` → `url` without `utm_*` |
| `title.rendered` | "Employer: Job, deadline", HTML entities raw (`&amp;`, `&#038;`, `&#8211;`, `&#8222;`, `&#8220;`, `&#8217;`) → `company`, `title`, `deadline` (ISO; a `T.M.` deadline gets the year of the first such day on or after `date_gmt`) |
| `region` | Term ids → `location` (names, comma-joined) |

Title format, measured on all 183 titles:
- Every title contains `": "`; 10 contain it more than once, and the first always ends the employer. Gender colons (`Projektmanager:in`) have no space after them.
- Employer names can contain commas ("Ministerium für Arbeit, Soziales, …: Referent/in …"), so the deadline is the last `", "` segment, after the employer is split off.
- Last segment: 117 × `T.M.` (e.g. `20.12.`, `10.1.`), 57 × `ohne Bewerbungsfrist`, 6 × `no deadline`, 3 × WILDCARD titles ending in `…, 10.1.)` (deadline stays in the title).

## Detail

None. Postings have no page of their own on the site: `link` points to the employer. `detail` returns `DETAIL_UNSUPPORTED`.