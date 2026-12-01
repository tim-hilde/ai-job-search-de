import { join } from "path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CLI_PATH = join(import.meta.dir, "../src/cli.ts");
const NO_NETWORK = join(import.meta.dir, "no-network.ts");

export const FIXTURES = join(import.meta.dir, "fixtures");

export interface CLIResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export async function runCLI(args: string[], preload = NO_NETWORK): Promise<CLIResult> {
  const proc = Bun.spawn(["bun", "run", "--preload", preload, CLI_PATH, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env },
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode };
}

export interface ServedResponse {
  body: string;
  status?: number;
  headers?: Record<string, string>;
}

/**
 * Run the real CLI in a child process against a local server. Only requests to
 * https://www.stepstone.de are redirected there; anything else throws.
 */
export async function runServed(
  args: string[],
  served: ServedResponse | ServedResponse[],
  options: { networkErrorFirst?: boolean } = {},
): Promise<{ result: CLIResult; requests: URL[] }> {
  const sequence = Array.isArray(served) ? served : [served];
  const requests: URL[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      requests.push(new URL(request.url));
      const response = sequence[Math.min(requests.length - 1, sequence.length - 1)];
      return new Response(response.body, {
        status: response.status ?? 200,
        headers: { "Content-Type": "text/html; charset=utf-8", ...response.headers },
      });
    },
  });
  const dir = mkdtempSync(join(tmpdir(), "stepstone-served-"));
  const preload = join(dir, "fetch.ts");
  writeFileSync(preload, `
    const originalFetch = globalThis.fetch;
    let failures = ${options.networkErrorFirst ? 1 : 0};
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== "https://www.stepstone.de") {
        throw new Error("Unexpected request: " + url.href);
      }
      if (failures-- > 0) return Promise.reject(new TypeError("simulated network error"));
      return originalFetch(${JSON.stringify(server.url.origin)} + url.pathname + url.search, init);
    };
  `);
  try {
    return { result: await runCLI(args, preload), requests };
  } finally {
    server.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function runFixture(
  args: string[],
  fixture: string,
): Promise<{ result: CLIResult; requests: URL[] }> {
  return runServed(args, { body: await Bun.file(join(FIXTURES, fixture)).text() });
}

/** Run a search against the saved kulturmanagement/Berlin result page. */
export function runSearchFixture(args: string[]) {
  return runFixture(args, "search-kulturmanagement-berlin.html");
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
