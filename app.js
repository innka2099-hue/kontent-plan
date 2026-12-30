const NETWORKS = [
  { id: "linkedin", label: "LinkedIn", cls: "li", color: "#B7D0EE" },
  { id: "facebook", label: "Facebook", cls: "fb", color: "#D4C6F0" },
  { id: "instagram", label: "Instagram", cls: "ig", color: "#F3C4D4" },
  { id: "threads", label: "Threads", cls: "th", color: "#D5D2CC" },
  { id: "tiktok", label: "TikTok", cls: "tt", color: "#E8C6E0" },
  { id: "youtube", label: "YouTube", cls: "yt", color: "#F3C8BE" },
  { id: "telegram", label: "Telegram", cls: "tg", color: "#B9DFF3" },
  { id: "community", label: "Спільнота", cls: "cm", color: "#C5E3D4" },
  { id: "blog", label: "Блог", cls: "bl", color: "#F3E4A8" },
  { id: "drukarnia", label: "Друкарня", cls: "dr", color: "#E6D0C2" },
  { id: "cases", label: "Cases Media", cls: "cs", color: "#C2E3DC" },
];
const SWATCHES = ["#E6D0C2", "#C2E3DC", "#B7D0EE", "#D4C6F0", "#F3C4D4", "#D5D2CC", "#E8C6E0", "#B9DFF3", "#C5E3D4", "#DDD0F2", "#E8D4B8", "#F3E4A8"];

const STATUSES = [
  { id: "draft", label: "Чернетка", color: "#F4F4F2" },
  { id: "planned", label: "Заплановано", color: "#FF5C00" },
  { id: "testing", label: "На тестуванні креатива", color: "#2D3134" },
  { id: "published", label: "Опубліковано", color: "#7A7F85" },
  { id: "cancelled", label: "Скасовано", color: "#141414" },
];
const LEGACY_STATUS = { ready: "Готово" };

const DOW = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "НД"];
const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const MONTH_NAME = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];

let plan = null;
let role = "owner";
let selectedId = null;
let saveTimer = null;
let saving = null;
let saveAgain = false;
let viewYear = new Date().getFullYear();
let viewMonth = new Date().getMonth();
let slotNet = ""; // мережа, відкрита в перемикачі картки
let activeNets = new Set(NETWORKS.map((item) => item.id));
let pickedColor = SWATCHES[0];
let pickedStatusColor = SWATCHES[8];

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function cleanNetworks(list) {
  const seen = new Set(NETWORKS.map((item) => item.id));
  const out = [];
  for (const item of (Array.isArray(list) ? list : []).slice(0, 40)) {
    const id = String(item.id || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 20).toLowerCase();
    const label = String(item.label || "").trim().slice(0, 40);
    const color = /^#[0-9A-Fa-f]{6}$/.test(item.color || "") ? item.color : "#5C6B82";
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label, color, ink: inkFor(color) });
  }
  return out;
}

function cleanStatuses(list) {
  const seen = new Set(STATUSES.map((item) => item.id).concat(["ready", "text"]));
  const out = [];
  for (const item of (Array.isArray(list) ? list : []).slice(0, 40)) {
    const id = String(item.id || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 20).toLowerCase();
    const label = String(item.label || "").trim().slice(0, 40);
    const color = /^#[0-9A-Fa-f]{6}$/.test(item.color || "") ? item.color : "#C5E3D4";
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label, color, ink: inkFor(color) });
  }
  return out;
}

function allStatuses() {
  return STATUSES.concat(cleanStatuses(plan && plan.statuses));
}

function ownStatus(id) {
  return cleanStatuses(plan && plan.statuses).find((item) => item.id === id);
}

function inkFor(color) {
  const hex = String(color || "").replace("#", "");
  if (hex.length !== 6) return "light";
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 > 170 ? "dark" : "light";
}

function allNetworks() {
  return NETWORKS.concat(cleanNetworks(plan && plan.networks));
}

function net(id) {
  return allNetworks().find((item) => item.id === id) || { id, label: id || "Мережа", cls: "", color: "#5C6B82", ink: "light" };
}

function postNetworks(post) {
  const known = new Set(allNetworks().map((item) => item.id));
  const raw = Array.isArray(post.networks) && post.networks.length ? post.networks : [post.network];
  const ids = [];
  for (const value of raw) {
    const id = String(value || "");
    if (!known.has(id) || ids.includes(id)) continue;
    ids.push(id);
  }
  if (!ids.length && post.network) ids.push(post.network);
  return ids;
}

function netsTitle(post) {
  return postNetworks(post).map((id) => net(id).label).join(", ");
}

function setPostNetworks(post, ids) {
  const known = new Set(allNetworks().map((item) => item.id));
  const next = [];
  for (const id of ids) {
    if (known.has(id) && !next.includes(id)) next.push(id);
  }
  if (!next.length) return false;
  post.networks = next;
  post.network = next[0];
  return true;
}

function postById(id) {
  return plan.posts.find((item) => item.id === id);
}

// Поки файл вантажився, план могли перечитати, а допис перенести в нотатник: шукаємо актуальний запис.
function livePost(id) {
  return postById(id) || (plan.ideas || []).map((idea) => idea.post).find((post) => post && post.id === id);
}

function setSave(kind, text) {
  const node = $("save");
  node.className = "save" + (kind ? " " + kind : "");
  node.textContent = text;
}

function touch() {
  if (role === "view") return;
  setSave("", "Зберігаю…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 2500);
}

async function putPlan() {
  try {
    const res = await fetch("/api/plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(plan),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 409) {
      setSave("bad", "План змінився в іншому вікні. Оновіть сторінку.");
      return false;
    }
    if (!res.ok) throw new Error("save");
    if (body.revision) plan.revision = body.revision;
    setSave("ok", "Збережено");
    return true;
  } catch (error) {
    setSave("bad", "Не збереглось");
    return false;
  }
}

// Збереження йдуть по черзі: два одночасні запити з однією revision дали б конфлікт версій.
function save() {
  if (saving) {
    saveAgain = true;
    return saving;
  }
  saving = (async () => {
    let ok = false;
    do {
      saveAgain = false;
      ok = await putPlan();
    } while (saveAgain && ok);
    saving = null;
    return ok;
  })();
  return saving;
}

// Кнопка «Зберегти» в картці: одразу записує тексти й хештеги всіх мереж.
async function savePost() {
  if (role === "view") return;
  const button = $("save-post");
  clearTimeout(saveTimer);
  setSave("", "Зберігаю…");
  if (button) button.disabled = true;
  const ok = await save();
  if (button) button.disabled = false;
  const note = $("save-note");
  if (note) {
    note.className = "save-note" + (ok ? "" : " bad");
    note.textContent = $("save").textContent;
  }
  if (ok) markSavedFields();
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function todayKey() {
  const now = new Date();
  return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
}

function cells() {
  const first = new Date(viewYear, viewMonth, 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(viewYear, viewMonth + 1, 0).getDate();
  const list = Array(lead).fill(null);
  for (let day = 1; day <= count; day += 1) list.push(day);
  while (list.length % 7) list.push(null);
  return list;
}

function dateKey(day) {
  return viewYear + "-" + pad(viewMonth + 1) + "-" + pad(day);
}

const GREETINGS = [
  { month: 1, day: 1, name: "Новий рік" },
  { month: 3, day: 8, name: "Міжнародний жіночий день" },
  { month: 5, day: 1, name: "День праці" },
  { month: 6, day: 28, name: "День Конституції" },
  { month: 7, day: 15, name: "День Української Державності" },
  { month: 8, day: 24, name: "День Незалежності" },
  { month: 10, day: 1, name: "День захисників і захисниць" },
  { month: 12, day: 25, name: "Різдво" },
];

function orthodoxEaster(year) {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return new Date(year, month - 1, day + 13);
}

function nthWeekday(year, monthIndex, weekday, n) {
  const first = new Date(year, monthIndex, 1).getDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

function greetingsOn(year, month, day) {
  const names = GREETINGS.filter((item) => item.month === month && item.day === day).map((item) => item.name);
  const easter = orthodoxEaster(year);
  const trinity = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + 49);
  if (easter.getMonth() + 1 === month && easter.getDate() === day) names.push("Великдень");
  if (trinity.getMonth() + 1 === month && trinity.getDate() === day) names.push("Трійця");
  if (month === 10 && day === nthWeekday(year, 9, 0, 3)) names.push("День харчової промисловості");
  return names;
}

function greetingCovered(key) {
  return plan.posts.some((item) => item.date === key && item.status !== "cancelled");
}

function holidayHtml(key) {
  const [year, month, day] = key.split("-").map(Number);
  const names = greetingsOn(year, month, day);
  if (!names.length) return "";
  const need = !greetingCovered(key);
  const text = names.join(", ") + (need ? " · потрібне привітання" : "");
  return '<div class="holiday' + (need ? " need" : "") + '">' + esc(text) + "</div>";
}

function shiftMonth(step) {
  viewMonth += step;
  if (viewMonth < 0) {
    viewMonth = 11;
    viewYear -= 1;
  }
  if (viewMonth > 11) {
    viewMonth = 0;
    viewYear += 1;
  }
  localStorage.setItem("planner-month", viewYear + "-" + pad(viewMonth + 1));
  renderTitle();
  renderCalendar();
}

function renderTitle() {
  $("title").textContent = MONTH_NAME[viewMonth] + " " + viewYear;
  document.title = MONTH_NAME[viewMonth] + " " + viewYear + " · контент-план";
}

function renderLegend() {
  const nets = allNetworks();
  const allOn = nets.every((item) => activeNets.has(item.id));
  const all = '<button type="button" class="leg all' + (allOn ? " on" : "") + '" data-all="1">Усі</button>';
  const items = nets.map((item) => (
    '<button type="button" class="leg' + (activeNets.has(item.id) ? " on" : "") + '" data-net="' + item.id + '">' +
      '<i class="dot" style="background:' + item.color + '"></i>' + esc(item.label) +
    "</button>"
  )).join("");
  $("legend").innerHTML = all + items;
}

function postsToday() {
  const key = todayKey();
  return plan.posts
    .filter((item) => item.date === key && (item.status === "draft" || item.status === "testing"))
    .sort((a, b) => String(a.time).localeCompare(String(b.time)));
}

function greetingNeedToday() {
  const now = new Date();
  const names = greetingsOn(now.getFullYear(), now.getMonth() + 1, now.getDate());
  if (!names.length || greetingCovered(todayKey())) return "";
  return names.join(", ");
}

function renderReminders() {
  const box = $("reminders");
  const posts = postsToday();
  const greet = greetingNeedToday();
  if (!posts.length && !greet) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const allow = typeof Notification !== "undefined" && Notification.permission === "default"
    ? '<button type="button" class="btn ghost" id="allow-notify">Увімкнути сповіщення</button>'
    : "";
  box.hidden = false;
  const head = posts.length ? "Сьогодні пости" : "Сьогодні свято";
  const greetHtml = greet
    ? '<p class="remind-greet">Сьогодні ' + esc(greet) + ". Потрібне привітання.</p>"
    : "";
  box.innerHTML = (
    '<div class="remind-head"><h2>' + head + "</h2>" + allow + "</div>" +
    greetHtml +
    '<div class="remind-list">' + posts.map((post) => {
      const item = net(post.network);
      return '<button type="button" class="remind-item" data-open="' + esc(post.id) + '">' +
        '<i class="dot" style="background:' + item.color + '"></i>' +
        "<b>" + esc(post.time || "без часу") + "</b> " + esc(netsTitle(post)) + " · " + esc(post.theme || "Без теми") +
      "</button>";
    }).join("") + "</div>"
  );
}

function pingReminders() {
  renderReminders();
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const key = todayKey();
  let shown = [];
  try {
    shown = JSON.parse(localStorage.getItem("planner-ping") || "[]");
  } catch (error) {}
  const seen = new Set(Array.isArray(shown) ? shown : []);
  let changed = false;
  postsToday().forEach((post) => {
    const token = key + ":" + post.id;
    if (seen.has(token)) return;
    const item = net(post.network);
    const body = [post.time, post.theme, post.text].filter(Boolean).join(" · ").slice(0, 180);
    new Notification("Пост сьогодні · " + item.label, { body });
    seen.add(token);
    changed = true;
  });
  if (changed) {
    localStorage.setItem("planner-ping", JSON.stringify([...seen].filter((item) => item.startsWith(key))));
  }
}

function statusLabel(id) {
  const known = allStatuses().find((item) => item.id === id);
  if (known) return known.label;
  return LEGACY_STATUS[id] || "Чернетка";
}

function statusOptions(current) {
  const list = allStatuses();
  if (current && current !== "text" && !list.some((item) => item.id === current)) {
    list.push({ id: current, label: statusLabel(current) });
  }
  return list;
}

function isVideoFile(name) {
  return /\.(mp4|webm|mov)$/i.test(name || "");
}

function isPdfFile(name) {
  return /\.pdf$/i.test(name || "");
}

function mediaKind(file) {
  const name = String(file?.name || "").toLowerCase();
  if (/^image\/(png|jpeg|webp|gif)$/.test(file.type) || /\.(png|jpe?g|webp|gif)$/.test(name)) return "image";
  if (/^video\/(mp4|webm|quicktime)$/.test(file.type) || /\.(mp4|webm|mov)$/.test(name)) return "video";
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  return "";
}

function videoExt(file) {
  const name = String(file?.name || "").toLowerCase();
  if (file.type === "video/webm" || name.endsWith(".webm")) return "webm";
  if (file.type === "video/quicktime" || name.endsWith(".mov")) return "mov";
  return "mp4";
}

function previewHtml(file) {
  if (!file) return "Перетягніть картинку, відео або PDF";
  const src = "/creatives/" + esc(file);
  if (isVideoFile(file)) return '<video data-media="' + src + '" controls playsinline preload="auto"></video>';
  if (isPdfFile(file)) {
    return '<iframe class="pdf" data-media="' + src + '" title="PDF"></iframe>' +
      '<a class="open-link" href="' + src + '" target="_blank" rel="noopener">Відкрити PDF</a>';
  }
  return '<img data-media="' + src + '" alt="Креатив">';
}

// ---- Тексти й креативи окремо для кожної мережі ----
// Мережі з вертикальним відео, де потрібна окрема обкладинка.
const REELS_NETS = new Set(["instagram", "tiktok", "youtube"]);
const REELS_LABEL = /reel|рілс|рилс|shorts/i;

function needsCover(id) {
  return REELS_NETS.has(id) || REELS_LABEL.test(net(id).label) || REELS_LABEL.test(id);
}

function uploadUrl(post, file) {
  return "/uploads/" + encodeURIComponent(post.id) + "/" + encodeURIComponent(file);
}

function slotPreview(post, file) {
  if (!file) return '<span class="slot-empty">Файлу ще немає</span>';
  const src = esc(uploadUrl(post, file));
  if (isVideoFile(file)) return '<video data-media="' + src + '" controls playsinline preload="metadata"></video>';
  return '<button class="slot-zoom" type="button" data-zoom="1" aria-label="Збільшити креатив">' +
    '<img data-media="' + src + '" alt=""><span class="slot-zoom-hint" aria-hidden="true">Збільшити</span></button>';
}

function slotHtml(post, key, label, file, read) {
  return (
    '<div class="net-slot" data-slot="' + esc(key) + '">' +
      '<div class="net-slot-head">' + label + "</div>" +
      '<div class="slot-preview">' + slotPreview(post, file) + "</div>" +
      '<div class="slot-actions">' +
        (read ? "" :
          '<input type="file" data-slot-file="' + esc(key) + '" accept="image/png,image/jpeg,image/gif,video/mp4,video/quicktime,.png,.jpg,.jpeg,.gif,.mp4,.mov" hidden>' +
          '<button class="btn ghost" type="button" data-slot-pick="' + esc(key) + '">' + (file ? "Замінити" : "Обрати файл") + "</button>") +
        (file ? '<a class="btn ghost" href="' + esc(uploadUrl(post, file)) + '" download="' + esc(file) + '">Завантажити</a>' : "") +
      "</div>" +
    "</div>"
  );
}

// Хештеги мають окреме поле, але зберігаються останнім рядком тексту мережі (post.texts),
// тому формат plan.json та імпорт з папки лишаються без змін.
function splitTags(full) {
  const lines = String(full || "").trimEnd().split("\n");
  const tags = [];
  while (lines.length) {
    const words = lines[lines.length - 1].split(/[\s,;]+/).filter(Boolean);
    if (!words.every((word) => /^#[^\s#]+$/.test(word))) break;
    tags.unshift(...words);
    lines.pop();
  }
  return tags.length ? { text: lines.join("\n"), tags: tags.join(" ") } : { text: String(full || ""), tags: "" };
}

function joinTags(text, tags) {
  const line = String(tags || "").replace(/#/g, " #").split(/[\s,;]+/)
    .map((word) => word.replace(/^#/, "")).filter(Boolean).map((word) => "#" + word).join(" ");
  if (!line) return text;
  return text.trim() ? text.trimEnd() + "\n\n" + line : line;
}

// Чернетки полів у пам'яті: те, що набрано, не губиться при перемиканні мереж.
const drafts = new Map();

function draftFor(post, id) {
  const full = (post.texts || {})[id] || "";
  const key = post.id + "|" + id;
  const known = drafts.get(key);
  if (known && known.full === full) return known;
  const draft = Object.assign(splitTags(full), { full });
  drafts.set(key, draft);
  return draft;
}

function editDraft(post, id, part, value) {
  const draft = draftFor(post, id);
  draft[part] = value;
  const full = joinTags(draft.text, draft.tags);
  // Порожнє поле не пишемо: тоді діє загальний text.
  const texts = Object.assign({}, post.texts);
  if (full.trim()) texts[id] = full;
  else delete texts[id];
  draft.full = texts[id] || "";
  if (Object.keys(texts).length) post.texts = texts;
  else delete post.texts;
}

function currentNet(post) {
  const ids = postNetworks(post);
  return ids.includes(slotNet) ? slotNet : ids[0];
}

function netOptionLabel(post, id) {
  const marks = [];
  if ((post.texts || {})[id]) marks.push("текст");
  if ((post.creatives || {})[id]) marks.push("креатив");
  return net(id).label + (marks.length ? " · " + marks.join(" + ") : "");
}

function netSelectHtml(post, current) {
  const ids = postNetworks(post);
  const option = (id) => (
    '<option value="' + esc(id) + '"' + (id === current ? " selected" : "") + ">" + esc(netOptionLabel(post, id)) + "</option>"
  );
  const rest = role === "view" ? [] : allNetworks().map((item) => item.id).filter((id) => !ids.includes(id));
  return (
    '<select id="net-select" aria-label="Соцмережа">' +
      '<optgroup label="У цьому дописі">' + ids.map(option).join("") + "</optgroup>" +
      (rest.length ? '<optgroup label="Додати мережу">' + rest.map(option).join("") + "</optgroup>" : "") +
    "</select>"
  );
}

function netSlotsHtml(post) {
  const read = role === "view";
  const lock = read ? " readonly" : "";
  const id = currentNet(post);
  const item = net(id);
  const label = esc(item.label);
  const draft = draftFor(post, id);
  const saved = (value) => (value.trim() ? ' class="saved"' : "");
  const styleOpt = (value, title) => (
    '<label class="cover-style-opt"><input type="radio" name="cover-style" data-cover-style="' + value + '"' +
      (post.coverStyle === value ? " checked" : "") + (read ? " disabled" : "") + "> " + title + "</label>"
  );
  const coverStyle = '<div class="cover-style"><span>Стиль обкладинки</span>' + styleOpt("gray", "Сіра") + styleOpt("blue", "Блакитна") + "</div>";
  const cover = needsCover(id)
    ? '<div class="cover-box">' + slotHtml(post, "cover", "Обкладинка для відео", post.cover, read) + coverStyle + "</div>"
    : "";
  return (
    '<div class="field net-switch">' +
      '<label class="net-choose"><span>Соцмережа</span>' +
        '<div class="net-choose-row"><i class="dot" style="background:' + esc(item.color) + '"></i>' + netSelectHtml(post, id) + "</div>" +
      "</label>" +
      '<div class="net-editor">' +
        '<div class="net-fields">' +
          '<label class="net-text"><span>Текст · ' + label + "</span>" +
            '<textarea data-net-text="' + esc(id) + '"' + saved(draft.text) + ' placeholder="' + esc(post.text || "Текст для " + item.label) + '"' + lock + ">\n" + esc(draft.text) + "</textarea>" +
          "</label>" +
          '<label class="net-text net-tags"><span>Хештеги · ' + label + "</span>" +
            '<textarea data-net-tags="' + esc(id) + '"' + saved(draft.tags) + ' rows="2" placeholder="#хештег #ще_один"' + lock + ">\n" + esc(draft.tags) + "</textarea>" +
          "</label>" +
        "</div>" +
        '<div class="net-media">' + slotHtml(post, id, "Креатив · " + label, (post.creatives || {})[id], read) + cover + "</div>" +
      "</div>" +
      (read ? "" : '<small class="hint">Натисніть на текст, щоб редагувати. Якщо поле порожнє, береться загальний текст поста (видно сірим).</small>') +
    "</div>"
  );
}

function refreshNetSlots(post) {
  const box = $("net-slots");
  if (box && post.id === selectedId) box.innerHTML = netSlotsHtml(post);
}

function markSavedFields() {
  document.querySelectorAll("#net-slots textarea").forEach((field) => {
    field.blur();
    field.classList.toggle("saved", Boolean(field.value.trim()));
  });
}

function switchNet(id) {
  const post = postById(selectedId);
  if (!post) return;
  slotNet = id;
  const ids = postNetworks(post);
  if (!ids.includes(id) && role !== "view" && setPostNetworks(post, ids.concat(id))) syncPostNets(post);
  else refreshNetSlots(post);
  $("net-select")?.focus();
}

async function uploadSlot(file, key) {
  if (role === "view" || !file) return;
  let post = postById(selectedId);
  if (!post) return;
  if (!/\.(png|jpe?g|gif|mp4|mov)$/i.test(file.name || "")) {
    setSave("bad", "Потрібен файл PNG, JPG, GIF, MP4 або MOV");
    return;
  }
  setSave("", "Завантажую…");
  try {
    const res = await fetch(
      "/api/upload?postId=" + encodeURIComponent(post.id) + "&network=" + encodeURIComponent(key) + "&name=" + encodeURIComponent(file.name),
      { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file },
    );
    const body = await res.json().catch(() => ({}));
    if (res.status === 404 || res.status === 405) {
      // Старий процес server.js не знає маршруту /api/upload.
      setSave("bad", "Сервер календаря ще на старій версії: перезапустіть календар");
      return;
    }
    if (!res.ok || !body.file) {
      setSave("bad", body.error || "Не вдалося завантажити (код " + res.status + ")");
      return;
    }
    post = livePost(post.id);
    if (!post) {
      setSave("bad", "Допис видалено, файл не додано");
      return;
    }
    if (key === "cover") {
      post.cover = body.file;
    } else {
      post.creatives = Object.assign({}, post.creatives, { [key]: body.file });
    }
    refreshNetSlots(post);
    touch();
  } catch (error) {
    setSave("bad", "Не вдалося завантажити");
  }
}

function linkHref(value) {
  const link = String(value || "").trim();
  return /^https?:\/\//i.test(link) ? link : "";
}

function pillHtml(id) {
  const item = net(id);
  return '<i class="pill"><i class="dot" style="background:' + esc(item.color) + '"></i>' + esc(item.label) + "</i>";
}

function chipHtml(post) {
  const ids = postNetworks(post);
  const own = ownStatus(post.status);
  const gray = !own && (post.status === "published" || post.status === "cancelled") ? " gray" : "";
  const planned = !own && post.status === "planned" ? " planned" : "";
  const draft = !own && post.status === "draft" ? " draft" : "";
  const testing = !own && post.status === "testing" ? " testing" : "";
  const ownStyle = own
    ? ' style="background:' + esc(own.color) + ";color:" + (own.ink === "dark" ? "#141414" : "#F4F4F2") + '"'
    : "";
  const drag = role === "view" ? "" : ' draggable="true"';
  return (
    '<button class="chip multi' + (own ? " own" : "") + gray + planned + draft + testing + (post.id === selectedId ? " on" : "") + '"' + ownStyle + drag + ' data-open="' + esc(post.id) + '">' +
      '<span class="chip-cap">' +
        '<span class="net when">' + esc(post.time || "—") + "</span>" +
        '<span class="state"><i class="st ' + esc(post.status) + '"></i>' + esc(statusLabel(post.status)) + "</span>" +
      "</span>" +
      '<span class="topic">' + esc(post.theme || "Без теми") + "</span>" +
      '<span class="pills">' + ids.map(pillHtml).join("") + "</span>" +
    "</button>"
  );
}

function renderCalendar() {
  $("dow").innerHTML = DOW.map((name) => "<div>" + name + "</div>").join("");
  const days = cells();
  let html = "";
  for (let i = 0; i < days.length; i += 7) {
    html += '<div class="row">';
    for (const day of days.slice(i, i + 7)) {
      if (!day) {
        html += '<div class="day empty"></div>';
        continue;
      }
      const key = dateKey(day);
      const posts = plan.posts.filter((item) => item.date === key && postNetworks(item).some((id) => activeNets.has(id)));
      const sunday = new Date(viewYear, viewMonth, day).getDay() === 0;
      const today = key === todayKey();
      const holiday = holidayHtml(key);
      const mark = plan.marks[key]
        ? '<div class="mark">' + esc(plan.marks[key]) + "</div>"
        : (!holiday && sunday && !posts.length ? '<div class="quiet">без постів</div>' : "");
      html += (
        '<div class="day' + (today ? " today" : "") + '" data-date="' + key + '">' +
          '<div class="head"><div class="n' + (sunday ? " muted" : "") + '">' + day + "</div>" +
          '<button class="add" data-add="' + key + '" title="Додати публікацію">+</button></div>' +
          holiday +
          mark +
          posts.map(chipHtml).join("") +
        "</div>"
      );
    }
    html += "</div>";
  }
  $("calendar").innerHTML = html;
}

function closePanel() {
  selectedId = null;
  renderCalendar();
  renderPanel();
}

function renderPanel() {
  const post = postById(selectedId);
  const modal = $("modal");
  if (!post) {
    modal.hidden = true;
    document.body.classList.remove("modal-open");
    $("panel").innerHTML = "";
    $("panel").className = "panel";
    return;
  }
  modal.hidden = false;
  document.body.classList.add("modal-open");
  $("panel").className = "panel post-panel";
  const when = new Date(post.date + "T12:00:00");
  const title = when.getDate() + " " + MONTHS[when.getMonth()];
  const chosen = new Set(postNetworks(post));
  const nets = allNetworks();
  const allChosen = nets.every((entry) => chosen.has(entry.id));
  const statuses = statusOptions(post.status).map((entry) => (
    '<option value="' + esc(entry.id) + '"' + (entry.id === post.status ? " selected" : "") + ">" + esc(entry.label) + "</option>"
  )).join("");
  const read = role === "view";
  const lock = read ? " readonly" : "";
  const dis = read ? " disabled" : "";
  const netButtons = nets.map((entry) => (
    '<button type="button" class="post-net' + (chosen.has(entry.id) ? " on" : "") + '" data-post-net="' + esc(entry.id) + '"' + dis + '>' +
      '<i class="dot" style="background:' + esc(entry.color) + '"></i>' + esc(entry.label) +
    "</button>"
  )).join("");
  $("panel").innerHTML = (
    '<div class="panel-head"><h2 id="panel-title">' + esc(title) + " · " + esc(netsTitle(post)) + "</h2>" +
    '<button class="close" type="button" data-close="1" aria-label="Закрити">×</button></div>' +
    '<div class="field nets-field"><div class="post-nets compact" aria-label="Мережі">' +
      '<button type="button" class="post-net' + (allChosen ? " on" : "") + '" data-post-all="1"' + dis + '>Усі</button>' +
      netButtons +
    "</div></div>" +
    '<div class="sched-row">' +
    '<label class="field"><span>Час</span><input data-field="time" value="' + esc(post.time) + '" placeholder="09:30"' + lock + "></label>" +
    '<label class="field"><span>Дата публікації</span><input type="date" data-field="date" value="' + esc(post.date) + '"' + dis + "></label>" +
    '<label class="field"><span>Статус</span><select data-field="status"' + dis + ">" + statuses + "</select></label>" +
    "</div>" +
    '<label class="field"><span>Тема на календарі</span><input data-field="theme" value="' + esc(post.theme) + '"' + lock + "></label>" +
    '<div id="net-slots">' + netSlotsHtml(post) + "</div>" +
    (read ? "" : '<div class="actions">' +
      '<button class="btn primary" id="save-post" type="button">Зберегти</button>' +
      '<span class="save-note" id="save-note" role="status"></span>' +
      (window.renderNotes ? '<button class="btn ghost" id="note-post" type="button" title="Перенести тему в нотатник і прибрати допис із календаря">У нотатник</button>' : "") +
      '<button class="btn ghost" id="copy-post" type="button">Копіювати</button>' +
      '<button class="btn danger" id="remove" type="button">Видалити</button>' +
    "</div>")
  );
}

function paint() {
  renderTitle();
  renderLegend();
  renderCalendar();
  renderReminders();
  renderPanel();
  if (window.renderNotes) window.renderNotes(); // нотатник тем є лише в онлайн-версії
}

function addPost(date) {
  if (role === "view") return;
  const post = {
    id: crypto.randomUUID(),
    date,
    network: "linkedin",
    networks: ["linkedin"],
    time: "09:30",
    theme: "Нова тема",
    goal: "",
    angle: "",
    text: "",
    cta: "",
    link: "",
    brief: "",
    status: "draft",
    creative: null,
  };
  plan.posts.push(post);
  selectedId = post.id;
  paint();
  touch();
}

async function upload(file, postId) {
  if (role === "view") return;
  let post = postById(postId || selectedId);
  if (!post || !file) return;
  const kind = mediaKind(file);
  if (!kind) {
    setSave("bad", "Потрібна картинка, відео MP4, WEBM, MOV або PDF");
    return;
  }
  if (kind === "video" && file.size > 80 * 1024 * 1024) {
    setSave("bad", "Відео більше 80 МБ");
    return;
  }
  if (kind === "pdf" && file.size > 20 * 1024 * 1024) {
    setSave("bad", "PDF більше 20 МБ");
    return;
  }
  setSave("", "Завантажую…");
  const previous = post.creative;
  let res;
  if (kind === "video") {
    res = await fetch("/api/creative?kind=video&ext=" + videoExt(file) + "&postId=" + encodeURIComponent(post.id), {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
  } else if (kind === "pdf") {
    res = await fetch("/api/creative?kind=pdf&postId=" + encodeURIComponent(post.id), {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
  } else {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    res = await fetch("/api/creative", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId: post.id, data }),
    });
  }
  const body = await res.json();
  if (!res.ok) {
    setSave("bad", body.error || "Не вдалося");
    return;
  }
  if (previous && previous !== body.file) {
    await fetch("/api/creative?file=" + encodeURIComponent(previous), { method: "DELETE" });
  }
  post = livePost(post.id);
  if (!post) return;
  post.creative = body.file;
  if (post.status === "draft") post.status = "planned";
  paint();
  touch();
}

async function clearCreative() {
  if (role === "view") return;
  const post = postById(selectedId);
  if (!post?.creative) return;
  await fetch("/api/creative?file=" + encodeURIComponent(post.creative), { method: "DELETE" });
  post.creative = null;
  paint();
  touch();
}

function validDate(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [year, month, day] = key.split("-").map(Number);
  const check = new Date(year, month - 1, day);
  return check.getFullYear() === year && check.getMonth() === month - 1 && check.getDate() === day;
}

async function copyPost(sourceId, openCard) {
  if (role === "view") return;
  const source = postById(sourceId || selectedId);
  if (!source) return;
  const showCard = openCard !== false && sourceId == null;
  const copy = {
    id: crypto.randomUUID(),
    date: source.date,
    network: postNetworks(source)[0] || source.network,
    networks: postNetworks(source).slice(),
    time: source.time,
    theme: source.theme,
    goal: source.goal,
    angle: source.angle,
    text: source.text,
    cta: source.cta,
    link: source.link || "",
    brief: source.brief || "",
    status: source.status,
    creative: null,
  };
  if (source.texts && Object.keys(source.texts).length) copy.texts = Object.assign({}, source.texts);
  plan.posts.push(copy);
  if (showCard) selectedId = copy.id;
  if (!source.creative) {
    paint();
    touch();
    return copy.id;
  }
  setSave("", "Копіюю…");
  try {
    const res = await fetch("/creatives/" + encodeURIComponent(source.creative));
    if (!res.ok) throw new Error("file");
    const blob = await res.blob();
    const file = new File([blob], source.creative, { type: blob.type || "application/octet-stream" });
    await upload(file, copy.id);
    if (!showCard && selectedId === copy.id) {
      selectedId = null;
      paint();
    }
  } catch (error) {
    paint();
    touch();
    setSave("bad", "Запис скопійовано, креатив не перенісся");
  }
  return copy.id;
}

function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("planner-theme", next);
  const light = $("theme-light");
  const dark = $("theme-dark");
  if (light) light.classList.toggle("on", next === "light");
  if (dark) dark.classList.toggle("on", next === "dark");
}

document.addEventListener("input", (event) => {
  if (role === "view") return;
  const { netText, netTags } = event.target.dataset;
  if (netText || netTags) {
    const post = postById(selectedId);
    if (!post) return;
    editDraft(post, netText || netTags, netText ? "text" : "tags", event.target.value);
    const option = $("net-select")?.selectedOptions[0];
    if (option) option.textContent = netOptionLabel(post, option.value);
    if ($("save-note")) $("save-note").textContent = "";
    touch();
    return;
  }
  const field = event.target.dataset.field;
  const post = postById(selectedId);
  if (!field || !post) return;
  if (field === "date") {
    const next = event.target.value;
    if (!validDate(next)) {
      event.target.value = post.date;
      return;
    }
    post.date = next;
    renderCalendar();
    const when = new Date(post.date + "T12:00:00");
    const heading = $("panel").querySelector("h2");
    if (heading) heading.textContent = when.getDate() + " " + MONTHS[when.getMonth()] + " · " + netsTitle(post);
    touch();
    return;
  }
  post[field] = event.target.value;
  if (field === "link") {
    const href = linkHref(post.link);
    let anchor = event.target.parentElement.querySelector(".open-link");
    if (href) {
      if (!anchor) {
        anchor = document.createElement("a");
        anchor.className = "open-link";
        anchor.target = "_blank";
        anchor.rel = "noopener";
        anchor.textContent = "Відкрити посилання";
        event.target.after(anchor);
      }
      anchor.href = href;
    } else if (anchor) {
      anchor.remove();
    }
  }
  if (field === "network" || field === "status") {
    renderCalendar();
    const when = new Date(post.date + "T12:00:00");
    $("panel").querySelector("h2").textContent = when.getDate() + " " + MONTHS[when.getMonth()] + " · " + netsTitle(post);
  } else {
    const chip = document.querySelector('[data-open="' + post.id + '"] .topic');
    if (chip && field === "theme") chip.textContent = post.theme || "Без теми";
    const meta = document.querySelector('[data-open="' + post.id + '"] .net');
    if (meta && field === "time") meta.textContent = post.time || "";
  }
  touch();
});

function toggleNet(id) {
  if (activeNets.has(id)) activeNets.delete(id);
  else activeNets.add(id);
  renderLegend();
  renderCalendar();
  renderNetList();
}

function renderSwatches() {
  const root = $("swatches");
  if (!root) return;
  root.innerHTML = SWATCHES.map((color) => (
    '<button type="button" class="swatch' + (color.toLowerCase() === pickedColor.toLowerCase() ? " on" : "") + '" data-swatch="' + color + '" style="background:' + color + '" aria-label="' + color + '"></button>'
  )).join("");
}

function renderNetList() {
  const root = $("net-list");
  if (!root) return;
  const builtin = new Set(NETWORKS.map((item) => item.id));
  root.innerHTML = allNetworks().map((item) => (
    '<div class="net-row">' +
      '<button type="button" class="net-pick' + (activeNets.has(item.id) ? " on" : "") + '" data-net="' + esc(item.id) + '">' +
        '<i class="dot" style="background:' + esc(item.color) + '"></i>' + esc(item.label) +
      "</button>" +
      (builtin.has(item.id) ? "" : '<button type="button" class="net-drop" data-drop-net="' + esc(item.id) + '">Прибрати</button>') +
    "</div>"
  )).join("");
}

function openSettings() {
  renderSwatches();
  renderStatusSwatches();
  renderNetList();
  renderStatusList();
  applyTheme(document.documentElement.dataset.theme || "light");
  $("settings-modal").hidden = false;
  document.body.classList.add("modal-open");
  if (role === "owner") loadShares();
}

function closeSettings() {
  $("settings-modal").hidden = true;
  if (!selectedId) document.body.classList.remove("modal-open");
}

function syncPostNets(post) {
  renderCalendar();
  const ids = new Set(postNetworks(post));
  const nets = allNetworks();
  document.querySelectorAll("[data-post-net]").forEach((button) => {
    button.classList.toggle("on", ids.has(button.dataset.postNet));
  });
  const allButton = document.querySelector("[data-post-all]");
  if (allButton) allButton.classList.toggle("on", nets.every((item) => ids.has(item.id)));
  const heading = $("panel").querySelector("h2");
  if (heading) {
    const when = new Date(post.date + "T12:00:00");
    heading.textContent = when.getDate() + " " + MONTHS[when.getMonth()] + " · " + netsTitle(post);
  }
  refreshNetSlots(post);
  touch();
}

function addNetwork() {
  if (role === "view") return;
  const name = $("net-name").value.trim();
  if (!name) return;
  if (!Array.isArray(plan.networks)) plan.networks = [];
  const id = "n" + Math.random().toString(16).slice(2, 10);
  plan.networks.push({ id, label: name.slice(0, 40), color: pickedColor, ink: inkFor(pickedColor) });
  plan.networks = cleanNetworks(plan.networks);
  activeNets.add(id);
  $("net-name").value = "";
  renderLegend();
  renderCalendar();
  renderNetList();
  if (selectedId) renderPanel();
  touch();
}

function renderStatusSwatches() {
  const root = $("status-swatches");
  if (!root) return;
  root.innerHTML = SWATCHES.map((color) => (
    '<button type="button" class="swatch' + (color.toLowerCase() === pickedStatusColor.toLowerCase() ? " on" : "") + '" data-status-swatch="' + color + '" style="background:' + color + '" aria-label="' + color + '"></button>'
  )).join("");
}

function renderStatusList() {
  const root = $("status-list");
  if (!root) return;
  const builtin = new Set(STATUSES.map((item) => item.id));
  root.innerHTML = allStatuses().map((item) => (
    '<div class="net-row">' +
      '<span class="net-pick on"><i class="dot" style="background:' + esc(item.color || "#F4F4F2") + '"></i>' + esc(item.label) + "</span>" +
      (builtin.has(item.id) ? "" : '<button type="button" class="net-drop" data-drop-status="' + esc(item.id) + '">Прибрати</button>') +
    "</div>"
  )).join("");
}

function addStatus() {
  if (role === "view") return;
  const name = $("status-name").value.trim();
  if (!name) return;
  const taken = allStatuses().some((item) => item.label.toLowerCase() === name.toLowerCase());
  if (taken) {
    setSave("bad", "Такий статус уже є");
    return;
  }
  if (!Array.isArray(plan.statuses)) plan.statuses = [];
  const id = "s" + Math.random().toString(16).slice(2, 10);
  plan.statuses.push({ id, label: name.slice(0, 40), color: pickedStatusColor, ink: inkFor(pickedStatusColor) });
  plan.statuses = cleanStatuses(plan.statuses);
  $("status-name").value = "";
  renderStatusList();
  renderCalendar();
  if (selectedId) renderPanel();
  touch();
}

function removeStatus(id) {
  if (role === "view") return;
  if (STATUSES.some((item) => item.id === id)) return;
  if (plan.posts.some((item) => item.status === id)) {
    setSave("bad", "У цьому статусі ще є записи");
    return;
  }
  plan.statuses = cleanStatuses(plan.statuses).filter((item) => item.id !== id);
  renderStatusList();
  renderCalendar();
  if (selectedId) renderPanel();
  touch();
}

function removeNetwork(id) {
  if (role === "view") return;
  if (NETWORKS.some((item) => item.id === id)) return;
  if (plan.posts.some((item) => postNetworks(item).includes(id))) {
    setSave("bad", "У цій мережі ще є пости");
    return;
  }
  plan.networks = cleanNetworks(plan.networks).filter((item) => item.id !== id);
  activeNets.delete(id);
  renderLegend();
  renderCalendar();
  renderNetList();
  if (selectedId) renderPanel();
  touch();
}

function renderShares(shares) {
  const root = $("shares");
  if (!shares.length) {
    root.innerHTML = '<p class="hint share-empty">Посилань ще немає.</p>';
    return;
  }
  root.innerHTML = shares.map((item) => {
    const label = item.role === "edit" ? "Редагування" : "Перегляд";
    return (
      '<article class="share"><div><b>' + label + "</b><code>" + esc(item.url) + "</code></div>" +
      '<button class="btn ghost" type="button" data-copy="' + esc(item.url) + '">Копіювати</button>' +
      '<button class="btn danger" type="button" data-revoke="' + esc(item.id) + '">Закрити</button></article>'
    );
  }).join("");
}

let shareLoad = 0;

async function loadShares() {
  const ticket = ++shareLoad;
  const res = await fetch("/api/access");
  const body = await res.json().catch(() => ({}));
  if (ticket !== shareLoad || !res.ok) return;
  const host = $("access-host");
  if (body.host && body.host !== "127.0.0.1") {
    host.textContent = "Посилання веде на " + body.host + ". Якщо Windows спитає дозвіл мережі, дозвольте його для приватної мережі.";
  } else {
    host.textContent = "Комп'ютер зараз не бачить офісну мережу. Посилання відкриється лише на цьому комп'ютері.";
  }
  renderShares(body.shares || []);
}

async function createShare(kind) {
  const res = await fetch("/api/access", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: kind }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    setSave("bad", body.error || "Не вдалося створити посилання");
    return;
  }
  await loadShares();
  try {
    await navigator.clipboard.writeText(body.url);
    setSave("ok", "Посилання скопійовано");
  } catch (error) {
    setSave("ok", "Посилання створено");
  }
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    setSave("ok", "Посилання скопійовано");
  } catch (error) {
    setSave("bad", "Скопіюйте посилання вручну");
  }
}

async function revokeShare(id) {
  if (!confirm("Закрити це посилання? Воно перестане відкриватися.")) return;
  const res = await fetch("/api/access?id=" + encodeURIComponent(id), { method: "DELETE" });
  if (!res.ok) {
    setSave("bad", "Не вдалося закрити доступ");
    return;
  }
  await loadShares();
  setSave("ok", "Доступ закрито");
}

function applyRole(next) {
  role = next || "owner";
  document.body.dataset.role = role;
  const note = $("role-note");
  if (role === "view") {
    note.hidden = false;
    note.textContent = "Перегляд. Змінити план за цим посиланням не можна.";
  } else if (role === "edit") {
    note.hidden = false;
    note.textContent = "Редагування за посиланням. Зміни зберігаються в календар.";
  } else {
    note.hidden = true;
  }
  const access = $("access-block");
  if (access) access.hidden = role !== "owner";
  const refresh = $("refresh");
  if (refresh) refresh.hidden = role !== "owner";
}

async function reloadPlan() {
  const before = JSON.stringify(plan);
  const res = await fetch("/api/plan", { cache: "no-store" });
  const next = await res.json();
  // Помилка замість плану: лишаємо на сторінці те, що є, інакше порожнеча збереглася б як правка.
  if (!res.ok || !Array.isArray(next.posts)) throw new Error(next.error || "План не завантажився");
  // Хтось друкував, поки план вантажився: накладаємо ці правки на свіжий план.
  const typed = window.PlannerMerge && JSON.stringify(plan) !== before;
  plan = typed ? window.PlannerMerge.mergePlan(JSON.parse(before), plan, next) : next;
  if (!plan.marks) plan.marks = {};
  plan.networks = cleanNetworks(plan.networks);
  plan.statuses = cleanStatuses(plan.statuses);
  activeNets = new Set(allNetworks().map((item) => item.id));
  paint();
  if (typed) touch();
}

async function refreshFromRepo() {
  if (!plan) {
    location.reload();
    return;
  }
  const button = $("refresh");
  button.disabled = true;
  setSave("", "Оновлення…");
  try {
    // Спершу записуємо своє: інакше щойно набране зникло б.
    clearTimeout(saveTimer);
    if (role !== "view" && !(await save())) {
      setSave("bad", "Не оновлено: спершу треба зберегти зміни. Спробуйте ще раз");
      return;
    }
    const res = await fetch("/api/sync", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    await reloadPlan();
    if (data.ok) {
      setSave("ok", "Оновлено");
    } else {
      setSave("bad", "Не вдалося оновити: " + (data.message || "перезапустіть планер"));
    }
  } catch (error) {
    setSave("bad", "Не вдалося оновити. Показую попередню версію");
  } finally {
    button.disabled = false;
  }
}

$("refresh").addEventListener("click", refreshFromRepo);

// ---- Великий перегляд креативу ----
let zoomFrom = null;

function openZoom(button) {
  const image = button.querySelector("img");
  if (!image || !image.currentSrc) return; // ще вантажиться або не завантажилась
  zoomFrom = button;
  $("zoom-img").src = image.currentSrc;
  $("zoom").hidden = false;
  $("zoom-close").focus();
}

function closeZoom() {
  $("zoom").hidden = true;
  $("zoom-img").removeAttribute("src");
  if (zoomFrom && zoomFrom.isConnected) zoomFrom.focus();
  zoomFrom = null;
}

// Виділяли текст і відпустили мишу за краєм вікна: браузер шле click на тло,
// але натискання почалось усередині, тому вікно не закриваємо.
let pressedOn = null;
document.addEventListener("pointerdown", (event) => { pressedOn = event.target; }, true);
document.addEventListener("click", (event) => {
  if (event.detail && event.target.classList.contains("modal") && pressedOn !== event.target) event.stopImmediatePropagation();
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!$("zoom").hidden) {
    closeZoom();
    return;
  }
  if (eraseId) {
    hideErase();
    return;
  }
  if (!$("settings-modal").hidden) {
    closeSettings();
    return;
  }
  if (selectedId) closePanel();
});

document.addEventListener("dblclick", (event) => {
  const chip = event.target.closest(".chip[data-open]");
  if (!chip || role === "view") return;
  event.preventDefault();
  clearTimeout(openTimer);
  openTimer = null;
  chip.classList.remove("pending");
  if (selectedId) {
    selectedId = null;
    renderPanel();
  }
  showErase(chip.dataset.open, chip);
});

window.addEventListener("scroll", () => {
  if (eraseId) hideErase();
}, true);

let dragId = "";
let suppressClick = false;
let openTimer = null;
let eraseId = "";

function hideErase() {
  eraseId = "";
  const pop = $("erase-pop");
  if (pop) pop.hidden = true;
}

function showErase(id, chip) {
  eraseId = id;
  const pop = $("erase-pop");
  if (!pop || !chip) return;
  pop.hidden = false;
  const rect = chip.getBoundingClientRect();
  const box = pop.getBoundingClientRect();
  let left = Math.min(Math.max(8, rect.left), window.innerWidth - box.width - 8);
  let top = rect.bottom + 6;
  if (top + box.height > window.innerHeight - 8) top = Math.max(8, rect.top - box.height - 6);
  pop.style.left = left + "px";
  pop.style.top = top + "px";
}

function removePost(id) {
  const post = postById(id);
  if (!post || role === "view") return;
  plan.posts = plan.posts.filter((item) => item.id !== post.id);
  if (selectedId === post.id) selectedId = null;
  hideErase();
  paint();
  touch();
}

function openPost(id) {
  if (id !== selectedId) slotNet = "";
  selectedId = id;
  const post = postById(selectedId);
  if (post) {
    const parts = post.date.split("-").map(Number);
    viewYear = parts[0];
    viewMonth = parts[1] - 1;
    localStorage.setItem("planner-month", viewYear + "-" + pad(viewMonth + 1));
    const ids = postNetworks(post);
    if (!ids.some((item) => activeNets.has(item)) && ids[0]) activeNets.add(ids[0]);
  }
  renderTitle();
  renderLegend();
  renderCalendar();
  renderPanel();
}

function armOpen(chip) {
  clearTimeout(openTimer);
  document.querySelectorAll(".chip.pending").forEach((node) => node.classList.remove("pending"));
  chip.classList.add("pending");
  const id = chip.dataset.open;
  openTimer = setTimeout(() => {
    openTimer = null;
    openPost(id);
  }, 350);
}

function clearDropMarks() {
  document.querySelectorAll(".day.drop-on, .chip.dragging").forEach((node) => {
    node.classList.remove("drop-on", "dragging");
  });
}

document.addEventListener("dragstart", (event) => {
  const chip = event.target.closest(".chip[data-open]");
  if (!chip || role === "view") {
    event.preventDefault();
    return;
  }
  dragId = chip.dataset.open;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", dragId);
  chip.classList.add("dragging");
});

document.addEventListener("dragover", (event) => {
  const day = event.target.closest(".day[data-date]");
  if (!day || !dragId || role === "view") return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  document.querySelectorAll(".day.drop-on").forEach((node) => {
    if (node !== day) node.classList.remove("drop-on");
  });
  day.classList.add("drop-on");
});

document.addEventListener("dragleave", (event) => {
  const day = event.target.closest(".day[data-date]");
  if (!day || day.contains(event.relatedTarget)) return;
  day.classList.remove("drop-on");
});

document.addEventListener("drop", (event) => {
  const day = event.target.closest(".day[data-date]");
  const id = dragId;
  clearDropMarks();
  dragId = "";
  if (!day || !id || role === "view") return;
  event.preventDefault();
  suppressClick = true;
  const post = postById(id);
  if (!post || post.date === day.dataset.date) return;
  post.date = day.dataset.date;
  paint();
  touch();
});

document.addEventListener("dragend", () => {
  if (dragId) suppressClick = true;
  dragId = "";
  clearDropMarks();
});

document.addEventListener("click", (event) => {
  if (suppressClick) {
    suppressClick = false;
    event.preventDefault();
    return;
  }
  if (event.target.closest("#zoom")) {
    closeZoom();
    return;
  }
  const zoom = event.target.closest("[data-zoom]");
  if (zoom) {
    openZoom(zoom);
    return;
  }
  if (event.target.id === "erase-yes") {
    const id = eraseId;
    hideErase();
    removePost(id);
    return;
  }
  if (event.target.id === "erase-copy") {
    const id = eraseId;
    hideErase();
    copyPost(id, false);
    return;
  }
  if (event.target.id === "erase-no") {
    hideErase();
    return;
  }
  if (eraseId && !event.target.closest("#erase-pop")) hideErase();
  if (event.target.closest("#settings-btn")) {
    openSettings();
    return;
  }
  if (event.target.id === "settings-modal" || event.target.closest("[data-close-settings]")) {
    closeSettings();
    return;
  }
  if (event.target.id === "theme-light" || event.target.id === "theme-dark") {
    applyTheme(event.target.id === "theme-dark" ? "dark" : "light");
    return;
  }
  const statusSwatch = event.target.closest("[data-status-swatch]");
  if (statusSwatch) {
    pickedStatusColor = statusSwatch.dataset.statusSwatch;
    renderStatusSwatches();
    return;
  }
  if (event.target.id === "status-add") {
    addStatus();
    return;
  }
  const dropStatus = event.target.closest("[data-drop-status]");
  if (dropStatus) {
    removeStatus(dropStatus.dataset.dropStatus);
    return;
  }
  const swatch = event.target.closest("[data-swatch]");
  if (swatch) {
    pickedColor = swatch.dataset.swatch;
    renderSwatches();
    return;
  }
  if (event.target.id === "net-add") {
    addNetwork();
    return;
  }
  const dropNet = event.target.closest("[data-drop-net]");
  if (dropNet) {
    removeNetwork(dropNet.dataset.dropNet);
    return;
  }
  const postNet = event.target.closest("[data-post-net]");
  if (postNet && !postNet.disabled) {
    const post = postById(selectedId);
    if (!post || role === "view") return;
    const ids = postNetworks(post);
    const id = postNet.dataset.postNet;
    const next = ids.includes(id) ? ids.filter((item) => item !== id) : ids.concat(id);
    if (!ids.includes(id)) slotNet = id;
    if (setPostNetworks(post, next)) syncPostNets(post);
    return;
  }
  if (event.target.closest("[data-post-all]") && role !== "view") {
    const post = postById(selectedId);
    if (!post) return;
    if (setPostNetworks(post, allNetworks().map((item) => item.id))) syncPostNets(post);
    return;
  }
  if (event.target.id === "make-view") {
    createShare("view");
    return;
  }
  if (event.target.id === "make-edit") {
    createShare("edit");
    return;
  }
  const copy = event.target.closest("[data-copy]");
  if (copy) {
    copyText(copy.dataset.copy);
    return;
  }
  const revoke = event.target.closest("[data-revoke]");
  if (revoke) {
    revokeShare(revoke.dataset.revoke);
    return;
  }
  if (event.target.id === "modal" || event.target.closest("[data-close]")) {
    closePanel();
    return;
  }
  if (event.target.id === "prev") {
    shiftMonth(-1);
    return;
  }
  if (event.target.id === "next") {
    shiftMonth(1);
    return;
  }
  if (event.target.id === "allow-notify" && typeof Notification !== "undefined") {
    Notification.requestPermission().then(() => pingReminders());
    return;
  }
  const netBtn = event.target.closest("[data-net]");
  if (netBtn) {
    toggleNet(netBtn.dataset.net);
    return;
  }
  if (event.target.closest("[data-all]")) {
    activeNets = new Set(allNetworks().map((item) => item.id));
    renderLegend();
    renderCalendar();
    return;
  }
  const open = event.target.closest("[data-open]");
  if (open) {
    if (open.classList.contains("chip") && role !== "view") {
      if (event.detail > 1) return;
      armOpen(open);
      return;
    }
    openPost(open.dataset.open);
    return;
  }
  const add = event.target.closest("[data-add]");
  if (add) {
    if (role !== "view") addPost(add.dataset.add);
    return;
  }
  const slotPick = event.target.closest("[data-slot-pick]");
  if (slotPick && role !== "view") {
    const key = slotPick.dataset.slotPick;
    document.querySelector('[data-slot-file="' + CSS.escape(key) + '"]')?.click();
    return;
  }
  if (event.target.id === "pick") $("file")?.click();
  if (event.target.id === "save-post") savePost();
  if (event.target.id === "copy-post") copyPost();
  if (event.target.id === "clear-file") clearCreative();
  if (event.target.id === "remove") {
    const post = postById(selectedId);
    if (!post) return;
    if (!confirm("Прибрати цю публікацію з календаря?")) return;
    removePost(post.id);
  }
});

document.addEventListener("focusin", (event) => {
  if (role !== "view" && event.target.matches("#net-slots textarea.saved")) event.target.classList.remove("saved");
});

document.addEventListener("change", (event) => {
  if (event.target.id === "net-select") {
    switchNet(event.target.value);
    return;
  }
  if (event.target.dataset && event.target.dataset.coverStyle && role !== "view") {
    const post = postById(selectedId);
    if (!post) return;
    post.coverStyle = event.target.dataset.coverStyle;
    touch();
    return;
  }
  if (event.target.id === "file") upload(event.target.files[0]);
  if (event.target.dataset && event.target.dataset.slotFile) {
    const input = event.target;
    uploadSlot(input.files[0], input.dataset.slotFile).finally(() => { input.value = ""; });
  }
});

document.addEventListener("dragover", (event) => {
  if (event.target.closest("#drop")) event.preventDefault();
});

document.addEventListener("drop", (event) => {
  if (!event.target.closest("#drop")) return;
  event.preventDefault();
  upload(event.dataTransfer.files[0]);
});

applyTheme(localStorage.getItem("planner-theme"));

async function boot() {
  const sessionRes = await fetch("/api/session");
  if (!sessionRes.ok) {
    document.body.innerHTML = '<main class="denied"><h1>Контент-план</h1><p>Потрібне посилання від власника календаря.</p></main>';
    return;
  }
  const session = await sessionRes.json();
  applyRole(session.role);
  const saved = localStorage.getItem("planner-month");
  if (saved && /^\d{4}-\d{2}$/.test(saved)) {
    viewYear = Number(saved.slice(0, 4));
    viewMonth = Number(saved.slice(5, 7)) - 1;
  }
  const res = await fetch("/api/plan");
  const first = await res.json();
  if (!res.ok || !Array.isArray(first.posts)) {
    setSave("bad", "План не завантажився. Оновіть сторінку");
    return;
  }
  plan = first;
  if (!plan.marks) plan.marks = {};
  plan.networks = cleanNetworks(plan.networks);
  plan.statuses = cleanStatuses(plan.statuses);
  let moved = false;
  for (const post of plan.posts || []) {
    if (post.status === "text") {
      post.status = "planned";
      moved = true;
    }
  }
  activeNets = new Set(allNetworks().map((item) => item.id));
  paint();
  if (moved) touch();
  else setSave("ok", "Збережено");
  pingReminders();
  setInterval(pingReminders, 60000);
}

boot();
