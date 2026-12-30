// Нотатник тем у боковій панелі. Вантажиться після app.js і користується його функціями.
// Тема: { id, title, kind: "article" | "post", status, created, post? }.
// post: допис, який перенесли сюди з календаря. Тексти й картинки не губляться,
// бо при поверненні допис отримує той самий id (файли лежать в uploads/<id>).
(function () {
  const STATES = [
    { id: "idea", label: "Ідея" },
    { id: "review", label: "Узгодження" },
    { id: "approved", label: "Узгоджено" },
    { id: "rejected", label: "Відхилено" },
  ];
  const KINDS = [{ id: "article", label: "Стаття" }, { id: "post", label: "Пост" }];
  const OPEN_KEY = "planner-notes-open";
  let filter = "all";
  let fresh = ""; // щойно додана тема: коротко підсвічуємо

  const box = document.createElement("div");
  box.innerHTML =
    '<button type="button" class="notes-tab" id="notes-tab" aria-controls="notes" aria-expanded="false">Нотатник<b id="notes-count"></b></button>' +
    '<aside class="notes" id="notes" aria-labelledby="notes-title" hidden>' +
      '<div class="notes-head"><h2 id="notes-title">Нотатник тем</h2>' +
        '<button type="button" class="notes-close" id="notes-close" aria-label="Згорнути нотатник">×</button></div>' +
      '<form id="notes-form">' +
        '<textarea id="notes-new" rows="2" maxlength="300" placeholder="Нова тема" aria-label="Нова тема"></textarea>' +
        '<div class="notes-form-row"><select id="notes-kind" aria-label="Для чого тема">' +
          '<option value="article">Стаття</option><option value="post" selected>Пост у соцмережі</option></select>' +
          '<button type="submit" class="btn primary">Додати тему</button></div>' +
      "</form>" +
      '<div class="notes-filter" id="notes-filter" role="group" aria-label="Показати теми"></div>' +
      '<div class="notes-list" id="notes-list"></div>' +
    "</aside>";
  document.body.append(...box.childNodes);

  const readOnly = () => role === "view";
  const ideas = () => (plan && Array.isArray(plan.ideas) ? plan.ideas : []);
  const byId = (id) => ideas().find((item) => item.id === id);
  const stateOf = (item) => (STATES.some((state) => state.id === item.status) ? item.status : "idea");
  const options = (list, current) => list.map((item) => (
    '<option value="' + item.id + '"' + (item.id === current ? " selected" : "") + ">" + item.label + "</option>"
  )).join("");

  function stashText(post) {
    const parts = [];
    if (post.text || Object.keys(post.texts || {}).length) parts.push("тексти");
    if (post.creative || post.cover || Object.keys(post.creatives || {}).length) parts.push("креативи");
    return parts.length ? "Збережено " + parts.join(" і ") + " допису" : "";
  }

  function itemHtml(item) {
    const id = esc(item.id);
    const state = stateOf(item);
    const lock = readOnly() ? " disabled" : "";
    const stash = item.post ? stashText(item.post) : "";
    return (
      '<article class="note' + (item.id === fresh ? " fresh" : "") + '" data-note="' + id + '">' +
        '<div class="note-main">' +
          '<textarea data-note-title="' + id + '" rows="1" maxlength="300" aria-label="Тема"' + (readOnly() ? " readonly" : "") + ">\n" + esc(item.title) + "</textarea>" +
          '<select class="note-state ' + state + '" data-note-state="' + id + '" aria-label="Статус теми"' + lock + ">" + options(STATES, state) + "</select>" +
        "</div>" +
        '<div class="note-foot">' +
          '<select class="note-kind" data-note-kind="' + id + '" aria-label="Для чого тема"' + lock + ">" + options(KINDS, item.kind === "article" ? "article" : "post") + "</select>" +
          (stash ? '<span class="note-stash">' + stash + "</span>" : "") +
          (readOnly() ? "" : '<button type="button" class="note-drop" data-note-drop="' + id + '">Видалити</button>') +
        "</div>" +
        (state === "approved" && !readOnly() ? '<button type="button" class="btn primary note-add" data-note-add="' + id + '">Додати до календаря</button>' : "") +
      "</article>"
    );
  }

  function fit(area) {
    area.style.height = "auto";
    area.style.height = area.scrollHeight + 2 + "px";
  }

  function renderNotes() {
    if (!plan) return;
    const list = ideas().slice().sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));
    const count = (id) => list.filter((item) => stateOf(item) === id).length;
    if (filter !== "all" && !count(filter)) filter = "all";
    const live = list.length - count("rejected");
    $("notes-count").textContent = live || "";
    $("notes-form").hidden = readOnly();
    $("notes-filter").hidden = !list.length;
    $("notes-filter").innerHTML = [{ id: "all", label: "Усі" }].concat(STATES).map((state) => {
      const number = state.id === "all" ? list.length : count(state.id);
      return '<button type="button" data-note-filter="' + state.id + '" aria-pressed="' + (filter === state.id) + '"' + (number ? "" : " disabled") + ">" + state.label + " " + number + "</button>";
    }).join("");

    // Чужі зміни можуть прийти, поки тут друкують: повертаємо курсор на місце.
    const active = document.activeElement;
    const typing = active && active.dataset && active.dataset.noteTitle;
    const caret = typing ? [active.selectionStart, active.selectionEnd] : null;
    const shown = list.filter((item) => filter === "all" || stateOf(item) === filter);
    $("notes-list").innerHTML = shown.map(itemHtml).join("") ||
      '<p class="notes-empty">Тем ще немає.' + (readOnly() ? "" : " Запишіть першу або перенесіть її з картки допису.") + "</p>";
    $("notes-list").querySelectorAll("textarea").forEach(fit);
    if (typing) {
      const again = $("notes-list").querySelector('[data-note-title="' + CSS.escape(typing) + '"]');
      if (again) {
        again.focus({ preventScroll: true });
        again.setSelectionRange(caret[0], caret[1]);
      }
    }
  }

  function toggleNotes(open) {
    $("notes").hidden = !open;
    $("notes-tab").setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("notes-open", open);
    localStorage.setItem(OPEN_KEY, open ? "1" : "");
    if (open) renderNotes();
  }

  function addIdea(fields) {
    const idea = Object.assign({ id: crypto.randomUUID(), title: "", kind: "post", status: "idea", created: new Date().toISOString() }, fields);
    plan.ideas = ideas().concat(idea);
    fresh = idea.id;
    filter = "all";
    return idea;
  }

  function movePostToNotes(id) {
    const post = postById(id);
    if (!post || readOnly()) return;
    const nets = postNetworks(post);
    addIdea({
      title: String(post.theme || "").trim() || "Без теми",
      kind: nets.length === 1 && nets[0] === "blog" ? "article" : "post",
      post: JSON.parse(JSON.stringify(post)),
    });
    toggleNotes(true);
    removePost(post.id); // перемальовує сторінку й зберігає
    $("notes-list").scrollTop = 0;
  }

  // Перше число місяця на екрані, якщо він попереду, інакше сьогодні.
  function defaultDate() {
    const today = todayKey();
    const first = viewYear + "-" + pad(viewMonth + 1) + "-01";
    return first > today ? first : today;
  }

  function ideaToCalendar(id) {
    const idea = byId(id);
    if (!idea || readOnly() || stateOf(idea) !== "approved") return;
    const old = idea.post ? JSON.parse(JSON.stringify(idea.post)) : {};
    const network = idea.kind === "article" ? "blog" : "linkedin";
    const post = Object.assign({
      id: crypto.randomUUID(), network, networks: [network], time: "09:30",
      goal: "", angle: "", text: "", cta: "", link: "", brief: "", creative: null,
    }, old, {
      theme: idea.title,
      status: "draft",
      date: old.date && old.date >= todayKey() ? old.date : defaultDate(),
    });
    if (!post.id || postById(post.id)) post.id = crypto.randomUUID();
    plan.ideas = ideas().filter((item) => item.id !== id);
    plan.posts.push(post);
    openPost(post.id);
    renderReminders();
    renderNotes();
    touch();
  }

  $("notes-tab").addEventListener("click", () => toggleNotes($("notes").hidden));
  $("notes-close").addEventListener("click", () => {
    toggleNotes(false);
    $("notes-tab").focus();
  });

  $("notes-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const title = $("notes-new").value.trim().replace(/\s+/g, " ");
    if (!title || !plan || readOnly()) return;
    addIdea({ title, kind: $("notes-kind").value });
    $("notes-new").value = "";
    renderNotes();
    $("notes-list").scrollTop = 0;
    $("notes-new").focus();
    touch();
  });
  $("notes-new").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    $("notes-form").requestSubmit();
  });

  $("notes").addEventListener("click", (event) => {
    const data = event.target.dataset;
    if (data.noteFilter) {
      filter = data.noteFilter;
      renderNotes();
    }
    if (data.noteAdd) ideaToCalendar(data.noteAdd);
    if (data.noteDrop) {
      const idea = byId(data.noteDrop);
      if (!idea || readOnly()) return;
      const stash = idea.post && stashText(idea.post);
      if (!confirm("Видалити тему «" + idea.title + "»?" + (stash ? " Разом із нею зникнуть збережені тексти й креативи допису." : ""))) return;
      plan.ideas = ideas().filter((item) => item.id !== idea.id);
      renderNotes();
      touch();
    }
  });

  $("notes").addEventListener("input", (event) => {
    const idea = byId(event.target.dataset.noteTitle);
    if (!idea || readOnly()) return;
    idea.title = event.target.value.replace(/\n/g, " ");
    fit(event.target);
    touch();
  });

  $("notes").addEventListener("change", (event) => {
    const { noteState, noteKind, noteTitle } = event.target.dataset;
    const named = byId(noteTitle);
    if (named && !readOnly() && !named.title.trim()) {
      named.title = "Без теми"; // порожню тему не знайти й не видалити свідомо
      renderNotes();
      touch();
    }
    const idea = byId(noteState || noteKind);
    if (!idea || readOnly()) return;
    if (noteState) idea.status = event.target.value;
    else idea.kind = event.target.value;
    fresh = "";
    renderNotes();
    const again = $("notes-list").querySelector((noteState ? "[data-note-state" : "[data-note-kind") + '="' + CSS.escape(idea.id) + '"]');
    if (again) again.focus({ preventScroll: true });
    touch();
  });

  document.addEventListener("click", (event) => {
    if (event.target.id === "note-post") movePostToNotes(selectedId);
  });
  $("erase-note").addEventListener("click", (event) => {
    event.stopPropagation();
    const id = eraseId;
    hideErase();
    movePostToNotes(id);
  });

  window.renderNotes = renderNotes;
  renderNotes(); // план міг завантажитися раніше за цей файл
  toggleNotes(localStorage.getItem(OPEN_KEY) === "1" && !matchMedia("(max-width: 1100px)").matches);
})();
