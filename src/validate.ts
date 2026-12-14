export const MAX_DESCRIPTION = 1024;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Folder that should equal the skill name: the parent folder, or the repo name for a root SKILL.md. */
export function expectedName(path: string, repo: string): string {
  const parts = path.split("/");
  return parts.length > 1 ? (parts[parts.length - 2] ?? "") : (repo.split("/")[1] ?? "");
}

export function validateSkill(
  meta: Record<string, unknown>,
  parseError: string | undefined,
  path: string,
  repo: string,
  tooLarge: boolean,
): string[] {
  const flags: string[] = [];
  if (tooLarge) flags.push("too-large");
  if (parseError)
    flags.push(parseError.startsWith("invalid YAML") ? "invalid-yaml" : "no-frontmatter");
  const { name, description } = meta;
  if (typeof name !== "string" || !name) {
    if (!parseError) flags.push("missing-name");
  } else {
    if (!NAME.test(name) || name.length > 64) flags.push("bad-name");
    if (name !== expectedName(path, repo)) flags.push("name-mismatch");
  }
  if (typeof description !== "string" || !description.trim()) {
    if (!parseError) flags.push("missing-description");
  } else if (description.length > MAX_DESCRIPTION) flags.push("description-too-long");
  return [...new Set(flags)];
}
