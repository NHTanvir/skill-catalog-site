import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const tmp = (): string => mkdtempSync(join(tmpdir(), "scs-test-"));

export function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export const skillMd = (
  name: string,
  description = "Does a thing.",
  extra = "",
  body = `# ${name}\n`,
): string => `---\nname: ${name}\ndescription: ${description}\n${extra}---\n${body}`;

const git = (dir: string, ...args: string[]): string =>
  execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    encoding: "utf8",
  }).trim();

export interface Repo {
  dir: string;
  url: string;
  sha: string;
}

/** Create a git repository with the given files and commit them. */
export function makeRepo(files: Record<string, string>, dir = join(tmp(), "repo")): Repo {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  return commit({ dir, url: `file://${dir}`, sha: "" }, files);
}

export function commit(repo: Repo, files: Record<string, string>): Repo {
  for (const [path, text] of Object.entries(files)) put(join(repo.dir, path), text);
  git(repo.dir, "add", ".");
  git(repo.dir, "commit", "-q", "-m", "change");
  return { ...repo, sha: git(repo.dir, "rev-parse", "HEAD") };
}

export const MIT =
  "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software.";

export function sourcesFile(
  dir: string,
  entries: { repo: string; url: string; glob: string; ref?: string }[],
  extra = "",
): string {
  const items = entries
    .map(
      (e) =>
        `  - repo: ${e.repo}\n    url: ${e.url}\n    glob: "${e.glob}"${e.ref ? `\n    ref: ${e.ref}` : ""}`,
    )
    .join("\n");
  const path = join(dir, "sources.yaml");
  put(path, `title: Test skills\n${extra}sources:\n${items}\n`);
  return path;
}

export const read = (path: string): string => readFileSync(path, "utf8");
