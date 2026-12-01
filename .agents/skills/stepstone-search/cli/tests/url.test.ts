import { expect, test } from "bun:test";
import { RobotsDisallowedError, searchUrl, slugify } from "../src/helpers.ts";

test("two-word term and city become path segments", () => {
  expect(searchUrl("wissenschaftlicher Mitarbeiter", "Berlin")).toBe(
    "https://www.stepstone.de/jobs/wissenschaftlicher-mitarbeiter/in-berlin",
  );
});

test("umlauts are kept, not transliterated", () => {
  expect(slugify("Museumspädagogik")).toBe("museumspädagogik");
  expect(searchUrl("Museumspädagogik")).toBe("https://www.stepstone.de/jobs/museumsp%C3%A4dagogik");
});

test("gender notation collapses to a hyphen", () => {
  expect(slugify("Referent:in")).toBe("referent-in");
  expect(slugify("wissenschaftliche Mitarbeiterin")).toBe("wissenschaftliche-mitarbeiterin");
  expect(searchUrl("Referent:in", "Köln")).toBe("https://www.stepstone.de/jobs/referent-in/in-k%C3%B6ln");
});

test("slugify trims separators and collapses punctuation runs", () => {
  expect(slugify("  Kultur & Management! ")).toBe("kultur-management");
});

test("no search URL contains a query string", () => {
  for (const [q, l] of [
    ["kulturmanagement", "Berlin"],
    ["Referent:in", undefined],
    ["a?b=c&d", "Leipzig?x=1"],
    ["Museumspädagogik", "Frankfurt am Main"],
  ] as const) {
    expect(searchUrl(q, l)).not.toContain("?");
  }
});

test("a term with no letters or digits is rejected", () => {
  expect(() => searchUrl("???")).toThrow();
});

test("paths robots.txt disallows are never built", () => {
  for (const [q, l] of [
    ["Teilzeit", "Berlin"],
    ["Teilzeit", undefined],
    ["Vollzeit", "Köln"],
    ["Home Office", undefined],
    ["application", undefined],
  ] as const) {
    expect(() => searchUrl(q, l)).toThrow(RobotsDisallowedError);
  }
});

test("a blocked word inside a longer term is allowed", () => {
  expect(searchUrl("Kulturmanagement Teilzeit", "Berlin")).toBe(
    "https://www.stepstone.de/jobs/kulturmanagement-teilzeit/in-berlin",
  );
  expect(searchUrl("Kulturmanagement")).toBe("https://www.stepstone.de/jobs/kulturmanagement");
});
