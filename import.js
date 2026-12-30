// ---- Імпорт постів з папки ----
// Окремий файл, щоб не чіпати app.js. Використовує глобальні plan, role, touch, paint,
// esc, net, allNetworks, postNetworks, setPostNetworks, setSave з app.js.
//
// Що приймає: папку, де кожна підпапка = один пост. Назва підпапки починається з дати,
// далі за бажанням час і тема: «05.12», «2026-12-05», «05.12 10.00 Міф чи факт».
// Можна обрати й одну таку підпапку напряму. Файли розпізнаються за типом:
//   .png .jpg .jpeg .gif .mp4 .mov → креатив мережі; .txt → лише текст мережі.
// Мережа береться з імені файлу (instagram.mp4, 05-Instagram-reel.mp4, текст фейсбук.txt).
// «обкладинка» або «cover» в імені картинки → обкладинка для рілс; «тема.txt» → тема;
// «текст.txt» без мережі → загальний текст поста.
// Далі попередній перегляд: для кожного рядка видно дату, мережі, файли і що буде зроблено
// (новий пост чи оновлення існуючого). Нічого не записується, поки не натиснути «Імпортувати».

(function () {
  const FILE_OK = /\.(png|jpe?g|gif|mp4|mov)$/i;
  let picked = []; // File[] з обраної папки
  let rows = []; // розібрані рядки для перегляду
  let running = false; // поки йде імпорт, вікно не закриваємо: інакше план перечитається посеред запису

  const norm = (value) => String(value || "").toLowerCase().replace(/[\s_\-·.]+/g, "").replace(/ё/g, "е");
  const stripDir = (file) => (file.webkitRelativePath || file.name).split("/").slice(1).join("/");

  function netByName(value) {
    const key = norm(value);
    if (!key) return null;
    return allNetworks().find((item) => norm(item.id) === key || norm(item.label) === key) || null;
  }

  async function readText(file) {
    const buf = await file.arrayBuffer();
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
    } catch (error) {
      // Excel без «CSV UTF-8» зберігає у windows-1251.
      return new TextDecoder("windows-1251").decode(buf);
    }
  }

  function parseDate(value) {
    const raw = String(value || "").trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
    if (m) return mkDate(m[1], m[2], m[3]);
    m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/.exec(raw);
    if (m) return mkDate(m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : viewYear, m[2], m[1]);
    m = /^(\d{1,2})(?!\d)/.exec(raw);
    if (m) return mkDate(viewYear, viewMonth + 1, m[1]);
    return "";
  }

  function mkDate(y, mo, d) {
    const year = Number(y), month = Number(mo), day = Number(d);
    const probe = new Date(year, month - 1, day);
    if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return "";
    return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  function parseTime(value) {
    const m = /^(\d{1,2})[:.](\d{2})/.exec(String(value || "").trim());
    return m && Number(m[1]) < 24 ? m[1].padStart(2, "0") + ":" + m[2] : "";
  }

  function emptyRow() {
    return { date: "", time: "", theme: "", status: "", text: "", id: "", nets: {}, cover: null, coverName: "", coverStyle: "", problems: [], target: "" };
  }

  function slot(row, id) {
    if (!row.nets[id]) row.nets[id] = { text: "", file: null, fileName: "" };
    return row.nets[id];
  }

  // Мережа з імені файлу: точна назва/id, потім найдовша назва всередині імені, потім синоніми.
  const ALIASES = {
    instagram: ["ig", "insta", "інста", "інстаграм", "инстаграм"],
    facebook: ["fb", "фб", "фейсбук", "фейсбук"],
    linkedin: ["li", "лінкедін", "лінкедин", "линкедин"],
    telegram: ["tg", "тг", "телеграм"],
    tiktok: ["tt", "тікток", "тиктокк", "тикток"],
    youtube: ["yt", "ютуб", "shorts", "шортс"],
    threads: ["тредс"],
  };
  function netFromName(base) {
    const exact = netByName(base);
    if (exact) return exact;
    const key = norm(base);
    let best = null;
    for (const item of allNetworks()) {
      for (const name of [item.id, item.label]) {
        const n = norm(name);
        if (n.length >= 4 && key.includes(n) && (!best || n.length > best.len)) best = { item, len: n.length };
      }
    }
    if (best) return best.item;
    const words = String(base).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    for (const [id, list] of Object.entries(ALIASES)) {
      if (words.some((word) => list.includes(word))) return net(id);
    }
    return null;
  }

  async function fromFolders() {
    const groups = new Map();
    for (const file of picked) {
      const parts = (file.webkitRelativePath || file.name).split("/");
      // Файли просто в обраній папці: пост, якщо сама папка названа датою.
      const dir = parts.length < 3 ? parts[0] : parts.slice(1, -1).join("/");
      if (!groups.has(dir)) groups.set(dir, []);
      groups.get(dir).push(file);
    }
    const out = [];
    for (const [dir, files] of [...groups.entries()].sort()) {
      const folder = dir.split("/").pop();
      const date = parseDate(folder);
      if (!date) continue;
      const row = emptyRow();
      row.source = dir;
      row.date = date;
      const rest = folder.replace(/^[\d.\-/]+[\s_-]*/, "");
      const time = /^(\d{1,2})[:.](\d{2})(?!\d)[\s_-]*/.exec(rest);
      if (time) row.time = parseTime(time[0]);
      row.theme = (time ? rest.slice(time[0].length) : rest).trim();
      for (const file of files) {
        const base = file.name.replace(/\.[^.]+$/, "");
        const key = norm(base);
        const isText = /\.txt$/i.test(file.name);
        const isMedia = FILE_OK.test(file.name);
        if (!isText && !isMedia) {
          row.problems.push("пропущено «" + file.name + "»: формат не підтримується (потрібні PNG, JPG, GIF, MP4, MOV або .txt)");
          continue;
        }
        if (isText && ["тема", "theme"].includes(key)) { row.theme = (await readText(file)).trim().split(/\r?\n/)[0]; continue; }
        if (!isText && /(обкладинка|обложка|cover)/.test(key)) { row.cover = file; row.coverName = file.name; continue; }
        const item = netFromName(base);
        if (!item) {
          if (isText && /^(текст|text)$/.test(key)) { row.text = (await readText(file)).trim(); continue; }
          row.problems.push("не впізнано мережу у файлі «" + file.name + "»");
          continue;
        }
        const s = slot(row, item.id);
        if (isText) s.text = (await readText(file)).trim();
        else if (s.file) row.problems.push(item.label + ": кілька креативів, взято «" + s.file.name + "», пропущено «" + file.name + "»");
        else { s.file = file; s.fileName = file.name; }
      }
      out.push(row);
    }
    return out;
  }

  // Який існуючий пост оновити: id, або пост того ж дня зі спільною мережею (і тією ж темою, якщо є кілька).
  function guessTarget(row) {
    if (row.id && postById(row.id)) return row.id;
    const ids = Object.keys(row.nets);
    const same = plan.posts.filter((post) => post.date === row.date);
    let hits = same.filter((post) => postNetworks(post).some((id) => ids.includes(id)));
    if (hits.length > 1 && row.theme) {
      const byTheme = hits.filter((post) => norm(post.theme) === norm(row.theme));
      if (byTheme.length) hits = byTheme;
    }
    if (hits.length === 1) return hits[0].id;
    if (!hits.length && same.length === 1 && !ids.length) return same[0].id;
    return "";
  }

  function check(row) {
    if (!row.date || row.date.startsWith("?")) row.problems.push("не розпізнано дату" + (row.date ? " «" + row.date.slice(1) + "»" : ""));
    for (const [id, s] of Object.entries(row.nets)) {
      if (s.fileName && !s.file) row.problems.push(net(id).label + ": файл «" + s.fileName + "» не знайдено в папці");
      else if (s.file && !FILE_OK.test(s.file.name)) row.problems.push(net(id).label + ": «" + s.file.name + "» не підходить (потрібен PNG, JPG, GIF, MP4 або MOV)");
    }
    if (row.coverName && !row.cover) row.problems.push("обкладинку «" + row.coverName + "» не знайдено в папці");
    else if (row.cover && !FILE_OK.test(row.cover.name)) row.problems.push("обкладинка «" + row.cover.name + "» не підходить за форматом");
    if (!Object.keys(row.nets).length && !row.text) row.problems.push("немає ні текстів, ні креативів");
  }

  // Попередження (не блокують рядок): зайві колонки і файли, які не відносяться до жодної мережі.
  const blocking = (row) => row.problems.some((text) => !/^(пропущено|не впізнано мережу|.*кілька креативів)/.test(text));

  function fmtDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return d + " " + MONTHS[m - 1];
  }

  function renderPreview() {
    const box = document.getElementById("imp-preview");
    if (!rows.length) {
      box.innerHTML = '<p class="hint">У папці не знайдено підпапок з датою в назві (наприклад «05.12 Тема»).</p>';
      document.getElementById("imp-go").disabled = true;
      return;
    }
    const body = rows.map((row, index) => {
      const nets = Object.entries(row.nets).map(([id, s]) => {
        const item = net(id);
        const bits = [];
        if (s.text) bits.push("текст " + s.text.length + " зн.");
        if (s.file) bits.push(esc(s.file.name));
        else if (s.fileName) bits.push('<b class="imp-bad">' + esc(s.fileName) + "</b>");
        return '<div><i class="dot" style="background:' + esc(item.color) + '"></i><b>' + esc(item.label) + "</b>: " + (bits.join(" · ") || "—") + "</div>";
      }).join("");
      const cover = row.cover ? "<div><b>Обкладинка</b>: " + esc(row.cover.name) + (row.coverStyle ? " (" + (row.coverStyle === "gray" ? "сіра" : "блакитна") + ")" : "") + "</div>" : "";
      const common = row.text ? "<div><b>Загальний текст</b>: " + row.text.length + " зн.</div>" : "";
      const same = row.date && !row.date.startsWith("?") ? plan.posts.filter((post) => post.date === row.date) : [];
      const options = ['<option value="">Новий пост</option>'].concat(same.map((post) =>
        '<option value="' + esc(post.id) + '"' + (post.id === row.target ? " selected" : "") + ">Оновити: " +
          esc((post.time || "") + " " + (post.theme || "без теми") + " · " + netsTitle(post)) + "</option>")).join("");
      const bad = blocking(row);
      return (
        '<tr class="' + (bad ? "imp-row-bad" : "") + '">' +
          '<td><input type="checkbox" data-imp-use="' + index + '"' + (row.use ? " checked" : "") + (bad ? " disabled" : "") + "></td>" +
          "<td><b>" + (row.date && !row.date.startsWith("?") ? fmtDate(row.date) : "?") + "</b>" + (row.time ? "<br>" + esc(row.time) : "") +
            '<br><small class="hint">' + esc(row.source || "") + "</small></td>" +
          "<td>" + esc(row.theme || "") + "</td>" +
          "<td>" + nets + cover + common +
            (row.problems.length ? '<div class="imp-bad">' + row.problems.map(esc).join("<br>") + "</div>" : "") + "</td>" +
          '<td><select data-imp-target="' + index + '"' + (bad ? " disabled" : "") + ">" + options + "</select></td>" +
        "</tr>"
      );
    }).join("");
    const ok = rows.filter((row) => !blocking(row)).length;
    box.innerHTML =
      '<p class="hint">Знайдено постів: ' + rows.length + ", готові до імпорту: " + ok +
        ". Те, чого немає в папці, у пості не стирається.</p>" +
      '<div class="imp-table-wrap"><table class="imp-table"><thead><tr><th></th><th>Дата</th><th>Тема</th><th>Мережі, тексти, файли</th><th>Що зробити</th></tr></thead>' +
      "<tbody>" + body + "</tbody></table></div>";
    updateGo();
  }

  function updateGo() {
    const n = rows.filter((row) => row.use && !blocking(row)).length;
    const go = document.getElementById("imp-go");
    go.disabled = !n;
    go.textContent = n ? "Імпортувати (" + n + ")" : "Імпортувати";
  }

  async function onPick(files) {
    picked = [...files].filter((file) => !/(^|\/)(\.|~\$|desktop\.ini$|thumbs\.db$)/i.test(file.webkitRelativePath || file.name));
    const status = document.getElementById("imp-status");
    status.textContent = "Читаю папку…";
    rows = await fromFolders();
    for (const row of rows) {
      check(row);
      row.target = blocking(row) ? "" : guessTarget(row);
      row.use = !blocking(row);
    }
    status.textContent = "Постів знайдено: " + rows.length;
    renderPreview();
  }

  async function sendFile(postId, key, file) {
    const res = await fetch(
      "/api/upload?postId=" + encodeURIComponent(postId) + "&network=" + encodeURIComponent(key) + "&name=" + encodeURIComponent(file.name),
      { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file },
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.file) throw new Error(body.error || "код " + res.status);
    return body.file;
  }

  async function runImport() {
    const todo = rows.filter((row) => row.use && !blocking(row));
    if (!todo.length) return;
    const go = document.getElementById("imp-go");
    const status = document.getElementById("imp-status");
    go.disabled = true;
    running = true;
    const errors = [];
    let created = 0, updated = 0;
    for (let i = 0; i < todo.length; i++) {
      const row = todo[i];
      status.textContent = "Імпортую " + (i + 1) + " з " + todo.length + "…";
      let post = row.target ? postById(row.target) : null;
      if (post) updated++;
      else {
        post = {
          id: crypto.randomUUID(), date: row.date, network: "linkedin", networks: ["linkedin"], time: "09:30",
          theme: "Нова тема", goal: "", angle: "", text: "", cta: "", link: "", brief: "", status: "draft", creative: null,
        };
        plan.posts.push(post);
        created++;
      }
      const ids = Object.keys(row.nets);
      if (ids.length) {
        const base = row.target ? postNetworks(post) : [];
        setPostNetworks(post, base.concat(ids));
      }
      if (row.time) post.time = row.time;
      if (row.theme) post.theme = row.theme.slice(0, 140);
      if (row.status) post.status = row.status;
      if (row.text) post.text = row.text;
      if (row.coverStyle) post.coverStyle = row.coverStyle;
      for (const [id, s] of Object.entries(row.nets)) {
        if (s.text) post.texts = Object.assign({}, post.texts, { [id]: s.text });
        if (s.file) {
          try {
            const saved = await sendFile(post.id, id, s.file);
            post.creatives = Object.assign({}, post.creatives, { [id]: saved });
          } catch (error) {
            errors.push(fmtDate(row.date) + ", " + net(id).label + ": " + error.message);
          }
        }
      }
      if (row.cover) {
        try {
          post.cover = await sendFile(post.id, "cover", row.cover);
        } catch (error) {
          errors.push(fmtDate(row.date) + ", обкладинка: " + error.message);
        }
      }
    }
    running = false;
    paint();
    document.body.classList.add("modal-open"); // paint() зняв позначку, а вікно ще відкрите
    touch();
    status.innerHTML = "Готово: нових постів " + created + ", оновлено " + updated + "." +
      (errors.length ? '<div class="imp-bad">Не завантажились файли:<br>' + errors.map(esc).join("<br>") + "</div>" : "");
    rows = [];
    document.getElementById("imp-preview").innerHTML = "";
    go.textContent = "Імпортувати";
  }

  function openImport() {
    if (role === "view") return;
    rows = [];
    picked = [];
    document.getElementById("imp-preview").innerHTML = "";
    document.getElementById("imp-status").textContent = "";
    document.getElementById("imp-go").disabled = true;
    document.getElementById("imp-folder").value = "";
    document.getElementById("import-modal").hidden = false;
    document.body.classList.add("modal-open");
  }

  function closeImport() {
    if (running) return;
    document.getElementById("import-modal").hidden = true;
    document.body.classList.remove("modal-open");
  }

  function mount() {
    const style = document.createElement("style");
    style.textContent = `
      .import-panel.panel { width: min(1100px, 96vw); max-height: calc(100vh - 40px); overflow: auto; }
      .import-panel .imp-pick { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin: 8px 0; }
      .import-panel details { margin: 6px 0 10px; font-size: 13px; }
      .import-panel details pre { white-space: pre-wrap; background: rgba(127,127,127,.1); padding: 8px 10px; border-radius: 8px; font-size: 12px; }
      .imp-table-wrap { overflow: auto; }
      .imp-table { width: 100%; border-collapse: collapse; font-size: 13px; }
      .imp-table th, .imp-table td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid rgba(127,127,127,.25); }
      .imp-table td .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; }
      .imp-table select { max-width: 260px; }
      .imp-row-bad { opacity: .75; }
      .imp-bad { color: var(--ink); font-weight: 600; border-left: 3px solid var(--accent); padding-left: 6px; }
      .import-panel .imp-foot { display: flex; gap: 10px; align-items: center; justify-content: flex-end; margin-top: 12px; }
      .month-nav #import-btn { width: auto; padding: 0 12px; font-size: 13px; }
    `;
    document.head.appendChild(style);

    const modal = document.createElement("div");
    modal.className = "modal";
    modal.id = "import-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="panel import-panel" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div class="panel-head">
          <h2 id="import-title">Імпорт постів</h2>
          <button class="close" type="button" data-close-import="1" aria-label="Закрити">×</button>
        </div>
        <p class="hint">Оберіть папку з постами: кожна підпапка з датою в назві стає постом. Картинки й відео йдуть у креатив мережі, .txt лише в текст мережі.</p>
        <details>
          <summary>Як назвати файли</summary>
          <pre>Грудень/
  05.12 10.00 Міф чи факт/      ← дата, час (через крапку), тема
    instagram.txt               ← текст для Instagram
    instagram.mp4               ← креатив для Instagram
    05-facebook.png             ← мережа може бути будь-де в імені
    текст фейсбук.txt           ← теж Facebook (ig, fb, tg, li, yt, tt теж підходять)
    обкладинка.png              ← обкладинка для рілс
    тема.txt                    ← необов'язково: тема замість назви папки
    текст.txt                   ← необов'язково: загальний текст поста
Креатив: PNG, JPG, GIF, MP4, MOV. Текст: .txt.</pre>
        </details>
        <div class="imp-pick">
          <input type="file" id="imp-folder" webkitdirectory multiple hidden>
          <button class="btn primary" type="button" id="imp-choose">Обрати папку</button>
          <span id="imp-status" class="hint"></span>
        </div>
        <div id="imp-preview"></div>
        <div class="imp-foot">
          <button class="btn ghost" type="button" data-close-import="1">Закрити</button>
          <button class="btn primary" type="button" id="imp-go" disabled>Імпортувати</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "import-btn";
    btn.textContent = "Імпорт";
    btn.title = "Імпортувати пости з папки з креативами і текстами";
    const refresh = document.getElementById("refresh");
    if (refresh) refresh.after(btn);

    btn.addEventListener("click", openImport);
    document.getElementById("imp-choose").addEventListener("click", () => document.getElementById("imp-folder").click());
    document.getElementById("imp-folder").addEventListener("change", (event) => {
      if (event.target.files && event.target.files.length) onPick(event.target.files);
    });
    document.getElementById("imp-go").addEventListener("click", runImport);
    modal.addEventListener("click", (event) => {
      if (event.target === modal || event.target.closest("[data-close-import]")) closeImport();
    });
    modal.addEventListener("change", (event) => {
      const t = event.target;
      if (t.dataset.impUse) { rows[Number(t.dataset.impUse)].use = t.checked; updateGo(); }
      if (t.dataset.impTarget !== undefined) rows[Number(t.dataset.impTarget)].target = t.value;
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modal.hidden) closeImport();
    });
  }

  mount();
})();
