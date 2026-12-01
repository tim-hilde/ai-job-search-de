import { expect, test } from "bun:test";
import { parseJSON, runFixture, runSearchFixture } from "./helpers.ts";

interface SearchOutput {
  meta: { count: number; page: number };
  results: Record<string, unknown>[];
}

const FIELDS = ["id", "title", "company", "location", "date", "url"];

test("search makes one path-only request and returns the contract shape", async () => {
  const { result, requests } = await runSearchFixture(["search", "-q", "kulturmanagement", "-l", "berlin"]);
  expect(requests.length).toBe(1);
  expect(requests[0].pathname).toBe("/jobs/kulturmanagement/in-berlin");
  expect(requests[0].search).toBe("");

  const out = parseJSON<SearchOutput>(result);
  expect(out.meta.count).toBe(3);
  expect(out.meta.page).toBe(1);
  expect(out.results.length).toBe(3);
  for (const r of out.results) for (const f of FIELDS) expect(r).toHaveProperty(f);
  expect(out.results[0].id).toBe("13688027");
  expect(result.stderr).toBe("");
});

test("a page with only semantic fallback items is count 0 and total 0, exit 0", async () => {
  const { result, requests } = await runFixture(["search", "-q", "xqzvbnmwqq", "-l", "berlin"], "search-no-match.html");
  expect(requests[0].pathname).toBe("/jobs/xqzvbnmwqq/in-berlin");
  const out = parseJSON<SearchOutput & { meta: { total: number } }>(result);
  expect(out.meta.count).toBe(0);
  expect(out.meta.total).toBe(0);
  expect(out.results).toEqual([]);
});

test("--limit caps the results client-side", async () => {
  const { result } = await runSearchFixture(["search", "-q", "kulturmanagement", "-l", "berlin", "--limit", "2"]);
  const out = parseJSON<SearchOutput>(result);
  expect(out.meta.count).toBe(2);
  expect(out.results.length).toBe(2);
});

test("--jobage filters client-side against the posting date", async () => {
  const { result, requests } = await runSearchFixture(["search", "-q", "kulturmanagement", "-l", "berlin", "--jobage", "1"]);
  expect(requests[0].search).toBe("");
  expect(parseJSON<SearchOutput>(result).meta.count).toBe(0);

  const wide = await runSearchFixture(["search", "-q", "kulturmanagement", "-l", "berlin", "--jobage", "9999"]);
  expect(parseJSON<SearchOutput>(wide.result).meta.count).toBe(3);
});

test("a search without location requests the term-only path", async () => {
  const { result, requests } = await runSearchFixture(["search", "-q", "Museumspädagogik"]);
  expect(result.exitCode).toBe(0);
  expect(requests[0].pathname).toBe("/jobs/museumsp%C3%A4dagogik");
  expect(requests[0].search).toBe("");
});

test("table format lists the cards", async () => {
  const { result } = await runSearchFixture(["search", "-q", "kulturmanagement", "-l", "berlin", "--format", "table"]);
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("13688027");
  expect(result.stdout).toContain("Sopra Steria Next");
});

test("plain format lists the cards with their urls", async () => {
  const { result } = await runSearchFixture(["search", "-q", "kulturmanagement", "-l", "berlin", "--format", "plain"]);
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("id: 13688027");
  expect(result.stdout).toContain("https://www.stepstone.de/stellenangebote--");
});
