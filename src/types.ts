export interface Source {
  repo: string;
  ref?: string;
  glob: string;
  /** Optional clone URL; defaults to https://github.com/<repo>.git. Used for self-hosted git and tests. */
  url?: string;
}

export interface Config {
  title: string;
  baseUrl?: string;
  sources: Source[];
}

export interface Checkout {
  source: Source;
  dir: string;
  sha: string;
}

export interface RawSkill {
  source: Source;
  sha: string;
  path: string;
  text: string;
  tooLarge: boolean;
  repoLicenseText: string;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  repo: string;
  ref: string;
  path: string;
  sha: string;
  license: string;
  licenseFrom: "frontmatter" | "repository" | "none";
  valid: boolean;
  flags: string[];
  /** The SKILL.md body, only for a known license. */
  body: string | null;
  bodyHash: string;
  dupes: string[];
  sameName: string[];
  slug: string;
  pageDir: string;
  github: boolean;
}
