import { expect, test } from "bun:test";
import { join } from "path";

const INVISIBLE = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]|[\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/u;

test("no source or test file contains an invisible character literally", async () => {
  const offenders: string[] = [];
  for await (const file of new Bun.Glob("{src,tests}/**/*.ts").scan(join(import.meta.dir, ".."))) {
    const lines = (await Bun.file(join(import.meta.dir, "..", file)).text()).split("\n");
    lines.forEach((line, i) => {
      if (INVISIBLE.test(line)) offenders.push(`${file}:${i + 1}`);
    });
  }
  expect(offenders).toEqual([]);
});
