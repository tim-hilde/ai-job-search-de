import { expect, test } from "bun:test";
import { join } from "path";
import { FIXTURES, runCLI, runServed, runSearchFixture } from "./helpers.ts";

process.env.STEPSTONE_CLI_BACKOFF_MS = "1";

function errorOf(stderr: string): { error: string; code: string } {
  return JSON.parse(stderr);
}

test("--page above 1 is refused before any request", async () => {
  const { result, requests } = await runSearchFixture(["search", "-q", "kulturmanagement", "--page", "2"]);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(errorOf(result.stderr).code).toBe("PAGE_UNSUPPORTED");
  expect(requests.length).toBe(0);
});

test("missing -q is MISSING_QUERY", async () => {
  const result = await runCLI(["search", "-l", "berlin"]);
  expect(result.exitCode).toBe(1);
  expect(errorOf(result.stderr).code).toBe("MISSING_QUERY");
});

test("empty -q value is MISSING_QUERY", async () => {
  const result = await runCLI(["search", "-q", ""]);
  expect(result.exitCode).toBe(1);
  expect(errorOf(result.stderr).code).toBe("MISSING_QUERY");
});

test("a 200 page without result state is PARSE_ERROR, never count 0", async () => {
  const { result, requests } = await runServed(["search", "-q", "kulturmanagement"], {
    body: "<html><body>Access Denied</body></html>",
  });
  expect(requests.length).toBe(1);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(errorOf(result.stderr).code).toBe("PARSE_ERROR");
});

test("a 404 is reported as PARSE_ERROR too, not as an empty result", async () => {
  const { result } = await runServed(["search", "-q", "kulturmanagement"], { body: "nope", status: 404 });
  expect(result.exitCode).toBe(1);
  expect(errorOf(result.stderr).code).toBe("PARSE_ERROR");
});

test("a page with an empty items list is PARSE_ERROR, not count 0", async () => {
  const state = JSON.stringify({ searchResults: { items: [], resultFilterInfo: { numberOfResults: 0 } } });
  const { result } = await runServed(["search", "-q", "kulturmanagement"], {
    body: `<script>window.__PRELOADED_STATE__["app-unifiedResultlist"] = ${state};</script>`,
  });
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(errorOf(result.stderr).code).toBe("PARSE_ERROR");
});

test("a renamed section value is PARSE_ERROR with exit 1", async () => {
  const state = JSON.stringify({
    searchResults: {
      items: [{ section: "primary", id: 1, title: "A", url: "/stellenangebote--A--1-inline.html" }],
      resultFilterInfo: { numberOfResults: 524 },
    },
  });
  const { result } = await runServed(["search", "-q", "kulturmanagement"], {
    body: `<script>window.__PRELOADED_STATE__["app-unifiedResultlist"] = ${state};</script>`,
  });
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(errorOf(result.stderr).code).toBe("PARSE_ERROR");
});

test("an unknown flag exits 1 with a JSON error", async () => {
  const result = await runCLI(["search", "-q", "kulturmanagement", "--bogus", "x"]);
  expect(result.exitCode).toBe(1);
  expect(errorOf(result.stderr).code).toBe("UNKNOWN_FLAG");
});

test("a bad --format, --jobage, --limit and unknown command exit 1", async () => {
  for (const [args, code] of [
    [["search", "-q", "x", "--format", "xml"], "BAD_ARG"],
    [["search", "-q", "x", "--jobage", "0"], "BAD_ARG"],
    [["search", "-q", "x", "--limit", "abc"], "BAD_ARG"],
    [["nope"], "BAD_CMD"],
  ] as const) {
    const result = await runCLI([...args]);
    expect(result.exitCode).toBe(1);
    expect(errorOf(result.stderr).code).toBe(code);
  }
});

test("a term without letters or digits is BAD_ARG", async () => {
  const result = await runCLI(["search", "-q", "???"]);
  expect(result.exitCode).toBe(1);
  expect(errorOf(result.stderr).code).toBe("BAD_ARG");
});

test("a 302 on search is UNEXPECTED_REDIRECT and the Location is never requested", async () => {
  const { result, requests } = await runServed(["search", "-q", "kulturmanagement"], {
    body: "",
    status: 302,
    headers: { Location: "/jobs/x?foo=1" },
  });
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(errorOf(result.stderr).code).toBe("UNEXPECTED_REDIRECT");
  expect(requests.length).toBe(1);
});

test("robots-disallowed search paths are refused before any request", async () => {
  for (const args of [
    ["-q", "Teilzeit", "-l", "Berlin"],
    ["-q", "Teilzeit"],
    ["-q", "Home Office"],
    ["-q", "Vollzeit"],
    ["-q", "application"],
  ]) {
    const { result, requests } = await runSearchFixture(["search", ...args]);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result.stderr).code).toBe("ROBOTS_DISALLOWED");
    expect(requests.length).toBe(0);
  }
});

test("a search that merely contains a blocked word is still allowed", async () => {
  const { result, requests } = await runSearchFixture(["search", "-q", "Kulturmanagement Teilzeit", "-l", "Berlin"]);
  expect(result.exitCode).toBe(0);
  expect(requests.length).toBe(1);
});

test("two 503s fail after exactly two requests", async () => {
  const { result, requests } = await runServed(["search", "-q", "kulturmanagement"], { body: "down", status: 503 });
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(requests.length).toBe(2);
});

test("a 503 followed by a 200 is retried once and succeeds", async () => {
  const fixture = await Bun.file(join(FIXTURES, "search-kulturmanagement-berlin.html")).text();
  const { result, requests } = await runServed(
    ["search", "-q", "kulturmanagement"],
    [{ body: "down", status: 503 }, { body: fixture }],
  );
  expect(result.exitCode).toBe(0);
  expect(requests.length).toBe(2);
});

test("a thrown network error is retried once and succeeds", async () => {
  const fixture = await Bun.file(join(FIXTURES, "search-kulturmanagement-berlin.html")).text();
  const { result, requests } = await runServed(["search", "-q", "kulturmanagement"], { body: fixture }, { networkErrorFirst: true });
  expect(result.exitCode).toBe(0);
  expect(requests.length).toBe(1);
});

test("a 429 on search is RATE_LIMITED without a retry", async () => {
  const { result, requests } = await runServed(["search", "-q", "kulturmanagement"], { body: "slow down", status: 429 });
  expect(result.exitCode).toBe(1);
  expect(errorOf(result.stderr).code).toBe("RATE_LIMITED");
  expect(requests.length).toBe(1);
});
