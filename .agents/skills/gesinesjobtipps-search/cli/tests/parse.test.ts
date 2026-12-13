import { describe, expect, test } from "bun:test";
import { join } from "path";
import { CliError, isoDeadline, parseVacancies, splitTitle, type JobCard } from "../src/helpers";

const fixture = (name: string) => Bun.file(join(import.meta.dir, "fixtures", name)).json();
const byId = (cards: JobCard[], id: string) => cards.find((c) => c.id === id) as JobCard;

describe("splitTitle", () => {
  test("employer, job and a deadline without one", () => {
    expect(splitTitle("Terre des Hommes: Regionalreferent*in, ohne Bewerbungsfrist")).toEqual({
      company: "Terre des Hommes",
      title: "Regionalreferent*in",
      deadline: "ohne Bewerbungsfrist",
    });
  });

  test("only the first ': ' separates the employer", () => {
    expect(splitTitle("Fonds Darstellende Künste: Mitarbeit Kommunikation: Redaktion & Digitale Inhalte, 10.1.")).toEqual({
      company: "Fonds Darstellende Künste",
      title: "Mitarbeit Kommunikation: Redaktion & Digitale Inhalte",
      deadline: "10.1.",
    });
  });

  test("commas in the employer name and in the job title stay", () => {
    const split = splitTitle(
      "Ministerium für Arbeit, Soziales, Gesundheit und gesellschaftlichen Zusammenhalt des Landes Brandenburg: Referent/in (weiblich/männlich/divers) im Referat 42 „Aufsicht der Krankenversicherung, Ambulante gesundheitliche Versorgung“, 3.1.",
    );
    expect(split.company).toBe("Ministerium für Arbeit, Soziales, Gesundheit und gesellschaftlichen Zusammenhalt des Landes Brandenburg");
    expect(split.deadline).toBe("3.1.");
    expect(split.title.endsWith("Versorgung“")).toBe(true);
  });

  test("an English 'no deadline'", () => {
    expect(splitTitle("Kiron: (Freelance) Online Workshop Facilitator for the MoQiTa Program, no deadline").deadline).toBe("no deadline");
  });

  test("a WILDCARD title keeps its bracketed deadline in the title", () => {
    expect(splitTitle("WILDCARD: Stelle in Chemnitz (Antidiskriminierungsbüro Sachsen: Antidiskriminierungsberater*in, 10.1.)")).toEqual({
      company: "WILDCARD",
      title: "Stelle in Chemnitz (Antidiskriminierungsbüro Sachsen: Antidiskriminierungsberater*in, 10.1.)",
      deadline: null,
    });
  });

  test("a gender colon without a space does not split", () => {
    expect(splitTitle("Ashoka Deutschland gGmbH: Strategische:r Leiter:in Changemaking Ostdeutschland, ohne Bewerbungsfrist").title).toBe(
      "Strategische:r Leiter:in Changemaking Ostdeutschland",
    );
  });

  test("no ': ' means no employer", () => {
    expect(splitTitle("Freie Stelle ohne Doppelpunkt, 1.2.")).toEqual({
      company: null,
      title: "Freie Stelle ohne Doppelpunkt",
      deadline: "1.2.",
    });
  });

  test("a deadline with a year", () => {
    expect(splitTitle("X: Y, 15.12.2027").deadline).toBe("15.12.2027");
  });
});

describe("isoDeadline", () => {
  test("day and month take the year of the posting", () => {
    expect(isoDeadline("20.12.", "2026-12-10")).toBe("2026-12-20");
    expect(isoDeadline("10.12.", "2026-12-10")).toBe("2026-12-10");
  });

  test("a day and month before the posting date fall in the next year", () => {
    expect(isoDeadline("10.1.", "2026-12-10")).toBe("2027-01-10");
  });

  test("a given year is used as is", () => {
    expect(isoDeadline("15.12.2027", "2026-12-10")).toBe("2027-12-15");
    expect(isoDeadline("15.12.27", "2026-12-10")).toBe("2027-12-15");
  });

  test("no deadline, no posting date or an impossible date give null", () => {
    expect(isoDeadline("ohne Bewerbungsfrist", "2026-12-10")).toBeNull();
    expect(isoDeadline("no deadline", "2026-12-10")).toBeNull();
    expect(isoDeadline(null, "2026-12-10")).toBeNull();
    expect(isoDeadline("20.12.", null)).toBeNull();
    expect(isoDeadline("31.2.", "2026-12-10")).toBeNull();
  });
});

describe("parseVacancies", () => {
  test("the captured API answer", async () => {
    const cards = parseVacancies(await fixture("vacancy.json"));
    expect(cards).toHaveLength(9);
    expect(cards.every((c) => typeof c.id === "string")).toBe(true);
    expect(byId(cards, "236010").location).toBe("Berlin und Umgebung, Halle-Leipzig, ortsunabhängig");
    expect(byId(cards, "236010").date).toBe("2026-12-10");
    expect(byId(cards, "235482").url).not.toContain("utm_source");
    expect(byId(cards, "235932").title).toBe("Mitarbeit Kommunikation: Redaktion & Digitale Inhalte");
    expect(byId(cards, "236015").title).toContain("„Aufsicht der Krankenversicherung, Ambulante gesundheitliche Versorgung“");
    expect(byId(cards, "236015").deadline).toBe("2027-01-03");
    expect(byId(cards, "235727").deadline).toBe("2026-12-15");
    expect(byId(cards, "236041").deadline).toBeNull();
    expect(byId(cards, "236010").deadline).toBeNull();
    expect(byId(cards, "235727").location).toBe("Halle-Leipzig");
  });

  test("hand-built edge cases", async () => {
    const cards = parseVacancies(await fixture("vacancy-edge.json"));
    expect(cards.map((c) => c.id)).toEqual(["900001", "900004", "900005"]);
    expect(byId(cards, "900004")).toMatchObject({
      company: "Verein",
      title: "Referent*in Bildung",
      deadline: null,
      location: "Berlin und Umgebung",
    });
    expect(byId(cards, "900005").location).toBeNull();
  });

  test("postings none of which can be read are a PARSE_ERROR, not an empty result", () => {
    let error: unknown;
    try {
      parseVacancies([{ id: 1, link: "https://example.org/x" }, { id: 2, link: "https://example.org/y" }]);
    } catch (e) {
      error = e;
    }
    expect((error as CliError).code).toBe("PARSE_ERROR");
  });

  test("an empty list is no error", () => {
    expect(parseVacancies([])).toEqual([]);
  });

  test("a body that is no list is a PARSE_ERROR", () => {
    let error: unknown;
    try {
      parseVacancies({ code: "rest_no_route" });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(CliError);
    expect((error as CliError).code).toBe("PARSE_ERROR");
  });
});