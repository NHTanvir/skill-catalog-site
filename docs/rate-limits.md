# "API rate limit exceeded": how does the build avoid it?

It does not call the GitHub API. It uses git: a shallow, blobless, sparse clone that downloads only the files matching your glob and the license file. Git over HTTPS is not subject to the REST API limit, and a source with thousands of skills still downloads only the `SKILL.md` files.

Rebuilds reuse the cache folder (`.cache` next to your sources file) and run `git fetch --depth 1`, so only new commits are downloaded. Keep that folder between builds in CI with a cache step.
