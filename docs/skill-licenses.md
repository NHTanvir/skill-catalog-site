# Which license does an imported skill have?

The catalog decides in this order:

1. The `license` field in the skill's frontmatter, if it is a recognised id such as `MIT` or `Apache-2.0`.
2. The repository's `LICENSE` file, if its text is a recognised license.
3. Otherwise `unknown`.

Free text such as "Complete terms in LICENSE.txt" is not treated as a license, so those skills show as `unknown` until the repository has a recognisable license file. The catalog shows the text of a skill only when its license is known. For an unknown license it shows the metadata and a link to the file on GitHub.

This is a convenience check, not legal advice. Read the license before you reuse a skill.
