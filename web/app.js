// Search and filters run over the cards that are already in the page, so they work offline.
(() => {
  const list = document.getElementById("list");
  if (list) {
    const cards = Array.from(list.children);
    const original = cards.slice();
    const q = document.getElementById("q");
    const source = document.getElementById("source");
    const license = document.getElementById("license");
    const valid = document.getElementById("valid");
    const unique = document.getElementById("unique");
    const count = document.getElementById("count");

    const score = (card, tokens) => {
      const name = (card.dataset.name || "").toLowerCase();
      const desc = card.dataset.desc || "";
      let total = 0;
      for (const token of tokens) {
        const inName = name.includes(token);
        const inDesc = desc.includes(token);
        if (!inName && !inDesc) return -1;
        total += (inName ? 3 : 0) + (inDesc ? 1 : 0);
      }
      return total;
    };

    const apply = () => {
      const tokens = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const scored = [];
      let shown = 0;
      for (const card of original) {
        const s = tokens.length ? score(card, tokens) : 0;
        const keep =
          s >= 0 &&
          (!source.value || card.dataset.source === source.value) &&
          (!license.value || card.dataset.license === license.value) &&
          (!valid.checked || card.dataset.valid === "1") &&
          (!unique.checked || card.dataset.unique === "1");
        card.hidden = !keep;
        if (keep) {
          shown += 1;
          scored.push([s, card]);
        }
      }
      if (tokens.length) scored.sort((a, b) => b[0] - a[0]);
      for (const [, card] of scored) list.appendChild(card);
      count.textContent = String(shown);
    };

    for (const el of [q, source, license, valid, unique]) {
      el.addEventListener("input", apply);
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-copy]") : null;
    if (!button || !navigator.clipboard) return;
    navigator.clipboard.writeText(button.dataset.copy || "").then(() => {
      const label = button.textContent;
      button.textContent = "Copied";
      setTimeout(() => {
        button.textContent = label;
      }, 1200);
    });
  });
})();
