# Gesines Jobtipps fixtures

Captured on 2026-12-13 with the CLI's own User-Agent (`Mozilla/5.0 (compatible; gesinesjobtipps-cli/1.0)`).

- `vacancy.json` is the answer to
  `GET https://gesinesjobtipps.de/wp-json/wp/v2/vacancy?include=236041,236016,236010,235932,235731,236015,235482,235989,235727&per_page=100&_fields=id,date_gmt,link,title,region`,
  pretty-printed, otherwise unchanged (HTML entities in `title.rendered` stay raw). One posting per title form:
  - 236041: plain, `ohne Bewerbungsfrist`
  - 236016: `T.M.` deadline, literal „“ quotes
  - 236010: `no deadline`, three regions
  - 235932: `: ` twice, `&amp;`
  - 235731: WILDCARD title (`…, 10.1.)`), no parsable deadline
  - 236015: commas in the employer name, `&#8222;`/`&#8220;`
  - 235482: link with `utm_source`, three regions
  - 235989: PDF hosted on gesinesjobtipps.de
  - 235727: Halle-Leipzig only
- `vacancy-edge.json` is hand-built in the same shape: a title without `: `, a `mailto:` link, an empty link, a title with an HTML tag and U+200B (as a JSON escape), and unknown region ids.
- `robots.txt` is the complete file served by `https://gesinesjobtipps.de/robots.txt`, unmodified.

The tests serve these files over loopback and make no request to gesinesjobtipps.de.