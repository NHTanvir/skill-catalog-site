import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { Checkout, Config, Source } from "./types.js";

export type Exec = (file: string, args: string[], env?: NodeJS.ProcessEnv) => string;

export const defaultExec: Exec = (file, args, env) =>
  execFileSync(file, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...env },
  });

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const REF = /^[A-Za-z0-9][A-Za-z0-9._/@-]*$/;
const SHA = /^[0-9a-f]{40}$/;
const LICENSE_PATTERNS = ["/LICENSE*", "/LICENCE*", "/COPYING*"];

export class ConfigError extends Error {}

export function parseConfig(text: string): Config {
  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    throw new ConfigError(`sources file is not valid YAML: ${(error as Error).message}`);
  }
  if (typeof data !== "object" || data === null)
    throw new ConfigError("sources file must be a mapping");
  const record = data as Record<string, unknown>;
  const list = record.sources;
  if (!Array.isArray(list) || list.length === 0)
    throw new ConfigError("sources must be a non-empty list");
  const sources = list.map((item, index): Source => {
    const entry = (item ?? {}) as Record<string, unknown>;
    const where = `sources[${index}]`;
    if (typeof entry.repo !== "string" || !REPO.test(entry.repo)) {
      throw new ConfigError(`${where}.repo must look like owner/name`);
    }
    if (
      typeof entry.glob !== "string" ||
      !entry.glob ||
      entry.glob.startsWith("/") ||
      entry.glob.includes("..")
    ) {
      throw new ConfigError(`${where}.glob must be a relative pattern such as skills/*/SKILL.md`);
    }
    if (entry.ref !== undefined && (typeof entry.ref !== "string" || !REF.test(entry.ref))) {
      throw new ConfigError(`${where}.ref is not a valid branch, tag or commit`);
    }
    if (entry.url !== undefined && (typeof entry.url !== "string" || entry.url.startsWith("-"))) {
      throw new ConfigError(`${where}.url is not a valid git URL`);
    }
    return {
      repo: entry.repo,
      glob: entry.glob,
      ref: entry.ref as string | undefined,
      url: entry.url as string | undefined,
    };
  });
  const baseUrl =
    typeof record.base_url === "string" ? record.base_url.replace(/\/+$/, "") : undefined;
  return {
    title: typeof record.title === "string" ? record.title : "Agent skills",
    baseUrl,
    sources,
  };
}

export const cloneUrl = (source: Source): string =>
  source.url ?? `https://github.com/${source.repo}.git`;

export function cacheName(source: Source): string {
  const ref = (source.ref ?? "HEAD").replace(/[^A-Za-z0-9.-]/g, "-");
  return `${source.repo.replace("/", "__")}__${ref}`;
}

/** Credentials go in through the environment so they never appear in a process list. */
export function authEnv(url: string, token: string | undefined): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { GIT_TERMINAL_PROMPT: "0" };
  if (token && url.startsWith("https://github.com/")) {
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.https://github.com/.extraheader";
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;
  }
  return env;
}

/** Sparse, shallow, blobless fetch of only the files the glob matches plus the license files. */
export function fetchSource(
  source: Source,
  cacheRoot: string,
  exec: Exec,
  token?: string,
): Checkout {
  const url = cloneUrl(source);
  const dir = join(cacheRoot, cacheName(source));
  const env = authEnv(url, token);
  const git = (args: string[]): string => exec("git", args, env);
  const inDir = (...args: string[]): string => git(["-C", dir, ...args]);
  const ref = source.ref;
  const pinned = ref !== undefined && SHA.test(ref);
  mkdirSync(cacheRoot, { recursive: true });
  if (!existsSync(join(dir, ".git"))) {
    if (pinned) {
      git(["init", "--quiet", dir]);
      inDir("remote", "add", "origin", url);
    } else {
      const branch = ref ? ["--branch", ref] : [];
      git([
        "clone",
        "--depth",
        "1",
        "--filter=blob:none",
        "--sparse",
        "--no-checkout",
        "--quiet",
        ...branch,
        "--",
        url,
        dir,
      ]);
    }
    inDir("sparse-checkout", "set", "--no-cone", source.glob, ...LICENSE_PATTERNS);
    if (pinned) inDir("fetch", "--depth", "1", "--filter=blob:none", "--quiet", "origin", ref);
    inDir("checkout", "--quiet", "--force", pinned ? "FETCH_HEAD" : "HEAD");
  } else {
    inDir("sparse-checkout", "set", "--no-cone", source.glob, ...LICENSE_PATTERNS);
    inDir("fetch", "--depth", "1", "--filter=blob:none", "--quiet", "origin", ref ?? "HEAD");
    inDir("checkout", "--quiet", "--force", "FETCH_HEAD");
  }
  return { source, dir, sha: inDir("rev-parse", "HEAD").trim() };
}
