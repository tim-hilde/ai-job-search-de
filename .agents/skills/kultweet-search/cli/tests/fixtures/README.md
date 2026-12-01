# kultweet fixtures

Captured on 2026-12-01 with `curl` and the CLI's own User-Agent (`Mozilla/5.0 (compatible; kultweet-cli/1.0)`).

- `robots.txt` is the complete file served by `https://www.kultweet.de/robots.txt`, unmodified.
- `jobs.html` is `GET /jobs.php?suchbegriffe=museum` (that request carried no `apply_search`, so the page is the unfiltered first page), trimmed by hand:
  - kept: the `<h2>1001 aktuelle Stellenangebote</h2>` line, three job cards, one card from the "Beliebteste Jobs" sidebar and the hidden `/bot-trap-…` link;
  - the cards are verbatim up to and including their closing `</a>`; the comment/share toolbar after it is dropped;
  - cards: a Premium card whose href is a kultweet PDF with `?utm_source=kultweet`, a card with a "Neu" label, and a card whose href carries `utm_*` and `fbclid` parameters;
  - the zero-width watermark characters (U+200B, U+200C) in the titles are kept on purpose; the parser must strip them;
  - the sidebar card is not a search result and must not be parsed.

- `jobs-zero.html` is hand-built, not a capture: it reproduces the structure of the zero-result page (`GET /jobs.php?suchbegriffe=xqzvbnmwqq&apply_search=`, 200, checked live by the controller on 2026-12-01): `<h2>0 aktuelle Stellenangebote [" xqzvbnmwqq "]</h2>`, an empty result list and the "Beliebteste Jobs" sidebar cards (two of them here, copied from `jobs.html`), which are not results.

The tests serve these files over loopback and make no request to kultweet.de.
