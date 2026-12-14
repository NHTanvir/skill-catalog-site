# How do I host a private catalog of my team's agent skills?

List your private repositories in `sources.yaml` and give the build a token that can read them:

```yaml
sources:
  - repo: acme/internal-skills
    ref: main
    glob: "**/SKILL.md"
```

```bash
GITHUB_TOKEN=ghp_... npx skill-catalog-site build --sources sources.yaml --out dist
```

Host `dist/` somewhere only your team can reach, such as an internal web server or an access-controlled Pages site. The token is only used during the build and is passed to git through the environment, so it is not written to the output.
