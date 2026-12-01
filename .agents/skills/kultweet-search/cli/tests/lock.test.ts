import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "path";
import { parseJSON, runCLI, startFixture } from "./helpers";

const GAP_MS = 300;

function stateDir() {
  return mkdtempSync(join(tmpdir(), "kultweet-lock-"));
}

function env(dir: string) {
  return { KULTWEET_CLI_STATE_DIR: dir, KULTWEET_CLI_MIN_GAP_MS: String(GAP_MS) };
}

describe("searches are serialized across processes", () => {
  test("two concurrent searches never interleave and their /jobs.php requests are spaced by the gap", async () => {
    const dir = stateDir();
    const fixture = startFixture();
    try {
      const [a, b] = await Promise.all([
        runCLI(["search", "-q", "museum"], fixture.preload, env(dir)),
        runCLI(["search", "-q", "museum"], fixture.preload, env(dir)),
      ]);
      expect(a.exitCode).toBe(0);
      expect(b.exitCode).toBe(0);
      expect(fixture.urls.map((u) => u.pathname)).toEqual(["/robots.txt", "/jobs.php", "/robots.txt", "/jobs.php"]);
      const jobs = fixture.times.filter((_, i) => fixture.urls[i].pathname === "/jobs.php");
      expect(jobs[1] - jobs[0]).toBeGreaterThanOrEqual(GAP_MS);
      expect(existsSync(join(dir, "kultweet-cli.lock"))).toBe(false);
    } finally {
      fixture.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a stale lock file is removed and the search succeeds", async () => {
    const dir = stateDir();
    const fixture = startFixture();
    try {
      const lock = join(dir, "kultweet-cli.lock");
      writeFileSync(lock, "");
      const old = new Date(Date.now() - 181_000);
      utimesSync(lock, old, old);
      const result = await runCLI(["search", "-q", "museum"], fixture.preload, env(dir));
      expect(parseJSON<{ meta: { count: number } }>(result).meta.count).toBe(3);
      expect(existsSync(lock)).toBe(false);
    } finally {
      fixture.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a fresh lock held by a dead process is removed at once", async () => {
    const dir = stateDir();
    const fixture = startFixture();
    try {
      const dead = Bun.spawn(["true"]);
      await dead.exited;
      const lock = join(dir, "kultweet-cli.lock");
      writeFileSync(lock, String(dead.pid));
      const started = Date.now();
      const result = await runCLI(["search", "-q", "museum"], fixture.preload, env(dir));
      expect(parseJSON<{ meta: { count: number } }>(result).meta.count).toBe(3);
      expect(Date.now() - started).toBeLessThan(5000);
      expect(existsSync(lock)).toBe(false);
    } finally {
      fixture.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the lock file is gone after a run that ends in an error", async () => {
    const dir = stateDir();
    const fixture = startFixture({ robots: { body: "User-agent: *\nDisallow: /\n" } });
    try {
      const result = await runCLI(["search", "-q", "museum"], fixture.preload, env(dir));
      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.stderr).code).toBe("ROBOTS_DISALLOWED");
      expect(existsSync(join(dir, "kultweet-cli.lock"))).toBe(false);
      expect(existsSync(join(dir, "kultweet-cli.last"))).toBe(true);
    } finally {
      fixture.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("an argument error takes no lock", async () => {
    const dir = stateDir();
    try {
      const result = await runCLI(["search", "-q", "museum", "--page", "2"], undefined, env(dir));
      expect(JSON.parse(result.stderr).code).toBe("PAGE_UNSUPPORTED");
      expect(existsSync(join(dir, "kultweet-cli.last"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
