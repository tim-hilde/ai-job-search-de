import { expect, test } from "bun:test";
import { join } from "path";
import { AGENT_TOKEN, requestTarget, robotsAllows, searchUrl } from "../src/helpers";

const target = requestTarget(searchUrl({ regionIds: [66, 77], jobage: 14, page: 1 }));

test("the live robots.txt allows the vacancy list", async () => {
  const robots = await Bun.file(join(import.meta.dir, "fixtures", "robots.txt")).text();
  expect(robotsAllows(robots, AGENT_TOKEN, target)).toBe(true);
});

test("a group naming the CLI that blocks /wp-json/ blocks the search", () => {
  expect(robotsAllows("User-agent: gesinesjobtipps-cli\nDisallow: /wp-json/\n", "gesinesjobtipps-cli", target)).toBe(false);
});

test("a wildcard rule on the query string blocks the search", () => {
  expect(robotsAllows("User-agent: *\nDisallow: /wp-json/wp/v2/vacancy?*\n", "gesinesjobtipps-cli", target)).toBe(false);
});