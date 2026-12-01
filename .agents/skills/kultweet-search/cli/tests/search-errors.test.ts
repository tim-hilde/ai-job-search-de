import { describe, expect, test } from "bun:test";
import { join } from "path";
import { parseJSON, runSearchFixture } from "./helpers";

const stderrJSON = (stderr: string) => JSON.parse(stderr) as { error: string; code: string };

describe("robots.txt gate", () => {
  test("503 → ROBOTS_UNAVAILABLE, /jobs.php is never requested", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum"], { robots: { status: 503, body: "down" } });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_UNAVAILABLE");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("an HTML page served as robots.txt with 200 → ROBOTS_UNAVAILABLE", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum"], {
      robots: { status: 200, body: "<!DOCTYPE html><html><body>Willkommen</body></html>", contentType: "text/html" },
    });
    expect(result.exitCode).toBe(1);
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_UNAVAILABLE");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("a rule that cannot be decoded → ROBOTS_UNAVAILABLE", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum"], {
      robots: { body: "User-agent: *\nDisallow: /caf\ufffd\n" },
    });
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_UNAVAILABLE");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("a disallow for kultweet-cli → ROBOTS_DISALLOWED, /jobs.php is never requested", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum"], {
      robots: { body: "User-agent: kultweet-cli\nDisallow: /jobs.php\n" },
    });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_DISALLOWED");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("a disallow for * → ROBOTS_DISALLOWED", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum"], {
      robots: { body: "User-agent: *\nDisallow: /\n" },
    });
    expect(stderrJSON(result.stderr).code).toBe("ROBOTS_DISALLOWED");
    expect(requests).toEqual(["/robots.txt"]);
  });

  test("404 means no policy: the search runs", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum"], { robots: { status: 404, body: "not found" } });
    expect(parseJSON<{ meta: { count: number } }>(result).meta.count).toBe(3);
    expect(requests).toEqual(["/robots.txt", "/jobs.php"]);
  });
});

describe("argument errors need no request", () => {
  test("--page 2 → PAGE_UNSUPPORTED", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum", "--page", "2"]);
    expect(result.exitCode).toBe(1);
    expect(stderrJSON(result.stderr).code).toBe("PAGE_UNSUPPORTED");
    expect(requests).toEqual([]);
  });

  test("--page 1 is fine", async () => {
    const { result } = await runSearchFixture(["search", "-q", "museum", "--page", "1"]);
    expect(result.exitCode).toBe(0);
  });

  test("--location Atlantis → LOCATION_NOT_FOUND naming the valid values", async () => {
    const { result, requests } = await runSearchFixture(["search", "-q", "museum", "--location", "Atlantis"]);
    expect(result.exitCode).toBe(1);
    const err = stderrJSON(result.stderr);
    expect(err.code).toBe("LOCATION_NOT_FOUND");
    expect(err.error).toContain("Atlantis");
    expect(err.error).toContain("Berlin");
    expect(err.error).toContain("remote");
    expect(requests).toEqual([]);
  });
});

describe("page problems", () => {
  test("a 200 page without heading and cards → PARSE_ERROR, not an empty result", async () => {
    const { result } = await runSearchFixture(["search", "-q", "museum"], {
      jobs: { body: "<html><body><p>Bitte Cookies akzeptieren</p></body></html>" },
    });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(stderrJSON(result.stderr).code).toBe("PARSE_ERROR");
  });

  test("the saved zero-result page gives count 0 and exit 0, sidebar cards not counted", async () => {
    const body = await Bun.file(join(import.meta.dir, "fixtures/jobs-zero.html")).text();
    const { result } = await runSearchFixture(["search", "-q", "xqzvbnmwqq"], { jobs: { body } });
    expect(result.exitCode).toBe(0);
    const out = parseJSON<{ meta: { count: number; total: number }; results: unknown[] }>(result);
    expect(out.meta).toMatchObject({ count: 0, page: 1, total: 0 });
    expect(out.results).toEqual([]);
  });

  test("a page with heading '0 aktuelle Stellenangebote' is a genuine empty result", async () => {
    const { result } = await runSearchFixture(["search", "-q", "zzzz"], {
      jobs: { body: '<html><body><h2>0 aktuelle Stellenangebote [" zzzz "]</h2></body></html>' },
    });
    const out = parseJSON<{ meta: { count: number; total: number }; results: unknown[] }>(result);
    expect(out.meta).toMatchObject({ count: 0, total: 0 });
    expect(out.results).toEqual([]);
  });
});
