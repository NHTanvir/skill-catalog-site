import { createHash } from "node:crypto";
import type { Config, Skill } from "./types.js";

export const AGENTS = ["claude-code", "codex", "cursor", "gemini-cli", "github-copilot"];

/** The one place every untrusted string goes through before it reaches HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function slugify(text: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return slug || `skill-${createHash("sha256").update(text).digest("hex").slice(0, 6)}`;
}

const short = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Give every skill a stable, safe page folder; a clash gets a short hash, never a traversal. */
export function assignPages(skills: Skill[]): void {
  const taken = new Set<string>();
  for (const skill of skills) {
    const [owner = "", repo = ""] = skill.repo.split("/");
    const base = `s/${slugify(owner)}/${slugify(repo)}/${slugify(skill.name)}`;
    let dir = base;
    if (taken.has(dir))
      dir = `${base}-${createHash("sha256").update(skill.id).digest("hex").slice(0, 6)}`;
    taken.add(dir);
    skill.slug = dir.split("/").pop() ?? "";
    skill.pageDir = dir;
  }
}

export function installCommands(skill: Skill): string[] {
  if (!skill.github) return [];
  const lines = AGENTS.map(
    (agent) => `gh skill install ${skill.repo} ${skill.path} --agent ${agent} --pin ${skill.sha}`,
  );
  if (skill.valid) lines.push(`npx skills add ${skill.repo} --skill ${skill.name}`);
  return lines;
}

const badge = (text: string, kind: string): string =>
  `<span class="badge ${kind}">${escapeHtml(text)}</span>`;

function badges(skill: Skill): string {
  const items = [badge(skill.license, skill.license === "unknown" ? "warn" : "ok")];
  items.push(skill.valid ? badge("valid", "ok") : badge("invalid", "bad"));
  for (const flag of skill.flags) items.push(badge(flag, "bad"));
  if (skill.dupes.length) items.push(badge(`duplicate x${skill.dupes.length}`, "warn"));
  if (skill.sameName.length) items.push(badge("same name, different content", "warn"));
  return items.join(" ");
}

const SECURITY =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' data:\">";

function layout(title: string, root: string, body: string, description = ""): string {
  const meta = description
    ? `<meta name="description" content="${escapeHtml(short(description, 160))}">`
    : "";
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">${SECURITY}${meta}` +
    `<title>${escapeHtml(title)}</title><link rel="stylesheet" href="${root}style.css"></head>` +
    `<body>${body}<script src="${root}app.js" defer></script></body></html>\n`
  );
}

export function renderIndex(skills: Skill[], config: Config): string {
  const sources = [...new Set(skills.map((s) => s.repo))].sort();
  const licenses = [...new Set(skills.map((s) => s.license))].sort();
  const options = (values: string[]): string =>
    values.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
  const cards = skills
    .map(
      (s) =>
        `<li class="card" data-name="${escapeHtml(s.name)}" data-desc="${escapeHtml(s.description.toLowerCase())}" ` +
        `data-source="${escapeHtml(s.repo)}" data-license="${escapeHtml(s.license)}" ` +
        `data-valid="${s.valid ? 1 : 0}" data-unique="${s.dupes.length || s.sameName.length ? 0 : 1}">` +
        `<h2><a href="${escapeHtml(s.pageDir)}/">${escapeHtml(s.name)}</a></h2>` +
        `<p>${escapeHtml(short(s.description, 300))}</p>` +
        `<p class="meta">${escapeHtml(s.repo)} · ${badges(s)}</p></li>`,
    )
    .join("");
  const body =
    `<header><h1>${escapeHtml(config.title)}</h1><p><span id="count">${skills.length}</span> of ${skills.length} skills</p>` +
    `<div class="controls"><input id="q" type="search" placeholder="Search skills" aria-label="Search skills">` +
    `<select id="source" aria-label="Source"><option value="">All sources</option>${options(sources)}</select>` +
    `<select id="license" aria-label="License"><option value="">Any license</option>${options(licenses)}</select>` +
    `<label><input id="valid" type="checkbox"> Valid only</label>` +
    `<label><input id="unique" type="checkbox"> Unique only</label></div></header>` +
    `<ul id="list" class="list">${cards}</ul>`;
  return layout(config.title, "", body, `${config.title}: a searchable catalog of agent skills`);
}

export function renderSkillPage(skill: Skill): string {
  const root = "../".repeat(skill.pageDir.split("/").length);
  const blob = `https://github.com/${skill.repo}/blob/${skill.sha}/${skill.path}`;
  const provenance = skill.github
    ? `<tr><th>Repository</th><td><a href="https://github.com/${escapeHtml(skill.repo)}">${escapeHtml(skill.repo)}</a></td></tr>` +
      `<tr><th>File</th><td><a href="${escapeHtml(blob)}">${escapeHtml(skill.path)}</a></td></tr>`
    : `<tr><th>Repository</th><td>${escapeHtml(skill.repo)}</td></tr><tr><th>File</th><td>${escapeHtml(skill.path)}</td></tr>`;
  const rows =
    provenance +
    `<tr><th>Commit</th><td><code>${escapeHtml(skill.sha)}</code></td></tr>` +
    `<tr><th>License</th><td>${escapeHtml(skill.license)} (${escapeHtml(skill.licenseFrom)})</td></tr>`;
  const commands = installCommands(skill)
    .map(
      (c) =>
        `<div class="cmd"><pre>${escapeHtml(c)}</pre><button type="button" data-copy="${escapeHtml(c)}">Copy</button></div>`,
    )
    .join("");
  const content =
    skill.body === null
      ? `<p class="notice">The license of this skill is unknown, so its text is not shown here. Open the file on GitHub to read it and check its license.</p>`
      : `<h2>SKILL.md</h2><pre class="body">${escapeHtml(skill.body)}</pre>`;
  const dupes = skill.dupes.length
    ? `<p>Identical content also appears in: ${skill.dupes.map((d) => `<code>${escapeHtml(d)}</code>`).join(", ")}</p>`
    : "";
  const same = skill.sameName.length
    ? `<p>Other skills with this name but different content: ${skill.sameName.map((d) => `<code>${escapeHtml(d)}</code>`).join(", ")}</p>`
    : "";
  const body =
    `<p><a href="${root}">All skills</a></p><h1>${escapeHtml(skill.name)}</h1><p>${badges(skill)}</p>` +
    `<p>${escapeHtml(skill.description)}</p><table>${rows}</table>${dupes}${same}` +
    (commands ? `<h2>Install</h2>${commands}` : "") +
    content;
  return layout(skill.name, root, body, skill.description);
}

export function renderSitemap(skills: Skill[], baseUrl: string | undefined): string {
  const base = baseUrl ?? "";
  const urls = [`${base}/`, ...skills.map((s) => `${base}/${s.pageDir}/`)];
  const items = urls.map((u) => `<url><loc>${escapeHtml(u)}</loc></url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</urlset>\n`;
}

export function renderIndexJson(skills: Skill[]): string {
  const rows = skills.map((s) => ({
    name: s.name,
    description: short(s.description, 300),
    repo: s.repo,
    ref: s.ref,
    path: s.path,
    sha: s.sha,
    license: s.license,
    valid: s.valid,
    flags: s.flags,
    dupes: s.dupes,
    same_name: s.sameName,
    page: `${s.pageDir}/`,
    install: installCommands(s),
  }));
  return `${JSON.stringify(rows, null, 2)}\n`;
}
