export const KNOWN = [
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "CC-BY-4.0",
  "CC0-1.0",
  "MPL-2.0",
  "Unlicense",
  "GPL-2.0",
  "GPL-3.0",
  "LGPL-3.0",
  "AGPL-3.0",
] as const;

const ALIASES: Record<string, string> = {
  "apache 2.0": "Apache-2.0",
  "apache-2": "Apache-2.0",
  "apache license 2.0": "Apache-2.0",
  "mit license": "MIT",
  "bsd-3": "BSD-3-Clause",
  "bsd 3-clause": "BSD-3-Clause",
  "cc by 4.0": "CC-BY-4.0",
  "cc-by-4": "CC-BY-4.0",
};

export function normalizeSpdx(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  const exact = KNOWN.find((id) => id.toLowerCase() === text.toLowerCase());
  return exact ?? ALIASES[text.toLowerCase()] ?? null;
}

/** Recognise a license from the text of a LICENSE file. */
export function sniff(text: string): string | null {
  const t = text.replace(/\s+/g, " ");
  if (/GNU AFFERO GENERAL PUBLIC LICENSE/i.test(t)) return "AGPL-3.0";
  if (/GNU LESSER GENERAL PUBLIC LICENSE/i.test(t)) return "LGPL-3.0";
  if (/GNU GENERAL PUBLIC LICENSE/i.test(t)) return /Version 2\b/i.test(t) ? "GPL-2.0" : "GPL-3.0";
  if (/Apache License,? Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/Mozilla Public License,? (?:Version |v\.? ?)2\.0/i.test(t)) return "MPL-2.0";
  if (/Creative Commons Attribution 4\.0/i.test(t)) return "CC-BY-4.0";
  if (/CC0 1\.0|Creative Commons Zero/i.test(t)) return "CC0-1.0";
  if (/free and unencumbered software/i.test(t)) return "Unlicense";
  if (
    /Permission to use, copy, modify, and\/or distribute this software for any purpose with or without fee/i.test(
      t,
    )
  ) {
    return "ISC";
  }
  if (/Redistribution and use in source and binary forms/i.test(t)) {
    return /Neither the name of/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  }
  if (/Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(t))
    return "MIT";
  return null;
}

export interface Resolved {
  id: string;
  from: "frontmatter" | "repository" | "none";
}

/** Frontmatter wins, then the repository's LICENSE file, then unknown. */
export function resolveLicense(frontmatter: unknown, repoLicenseText: string): Resolved {
  const declared = normalizeSpdx(frontmatter);
  if (declared) return { id: declared, from: "frontmatter" };
  const found = sniff(repoLicenseText);
  if (found) return { id: found, from: "repository" };
  return { id: "unknown", from: "none" };
}
