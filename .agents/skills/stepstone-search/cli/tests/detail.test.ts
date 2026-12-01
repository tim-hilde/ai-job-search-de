import { expect, test } from "bun:test";
import { parseJSON, runCLI, runFixture, runServed } from "./helpers.ts";

process.env.STEPSTONE_CLI_BACKOFF_MS = "1";

const PATH =
  "/stellenangebote--Manager-Managementberatung-Bundesverwaltung-Foerderwesen-m-w-d-bundesweit-Berlin-Frankfurt-Hamburg-Koeln-Leipzig-Muenchen-Sopra-Steria-Next--13688027-inline.html";
const URL_WITH_TRACKING = `https://www.stepstone.de${PATH}?rltr=1_1_25_seorl_m_0_0_0_0_0_0`;

interface Detail {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  date: string | null;
  url: string;
  description: string | null;
}

test("detail parses the JSON-LD posting and requests the url without its query", async () => {
  const { result, requests } = await runFixture(["detail", URL_WITH_TRACKING], "detail.html");
  expect(requests.length).toBe(1);
  expect(requests[0].pathname).toBe(PATH);
  expect(requests[0].search).toBe("");

  const job = parseJSON<Detail>(result);
  expect(job.id).toBe("13688027");
  expect(job.title).toBe("Manager Managementberatung Bundesverwaltung/ Förderwesen (m/w/d)");
  expect(job.company).toBe("Sopra Steria Next");
  expect(job.location).toBe("bundesweit, Berlin, Frankfurt, Hamburg, Köln, Leipzig, München");
  expect(job.date).toBe("2026-11-21");
  expect(job.url).toBe(`https://www.stepstone.de${PATH}`);
  expect(job.description).toBeTruthy();
});

test("the description is readable text with paragraph breaks", async () => {
  const { result } = await runFixture(["detail", URL_WITH_TRACKING], "detail.html");
  const { description } = parseJSON<Detail>(result);
  expect(description).toContain("Wer wir sind\n");
  expect(description).toContain("Driving meaningful impact");
  expect(description).not.toMatch(/<[a-z/]/i);
  expect(description).not.toContain("&nbsp;");
  expect(description).not.toMatch(/\n{3,}/);
});

test("plain format prints title, company and description", async () => {
  const { result } = await runFixture(["detail", URL_WITH_TRACKING, "--format", "plain"], "detail.html");
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("Manager Managementberatung");
  expect(result.stdout).toContain("Sopra Steria Next");
  expect(result.stdout).toContain("Wer wir sind");
});

test("a page without a JobPosting is PARSE_ERROR", async () => {
  const { result } = await runFixture(["detail", URL_WITH_TRACKING], "search-kulturmanagement-berlin.html");
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("PARSE_ERROR");
});

test("a url on another host is BAD_ID and nothing is requested", async () => {
  const { result, requests } = await runFixture(
    ["detail", "https://www.stepstone.de.evil.io" + PATH],
    "detail.html",
  );
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("BAD_ID");
  expect(requests.length).toBe(0);
});

test("a bare numeric id is BAD_ID because StepStone has no id-only url", async () => {
  const result = await runCLI(["detail", "13688027"]);
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("BAD_ID");
});

test("detail without an argument is NO_ID", async () => {
  const result = await runCLI(["detail"]);
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("NO_ID");
});

test("a 302 on detail is UNEXPECTED_REDIRECT and the Location is never requested", async () => {
  const { result, requests } = await runServed(["detail", URL_WITH_TRACKING], {
    body: "",
    status: 302,
    headers: { Location: "/somewhere?foo=1" },
  });
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("UNEXPECTED_REDIRECT");
  expect(requests.length).toBe(1);
});

test("a 429 on detail is RATE_LIMITED without a retry", async () => {
  const { result, requests } = await runServed(["detail", URL_WITH_TRACKING], { body: "slow down", status: 429 });
  expect(result.exitCode).toBe(1);
  expect(JSON.parse(result.stderr).code).toBe("RATE_LIMITED");
  expect(requests.length).toBe(1);
});
