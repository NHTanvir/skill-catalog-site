import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { build } from "../src/build.js";
import { discover } from "../src/discover.js";
import { type Exec, fetchSource } from "../src/sources.js";
import { commit, MIT, makeRepo, put, read, skillMd, sourcesFile, tmp } from "./helpers.js";

const run = (dir: string, entries: Parameters<typeof sourcesFile>[1], extra = "") => {
  const sources = sourcesFile(dir, entries, extra);
  const out = join(dir, "dist");
  const result = build({ sourcesFile: sources, out, cache: join(dir, ".cache") });
  return { ...result, out, sources };
};

describe("sparse clone", () => {
  test("sparse clone argv: git is called with argument lists, never a shell", () => {
    const calls: { file: string; args: string[]; env?: NodeJS.ProcessEnv }[] = [];
    const exec: Exec = (file, args, env) => {
      calls.push({ file, args, env });
      return "abc123\n";
    };
    const cache = tmp();
    const source = {
      repo: "o/r",
      glob: "skills/*/SKILL.md",
      ref: "v1",
      url: "https://github.com/o/r.git;touch pwned",
    };
    const checkout = fetchSource(source, cache, exec, "tok");
    expect(checkout.sha).toBe("abc123");
    expect(calls.every((c) => c.file === "git")).toBe(true);
    expect(calls[0]?.args).toEqual([
      "clone",
      "--depth",
      "1",
      "--filter=blob:none",
      "--sparse",
      "--no-checkout",
      "--quiet",
      "--branch",
      "v1",
      "--",
      "https://github.com/o/r.git;touch pwned",
      join(cache, "o__r__v1"),
    ]);
    expect(calls[1]?.args.slice(2)).toEqual([
      "sparse-checkout",
      "set",
      "--no-cone",
      "skills/*/SKILL.md",
      "/LICENSE*",
      "/LICENCE*",
      "/COPYING*",
    ]);
    expect(calls.map((c) => c.args.join(" ")).join("\n")).not.toContain("tok");
  });

  test("a pinned commit is fetched by hash and a second build only fetches", () => {
    const sha = "a".repeat(40);
    const calls: string[][] = [];
    const exec: Exec = (_file, args) => {
      calls.push(args);
      return "deadbeef\n";
    };
    const cache = tmp();
    const source = { repo: "o/r", glob: "*/SKILL.md", ref: sha, url: "file:///nowhere" };
    fetchSource(source, cache, exec);
    expect(calls[0]?.[0]).toBe("init");
    expect(calls.some((a) => a.includes("fetch") && a.includes(sha))).toBe(true);
    put(join(cache, "o__r__" + sha, ".git", "HEAD"), "x");
    calls.length = 0;
    fetchSource(source, cache, exec);
    expect(calls[0]).toContain("sparse-checkout");
    expect(calls.some((a) => a.includes("fetch"))).toBe(true);
    expect(calls.some((a) => a.includes("clone") || a.includes("init"))).toBe(false);
  });
});

describe("real builds from git repositories", () => {
  test("discover respects the glob and only fetches matching files", () => {
    const repo = makeRepo({
      "skills/a/SKILL.md": skillMd("a"),
      "skills/deep/er/SKILL.md": skillMd("er"),
      "docs/SKILL.md": skillMd("docs"),
      "docs/big.md": "not fetched",
      LICENSE: MIT,
    });
    const dir = tmp();
    const checkout = fetchSource(
      { repo: "o/r", glob: "skills/*/SKILL.md", url: repo.url },
      join(dir, "c"),
      (f, a, e) =>
        // run git for real
        require("node:child_process").execFileSync(f, a, {
          encoding: "utf8",
          env: { ...process.env, ...e },
        }),
    );
    expect(checkout.sha).toBe(repo.sha);
    expect(discover(checkout).map((s) => s.path)).toEqual(["skills/a/SKILL.md"]);
    expect(existsSync(join(checkout.dir, "docs/big.md"))).toBe(false);
    expect(discover(checkout)[0]?.repoLicenseText).toContain("MIT License");
  });

  test("build writes pages, index.json, sitemap and assets", () => {
    const repo = makeRepo({ "skills/pdf/SKILL.md": skillMd("pdf", "Reads PDFs."), LICENSE: MIT });
    const dir = tmp();
    const { out, skills } = run(
      dir,
      [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }],
      "base_url: https://cat.example\n",
    );
    expect(skills).toHaveLength(1);
    for (const file of [
      "index.html",
      "index.json",
      "sitemap.xml",
      "app.js",
      "style.css",
      "s/o/r/pdf/index.html",
    ]) {
      expect(existsSync(join(out, file)), file).toBe(true);
    }
    const index = JSON.parse(read(join(out, "index.json")));
    expect(index[0]).toMatchObject({
      name: "pdf",
      repo: "o/r",
      path: "skills/pdf/SKILL.md",
      sha: repo.sha,
      license: "MIT",
      valid: true,
      dupes: [],
    });
    expect(Object.keys(index[0])).toEqual([
      "name",
      "description",
      "repo",
      "ref",
      "path",
      "sha",
      "license",
      "valid",
      "flags",
      "dupes",
      "same_name",
      "page",
      "install",
    ]);
  });

  test("sitemap lists every skill page", () => {
    const repo = makeRepo({
      "skills/a/SKILL.md": skillMd("a"),
      "skills/b/SKILL.md": skillMd("b"),
      LICENSE: MIT,
    });
    const { out, skills } = run(
      tmp(),
      [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }],
      "base_url: https://cat.example/\n",
    );
    const sitemap = read(join(out, "sitemap.xml"));
    expect(sitemap).toContain("<loc>https://cat.example/</loc>");
    for (const s of skills)
      expect(sitemap).toContain(`<loc>https://cat.example/${s.pageDir}/</loc>`);
    expect((sitemap.match(/<loc>/g) ?? []).length).toBe(3);
  });

  test("broken YAML becomes a flag and the build continues", () => {
    const repo = makeRepo({
      "skills/ok/SKILL.md": skillMd("ok"),
      "skills/broken/SKILL.md": "---\nname: [oops\n---\nbody",
      "skills/nofm/SKILL.md": "# just markdown",
      LICENSE: MIT,
    });
    const { skills } = run(tmp(), [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    const byName = Object.fromEntries(skills.map((s) => [s.path, s]));
    expect(byName["skills/ok/SKILL.md"]?.valid).toBe(true);
    expect(byName["skills/broken/SKILL.md"]).toMatchObject({
      valid: false,
      flags: ["invalid-yaml"],
      name: "broken",
    });
    expect(byName["skills/nofm/SKILL.md"]?.flags).toEqual(["no-frontmatter"]);
  });

  test("name and folder mismatch is flagged", () => {
    const repo = makeRepo({ "skills/folder/SKILL.md": skillMd("other"), LICENSE: MIT });
    const { skills } = run(tmp(), [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    expect(skills[0]?.flags).toEqual(["name-mismatch"]);
  });

  test("identical bodies in two repositories are grouped and a same-name conflict is flagged", () => {
    const first = makeRepo({
      "skills/pdf/SKILL.md": skillMd("pdf", "A.", "", "same body\n"),
      "skills/x/SKILL.md": skillMd("x", "X.", "", "one\n"),
      LICENSE: MIT,
    });
    const second = makeRepo({
      "skills/pdf/SKILL.md": skillMd("pdf", "A.", "", "same body\n"),
      "skills/x/SKILL.md": skillMd("x", "X.", "", "two\n"),
      LICENSE: MIT,
    });
    const { skills, out } = run(tmp(), [
      { repo: "a/one", url: first.url, glob: "skills/*/SKILL.md" },
      { repo: "b/two", url: second.url, glob: "skills/*/SKILL.md" },
    ]);
    const pdfs = skills.filter((s) => s.name === "pdf");
    expect(pdfs[0]?.dupes).toEqual([pdfs[1]?.id]);
    const xs = skills.filter((s) => s.name === "x");
    expect(xs[0]?.dupes).toEqual([]);
    expect(xs[0]?.sameName).toEqual([xs[1]?.id]);
    const uniqueFlag = (name: string) =>
      read(join(out, "index.html")).includes(`data-name="${name}"`);
    expect(uniqueFlag("pdf")).toBe(true);
    expect(read(join(out, "index.html"))).toContain('data-unique="0"');
  });

  test("unknown license hides the body, a known license shows it", () => {
    const open = makeRepo({
      "skills/open/SKILL.md": skillMd("open", "Open.", "", "VISIBLE BODY TEXT\n"),
      LICENSE: MIT,
    });
    const closed = makeRepo({
      "skills/closed/SKILL.md": skillMd("closed", "Closed.", "", "SECRET BODY TEXT\n"),
      LICENSE: "All rights reserved.",
    });
    const { out, skills } = run(tmp(), [
      { repo: "a/open", url: open.url, glob: "skills/*/SKILL.md" },
      { repo: "b/closed", url: closed.url, glob: "skills/*/SKILL.md" },
    ]);
    const page = (name: string) =>
      read(join(out, skills.find((s) => s.name === name)?.pageDir ?? "", "index.html"));
    expect(page("open")).toContain("VISIBLE BODY TEXT");
    expect(page("closed")).not.toContain("SECRET BODY TEXT");
    expect(page("closed")).toContain("license of this skill is unknown");
    expect(skills.find((s) => s.name === "closed")?.body).toBeNull();
  });

  test("frontmatter license beats the repository license", () => {
    const repo = makeRepo({
      "skills/a/SKILL.md": skillMd("a", "A.", "license: Apache-2.0\n"),
      LICENSE: "All rights reserved.",
    });
    const { skills } = run(tmp(), [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    expect(skills[0]).toMatchObject({ license: "Apache-2.0", licenseFrom: "frontmatter" });
  });

  test("render escapes script in description and in names", () => {
    const repo = makeRepo({
      "skills/x/SKILL.md":
        '---\nname: x\ndescription: "<script>alert(1)</script> & <img src=x onerror=alert(2)>"\n---\n<script>alert(3)</script>\n',
      LICENSE: MIT,
    });
    const { out, skills } = run(tmp(), [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    for (const file of ["index.html", join(skills[0]?.pageDir ?? "", "index.html")]) {
      const html = read(join(out, file));
      expect(html).not.toContain("<script>alert");
      expect(html).not.toContain("<img src=x");
      expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect((html.match(/<script/g) ?? []).length).toBe(1);
    }
  });

  test("install command pinned to the commit", () => {
    const repo = makeRepo({ "skills/pdf/SKILL.md": skillMd("pdf"), LICENSE: MIT });
    const { skills } = run(tmp(), [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    expect(skills[0]?.github).toBe(false);
    const github = makeRepo({ "skills/pdf/SKILL.md": skillMd("pdf"), LICENSE: MIT });
    const dir = tmp();
    const sources = join(dir, "sources.yaml");
    put(
      sources,
      `sources:\n  - repo: o/r\n    glob: "skills/*/SKILL.md"\n    url: ${github.url}\n`,
    );
    // A GitHub-hosted source is one without a custom url; render its commands directly.
    return import("../src/render.js").then(({ installCommands }) => {
      const commands = installCommands({
        ...(skills[0] as NonNullable<(typeof skills)[0]>),
        github: true,
      });
      expect(commands[0]).toBe(
        `gh skill install o/r skills/pdf/SKILL.md --agent claude-code --pin ${repo.sha}`,
      );
      expect(commands.every((c) => c.includes("--pin") || c.startsWith("npx skills add"))).toBe(
        true,
      );
      expect(commands.at(-1)).toBe("npx skills add o/r --skill pdf");
      expect(installCommands(skills[0] as NonNullable<(typeof skills)[0]>)).toEqual([]);
    });
  });

  test("a rebuild picks up a new commit through the cache", () => {
    const repo = makeRepo({ "skills/a/SKILL.md": skillMd("a"), LICENSE: MIT });
    const dir = tmp();
    const first = run(dir, [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    expect(first.skills).toHaveLength(1);
    const next = commit(repo, { "skills/b/SKILL.md": skillMd("b") });
    const second = run(dir, [{ repo: "o/r", url: repo.url, glob: "skills/*/SKILL.md" }]);
    expect(second.skills.map((s) => s.name)).toEqual(["a", "b"]);
    expect(second.skills[0]?.sha).toBe(next.sha);
    expect(readFileSync(join(second.out, "index.json"), "utf8")).toContain(next.sha);
  });

  test("skills whose slugs clash get distinct, safe page folders", () => {
    const repo = makeRepo({
      "skills/x/SKILL.md": skillMd("same"),
      "other/x/SKILL.md": skillMd("same"),
      LICENSE: MIT,
    });
    const { skills, out } = run(tmp(), [{ repo: "o/r", url: repo.url, glob: "**/SKILL.md" }]);
    const dirs = skills.map((s) => s.pageDir);
    expect(new Set(dirs).size).toBe(2);
    for (const dir of dirs) {
      expect(dir).toMatch(/^s\/o\/r\/same(-[0-9a-f]{6})?$/);
      expect(existsSync(join(out, dir, "index.html"))).toBe(true);
    }
  });
});
