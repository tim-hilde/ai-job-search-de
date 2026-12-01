import { expect, test } from "bun:test";
import { runCLI, runSearchFixture } from "./helpers";

test("detail exits 1 with DETAIL_UNSUPPORTED and points to WebFetch", async () => {
  const { result, requests } = await runSearchFixture(["detail", "https://example.org/stelle/1"]);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  const err = JSON.parse(result.stderr) as { error: string; code: string };
  expect(err.code).toBe("DETAIL_UNSUPPORTED");
  expect(err.error).toContain("WebFetch");
  expect(requests).toEqual([]);
});

test("detail without an argument says the same, offline", async () => {
  const result = await runCLI(["detail"]);
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("DETAIL_UNSUPPORTED");
});
