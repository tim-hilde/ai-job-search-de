import { expect, test } from "bun:test";
import { join } from "node:path";
import { ParseError, decodeHtmlEntities, filterByAge, parseSearchState, type JobCard } from "../src/helpers.ts";

const html = await Bun.file(join(import.meta.dir, "fixtures/search-kulturmanagement-berlin.html")).text();
const semanticHtml = await Bun.file(join(import.meta.dir, "fixtures/search-no-match.html")).text();

test("fixture yields three cards and the portal's own total", () => {
  const { total, items } = parseSearchState(html);
  expect(items.length).toBe(3);
  expect(total).toBe(524);
});

test("first card carries the recorded values with an absolute, query-free url", () => {
  const [first] = parseSearchState(html).items;
  expect(first.id).toBe("13688027");
  expect(first.title).toBe("Manager Managementberatung Bundesverwaltung/ Förderwesen (m/w/d)");
  expect(first.company).toBe("Sopra Steria Next");
  expect(first.location).toBe("bundesweit, Berlin, Frankfurt, Hamburg, Köln, Leipzig, München");
  expect(first.date).toBe("2026-11-21");
  expect(first.url).toBe(
    "https://www.stepstone.de/stellenangebote--Manager-Managementberatung-Bundesverwaltung-Foerderwesen-m-w-d-bundesweit-Berlin-Frankfurt-Hamburg-Koeln-Leipzig-Muenchen-Sopra-Steria-Next--13688027-inline.html",
  );
  expect(first.remote).toBeNull();
  expect(first.snippet).toStartWith("Sopra Steria Next ist ein Beratungsunternehmen");
});

test("every card has an ISO date, an absolute url and a trimmed title", () => {
  for (const item of parseSearchState(html).items) {
    expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(item.url.startsWith("https://www.stepstone.de/")).toBe(true);
    expect(item.url).not.toContain("?");
    expect(item.title).toBe(item.title.trim());
  }
  expect(parseSearchState(html).items[1].title).toBe("Abteilungsleitung (w/m/d) Organisation & Prozesse");
});

test("no field contains zero-width characters", () => {
  for (const item of parseSearchState(html).items) {
    expect(JSON.stringify(item)).not.toMatch(/[\u200B-\u200D\uFEFF\u2060]/);
  }
});

function pageWith(state: unknown): string {
  return `<script>window.__PRELOADED_STATE__["app-unifiedResultlist"] = ${JSON.stringify(state)};</script>`;
}

test("relative urls resolve against stepstone.de and tracking parameters are dropped", () => {
  const page = pageWith({
    searchResults: {
      items: [{ section: "main", id: 1, title: "A", url: "/stellenangebote--A--1-inline.html?rltr=1_1&utm_source=x#top" }],
      resultFilterInfo: { numberOfResults: 1 },
    },
  });
  expect(parseSearchState(page).items[0].url).toBe("https://www.stepstone.de/stellenangebote--A--1-inline.html");
});

test("missing optional fields become null and workFromHome maps to remote", () => {
  const page = pageWith({
    searchResults: {
      items: [{ section: "main", id: 7, title: "B", url: "/stellenangebote--B--7-inline.html", workFromHome: true }],
      resultFilterInfo: {},
    },
  });
  const { total, items } = parseSearchState(page);
  expect(total).toBeNull();
  expect(items[0]).toMatchObject({ company: null, location: null, date: null, snippet: null, remote: true });
});

test("a card without id or title is skipped without breaking the others", () => {
  const page = pageWith({
    searchResults: {
      items: [{ title: "no id" }, { section: "main", id: 2, title: "ok", url: "/stellenangebote--ok--2-inline.html" }],
      resultFilterInfo: { numberOfResults: 2 },
    },
  });
  expect(parseSearchState(page).items.map((i) => i.id)).toEqual(["2"]);
});

test("main items that all lose their url field are a ParseError, not 0 hits", () => {
  const page = pageWith({
    searchResults: {
      items: [{ section: "main", id: 1, title: "A", link: "/stellenangebote--A--1-inline.html" }],
      resultFilterInfo: { numberOfResults: 524 },
    },
  });
  expect(() => parseSearchState(page)).toThrow(ParseError);
});

test("a renamed section value is a ParseError, not 0 hits", () => {
  const page = pageWith({
    searchResults: {
      items: [{ section: "primary", id: 1, title: "A", url: "/stellenangebote--A--1-inline.html" }],
      resultFilterInfo: { numberOfResults: 524 },
    },
  });
  expect(() => parseSearchState(page)).toThrow(ParseError);
});

test("main items that partly fail to parse keep the good ones", () => {
  const page = pageWith({
    searchResults: {
      items: [
        { section: "main", id: 1, title: "A", link: "/x" },
        { section: "main", id: 2, title: "B", url: "/stellenangebote--B--2-inline.html" },
      ],
      resultFilterInfo: { numberOfResults: 2 },
    },
  });
  expect(parseSearchState(page).items.map((i) => i.id)).toEqual(["2"]);
});

test("braces and quotes inside strings do not end the state object early", () => {
  const page = pageWith({
    searchResults: {
      items: [{ section: "main", id: 3, title: 'Dev } "x" {', url: "/stellenangebote--d--3-inline.html" }],
      resultFilterInfo: { numberOfResults: 1 },
    },
  });
  expect(parseSearchState(page).items[0].title).toBe('Dev } "x" {');
});

test("a sibling state blob that is not JSON is ignored", () => {
  const page =
    'window.__PRELOADED_STATE__["app-searchBar"] = {"a": undefined};\n' +
    pageWith({
      searchResults: {
        items: [{ section: "semantic", id: 9, title: "x", url: "/stellenangebote--x--9-inline.html" }],
        resultFilterInfo: { numberOfResults: 100 },
      },
    });
  expect(parseSearchState(page)).toEqual({ total: 0, items: [] });
});

test("an empty items list is a ParseError, not zero matches", () => {
  const page = pageWith({ searchResults: { items: [], resultFilterInfo: { numberOfResults: 0 } } });
  expect(() => parseSearchState(page)).toThrow(ParseError);
});

test("an item with a foreign-host url is dropped", () => {
  const item = (id: number, url: string) => ({ section: "main", id, title: "T" + id, url });
  const page = pageWith({
    searchResults: {
      items: [
        item(1, "/stellenangebote--a--1-inline.html"),
        item(2, "https://evil.example/stellenangebote--b--2-inline.html"),
        item(3, "https://www.stepstone.de.evil.io/stellenangebote--c--3-inline.html"),
        item(4, "https://www.stepstone.de/stellenangebote--d--4-inline.html"),
      ],
      resultFilterInfo: { numberOfResults: 4 },
    },
  });
  expect(parseSearchState(page).items.map((i) => i.id)).toEqual(["1", "4"]);
});

test("only main items are matches; the semantic fallback is dropped", () => {
  const item = (id: number, section: string) => ({
    section, id, title: "T" + id, url: "/stellenangebote--t--" + id + "-inline.html",
  });
  const mixed = pageWith({
    searchResults: {
      items: [item(1, "main"), item(2, "semantic"), item(3, "main")],
      resultFilterInfo: { numberOfResults: 40 },
    },
  });
  expect(parseSearchState(mixed)).toMatchObject({ total: 2, items: [{ id: "1" }, { id: "3" }] });
});

test("25 main items and no semantic filler keep numberOfResults", () => {
  const items = Array.from({ length: 25 }, (_, i) => ({
    section: "main", id: i + 1, title: "T" + i, url: "/stellenangebote--t--" + (i + 1) + "-inline.html",
  }));
  const page = pageWith({ searchResults: { items, resultFilterInfo: { numberOfResults: 524 } } });
  expect(parseSearchState(page)).toMatchObject({ total: 524 });
});

test("a page of only semantic items is zero matches with total 0", () => {
  const { total, items } = parseSearchState(semanticHtml);
  expect(items).toEqual([]);
  expect(total).toBe(0);
});

test("items without any section marker are a ParseError, not zero matches", () => {
  const page = pageWith({
    searchResults: {
      items: [{ id: 5, title: "x", url: "/stellenangebote--x--5-inline.html" }],
      resultFilterInfo: { numberOfResults: 1 },
    },
  });
  expect(() => parseSearchState(page)).toThrow(ParseError);
});

test("a response without the result state is a ParseError, not an empty result", () => {
  expect(() => parseSearchState("<html><body>Access Denied</body></html>")).toThrow(ParseError);
  expect(() => parseSearchState("")).toThrow(ParseError);
  expect(() => parseSearchState(pageWith({ searchResults: {} }))).toThrow(ParseError);
  expect(() => parseSearchState('window.__PRELOADED_STATE__["app-unifiedResultlist"] = {"searchResults": ')).toThrow(
    ParseError,
  );
});

test("zero-width characters in the source are stripped from card fields", () => {
  const page = pageWith({
    searchResults: {
      items: [{ section: "main", id: 4, title: "Kura\u200Bto\u200Cr\uFEFFin", companyName: "Mu\u2060seum", url: "/stellenangebote--k--4-inline.html" }],
      resultFilterInfo: { numberOfResults: 1 },
    },
  });
  const [item] = parseSearchState(page).items;
  expect(item.title).toBe("Kuratorin");
  expect(item.company).toBe("Museum");
});

test("filterByAge keeps recent and undated cards and drops older ones", () => {
  const card = (id: string, date: string | null): JobCard => ({
    id, title: id, company: null, location: null, date, url: "https://www.stepstone.de/" + id, snippet: null, remote: null,
  });
  const now = new Date("2026-12-01T12:00:00Z");
  const kept = filterByAge([card("recent", "2026-11-25"), card("old", "2026-11-20"), card("undated", null)], 7, now);
  expect(kept.map((c) => c.id)).toEqual(["recent", "undated"]);
});

test("filterByAge counts today as day 1", () => {
  const card = (id: string, date: string | null): JobCard => ({
    id, title: id, company: null, location: null, date, url: "https://www.stepstone.de/" + id, snippet: null, remote: null,
  });
  const now = new Date("2026-12-01T12:00:00Z");
  const cards = [card("today", "2026-12-01"), card("yesterday", "2026-11-30"), card("edge", "2026-11-25"), card("out", "2026-11-24")];
  expect(filterByAge(cards, 1, now).map((c) => c.id)).toEqual(["today"]);
  expect(filterByAge(cards, 7, now).map((c) => c.id)).toEqual(["today", "yesterday", "edge"]);
});

test("decodeHtmlEntities decodes &amp; last and covers common named entities", () => {
  expect(decodeHtmlEntities("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
  expect(decodeHtmlEntities("Museum &ndash; Archiv")).toBe("Museum – Archiv");
  expect(decodeHtmlEntities("M&uuml;nchen")).toBe("München");
  expect(decodeHtmlEntities("a&nbsp;b &mdash; &hellip; &bdquo;x&ldquo; &rdquo;&lsquo;&rsquo;&sbquo;&laquo;&raquo; &euro;")).toBe("a b — … „x“ ”‘’‚«» €");
  expect(decodeHtmlEntities("&auml;&ouml;&Auml;&Ouml;&Uuml;&szlig;&eacute;&egrave;&agrave;&ccedil;")).toBe("äöÄÖÜßéèàç");
  expect(decodeHtmlEntities("&quot;&apos;&lt;&gt;&#233;&#xE9;&#39;")).toBe("\"'<>éé'");
});
