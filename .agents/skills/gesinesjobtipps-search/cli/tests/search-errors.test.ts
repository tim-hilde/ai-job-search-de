import { describe, expect, test } from "bun:test";
import { parseJSON, runSearchFixture, stderrJSON } from "./helpers";

const API = "/wp-json/wp/v2/vacancy";
const page = (total: string, totalPages: string) => ({ headers: { "X-WP-Total": total, "X-WP-TotalPages": totalPages } });

describe("robots.txt gate", () => {
  test("503 → ROBOTS_UNAVAILABLE after one retry, the list is never requested", async () => {
    const { result, requests } = await runSearchFixture(["search"], { robots: { status: 503, body: "down" } });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_UNAVAILABLE");
    expect(requests).toEqual(["/robots.txt", "/robots.txt"]);
  });

  test("a redirect is not followed → ROBOTS_UNAVAILABLE", async () => {
    const { result, requests } = await runSearchFixture(["search"], { robots: { status: 301, body: "", location: "/moved" } });
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_UNAVAILABLE");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("an HTML page served as robots.txt → ROBOTS_UNAVAILABLE", async () => {
    const { result, requests } = await runSearchFixture(["search"], {
      robots: { body: "<!DOCTYPE html><html><body>Wartung</body></html>", contentType: "text/html" },
    });
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_UNAVAILABLE");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("a disallow for gesinesjobtipps-cli → ROBOTS_DISALLOWED, the list is never requested", async () => {
    const { result, requests } = await runSearchFixture(["search"], {
      robots: { body: "User-agent: gesinesjobtipps-cli\nDisallow: /wp-json/\n" },
    });
    expect(result.exitCode).toBe(1);
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_DISALLOWED");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("no robots.txt (404) allows the search", async () => {
    const { result, requests } = await runSearchFixture(["search"], { robots: { status: 404, body: "" } });
    expect(result.exitCode).toBe(0);
    expect(requests).toEqual(["/robots.txt", API]);
  });
});

describe("list request", () => {
  test("429 → RATE_LIMITED without a retry", async () => {
    const { result, requests } = await runSearchFixture(["search"], { pages: [{ status: 429, body: "slow down" }] });
    expect(stderrJSON(result.stderr).code).toBe("RATE_LIMITED");
    expect(requests.filter((p) => p === API)).toHaveLength(1);
  });

  test("a redirect is not followed → UNEXPECTED_REDIRECT", async () => {
    const { result, requests } = await runSearchFixture(["search"], { pages: [{ status: 302, body: "", location: "/moved" }] });
    expect(stderrJSON(result.stderr).code).toBe("UNEXPECTED_REDIRECT");
    expect(requests).not.toContain("/moved");
  });

  test("an HTML page with 200 → PARSE_ERROR, not an empty result", async () => {
    const { result } = await runSearchFixture(["search"], {
      pages: [{ body: "<!DOCTYPE html><html><body>Wartungsmodus</body></html>", contentType: "text/html" }],
    });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(stderrJSON(result.stderr).code).toBe("PARSE_ERROR");
  });

  test("404 → HTTP_ERROR", async () => {
    const { result } = await runSearchFixture(["search"], { pages: [{ status: 404, body: '{"code":"rest_no_route"}' }] });
    expect(stderrJSON(result.stderr).code).toBe("HTTP_ERROR");
  });
});

describe("pages", () => {
  test("at most three pages, meta.total is the full count", async () => {
    const { result, urls } = await runSearchFixture(["search", "--jobage", "365"], {
      pages: Array.from({ length: 5 }, () => page("450", "5")),
    });
    const out = parseJSON<{ meta: { total: number } }>(result);
    expect(urls.filter((u) => u.pathname === API).map((u) => u.searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(out.meta.total).toBe(450);
  });

  test("two pages: results of both", async () => {
    const { result, urls } = await runSearchFixture(["search"], { pages: [page("18", "2"), page("18", "2")] });
    expect(urls.filter((u) => u.pathname === API)).toHaveLength(2);
    expect(parseJSON<{ results: unknown[] }>(result).results).toHaveLength(18);
  });

  test("an empty list is a valid result", async () => {
    const { result } = await runSearchFixture(["search"], { pages: [{ body: "[]", ...page("0", "0") }] });
    expect(parseJSON<{ meta: { count: number } }>(result).meta.count).toBe(0);
  });

  test("without paging headers: one page, total null", async () => {
    const { result, urls } = await runSearchFixture(["search"], { pages: [{}] });
    expect(urls.filter((u) => u.pathname === API)).toHaveLength(1);
    expect(parseJSON<{ meta: { total: number | null } }>(result).meta.total).toBeNull();
  });
});

describe("arguments", () => {
  test("an unknown region → BAD_REGION before any request", async () => {
    const { result, requests } = await runSearchFixture(["search", "--region", "berlin"]);
    expect(stderrJSON(result.stderr).code).toBe("BAD_REGION");
    expect(requests).toEqual([]);
  });

  test("a region with spaces and capitals is accepted", async () => {
    const { urls } = await runSearchFixture(["search", "--region", " Remote "]);
    expect(urls[1].searchParams.get("region")).toBe("77");
  });

  test("--page 2 → PAGE_UNSUPPORTED before any request", async () => {
    const { result, requests } = await runSearchFixture(["search", "--page", "2"]);
    expect(stderrJSON(result.stderr).code).toBe("PAGE_UNSUPPORTED");
    expect(requests).toEqual([]);
  });

  test("an unknown flag → UNKNOWN_FLAG", async () => {
    const { result } = await runSearchFixture(["search", "--location", "x"]);
    expect(stderrJSON(result.stderr).code).toBe("UNKNOWN_FLAG");
  });

  test("--jobage 0 → BAD_ARG", async () => {
    const { result } = await runSearchFixture(["search", "--jobage", "0"]);
    expect(stderrJSON(result.stderr).code).toBe("BAD_ARG");
  });
});