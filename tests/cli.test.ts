import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { run } from "../src/run.js";
import { MIT, makeRepo, put, skillMd, tmp } from "./helpers.js";

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) }, out, err };
}

describe("cli", () => {
  test("build from a sources file", () => {
    const repo = makeRepo({ "skills/pdf/SKILL.md": skillMd("pdf"), LICENSE: MIT });
    const dir = tmp();
    put(
      join(dir, "sources.yaml"),
      `sources:\n  - repo: o/r\n    glob: "skills/*/SKILL.md"\n    url: ${repo.url}\n`,
    );
    const t = io();
    const code = run(
      ["build", "--sources", join(dir, "sources.yaml"), "--out", join(dir, "dist")],
      t.io,
    );
    expect(code).toBe(0);
    expect(t.out[0]).toBe(`built 1 skills (0 flagged invalid) into ${join(dir, "dist")}`);
  });

  test("usage and config errors", () => {
    const t = io();
    expect(run([], t.io)).toBe(2);
    expect(run(["--help"], t.io)).toBe(0);
    expect(run(["frobnicate"], t.io)).toBe(2);
    expect(run(["--bogus"], t.io)).toBe(2);
    expect(run(["serve", "--port", "abc"], t.io)).toBe(2);
    const dir = tmp();
    put(join(dir, "bad.yaml"), "sources: []\n");
    expect(run(["build", "--sources", join(dir, "bad.yaml")], t.io)).toBe(2);
    expect(t.err.at(-1)).toMatch(/non-empty list/);
    expect(run(["build", "--sources", join(dir, "missing.yaml")], t.io)).toBe(1);
  });
});
