import { describe, expect, test } from "bun:test";
import { BUNDESLAND_IDS, searchUrl } from "../src/helpers";

describe("searchUrl", () => {
  test("encodes umlauts and maps location and jobage", () => {
    const url = new URL(searchUrl({ query: "Museumspädagogik", location: "berlin", jobage: 7 }));
    expect(url.origin + url.pathname).toBe("https://www.kultweet.de/jobs.php");
    expect(url.search).toContain("suchbegriffe=Museumsp%C3%A4dagogik");
    expect(url.search).toContain("bl_id=3");
    expect(url.search).toContain("zeitraum=woche");
    expect(url.searchParams.get("suchbegriffe")).toBe("Museumspädagogik");
  });

  test("a query needs apply_search or the portal ignores it", () => {
    const url = new URL(searchUrl({ query: "museum" }));
    expect(url.searchParams.has("apply_search")).toBe(true);
  });

  test("encodes the gender colon", () => {
    const url = new URL(searchUrl({ query: "Referent:in" }));
    expect(url.search).toContain("suchbegriffe=Referent%3Ain");
    expect(url.searchParams.get("suchbegriffe")).toBe("Referent:in");
  });

  test("encodes multi-word queries", () => {
    const url = new URL(searchUrl({ query: "wissenschaftliche Mitarbeiterin" }));
    expect(url.searchParams.get("suchbegriffe")).toBe("wissenschaftliche Mitarbeiterin");
    expect(url.search).not.toContain(" ");
  });

  test("jobage buckets: up to 2 days, up to 7 days, otherwise no filter", () => {
    const zeitraum = (jobage?: number) => new URL(searchUrl({ jobage })).searchParams.get("zeitraum");
    expect(zeitraum(1)).toBe("2tage");
    expect(zeitraum(2)).toBe("2tage");
    expect(zeitraum(3)).toBe("woche");
    expect(zeitraum(7)).toBe("woche");
    expect(zeitraum(8)).toBeNull();
    expect(zeitraum(30)).toBeNull();
    expect(zeitraum(undefined)).toBeNull();
  });

  test("no query and no location leave only the path", () => {
    expect(searchUrl({})).toBe("https://www.kultweet.de/jobs.php");
  });

  test("location is case-insensitive and remote is a location", () => {
    expect(new URL(searchUrl({ location: "NORDRHEIN-WESTFALEN" })).searchParams.get("bl_id")).toBe("10");
    expect(new URL(searchUrl({ location: "Remote" })).searchParams.get("bl_id")).toBe("17");
  });

  test("umlaut-free spellings, any case, and decomposed umlauts map to the right id", () => {
    const bl = (location: string) => new URL(searchUrl({ location })).searchParams.get("bl_id");
    expect(bl("Thueringen")).toBe("16");
    expect(bl("Baden-Wuerttemberg")).toBe("1");
    expect(bl("Thu\u0308ringen")).toBe("16");
    expect(bl("BADEN-WÜRTTEMBERG")).toBe("1");
  });

  test("an unknown location throws LOCATION_NOT_FOUND listing the valid names", () => {
    expect(() => searchUrl({ location: "Atlantis" })).toThrow(/Baden-Württemberg.*Thüringen.*remote.*Ausland/s);
  });
});

test("BUNDESLAND_IDS has the 16 Länder plus remote and Ausland", () => {
  expect(Object.keys(BUNDESLAND_IDS)).toHaveLength(18);
  expect(BUNDESLAND_IDS["Thüringen"]).toBe(16);
  expect(BUNDESLAND_IDS["remote"]).toBe(17);
  expect(BUNDESLAND_IDS["Ausland"]).toBe(18);
});
