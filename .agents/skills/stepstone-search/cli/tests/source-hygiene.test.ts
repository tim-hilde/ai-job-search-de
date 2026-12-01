import { expect, test } from "bun:test";
import { join } from "path";

const INVISIBLE = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/u;

test("no source or test file contains a literal invisible character", async () => {
  const offenders: string[] = [];
  for (const dir of ["../src", "."]) {
    for await (const file of new Bun.Glob("**/*.ts").scan({ cwd: join(import.meta.dir, dir) })) {
      const text = await Bun.file(join(import.meta.dir, dir, file)).text();
      text.split("\n").forEach((line, i) => {
        if (INVISIBLE.test(line)) offenders.push(`${dir}/${file}:${i + 1}`);
      });
    }
  }
  expect(offenders).toEqual([]);
});
