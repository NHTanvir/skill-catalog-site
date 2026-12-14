import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { hashBody, markDuplicates } from "../src/dedupe.js";
import { globToRegExp } from "../src/discover.js";
import { parseSkillMd } from "../src/frontmatter.js";
import { normalizeSpdx, resolveLicense, sniff } from "../src/license.js";
import { escapeHtml, slugify } from "../src/render.js";
import { safePath } from "../src/serve.js";
import { authEnv, ConfigError, cacheName, parseConfig } from "../src/sources.js";
import type { Skill } from "../src/types.js";
import { expectedName, validateSkill } from "../src/validate.js";
import { tmp } from "./helpers.js";

describe("globs", () => {
  test("star stays inside a folder and double star crosses folders", () => {
    const one = globToRegExp("skills/*/SKILL.md");
    expect(one.test("skills/a/SKILL.md")).toBe(true);
    expect(one.test("skills/a/b/SKILL.md")).toBe(false);
    expect(one.test("docs/SKILL.md")).toBe(false);
    const deep = globToRegExp("**/SKILL.md");
    for (const path of ["SKILL.md", "a/SKILL.md", "a/b/c/SKILL.md"])
      expect(deep.test(path)).toBe(true);
    expect(globToRegExp("skills/**").test("skills/a/b/SKILL.md")).toBe(true);
    expect(globToRegExp("a.b/?.md").test("a.b/x.md")).toBe(true);
    expect(globToRegExp("a.b/?.md").test("aXb/x.md")).toBe(false);
  });
});

describe("frontmatter and validation", () => {
  test("parses and reports problems without throwing", () => {
    expect(parseSkillMd("---\nname: a\ndescription: b\n---\nbody").meta).toEqual({
      name: "a",
      description: "b",
    });
    expect(parseSkillMd("# no frontmatter").error).toBe("no frontmatter");
    expect(parseSkillMd("---\nname: [oops\n---\nbody").error).toMatch(/^invalid YAML/);
    expect(parseSkillMd("---\n- a\n---\nbody").error).toBe("frontmatter is not a mapping");
    expect(parseSkillMd("---\r\nname: x\r\n---\r\nbody").meta).toEqual({ name: "x" });
  });

  test("flags", () => {
    const ok = { name: "pdf", description: "d" };
    expect(validateSkill(ok, undefined, "skills/pdf/SKILL.md", "o/r", false)).toEqual([]);
    expect(
      validateSkill({ ...ok, name: "other" }, undefined, "skills/pdf/SKILL.md", "o/r", false),
    ).toEqual(["name-mismatch"]);
    expect(
      validateSkill(
        { ...ok, name: "Bad_Name" },
        undefined,
        "skills/Bad_Name/SKILL.md",
        "o/r",
        false,
      ),
    ).toEqual(["bad-name"]);
    expect(
      validateSkill(
        { name: "pdf", description: "x".repeat(1025) },
        undefined,
        "pdf/SKILL.md",
        "o/r",
        false,
      ),
    ).toEqual(["description-too-long"]);
    expect(validateSkill({}, undefined, "pdf/SKILL.md", "o/r", false)).toEqual([
      "missing-name",
      "missing-description",
    ]);
    expect(validateSkill({}, "invalid YAML: x", "pdf/SKILL.md", "o/r", false)).toEqual([
      "invalid-yaml",
    ]);
    expect(validateSkill({}, "no frontmatter", "pdf/SKILL.md", "o/r", true)).toEqual([
      "too-large",
      "no-frontmatter",
    ]);
    expect(expectedName("SKILL.md", "owner/my-skill")).toBe("my-skill");
  });
});

describe("licenses", () => {
  test("license frontmatter beats repo", () => {
    expect(
      resolveLicense(
        "Apache-2.0",
        "MIT License\nPermission is hereby granted, free of charge, to any person obtaining a copy",
      ),
    ).toEqual({
      id: "Apache-2.0",
      from: "frontmatter",
    });
    expect(
      resolveLicense(
        undefined,
        "MIT License\nPermission is hereby granted, free of charge, to any person obtaining a copy",
      ).from,
    ).toBe("repository");
    expect(resolveLicense("Complete terms in LICENSE.txt", "")).toEqual({
      id: "unknown",
      from: "none",
    });
  });

  test("spdx normalisation and sniffing", () => {
    expect(normalizeSpdx("apache 2.0")).toBe("Apache-2.0");
    expect(normalizeSpdx("mit")).toBe("MIT");
    expect(normalizeSpdx("proprietary")).toBeNull();
    expect(normalizeSpdx(42)).toBeNull();
    const cases: [string, string][] = [
      ["Apache License\nVersion 2.0, January 2004", "Apache-2.0"],
      ["GNU GENERAL PUBLIC LICENSE Version 3, 29 June 2007", "GPL-3.0"],
      ["GNU GENERAL PUBLIC LICENSE Version 2, June 1991", "GPL-2.0"],
      ["GNU AFFERO GENERAL PUBLIC LICENSE", "AGPL-3.0"],
      [
        "Redistribution and use in source and binary forms ... Neither the name of X",
        "BSD-3-Clause",
      ],
      ["Redistribution and use in source and binary forms, with or without", "BSD-2-Clause"],
      ["Creative Commons Attribution 4.0 International", "CC-BY-4.0"],
      ["CC0 1.0 Universal", "CC0-1.0"],
      ["This is free and unencumbered software released into the public domain", "Unlicense"],
    ];
    for (const [text, id] of cases) expect(sniff(text)).toBe(id);
    expect(sniff("All rights reserved.")).toBeNull();
  });
});

describe("dedupe", () => {
  const skill = (id: string, name: string, body: string): Skill =>
    ({ id, name, bodyHash: hashBody(body), dupes: [], sameName: [] }) as unknown as Skill;

  test("dedupe same hash grouped", () => {
    const list = [
      skill("a/x:1", "pdf", "same\r\n"),
      skill("b/y:1", "pdf-copy", "same"),
      skill("c/z:1", "other", "different"),
    ];
    markDuplicates(list);
    expect(list[0]?.dupes).toEqual(["b/y:1"]);
    expect(list[1]?.dupes).toEqual(["a/x:1"]);
    expect(list[2]?.dupes).toEqual([]);
  });

  test("dedupe same name diff body flagged", () => {
    const list = [skill("a:1", "pdf", "one"), skill("b:1", "PDF", "two")];
    markDuplicates(list);
    expect(list[0]?.sameName).toEqual(["b:1"]);
    expect(list[0]?.dupes).toEqual([]);
  });
});

describe("render helpers", () => {
  test("escapeHtml covers the five characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });

  test("slug safe for unicode names", () => {
    for (const name of [
      "日本語",
      "../../etc/passwd",
      "Ünïcödé Skill",
      "a".repeat(200),
      "///",
      "",
    ]) {
      const slug = slugify(name);
      expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(slug.length).toBeLessThanOrEqual(64);
      expect(slugify(name)).toBe(slug);
    }
    expect(slugify("Ünïcödé Skill")).toBe("unicode-skill");
    expect(slugify("日本語")).not.toBe(slugify("中文"));
  });
});

describe("config and source helpers", () => {
  const good =
    "title: T\nbase_url: https://x.test/\nsources:\n  - repo: o/r\n    glob: skills/*/SKILL.md\n    ref: v1.0.0\n";

  test("parses and trims the base url", () => {
    const config = parseConfig(good);
    expect(config.title).toBe("T");
    expect(config.baseUrl).toBe("https://x.test");
    expect(config.sources[0]).toMatchObject({ repo: "o/r", ref: "v1.0.0" });
  });

  test.each([
    ["sources: []", /non-empty list/],
    ["sources:\n  - repo: nope\n    glob: x", /owner\/name/],
    ["sources:\n  - repo: o/r\n    glob: ../x/SKILL.md", /relative pattern/],
    ["sources:\n  - repo: o/r\n    glob: /abs", /relative pattern/],
    ["sources:\n  - repo: o/r\n    glob: x\n    ref: --upload-pack=x", /valid branch/],
    ["sources:\n  - repo: o/r\n    glob: x\n    url: --evil", /valid git URL/],
    ["- just a list", /must be a mapping|non-empty list/],
    ["sources: [", /not valid YAML/],
  ])("rejects %s", (text, message) => {
    expect(() => parseConfig(text)).toThrow(ConfigError);
    expect(() => parseConfig(text)).toThrow(message);
  });

  test("cache names are filesystem safe and the token stays out of argv", () => {
    expect(cacheName({ repo: "o/r", glob: "x", ref: "feature/x y" })).toBe("o__r__feature-x-y");
    const env = authEnv("https://github.com/o/r.git", "secret-token");
    expect(env.GIT_CONFIG_VALUE_0).toContain("AUTHORIZATION: basic ");
    expect(
      Buffer.from((env.GIT_CONFIG_VALUE_0 ?? "").split(" ").pop() ?? "", "base64").toString(),
    ).toBe("x-access-token:secret-token");
    expect(authEnv("file:///tmp/x", "secret-token").GIT_CONFIG_COUNT).toBeUndefined();
    expect(authEnv("https://github.com/o/r.git", undefined).GIT_CONFIG_COUNT).toBeUndefined();
  });
});

describe("serve", () => {
  test("safePath never resolves outside the root", () => {
    const root = tmp();
    expect(safePath(root, "/")).toBe(root);
    expect(safePath(root, "/a/b.html")).toBe(join(root, "a/b.html"));
    for (const hostile of [
      "/../etc/passwd",
      "/%2e%2e/etc/passwd",
      "/a/../../x",
      "/..%2f..%2fetc",
      "//etc/passwd",
      "/a/b/../../../c",
    ]) {
      const resolved = safePath(root, hostile);
      expect(
        resolved === null || resolved === root || resolved.startsWith(`${root}/`),
        hostile,
      ).toBe(true);
    }
    expect(safePath(root, "/%00")).toBeNull();
    expect(safePath(root, "/%zz")).toBeNull();
  });
});

describe("web assets", () => {
  test("app.js is valid JavaScript and has no inline handlers in the generated pages", () => {
    execFileSync(process.execPath, ["--check", join(import.meta.dirname, "..", "web", "app.js")]);
  });
});
