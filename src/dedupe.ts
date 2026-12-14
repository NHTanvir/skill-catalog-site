import { createHash } from "node:crypto";
import type { Skill } from "./types.js";

export function hashBody(text: string): string {
  return createHash("sha256").update(text.replace(/\r\n/g, "\n").trim()).digest("hex");
}

/** Mark skills that share a body (copies) or a name with a different body (conflicts). */
export function markDuplicates(skills: Skill[]): void {
  const byHash = new Map<string, Skill[]>();
  const byName = new Map<string, Skill[]>();
  for (const skill of skills) {
    byHash.set(skill.bodyHash, [...(byHash.get(skill.bodyHash) ?? []), skill]);
    const key = skill.name.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), skill]);
  }
  for (const skill of skills) {
    skill.dupes = (byHash.get(skill.bodyHash) ?? [])
      .filter((s) => s.id !== skill.id)
      .map((s) => s.id);
    skill.sameName = (byName.get(skill.name.toLowerCase()) ?? [])
      .filter((s) => s.id !== skill.id && s.bodyHash !== skill.bodyHash)
      .map((s) => s.id);
  }
}
