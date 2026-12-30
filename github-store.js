// Замість server.js: відповідає на ті самі /api/... запити app.js,
// але читає й пише файли в приватному репозиторії через GitHub API.
// Вантажиться до app.js.
(function () {
  // Чужий сайт відкрив календар у рамці: не працюємо, щоб кліки не можна було підмінити.
  if (window.top !== window.self) return;

  const CFG = window.PLANNER_ONLINE;
  const REPO = "/repos/" + CFG.owner + "/" + CFG.repo;
  const KEY = "planner-online-access";
  const TOKEN = /^github_pat_[A-Za-z0-9_]{20,300}$/;
  const PLAN = "data/plan.json";
  const MAX_FILE = 30 * 1024 * 1024;
  const MIME = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
    mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf",
  };
  const realFetch = window.fetch.bind(window);
  const { mergePlan, same } = window.PlannerMerge;

  try {
    if (localStorage.getItem("planner-theme") === "dark") document.documentElement.dataset.theme = "dark";
  } catch (error) {}

  // У мобільних браузерах new Notification() кидає помилку, тому сповіщень там немає.
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    try { Object.defineProperty(window, "Notification", { value: undefined, configurable: true }); } catch (error) {}
  }

  // ---- Доступ ----
  let access = null; // { role, token }

  function parseLink(value) {
    const match = /(?:^|#)(view|edit|owner)=([A-Za-z0-9_]+)\s*$/.exec(String(value || "").trim());
    return match && TOKEN.test(match[2]) ? { role: match[1], token: match[2] } : null;
  }

  function readSaved(store) {
    try {
      const data = JSON.parse(store.getItem(KEY) || "null");
      return data && TOKEN.test(data.token) && /^(view|edit|owner)$/.test(data.role) ? data : null;
    } catch (error) {
      return null;
    }
  }

  function remember(next) {
    // Власниця відкрила чуже посилання, щоб перевірити: її власний вхід не затираємо.
    const mine = readSaved(localStorage);
    const store = mine && mine.role === "owner" && next.role !== "owner" ? sessionStorage : localStorage;
    if (store === localStorage) sessionStorage.removeItem(KEY);
    store.setItem(KEY, JSON.stringify(next));
    access = next;
  }

  function forget() {
    if (readSaved(sessionStorage)) sessionStorage.removeItem(KEY);
    else localStorage.removeItem(KEY);
    access = null;
  }

  const fromLink = parseLink(location.hash);
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  access = readSaved(sessionStorage) || readSaved(localStorage);
  // Чуже або зіпсоване посилання не має затерти робочий вхід: спершу його перевіряє online-ui.js.
  let offered = null;
  if (fromLink && access && access.token !== fromLink.token) offered = fromLink;
  else if (fromLink) remember(fromLink);
  window.addEventListener("hashchange", () => { if (parseLink(location.hash)) location.reload(); });

  // ---- GitHub API ----
  function call(path, options, token) {
    const opts = options || {};
    const headers = { Accept: opts.accept || "application/vnd.github+json" };
    if (token !== null) headers.Authorization = "Bearer " + (token || (access && access.token));
    if (opts.body) headers["Content-Type"] = "application/json";
    return realFetch(CFG.api + path, {
      method: opts.method || "GET", headers, cache: "no-store", credentials: "omit",
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  }

  const filePath = (path) => REPO + "/contents/" + path.split("/").map(encodeURIComponent).join("/");

  async function fail(res, what) {
    const error = new Error(what);
    error.status = res.status;
    if (res.status === 401) error.message = "Доступ закрито або ключ більше не діє";
    else if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
      error.message = "GitHub просить паузу. Спробуйте за кілька хвилин";
    } else if (res.status === 403) error.message = "Це посилання не дає права змінювати";
    throw error;
  }

  async function listDir(dir) {
    const res = await call(filePath(dir));
    if (res.status === 404) return [];
    if (!res.ok) await fail(res, "Не вдалося прочитати сховище");
    return res.json();
  }

  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(new Error("Не вдалося прочитати файл"));
      reader.readAsDataURL(blob);
    });
  }

  // Записи йдуть по одному: паралельні коміти в одну гілку GitHub відхиляє.
  let queue = Promise.resolve();
  function inQueue(job) {
    const next = queue.then(job, job);
    queue = next.catch(() => {});
    return next;
  }

  const conflict = (res) => res.status === 409 || res.status === 422;

  // ---- План ----
  let remote = null; // { doc, sha } що лежить на GitHub
  let view = null; // що цей браузер востаннє прочитав або зберіг

  // Биті записи не мають ламати сторінку; допис без id отримує сталий id, щоб не загубитися.
  const cleanItems = (list, prefix) => list.filter((item) => item && typeof item === "object" && !Array.isArray(item))
    .map((item, index) => (typeof item.id === "string" && item.id ? item : Object.assign({}, item, { id: prefix + index })));
  const text = (value) => (typeof value === "string" ? value : "");

  function normal(doc) {
    if (!doc || !Array.isArray(doc.posts)) throw new Error("План у сховищі пошкоджено. Нічого не змінюю, поверніть попередню версію");
    const out = Object.assign({}, doc);
    out.marks = out.marks || {};
    out.posts = cleanItems(out.posts, "post-").map((post) => (typeof post.date === "string" ? post : Object.assign({}, post, { date: "" })));
    out.ideas = cleanItems(Array.isArray(out.ideas) ? out.ideas : [], "idea-").map((idea) => (
      typeof idea.title === "string" ? idea : Object.assign({}, idea, { title: text(idea.title) })
    ));
    out.networks = window.cleanNetworks(out.networks);
    out.statuses = window.cleanStatuses(out.statuses);
    return out;
  }

  const copy = (value) => JSON.parse(JSON.stringify(value));
  const content = (doc) => Object.assign({}, doc, { revision: 0 });

  async function planSha() {
    const item = (await listDir("data")).find((entry) => entry.name === "plan.json");
    return item ? item.sha : "";
  }

  async function loadRemote() {
    // sha і вміст мають бути з одного файлу, тому вміст беремо за його sha.
    const sha = await planSha();
    if (!sha) throw Object.assign(new Error("У сховищі ще немає плану"), { status: 404 });
    if (remote && remote.sha === sha) return remote;
    const res = await call(REPO + "/git/blobs/" + sha, { accept: "application/vnd.github.raw+json" });
    if (!res.ok) await fail(res, "Не вдалося прочитати план");
    remote = { doc: normal(await res.json()), sha };
    return remote;
  }

  async function savePlan(sent) {
    // Без прочитаного плану або без списку дописів це збій, а не правка: не пишемо нічого.
    if (!view || !sent || !Array.isArray(sent.posts)) throw new Error("Не збереглось: план не завантажено. Оновіть сторінку");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (!remote) await loadRemote();
      if (same(content(view), content(sent))) return remote.doc; // правок немає, зайвий коміт не потрібен
      const doc = mergePlan(view, sent, remote.doc);
      if (same(content(doc), content(remote.doc))) {
        view = sent;
        return remote.doc;
      }
      doc.revision += 1;
      const body = {
        message: "Контент-план: зміни",
        content: await toBase64(new Blob([JSON.stringify(doc, null, 2)])),
        sha: remote.sha,
      };
      const res = await call(filePath(PLAN), { method: "PUT", body });
      if (res.ok) {
        remote = { doc, sha: (await res.json()).content.sha };
        view = sent;
        return doc;
      }
      if (!conflict(res)) await fail(res, "Не збереглось");
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      remote = null;
    }
    throw new Error("Не збереглось: план зараз змінює інша людина");
  }

  // ---- Файли ----
  const blobs = new Map(); // шлях → Promise<Blob>

  function readFile(path) {
    if (!blobs.has(path)) {
      const job = (async () => {
        const type = MIME[path.split(".").pop().toLowerCase()];
        if (!path || !type) throw new Error("Такий тип файлу календар не відкриває");
        const res = await call(filePath(path), { accept: "application/vnd.github.raw+json" });
        if (!res.ok) await fail(res, res.status === 404 ? "Файлу немає в онлайн-сховищі" : "Файл не завантажився");
        return new Blob([await res.arrayBuffer()], { type });
      })();
      blobs.set(path, job);
      job.catch(() => blobs.delete(path));
    }
    return blobs.get(path);
  }

  async function writeFile(path, blob) {
    if (!blob.size) throw new Error("Порожній файл");
    if (blob.size > MAX_FILE) throw new Error("Файл більший за 30 МБ. Стисніть його або додайте посилання в текст");
    const cut = path.lastIndexOf("/");
    const encoded = await toBase64(blob);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const old = (await listDir(path.slice(0, cut))).find((item) => item.name === path.slice(cut + 1));
      const body = { message: "Контент-план: файл", content: encoded };
      if (old) body.sha = old.sha;
      const res = await call(filePath(path), { method: "PUT", body });
      if (res.ok) {
        blobs.set(path, Promise.resolve(blob));
        return;
      }
      if (!conflict(res)) await fail(res, "Не вдалося завантажити файл");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("Не вдалося завантажити файл");
  }

  const cleanDir = (value) => String(value || "").normalize("NFC").replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 80);
  const cleanName = (value) => String(value || "").normalize("NFC").replace(/^.*[/\\]/, "")
    .replace(/[^\p{L}\p{N}._-]/gu, "-").replace(/^\.+/, "").slice(-150);

  // "/uploads/<пост>/<файл>" або "/creatives/<файл>" → шлях у репозиторії
  function mediaPath(url) {
    let parts;
    try {
      parts = String(url).replace(/^\//, "").split("/").map(decodeURIComponent);
    } catch (error) {
      return "";
    }
    const ok = parts.length > 1 && /^(uploads|creatives)$/.test(parts[0]) && parts.every((part) => part && part !== "." && part !== ".." && !/[/\\\0]/.test(part));
    return ok ? parts.join("/") : "";
  }

  // ---- Відповіді для app.js ----
  const json = (code, data) => new Response(JSON.stringify(data), { status: code, headers: { "Content-Type": "application/json" } });

  async function route(input, init) {
    const url = new URL(input, "https://planner.invalid");
    const method = (init && init.method) || "GET";
    const q = url.searchParams;
    if (url.pathname === "/api/session") {
      await window.PlannerOnline.enter();
      return json(200, { role: access.role });
    }
    if (url.pathname === "/api/plan" && method === "GET") {
      const { doc } = await inQueue(loadRemote);
      view = copy(doc);
      return json(200, doc);
    }
    if (url.pathname === "/api/sync") {
      return json(200, { ok: true });
    }
    if (url.pathname.startsWith("/creatives/") && method === "GET") {
      return new Response(await readFile(mediaPath(url.pathname)));
    }
    if (access.role === "view") return json(403, { error: "Це посилання лише для перегляду" });
    if (url.pathname === "/api/plan" && method === "PUT") {
      const sent = JSON.parse(init.body);
      const doc = await inQueue(() => savePlan(sent));
      return json(200, { ok: true, revision: doc.revision });
    }
    if (url.pathname === "/api/upload") {
      const dir = cleanDir(q.get("postId"));
      const file = (cleanName(q.get("network")) + "-" + cleanName(q.get("name"))).slice(0, 180);
      if (!dir) return json(400, { error: "Не вистачає даних для файлу" });
      await inQueue(() => writeFile("uploads/" + dir + "/" + file, init.body));
      return json(200, { file });
    }
    if (url.pathname === "/api/creative" && method === "POST") {
      const kind = q.get("kind");
      let blob = init.body;
      let id = q.get("postId");
      if (!kind) {
        const body = JSON.parse(init.body);
        id = body.postId;
        const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(body.data || "");
        if (!match) return json(400, { error: "Потрібна картинка PNG, JPG, WEBP або GIF" });
        blob = new Blob([Uint8Array.from(atob(match[2]), (ch) => ch.charCodeAt(0))], { type: match[1] });
      }
      const ext = kind === "pdf" ? "pdf" : kind === "video" ? cleanDir(q.get("ext")) : blob.type.split("/")[1].replace("jpeg", "jpg");
      const file = (cleanDir(id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "post") + "." + ext;
      await inQueue(() => writeFile("creatives/" + file, blob));
      return json(200, { file });
    }
    if (url.pathname === "/api/creative" && method === "DELETE") return json(200, { ok: true }); // старі файли лишаємо
    return json(404, { error: "Немає такої дії" });
  }

  window.fetch = async (input, init) => {
    if (typeof input !== "string" || !input.startsWith("/")) return realFetch(input, init);
    try {
      return await route(input, init);
    } catch (error) {
      const text = error instanceof TypeError ? "Немає зв'язку з GitHub" : error.message;
      window.PlannerOnline.problem(text, error.status);
      return json(error.status || 503, { error: text });
    }
  };

  window.PlannerOnline = {
    call, readFile, mediaPath, remember, forget, parseLink, TOKEN, REPO, CFG,
    offered: () => offered,
    role: () => access && access.role,
    token: () => access && access.token,
    // Чи є в плані на сторінці зміни, яких ще немає на GitHub.
    dirty: (plan) => Boolean(view && plan) && !same(content(view), content(plan)),
    // Чи з'явились на GitHub зміни, яких немає на сторінці.
    async behind() {
      await inQueue(loadRemote);
      return !same(content(view), content(remote.doc));
    },
  };
})();
