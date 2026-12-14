# skill-catalog-site — build a searchable agent skills catalog from any GitHub repos

Point it at any skill repositories and get a fast, static, searchable catalog site with licenses, provenance, duplicate flags and install commands.

```yaml
# sources.yaml
title: Acme skills
sources:
  - repo: anthropics/skills
    glob: skills/*/SKILL.md
  - repo: acme/internal-skills     # private: needs GITHUB_TOKEN
    ref: main
    glob: "**/SKILL.md"
```

```bash
npx skill-catalog-site build --sources sources.yaml --out dist
npx skill-catalog-site serve --out dist --port 8000     # preview
```

The output is plain HTML you can host anywhere: `index.html`, one page per skill, `sitemap.xml` and `index.json`. Search runs in the browser over the page itself, so it works offline and needs no backend.

## What each card shows

- **Provenance.** Repository, path, the pinned commit SHA and a link to that exact file on GitHub.
- **License.** From the skill's frontmatter, else the repository's `LICENSE` file, else `unknown`. A skill with an unknown license shows its metadata and a link only; its text is never copied into the page.
- **Quality flags, not ranks.** Whether `name` matches the folder, the description is at most 1,024 characters and the YAML is valid. A flagged skill still gets a card with the reasons. Filters let you show valid, unique skills only.
- **Duplicates.** Skills with identical content across sources, and skills that share a name but differ.
- **Install commands.** `gh skill install <repo> <path> --agent <agent> --pin <commit>` for five agents, and `npx skills add <repo> --skill <name>`, each with a copy button.

## How it avoids a huge clone and API limits

It uses git, not the REST API. Each source is fetched with `git clone --depth 1 --filter=blob:none --sparse` and a sparse checkout of only your glob plus the `LICENSE` file, so a repository with thousands of skills downloads only those files. Rebuilds run `git fetch --depth 1` in the cache folder. Git is started with argument lists (never a shell), and `GITHUB_TOKEN` is passed through environment variables so it never appears in a process list. It needs `git` 2.27 or newer.

## Sources

| Field | Meaning |
|---|---|
| `repo` | `owner/name` of a GitHub repository |
| `glob` | files to catalog, for example `skills/*/SKILL.md` or `**/SKILL.md` |
| `ref` | branch, tag or full commit hash (default: the default branch) |
| `url` | optional clone URL for a non-GitHub or self-hosted remote |
| `base_url` (top level) | public address of the site, used in `sitemap.xml` |

## Publish with GitHub Pages

Copy [`templates/pages.yml`](templates/pages.yml) to `.github/workflows/pages.yml` next to your `sources.yaml`. It rebuilds daily and deploys to Pages.

## For coding agents

```
To find a skill, read dist/index.json (fields: name, description, repo, path, sha, license, valid, dupes).
Prefer entries with valid=true and a known license; install with the card's `install` command.
Rebuild after sources change: npx skill-catalog-site build --sources sources.yaml --out dist
```

## Docs

- [How do I host a private catalog of my team's agent skills?](docs/private-catalog.md)
- [How do I find duplicate skills across repos?](docs/find-duplicates.md)
- [Which license does an imported skill have?](docs/skill-licenses.md)
- ["API rate limit exceeded": how does the build avoid it?](docs/rate-limits.md)
- [skill-catalog-site vs agentic-awesome-skills](docs/vs-agentic-awesome-skills.md)

## Safety

Every string from a skill goes through one `escapeHtml` before it reaches a page, and pages carry a strict Content-Security-Policy. Page folders come from a slug that cannot contain `..` or a slash, with a short hash added on a clash. The preview server refuses any path outside the output folder.

## What this is not

It writes no skill content of its own and curates nothing. No ranking, recommendations, semantic search or embeddings. No accounts, ratings, comments, backend or database. No installer, MCP server or agent integration. It does not crawl GitHub, only the sources you list. SKILL.md bodies are shown as escaped text, not rendered Markdown.

## Development

```bash
npm ci
npm run check    # biome, tsc, vitest
npm run build    # tsup -> lib/
```

Requires Node 22 or newer. MIT licensed.
