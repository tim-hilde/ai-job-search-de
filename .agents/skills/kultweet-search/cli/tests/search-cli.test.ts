import { describe, expect, test } from "bun:test";
import { parseJSON, runSearchFixture } from "./helpers";

interface Result {
  id: string; title: string; company: string | null; location: string | null; date: null;
  deadline: string | null; url: string; summary: string | null;
}
interface Output { meta: { count: number; page: number; total: number | null }; results: Result[] }

describe("search against the saved page", () => {
  test("requests exactly /robots.txt and then /jobs.php", async () => {
    const { requests } = await runSearchFixture(["search", "-q", "museum"]);
    expect(requests).toEqual(["/robots.txt", "/jobs.php"]);
  });

  test("sends the verified GET parameters", async () => {
    const { urls } = await runSearchFixture(["search", "-q", "Referent:in", "-l", "Berlin", "--jobage", "7"]);
    const jobs = urls[1];
    expect(jobs.searchParams.get("suchbegriffe")).toBe("Referent:in");
    expect(jobs.searchParams.get("bl_id")).toBe("3");
    expect(jobs.searchParams.get("zeitraum")).toBe("woche");
    expect(jobs.searchParams.has("apply_search")).toBe(true);
  });

  test("prints JSON with the contract fields", async () => {
    const { result } = await runSearchFixture(["search", "-q", "museum"]);
    const out = parseJSON<Output>(result);
    expect(out.meta).toEqual({ count: 3, page: 1, total: 1001 });
    expect(out.results).toHaveLength(3);
    for (const r of out.results) {
      for (const key of ["id", "title", "company", "location", "date", "url", "deadline", "summary"]) {
        expect(r).toHaveProperty(key);
      }
      expect(r.date).toBeNull();
      expect(r.title).toBeTruthy();
      expect(r.url).toStartWith("http");
    }
    expect(result.stdout).not.toMatch(/[\u200B-\u200D\uFEFF\u2060]/);
  });

  test("--limit caps the output", async () => {
    const { result } = await runSearchFixture(["search", "-q", "museum", "--limit", "1"]);
    expect(parseJSON<Output>(result).meta.count).toBe(1);
  });

  test("table and plain output carry no invisible characters", async () => {
    for (const format of ["table", "plain"]) {
      const { result } = await runSearchFixture(["search", "-q", "museum", "--format", format]);
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("Kulturstiftung");
      expect(result.stdout).not.toMatch(/[\u200B-\u200D\uFEFF\u2060]/);
    }
  });

  test("a bogus flag exits 1 with a JSON error and no request", async () => {
    const { result, requests } = await runSearchFixture(["search", "--bogus"]);
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stderr).code).toBe("UNKNOWN_FLAG");
    expect(requests).toEqual([]);
  });

  test("a bad --format exits 1 with BAD_ARG", async () => {
    const { result } = await runSearchFixture(["search", "--format", "xml"]);
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stderr).code).toBe("BAD_ARG");
  });
});
