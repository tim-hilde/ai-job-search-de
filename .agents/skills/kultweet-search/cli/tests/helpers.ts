import { join } from "path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CLI_PATH = join(import.meta.dir, "../src/cli.ts");
const NO_NETWORK = join(import.meta.dir, "no-network.ts");
const FIXTURES = join(import.meta.dir, "fixtures");

export interface CLIResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export async function runCLI(args: string[], preload = NO_NETWORK): Promise<CLIResult> {
  const proc = Bun.spawn(["bun", "run", "--preload", preload, CLI_PATH, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode };
}

export interface FixtureResponse {
  status?: number;
  body?: string;
  contentType?: string;
  location?: string;
}

export interface FixtureServer {
  robots?: FixtureResponse;
  jobs?: FixtureResponse;
}

/**
 * Run the real CLI against a loopback server that serves only /robots.txt and
 * /jobs.php. The child's fetch is redirected from https://www.kultweet.de to the
 * server; any other path or origin throws, so a stray request fails the test.
 * `requests` lists the paths the server received, in order.
 */
export async function runSearchFixture(
  args: string[],
  served: FixtureServer = {},
): Promise<{ result: CLIResult; requests: string[]; urls: URL[] }> {
  const urls: URL[] = [];
  const robots = served.robots ?? {};
  const jobs = served.jobs ?? {};
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      urls.push(url);
      const reply = url.pathname === "/robots.txt" ? robots : jobs;
      const file = url.pathname === "/robots.txt" ? "robots.txt" : "jobs.html";
      const body = reply.body ?? (await Bun.file(join(FIXTURES, file)).text());
      return new Response(body, {
        status: reply.status ?? 200,
        headers: {
          "content-type": reply.contentType ?? (file === "robots.txt" ? "text/plain" : "text/html; charset=utf-8"),
          ...(reply.location ? { location: reply.location } : {}),
        },
      });
    },
  });
  const dir = mkdtempSync(join(tmpdir(), "kultweet-fixture-"));
  const preload = join(dir, "fetch.ts");
  writeFileSync(preload, `
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== "https://www.kultweet.de" || !["/robots.txt", "/jobs.php"].includes(url.pathname)) {
        throw new Error("Unexpected request in fixture run: " + url.href);
      }
      return originalFetch(${JSON.stringify(server.url.origin)} + url.pathname + url.search, init);
    };
  `);
  try {
    const result = await runCLI(args, preload);
    return { result, requests: urls.map((u) => u.pathname), urls };
  } finally {
    server.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
}

export function parseJSON<T = unknown>(result: CLIResult): T {
  if (result.exitCode !== 0) {
    throw new Error(`CLI exited with code ${result.exitCode}. stderr: ${result.stderr}`);
  }
  try {
    return JSON.parse(result.stdout) as T;
  } catch {
    throw new Error(`Failed to parse JSON. stdout: ${result.stdout}\nstderr: ${result.stderr}`);
  }
}
