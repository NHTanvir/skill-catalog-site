import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashBody, markDuplicates } from "./dedupe.js";
import { discover } from "./discover.js";
import { parseSkillMd } from "./frontmatter.js";
import { resolveLicense } from "./license.js";
import {
  assignPages,
  renderIndex,
  renderIndexJson,
  renderSitemap,
  renderSkillPage,
} from "./render.js";
import { defaultExec, type Exec, fetchSource, parseConfig } from "./sources.js";
import type { Config, RawSkill, Skill } from "./types.js";
import { expectedName, validateSkill } from "./validate.js";

export const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));

export function toSkill(raw: RawSkill): Skill {
  const parsed = raw.text ? parseSkillMd(raw.text) : { meta: {}, body: "", error: undefined };
  const { repo, ref } = raw.source;
  const name =
    typeof parsed.meta.name === "string" && parsed.meta.name
      ? parsed.meta.name
      : expectedName(raw.path, repo);
  const description =
    typeof parsed.meta.description === "string" ? parsed.meta.description.trim() : "";
  const flags = validateSkill(parsed.meta, parsed.error, raw.path, repo, raw.tooLarge);
  const license = resolveLicense(parsed.meta.license, raw.repoLicenseText);
  return {
    id: `${repo}@${ref ?? "HEAD"}:${raw.path}`,
    name,
    description,
    repo,
    ref: ref ?? "HEAD",
    path: raw.path,
    sha: raw.sha,
    license: license.id,
    licenseFrom: license.from,
    valid: flags.length === 0,
    flags,
    body: license.id === "unknown" ? null : parsed.body.trim(),
    bodyHash: hashBody(parsed.error ? raw.text : parsed.body),
    dupes: [],
    sameName: [],
    slug: "",
    pageDir: "",
    github: raw.source.url === undefined,
  };
}

export interface BuildOptions {
  sourcesFile: string;
  out: string;
  cache?: string;
  exec?: Exec;
  token?: string;
}

export interface BuildResult {
  skills: Skill[];
  config: Config;
}

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function build(options: BuildOptions): BuildResult {
  const config = parseConfig(readFileSync(options.sourcesFile, "utf8"));
  const exec = options.exec ?? defaultExec;
  const cache = options.cache ?? join(dirname(options.sourcesFile), ".cache");
  const skills: Skill[] = [];
  for (const source of config.sources) {
    const checkout = fetchSource(source, cache, exec, options.token);
    for (const raw of discover(checkout)) skills.push(toSkill(raw));
  }
  skills.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  markDuplicates(skills);
  assignPages(skills);
  write(join(options.out, "index.html"), renderIndex(skills, config));
  for (const skill of skills)
    write(join(options.out, skill.pageDir, "index.html"), renderSkillPage(skill));
  write(join(options.out, "index.json"), renderIndexJson(skills));
  write(join(options.out, "sitemap.xml"), renderSitemap(skills, config.baseUrl));
  for (const asset of ["app.js", "style.css"]) {
    mkdirSync(options.out, { recursive: true });
    copyFileSync(join(PACKAGE_ROOT, "web", asset), join(options.out, asset));
  }
  return { skills, config };
}
