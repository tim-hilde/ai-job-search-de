import { expect, test } from "bun:test";
import { edgeFixture, parseJSON, runSearchFixture } from "./helpers";

interface Output {
  meta: { count: number; page: number; total: number | null };
  results: Record<string, unknown>[];
}

const API = "/wp-json/wp/v2/vacancy";

test("json: contract fields, one robots.txt read, one list request with the regions", async () => {
  const { result, requests, urls } = await runSearchFixture(["search", "--region", "berlin-und-umgebung,remote"]);
  const out = parseJSON<Output>(result);
  expect(out.meta).toEqual({ count: 9, page: 1, total: 9 });
  for (const r of out.results) {
    expect(Object.keys(r).sort()).toEqual(["company", "date", "deadline", "id", "location", "title", "url"]);
  }
  expect(requests).toEqual(["/robots.txt", API]);
  expect(urls[1].searchParams.get("region")).toBe("66,77");
});

test("without --region all three regions are searched", async () => {
  const { urls } = await runSearchFixture(["search"]);
  expect(urls[1].searchParams.get("region")).toBe("66,67,77");
});

test("table and plain output", async () => {
  for (const format of ["table", "plain"]) {
    const { result } = await runSearchFixture(["search", "--format", format]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Terre des Hommes");
  }
});

test("--limit caps the results", async () => {
  const { result } = await runSearchFixture(["search", "--limit", "2"]);
  expect(parseJSON<Output>(result).meta.count).toBe(2);
});

test("no invisible character reaches the output", async () => {
  const { result } = await runSearchFixture(["search"], {
    pages: [{ body: await edgeFixture(), headers: { "X-WP-Total": "5", "X-WP-TotalPages": "1" } }],
  });
  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toContain("\u200b");
});