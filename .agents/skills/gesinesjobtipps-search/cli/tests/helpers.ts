import { join } from "path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CLI_PATH = join(import.meta.dir, "../src/cli.ts");
const NO_NETWORK = join(import.meta.dir, "no-network.ts");
const FIXTURES = join(import.meta.dir, "fixtures");
const API_PATH = "/wp-json/wp/v2/vacancy";

export interface CLIResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export async function runCLI(args: string[], preload = NO_NETWORK): Promise<CLIResult> {
  const proc = Bun.spawn(["bun", "run", "--preload", preload, CLI_PATH, ...args], { stdout: "pipe", stderr: "pipe" });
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
  headers?: Record<string, string>;
}

export interface FixtureServer {
  robots?: FixtureResponse;
  /** One entry per API page; omitted, page 1 is vacancy.json with X-WP-Total 9 and X-WP-TotalPages 1. */
  pages?: FixtureResponse[];
}

export interface Fixture {
  preload: string;
  urls: URL[];
  close(): void;
}

const DEFAULT_PAGES: FixtureResponse[] = [{ headers: { "X-WP-Total": "9", "X-WP-TotalPages": "1" } }];

/**
 * A loopback server for /robots.txt and the vacancy API, and a preload that
 * redirects a child's fetch from https://gesinesjobtipps.de to it; any other
 * origin or path throws, so a stray request fails the test. A page beyond the
 * served ones gets WordPress's 400 `rest_post_invalid_page_number`; any other
 * path on the server gets 404. `urls` lists every request the server received.
 */
export function startFixture(served: FixtureServer = {}): Fixture {
  const urls: URL[] = [];
  const pages = served.pages ?? DEFAULT_PAGES;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      urls.push(url);
      let reply: FixtureResponse;
      let defaultFile: string;
      if (url.pathname === "/robots.txt") {
        reply = served.robots ?? {};
        defaultFile = "robots.txt";
      } else if (url.pathname === API_PATH) {
        const page = Number(url.searchParams.get("page") ?? "1");
        if (page > pages.length) {
          return Response.json({ code: "rest_post_invalid_page_number" }, { status: 400 });
        }
        reply = pages[page - 1];
        defaultFile = "vacancy.json";
      } else {
        return new Response("not found", { status: 404 });
      }
      const body = reply.body ?? (await Bun.file(join(FIXTURES, defaultFile)).text());
      return new Response(body, {
        status: reply.status ?? 200,
        headers: {
          "content-type": reply.contentType ?? (defaultFile === "robots.txt" ? "text/plain" : "application/json; charset=UTF-8"),
          ...(reply.location ? { location: reply.location } : {}),
          ...reply.headers,
        },
      });
    },
  });
  const dir = mkdtempSync(join(tmpdir(), "gesinesjobtipps-fixture-"));
  const preload = join(dir, "fetch.ts");
  writeFileSync(preload, `
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== "https://gesinesjobtipps.de" || !["/robots.txt", ${JSON.stringify(API_PATH)}].includes(url.pathname)) {
        throw new Error("Unexpected request in fixture run: " + url.href);
      }
      return originalFetch(${JSON.stringify(server.url.origin)} + url.pathname + url.search, init);
    };
  `);
  return {
    preload,
    urls,
    close() {
      server.stop(true);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Run the real CLI once against a fixture server. `requests` lists the paths the server received, in order. */
export async function runSearchFixture(
  args: string[],
  served: FixtureServer = {},
): Promise<{ result: CLIResult; requests: string[]; urls: URL[] }> {
  const fixture = startFixture(served);
  try {
    const result = await runCLI(args, fixture.preload);
    return { result, requests: fixture.urls.map((u) => u.pathname), urls: fixture.urls };
  } finally {
    fixture.close();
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

export const stderrJSON = (stderr: string) => JSON.parse(stderr) as { error: string; code: string };

export const edgeFixture = () => Bun.file(join(FIXTURES, "vacancy-edge.json")).text();