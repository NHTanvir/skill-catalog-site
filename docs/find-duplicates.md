# How do I find duplicate skills across repos?

Add each repository as a source. The build compares skills in two ways:

- **Same content.** The skill text after the frontmatter is hashed. Skills with the same hash are copies of each other, and each card lists the others.
- **Same name, different content.** Two skills called `pdf` that are not identical are flagged, because installing both would make one hide the other.

In the browser, tick **Unique only** to hide every skill that has either mark. In `index.json`, the `dupes` and `same_name` fields hold the ids of the other skills.
