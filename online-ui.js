// Те, що в онлайн-версії виглядає інакше: вхід, видача доступу, показ файлів, оновлення.
// Вантажиться між github-store.js і app.js; функції app.js підміняє в DOMContentLoaded.
(function () {
  const on = window.PlannerOnline;
  const SHARES = "planner-online-shares";
  const PLACE = location.origin + location.pathname.replace(/index\.html$/, "");
  const el = (id) => document.getElementById(id);

  // ---- Повідомлення ----
  let noteTimer = null;
  on.problem = (text, status) => {
    if (status === 401) {
      askAccess(text, true);
      return;
    }
    const box = el("online-note");
    box.textContent = text;
    box.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { box.hidden = true; }, 8000);
  };

  // ---- Вхід ----
  // Повертає "" якщо ключ підходить, інакше пояснення.
  async function tryToken(token) {
    let res;
    try {
      res = await on.call(on.REPO, {}, token);
    } catch (error) {
      return "Немає зв'язку з GitHub. Перевірте інтернет";
    }
    if (res.ok) return "";
    if (res.status === 401) return "Доступ закрито або ключ більше не діє";
    if (res.status === 404) return "Цей ключ не бачить репозиторій " + on.CFG.repo;
    return "GitHub не відповів (код " + res.status + "). Спробуйте за хвилину";
  }

  let entered = null;
  function askAccess(message, reload) {
    el("gate-note").textContent = message || "";
    el("gate").hidden = false;
    return new Promise((resolve) => {
      // Ключ перестав діяти посеред роботи: після нового входу спершу записуємо незбережене.
      entered = reload ? async () => {
        if (plan && on.role() !== "view" && on.dirty(plan)) {
          applyRole(on.role());
          if (!(await save())) return;
        }
        location.reload();
      } : resolve;
    });
  }

  // Відкрили посилання, а тут уже є інший вхід: міняємо його лише на робочий, а вхід власниці ще й питаємо.
  async function takeOffer() {
    const next = on.offered();
    if (!next) return;
    const problem = await tryToken(next.token);
    if (problem) {
      on.problem("Нове посилання не відкрилося: " + problem + ". Лишаю попередній вхід");
      return;
    }
    if (on.role() === "owner" && next.role === "owner" &&
      !confirm("На цьому пристрої вже є ваш вхід. Замінити його ключем із посилання? Погоджуйтеся, лише якщо створили це посилання самі.")) return;
    on.remember(next);
  }

  on.enter = async () => {
    let message = "";
    await takeOffer();
    if (on.token()) {
      message = await tryToken(on.token());
      if (!message) return;
    }
    await askAccess(message);
  };

  el("gate-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = el("gate-key").value.trim();
    const next = on.parseLink(value) || (on.TOKEN.test(value) ? { role: "owner", token: value } : null);
    if (!next) {
      el("gate-note").textContent = "Вставте посилання повністю або ключ, що починається з github_pat_";
      return;
    }
    el("gate-go").disabled = true;
    const problem = await tryToken(next.token);
    el("gate-go").disabled = false;
    el("gate-note").textContent = problem;
    if (problem) return;
    on.remember(next);
    el("gate-key").value = "";
    el("gate").hidden = true;
    if (entered) entered();
  });

  // ---- Картинки й відео з приватного репозиторію ----
  const urls = new WeakMap(); // Blob → адреса для показу
  function blobUrl(blob) {
    if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
    return urls.get(blob);
  }

  async function show(node) {
    const path = on.mediaPath(node.dataset.media);
    node.removeAttribute("data-media");
    try {
      if (!path) throw new Error("Файлу немає в онлайн-сховищі");
      node.src = blobUrl(await on.readFile(path));
    } catch (error) {
      const text = document.createElement("span");
      text.className = "slot-empty";
      text.textContent = error instanceof TypeError ? "Немає зв'язку" : error.message;
      node.replaceWith(text);
    }
  }

  function fillMedia() {
    document.querySelectorAll("[data-media]").forEach((node) => {
      if (node.tagName !== "VIDEO") {
        show(node);
        return;
      }
      if (node.hidden) return;
      // Відео тягнемо лише на прохання, щоб не з'їдати мобільний трафік.
      node.hidden = true;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn ghost";
      button.textContent = "▶ Показати відео";
      button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "Завантажую…";
        await show(node);
        node.hidden = false;
        button.remove();
      });
      node.before(button);
    });
  }
  new MutationObserver(fillMedia).observe(document.body, { childList: true, subtree: true });

  // На телефоні місяць довгий: при відкритті одразу показуємо сьогодні.
  new MutationObserver((changes, watcher) => {
    watcher.disconnect();
    if (matchMedia("(max-width: 720px)").matches) document.querySelector(".day.today")?.scrollIntoView({ block: "start" });
  }).observe(el("calendar"), { childList: true });

  document.addEventListener("click", async (event) => {
    const link = event.target.closest('a[href^="/uploads/"], a[href^="/creatives/"]');
    if (!link) return;
    event.preventDefault();
    try {
      const path = on.mediaPath(link.getAttribute("href"));
      const save = document.createElement("a");
      save.href = blobUrl(await on.readFile(path));
      save.download = path.split("/").pop();
      save.click();
    } catch (error) {
      on.problem(error.message, error.status);
    }
  });

  // ---- Доступ для інших ----
  // Список посилань живе лише в браузері власниці: у сховищі його побачив би кожен, хто має перегляд.
  function shares() {
    try {
      return JSON.parse(localStorage.getItem(SHARES) || "[]");
    } catch (error) {
      return [];
    }
  }
  const saveShares = (list) => localStorage.setItem(SHARES, JSON.stringify(list));
  const shareUrl = (item) => PLACE + "#" + item.role + "=" + item.token;
  const kind = () => (el("share-role").value === "edit" ? "edit" : "view");

  function keyPage() {
    const who = el("share-name").value.trim();
    const params = new URLSearchParams({
      name: ("Календар " + (kind() === "edit" ? "правки" : "перегляд") + (who ? " " + who : "")).slice(0, 40),
      target_name: on.CFG.owner,
      expires_in: "365",
      contents: kind() === "edit" ? "write" : "read",
    });
    return "https://github.com/settings/personal-access-tokens/new?" + params;
  }

  // Перевіряємо, що ключ дає рівно те, що обіцяє посилання.
  async function checkKey(token, role) {
    if (!on.TOKEN.test(token)) return "Ключ має починатися з github_pat_";
    if (token === on.token()) return "Це ваш власний ключ. Для іншої людини створіть окремий";
    if (shares().some((item) => item.token === token)) return "Цей ключ уже використано в іншому посиланні";
    const problem = await tryToken(token);
    if (problem) return problem;
    const list = await on.call("/user/repos?visibility=private&per_page=100", {}, token);
    if (!list.ok) return "Не вдалося перевірити ключ (код " + list.status + "). Спробуйте за хвилину";
    const full = (on.CFG.owner + "/" + on.CFG.repo).toLowerCase();
    if ((await list.json()).some((item) => String(item.full_name).toLowerCase() !== full)) {
      return "Цей ключ відкриває й інші ваші репозиторії. Створіть новий: Only select repositories → " + on.CFG.repo;
    }
    // Порожній об'єкт поза гілками: у сховищі нічого не міняє, але показує, чи є право запису.
    const probe = await on.call(on.REPO + "/git/blobs", { method: "POST", body: { content: "", encoding: "utf-8" } }, token);
    if (role === "view" && probe.ok) return "Цей ключ дозволяє змінювати. Для перегляду оберіть Contents: Read-only";
    if (role === "view" && probe.status !== 403 && probe.status !== 404) return "Не вдалося перевірити ключ (код " + probe.status + ")";
    if (role === "edit" && !probe.ok) return "Цей ключ лише для читання. Для правок оберіть Contents: Read and write";
    return "";
  }

  async function makeShare() {
    const button = el("share-make");
    const note = el("access-host");
    const item = { id: crypto.randomUUID(), role: kind(), name: el("share-name").value.trim().slice(0, 60), token: el("share-key").value.trim(), created: new Date().toISOString() };
    button.disabled = true;
    note.textContent = "Перевіряю ключ…";
    let problem;
    try {
      problem = await checkKey(item.token, item.role);
    } catch (error) {
      problem = "Немає зв'язку з GitHub";
    }
    button.disabled = false;
    note.textContent = problem;
    if (problem) return;
    saveShares(shares().concat(item));
    el("share-key").value = "";
    el("share-name").value = "";
    window.loadShares();
    await copyLink(shareUrl(item), "Готово. Посилання скопійовано, надішліть його людині.");
  }

  // Не всі браузери дають сторінці писати в буфер. Тоді показуємо посилання, щоб його скопіювали руками.
  async function copyLink(value, done) {
    const field = el("access-link");
    field.hidden = true;
    field.value = "";
    try {
      await navigator.clipboard.writeText(value);
      el("access-host").textContent = done;
    } catch (error) {
      el("access-host").textContent = "Браузер не дав скопіювати. Клацніть у поле нижче й натисніть Ctrl+C:";
      field.value = value;
      field.hidden = false;
    }
  }

  let phoneTimer = null;
  function hidePhone() {
    clearTimeout(phoneTimer);
    el("phone-block").hidden = true;
    el("phone-qr").innerHTML = "";
    el("my-phone").textContent = "Відкрити на моєму телефоні";
  }
  function showPhone() {
    el("phone-qr").innerHTML = window.plannerQr(PLACE + "#owner=" + on.token());
    el("phone-block").hidden = false;
    el("my-phone").textContent = "Сховати код";
    el("phone-block").scrollIntoView({ block: "center" });
    clearTimeout(phoneTimer);
    phoneTimer = setTimeout(hidePhone, 180000);
  }

  function renderOnlineShares() {
    const list = shares();
    el("shares").innerHTML = list.length ? list.map((item) => (
      '<article class="share"><div><b>' + window.esc(item.name || "Без імені") + " · " + (item.role === "edit" ? "редагування" : "перегляд") + "</b>" +
        "<code>створено " + new Date(item.created).toLocaleDateString("uk-UA") + "</code></div>" +
        '<button class="btn ghost" type="button" data-copy="' + window.esc(shareUrl(item)) + '">Копіювати</button>' +
        '<button class="btn danger" type="button" data-revoke="' + window.esc(item.id) + '">Закрити</button></article>'
    )).join("") : '<p class="hint share-empty">Посилань ще немає.</p>';
  }

  async function revokeOnline(id) {
    const item = shares().find((entry) => entry.id === id);
    if (!item || !confirm("Закрити доступ" + (item.name ? " для «" + item.name + "»" : "") + "? Ключ буде видалено на GitHub, повернути його не можна.")) return;
    const note = el("access-host");
    note.textContent = "Закриваю…";
    try {
      // Цей запит GitHub приймає лише без авторизації.
      const res = await on.call("/credentials/revoke", { method: "POST", body: { credentials: [item.token] } }, null);
      if (!res.ok) throw new Error("код " + res.status);
      let closed = false;
      for (let i = 0; i < 8 && !closed; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        closed = (await on.call(on.REPO, {}, item.token)).status === 401;
      }
      if (!closed) {
        note.textContent = "GitHub прийняв запит, але ключ ще діє. Натисніть «Закрити» ще раз за кілька хвилин.";
        return;
      }
      saveShares(shares().filter((entry) => entry.id !== id));
      renderOnlineShares();
      note.textContent = "Доступ закрито.";
    } catch (error) {
      note.textContent = "Не вдалося закрити доступ: " + error.message + ". Ключ можна видалити на github.com/settings/personal-access-tokens";
    }
  }

  // ---- Кнопка «Оновити»: сіра, коли все свіже, зелена, коли на GitHub є новіші зміни ----
  function markUpdates(ready) {
    const button = el("refresh");
    button.classList.toggle("has-updates", ready);
    button.title = ready ? "Є оновлення. Натисніть, щоб показати" : "Оновлень немає";
    button.setAttribute("aria-label", ready ? "Оновити, є оновлення" : "Оновити, оновлень немає");
  }

  // ---- Після app.js ----
  document.addEventListener("DOMContentLoaded", () => {
    // Глобальні функції app.js: таблиця доступу тут працює без сервера.
    window.loadShares = async () => renderOnlineShares();
    // Після перечитування плану кнопка знову сіра, а вибрані мережі лишаються вибраними.
    const read = window.reloadPlan;
    window.reloadPlan = async () => {
      const known = new Set(allNetworks().map((item) => item.id));
      const shown = activeNets;
      await read();
      activeNets = new Set(allNetworks().map((item) => item.id).filter((id) => shown.has(id) || !known.has(id)));
      paint();
      markUpdates(false);
    };
    markUpdates(false);
    window.revokeShare = revokeOnline;
    window.copyText = (value) => copyLink(value, "Посилання скопійовано.");
    el("access-link").addEventListener("click", (event) => event.target.select());
    el("share-open").addEventListener("click", () => window.open(keyPage(), "_blank", "noopener"));
    el("share-make").addEventListener("click", makeShare);
    el("my-phone").addEventListener("click", () => (el("phone-block").hidden ? showPhone() : hidePhone()));
    el("my-phone-copy").addEventListener("click", () => {
      copyLink(PLACE + "#owner=" + on.token(), "Скопійовано. Це повний доступ: відкрийте його лише на своєму телефоні.");
      el("access-host").scrollIntoView({ block: "center" });
    });
    // Закрили налаштування: код повного доступу не має лишатися на екрані.
    new MutationObserver(() => { if (el("settings-modal").hidden) hidePhone(); })
      .observe(el("settings-modal"), { attributes: true, attributeFilter: ["hidden"] });
    el("sign-out").addEventListener("click", async () => {
      if (!confirm("Вийти на цьому пристрої? Список виданих посилань лишиться в цьому браузері.")) return;
      if (unsaved() && !(await save()) && !confirm("Останні зміни не збереглися. Усе одно вийти й втратити їх?")) return;
      on.forget();
      location.reload();
    });
  });

  // ---- Чужі зміни ----
  // Є кнопка «Оновити»: вона зеленіє й чекає натискання. Немає її (телефон, гості): зміни підтягуються самі.
  const unsaved = () => role !== "view" && on.dirty(plan);
  let lastCheck = 0;
  async function follow() {
    if (!plan || document.hidden || !el("gate").hidden || Date.now() - lastCheck < 20000) return;
    lastCheck = Date.now();
    if (unsaved()) {
      if (!saving) save();
      return;
    }
    try {
      const ready = await on.behind();
      markUpdates(ready);
      if (!ready || el("refresh").offsetParent) return;
      if (unsaved() || saving || dragId || document.body.classList.contains("modal-open")) return;
      await reloadPlan();
    } catch (error) {
      if (error.status === 401) on.problem(error.message, 401);
    }
  }
  setInterval(follow, 45000);
  window.addEventListener("online", follow);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) follow();
    else if (plan && unsaved()) save();
  });
  window.addEventListener("beforeunload", (event) => {
    if (plan && unsaved()) event.preventDefault();
  });
})();
