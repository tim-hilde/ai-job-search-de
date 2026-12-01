import { describe, expect, test } from "bun:test";
import { join } from "path";
import { AGENT_TOKEN, hasUndecodableRule, isRobotsBody, robotsAllows } from "../src/helpers";

const FIXTURE = await Bun.file(join(import.meta.dir, "fixtures/robots.txt")).text();

describe("robotsAllows with the saved kultweet robots.txt", () => {
  test("kultweet-cli may fetch /jobs.php", () => {
    expect(robotsAllows(FIXTURE, AGENT_TOKEN, "/jobs.php")).toBe(true);
  });

  test.each(["node", "job-agent-mvp", "python-requests"])("%s may not", (agent) => {
    expect(robotsAllows(FIXTURE, agent, "/jobs.php")).toBe(false);
  });

  test("agent names match case-insensitively", () => {
    expect(robotsAllows(FIXTURE, "Python-Requests", "/jobs.php")).toBe(false);
  });
});

describe("robotsAllows rules", () => {
  test("a group naming kultweet-cli that disallows the path blocks it", () => {
    expect(robotsAllows(FIXTURE + "\nUser-agent: kultweet-cli\nDisallow: /jobs.php\n", AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("a group whose user-agent contains kultweet-cli blocks it", () => {
    expect(robotsAllows(FIXTURE + "\nUser-agent: kultweet-cli/1.0\nDisallow: /jobs.php\n", AGENT_TOKEN, "/jobs.php")).toBe(false);
    expect(
      robotsAllows(FIXTURE + "\nUser-agent: Mozilla/5.0 (compatible; kultweet-cli/1.0)\nDisallow: /\n", AGENT_TOKEN, "/jobs.php"),
    ).toBe(false);
  });

  test("a group named only kultweet does not apply", () => {
    expect(robotsAllows(FIXTURE + "\nUser-agent: kultweet\nDisallow: /\n", AGENT_TOKEN, "/jobs.php")).toBe(true);
  });

  test("a group naming kultweet-cli does not hide a blocking * group", () => {
    const text = "User-agent: kultweet-cli\nAllow: /\n\nUser-agent: *\nDisallow: /jobs\n";
    expect(robotsAllows(text, AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("the * group blocks when no group names the agent", () => {
    expect(robotsAllows("User-agent: *\nDisallow: /jobs\n", AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("the * group appended to the saved file still blocks", () => {
    expect(robotsAllows(FIXTURE + "\nUser-agent: *\nDisallow: /jobs\n", AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("the longest match wins, a tie goes to Disallow", () => {
    const longer = "User-agent: *\nDisallow: /jobs\nAllow: /jobs.php\n";
    expect(robotsAllows(longer, AGENT_TOKEN, "/jobs.php")).toBe(true);
    const tie = "User-agent: *\nDisallow: /jobs.php\nAllow: /jobs.php\n";
    expect(robotsAllows(tie, AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("wildcards and the end anchor match", () => {
    expect(robotsAllows("User-agent: *\nDisallow: /*.php$\n", AGENT_TOKEN, "/jobs.php")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow: /*.pdf$\n", AGENT_TOKEN, "/jobs.php")).toBe(true);
  });

  test("a byte-order mark before the first line changes nothing", () => {
    const text = "\ufeffUser-agent: *\nDisallow: /jobs\n";
    expect(robotsAllows(text, AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("a blank line inside a record does not end it", () => {
    const text = "User-agent: kultweet-cli\n\nDisallow: /jobs.php\n";
    expect(robotsAllows(text, AGENT_TOKEN, "/jobs.php")).toBe(false);
  });

  test("an empty file allows everything", () => {
    expect(robotsAllows("", AGENT_TOKEN, "/jobs.php")).toBe(true);
  });
});

describe("isRobotsBody", () => {
  test("accepts the saved file, an empty body and a comment-only body", () => {
    expect(isRobotsBody(FIXTURE)).toBe(true);
    expect(isRobotsBody("  \n")).toBe(true);
    expect(isRobotsBody("# nothing here\n")).toBe(true);
  });

  test("rejects an HTML page", () => {
    expect(isRobotsBody("<!DOCTYPE html><html><body>Not found</body></html>")).toBe(false);
  });
});

describe("hasUndecodableRule", () => {
  test("flags U+FFFD in a rule line only", () => {
    expect(hasUndecodableRule("User-agent: *\nDisallow: /caf\ufffd\n")).toBe(true);
    expect(hasUndecodableRule("User-agent: *\nDisallow: /\n# caf\ufffd\nSitemap: https://x/\ufffd\n")).toBe(false);
  });
});
