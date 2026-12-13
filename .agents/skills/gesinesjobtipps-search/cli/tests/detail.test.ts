import { expect, test } from "bun:test";
import { runSearchFixture, stderrJSON } from "./helpers";

test("detail is not supported and requests nothing", async () => {
  const { result, requests } = await runSearchFixture(["detail", "236041"]);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(stderrJSON(result.stderr).code).toBe("DETAIL_UNSUPPORTED");
  expect(requests).toEqual([]);
});