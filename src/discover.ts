import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Checkout, RawSkill } from "./types.js";

const MAX_BYTES = 1_000_000;
const LICENSE_FILES = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "COPYING"];

/** Translate a glob (`*`, `**`, `?`) to a regular expression over posix paths. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob.charAt(i);
    if (c === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        out += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else out += "[^/]*";
    } else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

function walk(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    if (entry === ".git") continue;
    const full = join(dir, entry);
    const relative = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(full).isDirectory()) found.push(...walk(full, relative));
    else found.push(relative);
  }
  return found;
}

export function readRepoLicense(dir: string): string {
  for (const name of LICENSE_FILES) {
    const path = join(dir, name);
    if (existsSync(path)) return readFileSync(path, "utf8").slice(0, 20_000);
  }
  return "";
}

export function discover(checkout: Checkout): RawSkill[] {
  const matcher = globToRegExp(checkout.source.glob);
  const repoLicenseText = readRepoLicense(checkout.dir);
  return walk(checkout.dir)
    .filter((path) => path.endsWith("SKILL.md") && matcher.test(path))
    .map((path) => {
      const full = join(checkout.dir, path);
      const tooLarge = statSync(full).size > MAX_BYTES;
      const text = tooLarge ? "" : readFileSync(full, "utf8");
      return { source: checkout.source, sha: checkout.sha, path, text, tooLarge, repoLicenseText };
    });
}
