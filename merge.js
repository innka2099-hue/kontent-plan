// Злиття змін двох людей. base: що бачив цей браузер, mine: що він хоче зберегти,
// theirs: що зараз лежить на GitHub. Беремо чуже і накладаємо лише власні правки.
(function (root) {
  const plain = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  // Порядок полів після злиття інший, а вміст той самий: порівнюємо лише вміст.
  const sorted = (key, value) => (plain(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);
  const same = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

  function mergeObject(base, mine, theirs) {
    const out = Object.assign({}, theirs);
    for (const key of new Set([...Object.keys(base), ...Object.keys(mine)])) {
      if (key === "__proto__" || same(base[key], mine[key])) continue;
      if (mine[key] === undefined) delete out[key];
      else if (plain(mine[key]) && plain(out[key])) out[key] = mergeObject(plain(base[key]) ? base[key] : {}, mine[key], out[key]);
      else out[key] = mine[key];
    }
    return out;
  }

  function mergeList(base, mine, theirs) {
    if (!Array.isArray(mine)) return theirs || []; // списку немає зовсім: це збій, а не видалення всього
    const byId = (list) => new Map((list || []).map((item) => [item.id, item]));
    const was = byId(base);
    const now = byId(mine);
    const there = byId(theirs);
    const out = [];
    for (const item of theirs || []) {
      const old = was.get(item.id);
      const own = now.get(item.id);
      if (old && !own) continue; // видалено тут
      out.push(own ? mergeObject(old || {}, own, item) : item);
    }
    for (const item of mine || []) {
      if (there.has(item.id)) continue;
      // Новий запис або запис, який інший видалив, а тут його саме правили.
      if (!was.has(item.id) || !same(was.get(item.id), item)) out.push(item);
    }
    return out;
  }

  function mergePlan(base, mine, theirs) {
    const lists = ["posts", "networks", "statuses", "ideas"];
    const rest = (plan) => {
      const copy = Object.assign({}, plan);
      for (const key of lists.concat("revision")) delete copy[key];
      return copy;
    };
    const out = mergeObject(rest(base), rest(mine), rest(theirs));
    for (const key of lists) out[key] = mergeList(base[key], mine[key], theirs[key]);
    out.revision = Number(theirs.revision) || 0;
    return out;
  }

  const api = { mergePlan, same };
  if (typeof module !== "undefined") module.exports = api;
  else root.PlannerMerge = api;
})(typeof window === "undefined" ? globalThis : window);
