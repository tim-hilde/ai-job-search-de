import { describe, expect, test } from "bun:test";
import { CliError, regionIds, searchUrl } from "../src/helpers";

const NOW = new Date("2026-12-13T10:00:00Z");

describe("searchUrl", () => {
  test("region, age window and fields", () => {
    const url = new URL(searchUrl({ regionIds: [66, 77], jobage: 14, page: 1, now: NOW }));
    expect(url.origin + url.pathname).toBe("https://gesinesjobtipps.de/wp-json/wp/v2/vacancy");
    expect(url.searchParams.get("per_page")).toBe("100");
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("after")).toBe("2026-11-29T00:00:00");
    expect(url.searchParams.get("region")).toBe("66,77");
    expect(url.searchParams.get("_fields")).toBe("id,date_gmt,link,title,region");
    expect(url.searchParams.has("search")).toBe(false);
  });

  test("a query becomes the WordPress search parameter", () => {
    const url = new URL(searchUrl({ regionIds: [66], jobage: 14, page: 2, query: "Öffentlichkeitsarbeit", now: NOW }));
    expect(url.searchParams.get("search")).toBe("Öffentlichkeitsarbeit");
    expect(url.searchParams.get("page")).toBe("2");
  });
});

describe("regionIds", () => {
  const code = (slugs: string[]) => {
    try {
      regionIds(slugs);
    } catch (e) {
      return e instanceof CliError ? e.code : String(e);
    }
    return null;
  };

  test("slugs map to the portal's ids in the given order", () => {
    expect(regionIds(["remote", "halle-leipzig"])).toEqual([77, 67]);
  });

  test("case, spaces and empty segments are tolerated", () => {
    expect(regionIds([" Remote ", "", "HALLE-LEIPZIG"])).toEqual([77, 67]);
  });

  test("an unknown or empty region is BAD_REGION", () => {
    expect(code(["berlin"])).toBe("BAD_REGION");
    expect(code([""])).toBe("BAD_REGION");
  });
});