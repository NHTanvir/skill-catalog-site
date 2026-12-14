import { parse } from "yaml";

export interface Parsed {
  meta: Record<string, unknown>;
  body: string;
  error?: string;
}

/** Split the frontmatter block from the body. A problem becomes `error`; it never throws. */
export function parseSkillMd(text: string): Parsed {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!match) return { meta: {}, body: text, error: "no frontmatter" };
  try {
    const data = parse(match[1] ?? "");
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      return { meta: {}, body: match[2] ?? "", error: "frontmatter is not a mapping" };
    }
    return { meta: data as Record<string, unknown>, body: match[2] ?? "" };
  } catch (error) {
    return {
      meta: {},
      body: match[2] ?? "",
      error: `invalid YAML: ${(error as Error).message.split("\n")[0]}`,
    };
  }
}
