/* Тренажер захисту лабораторних — логіка.
   Zero-Network: тут немає fetch, XMLHttpRequest, WebSocket, sendBeacon, зовнішніх URL.
   Увесь стан зберігається лише в localStorage цього браузера. */
(function () {
  "use strict";

  const D = window.SST;
  const STORE_KEY = "sst-trainer-v1";
  const LAB_IDS = [2, 3, 4, 5, 6, 7];
  const EXAM_SIZE = 15;
  const BLITZ_SIZE = 20;
  const BLITZ_SECONDS = 15;
  const EVIL_MIX_SIZE = 10;
  const READY_PCT = 80;

  const KIND = {
    code: "Моє рішення",
    term: "Термін / абревіатура",
    diff: "Різниця понять",
    trap: "Підступ",
    evil: "Злий викладач",
    blitz: "Бліц"
  };
  const STATUS = {
    new: "Не розпочато",
    progress: "У процесі",
    ready: "Готовий до захисту"
  };
  const TEACHER = [
    "Так-так. Я ваш звіт читав. Уважно.",
    "Відповідайте чітко, без «ну, це самое».",
    "Самі писали чи хтось допоміг?",
    "Ще одне таке формулювання — і зустрінемося на перескладанні.",
    "Не дивіться в стелю, там відповіді немає.",
    "Добре, а тепер питання складніше.",
    "Ви впевнені? Подумайте ще раз.",
    "Мені не потрібен переказ лекції. Мені потрібне ваше розуміння."
  ];

  /* ───────── Стан ───────── */
  const S = loadState();

  function loadState() {
    const empty = { theme: null, items: {}, flash: {}, best: {} };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      return Object.assign(empty, parsed && typeof parsed === "object" ? parsed : {});
    } catch (e) {
      return empty;
    }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* приватний режим тощо */ }
  }
  function record(id, ok) {
    const prev = S.items[id] || { tries: 0, wrong: 0 };
    S.items[id] = { ok: ok, tries: prev.tries + 1, wrong: prev.wrong + (ok ? 0 : 1) };
    save();
  }

  /* ───────── Дані ───────── */
  const LABS = LAB_IDS.map(function (id) { return D.labs[id]; }).filter(Boolean);
  LABS.forEach(function (L) {
    L.mcq.forEach(function (q, i) { q.id = "L" + L.id + "-q" + i; q.lab = L.id; });
    L.flash.forEach(function (f, i) { f.id = "L" + L.id + "-f" + i; f.lab = L.id; });
    L.evil.forEach(function (q, i) { q.id = "L" + L.id + "-e" + i; q.lab = L.id; q.k = "evil"; });
  });
  D.evilGeneral.forEach(function (q, i) { q.id = "G-e" + i; q.lab = 0; q.k = "evil"; });

  const ALL_MCQ = flat(LABS.map(function (L) { return L.mcq; }));
  const ALL_EVIL = flat(LABS.map(function (L) { return L.evil; })).concat(D.evilGeneral);
  const GLOSSARY = D.glossary.map(function (g, i) {
    return { id: "T-" + i, t: g[0], full: g[1] || "", d: g[2], labs: g[3] || [], ex: g[4] || "" };
  });

  function labById(id) { return D.labs[id]; }

  function labStats(L) {
    const total = L.mcq.length + L.flash.length + L.evil.length;
    let done = 0, touched = false;
    L.mcq.concat(L.evil).forEach(function (q) {
      const r = S.items[q.id];
      if (r) { touched = true; if (r.ok) done++; }
    });
    L.flash.forEach(function (f) {
      const r = S.flash[f.id];
      if (r) { touched = true; if (r === "know") done++; }
    });
    const pct = total ? Math.round(done * 100 / total) : 0;
    const status = !touched ? "new" : pct >= READY_PCT ? "ready" : "progress";
    return { total: total, done: done, pct: pct, status: status };
  }

  function countOk(list) {
    return list.filter(function (q) { const r = S.items[q.id]; return r && r.ok; }).length;
  }

  /* ───────── Утиліти DOM ───────── */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") el.className = v;
        else if (k.indexOf("on") === 0) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
      });
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function bar(pct, cls) {
    const fill = h("i");
    fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    return h("div", { class: "bar" + (cls ? " " + cls : "") }, fill);
  }
  function kbd(s) { return h("kbd", null, s); }
  function flat(arrs) { return [].concat.apply([], arrs); }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function labTag(id) { return id ? "ЛР" + id : "Загальний мікс"; }

  /* ───────── Тема ───────── */
  function currentTheme() {
    if (S.theme) return S.theme;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function applyTheme() { document.documentElement.setAttribute("data-theme", currentTheme()); }
  function toggleTheme() {
    S.theme = currentTheme() === "dark" ? "light" : "dark";
    save(); applyTheme(); rerender();
  }

  /* ───────── Монтування видів ───────── */
  const app = document.getElementById("app");
  let cleanup = null;
  let keyHandler = null;
  let rerender = function () {};
  let modal = null;

  function mount(node, opts) {
    if (cleanup) { cleanup(); cleanup = null; }
    keyHandler = null;
    document.body.classList.toggle("evil", !!(opts && opts.evil));
    app.replaceChildren(node);
    if (!opts || !opts.keepScroll) window.scrollTo(0, 0);
  }

  function topbar(left, title) {
    return h("header", { class: "topbar" },
      h("div", { class: "tb-left" }, left),
      h("div", { class: "tb-title" }, title || ""),
      h("div", { class: "tb-actions" },
        h("button", { class: "btn ghost", title: "Словник термінів (/)", onclick: openGlossary },
          "📖", h("span", { class: "lbl" }, "Словник")),
        h("button", { class: "btn ghost", title: "Світла / темна тема", onclick: toggleTheme },
          currentTheme() === "dark" ? "☀️" : "🌙")
      )
    );
  }
  function backBtn(label, fn) {
    return h("button", { class: "btn ghost", onclick: fn, title: "Назад (Esc)" }, "←", h("span", { class: "lbl" }, label || "Назад"));
  }
  function escTo(fn) {
    return function (e) { if (e.key === "Escape") { e.preventDefault(); fn(); } };
  }

  /* ═════════ ГОЛОВНА ═════════ */
  function renderHome() {
    rerender = renderHome;

    const stats = LABS.map(labStats);
    const overall = stats.length ? Math.round(stats.reduce(function (s, x) { return s + x.pct; }, 0) / stats.length) : 0;
    const readyCount = stats.filter(function (x) { return x.status === "ready"; }).length;

    const labCards = LABS.map(function (L) {
      const st = labStats(L);
      return h("button", { class: "card", onclick: function () { renderLab(L.id); }, title: "Відкрити (клавіша " + L.id + ")" },
        h("div", { class: "row" }, h("span", { class: "num" }, "ЛАБОРАТОРНА №" + L.id), h("span", { class: "chip " + st.status }, STATUS[st.status])),
        h("h3", null, L.title),
        h("p", { class: "sub" }, L.short),
        bar(st.pct, st.status === "ready" ? "ok" : ""),
        h("div", { class: "row counts" },
          h("span", null, L.mcq.length + " пит. · " + L.flash.length + " карт. · " + L.evil.length + " каверзних"),
          h("b", null, st.pct + "%"))
      );
    });

    const termsKnown = countOk(GLOSSARY);
    const evilOk = countOk(ALL_EVIL);

    const modeCards = [
      h("button", { class: "card mode", onclick: startExam },
        h("div", { class: "row" }, h("span", { class: "icon" }, "🎓"), S.best.exam != null ? h("span", { class: "chip accent" }, "найкраще: " + S.best.exam + "%") : null),
        h("span", { class: "num" }, "ІСПИТ З УСІХ РОБІТ"),
        h("p", { class: "sub" }, EXAM_SIZE + " випадкових питань з усіх лабораторних, із розбором кожної відповіді.")),
      h("button", { class: "card mode", onclick: startBlitz },
        h("div", { class: "row" }, h("span", { class: "icon" }, "⚡"), h("span", { class: "chip accent" }, termsKnown + " / " + GLOSSARY.length)),
        h("span", { class: "num" }, "ТЕРМІНИ Й АБРЕВІАТУРИ"),
        h("p", { class: "sub" }, "Бліц: " + BLITZ_SIZE + " термінів, " + BLITZ_SECONDS + " секунд на відповідь. Термін → значення і навпаки.")),
      h("button", { class: "card mode evil-card", onclick: renderEvilHub },
        h("div", { class: "row" }, h("span", { class: "icon" }, "😠"), h("span", { class: "chip missing" }, evilOk + " / " + ALL_EVIL.length)),
        h("span", { class: "num" }, "ЗЛИЙ ВИКЛАДАЧ"),
        h("p", { class: "sub" }, "Каверзні питання на засипку, граничні випадки й готові відповіді «як гарно викрутитися»."))
    ];

    const node = h("div", null,
      topbar(null, ""),
      h("section", { class: "hero" },
        h("h1", null, "Тренажер захисту лабораторних"),
        h("p", null, "Soft Skills в IT. Питання складено за вашими звітами: рішення, таблиці, схеми, терміни. Працює офлайн."),
        h("div", { class: "overall" },
          h("div", { class: "big" }, overall + "%"),
          h("div", { class: "meta" },
            h("div", null, "Загальна готовність · готово до захисту: " + readyCount + " з " + LABS.length),
            bar(overall, overall >= READY_PCT ? "ok" : ""),
            h("small", null, "Роботу вважають готовою, коли закрито " + READY_PCT + "% її питань, карток і каверзних питань.")))
      ),
      h("h2", { class: "section" }, "Лабораторні роботи"),
      h("div", { class: "grid" }, labCards),
      h("h2", { class: "section" }, "Загальні режими"),
      h("div", { class: "grid" }, modeCards),
      h("div", { class: "footer-note" },
        h("span", null, "🔒 Без мережі. Прогрес зберігається лише в localStorage цього браузера."),
        h("span", { class: "keys" }, kbd("1"), "–", kbd("4"), " відповідь · ", kbd("Enter"), " далі · ", kbd("/"), " словник · ", kbd("Esc"), " назад"),
        h("button", { class: "btn danger", onclick: resetProgress }, "Скинути прогрес"))
    );
    mount(node);

    keyHandler = function (e) {
      const n = parseInt(e.key, 10);
      if (LAB_IDS.indexOf(n) >= 0) { e.preventDefault(); renderLab(n); }
    };
  }

  function resetProgress() {
    if (!window.confirm("Скинути весь прогрес з усіх лабораторних? Цю дію не можна скасувати.")) return;
    S.items = {}; S.flash = {}; S.best = {};
    save(); renderHome();
  }

  /* ═════════ СТОРІНКА ЛР ═════════ */
  function renderLab(id) {
    const L = labById(id);
    rerender = function () { renderLab(id); };
    const st = labStats(L);

    const wrongIds = L.mcq.concat(L.evil).filter(function (q) { const r = S.items[q.id]; return r && !r.ok; });
    const repeatFlash = L.flash.filter(function (f) { return S.flash[f.id] === "repeat"; });

    const modes = [
      h("button", { class: "card", onclick: function () { labQuiz(L); } },
        h("div", { class: "row" }, h("span", { class: "num" }, "ТЕСТ"), h("span", { class: "chip accent" }, countOk(L.mcq) + " / " + L.mcq.length)),
        h("h3", null, "Питання з моєї роботи"),
        h("p", { class: "sub" }, "Рішення, терміни, різниця понять і підступи. Розбір після кожної відповіді.")),
      h("button", { class: "card", onclick: function () { labFlash(L, L.flash); } },
        h("div", { class: "row" }, h("span", { class: "num" }, "УСНО"), h("span", { class: "chip accent" },
          L.flash.filter(function (f) { return S.flash[f.id] === "know"; }).length + " / " + L.flash.length)),
        h("h3", null, "Картки для усної відповіді"),
        h("p", { class: "sub" }, "Спершу дайте відповідь уголос, потім звірте з еталоном і оцініть себе.")),
      h("button", { class: "card mode evil-card", onclick: function () { labEvil(L); } },
        h("div", { class: "row" }, h("span", { class: "num" }, "ЗЛИЙ ВИКЛАДАЧ"), h("span", { class: "chip missing" }, countOk(L.evil) + " / " + L.evil.length)),
        h("h3", null, "Питання на засипку"),
        h("p", { class: "sub" }, "Граничні випадки, альтернативи й «як гарно викрутитися»."))
    ];

    const extra = [];
    if (wrongIds.length) {
      extra.push(h("button", { class: "btn warn", onclick: function () {
        startQuiz({ title: "ЛР" + L.id + " · робота над помилками", items: wrongIds, back: function () { renderLab(id); } });
      } }, "↻ Повторити помилки (" + wrongIds.length + ")"));
    }
    if (repeatFlash.length) {
      extra.push(h("button", { class: "btn warn", onclick: function () { labFlash(L, repeatFlash); } },
        "↻ Картки «треба повторити» (" + repeatFlash.length + ")"));
    }

    mount(h("div", null,
      topbar(backBtn("Меню", renderHome), "Лабораторна №" + L.id),
      h("div", { class: "lab-head" },
        h("div", { class: "row" }, h("span", { class: "chip " + st.status }, STATUS[st.status]), " ", h("span", { class: "file" }, "📄 " + L.file)),
        h("h1", null, "№" + L.id + ". " + L.title),
        h("p", null, L.summary),
        bar(st.pct, st.status === "ready" ? "ok" : ""),
        h("div", { class: "count" }, "Готовність: " + st.pct + "% (" + st.done + " з " + st.total + ")")),
      h("div", { class: "modes" }, modes),
      extra.length ? h("div", { class: "actions left" }, extra) : null,
      h("p", { class: "hint keys" }, kbd("1"), " тест · ", kbd("2"), " картки · ", kbd("3"), " злий викладач · ", kbd("Esc"), " у меню")
    ));

    keyHandler = function (e) {
      if (e.key === "1") { e.preventDefault(); labQuiz(L); }
      else if (e.key === "2") { e.preventDefault(); labFlash(L, L.flash); }
      else if (e.key === "3") { e.preventDefault(); labEvil(L); }
      else if (e.key === "Escape") { e.preventDefault(); renderHome(); }
    };
  }

  function labQuiz(L) {
    startQuiz({ title: "ЛР" + L.id + " · тест", items: shuffle(L.mcq), back: function () { renderLab(L.id); } });
  }
  function labEvil(L) {
    startQuiz({ title: "ЛР" + L.id + " · злий викладач", items: shuffle(L.evil), evil: true, back: function () { renderLab(L.id); } });
  }
  function labFlash(L, list) {
    startFlash({ title: "ЛР" + L.id + " · картки для усної відповіді", items: shuffle(list), back: function () { renderLab(L.id); } });
  }

  /* ═════════ ЗАГАЛЬНІ РЕЖИМИ ═════════ */
  function startExam() {
    startQuiz({
      title: "Іспит з усіх робіт",
      items: shuffle(ALL_MCQ).slice(0, EXAM_SIZE),
      showLab: true,
      bestKey: "exam",
      regen: function () { return shuffle(ALL_MCQ).slice(0, EXAM_SIZE); },
      back: renderHome
    });
  }

  function renderEvilHub() {
    rerender = renderEvilHub;
    const labBtns = LABS.map(function (L) {
      return h("button", { class: "card mode evil-card", onclick: function () {
        startQuiz({ title: "Злий викладач · ЛР" + L.id, items: shuffle(L.evil), evil: true, back: renderEvilHub });
      } },
        h("div", { class: "row" }, h("span", { class: "num" }, "ЛР" + L.id), h("span", { class: "chip missing" }, countOk(L.evil) + " / " + L.evil.length)),
        h("p", { class: "sub" }, L.short));
    });

    mount(h("div", null,
      topbar(backBtn("Меню", renderHome), "Злий викладач"),
      h("div", { class: "teacher" }, "😠 ", h("span", null, "Сідайте. Звіт я читав. Подивимося, чи розумієте ви, що там написано.")),
      h("div", { class: "grid" },
        h("button", { class: "card mode evil-card", onclick: function () {
          startQuiz({ title: "Злий викладач · мікс", items: shuffle(ALL_EVIL).slice(0, EVIL_MIX_SIZE), evil: true, showLab: true,
            regen: function () { return shuffle(ALL_EVIL).slice(0, EVIL_MIX_SIZE); }, back: renderEvilHub });
        } },
          h("div", { class: "row" }, h("span", { class: "icon" }, "🔥"), h("span", { class: "chip missing" }, EVIL_MIX_SIZE + " питань")),
          h("span", { class: "num" }, "МІКС З УСІХ ЛР"),
          h("p", { class: "sub" }, "Випадкові каверзні питання з усіх робіт плюс питання на зв’язок між лабораторними.")),
        h("button", { class: "card mode evil-card", onclick: function () {
          startQuiz({ title: "Злий викладач · питання на зв’язок ЛР", items: shuffle(D.evilGeneral), evil: true, back: renderEvilHub });
        } },
          h("div", { class: "row" }, h("span", { class: "icon" }, "🧩"), h("span", { class: "chip missing" }, countOk(D.evilGeneral) + " / " + D.evilGeneral.length)),
          h("span", { class: "num" }, "ЗАГАЛЬНИЙ МІКС"),
          h("p", { class: "sub" }, "Питання, що пов’язують кілька ваших робіт: SM, DoD, Scrumban, B2G."))
      ),
      h("h2", { class: "section" }, "З окремої роботи"),
      h("div", { class: "grid" }, labBtns)
    ), { evil: true });
    keyHandler = escTo(renderHome);
  }

  /* ── Бліц за термінами: питання збираються зі словника на льоту */
  function makeTermQuestion(g) {
    const firstWord = function (s) { return s.split(/[\s(/]/)[0].toLowerCase(); };
    const pool = GLOSSARY.filter(function (x) { return x !== g && firstWord(x.t) !== firstWord(g.t) && x.d !== g.d; });
    const sameLab = shuffle(pool.filter(function (x) { return x.labs.some(function (l) { return g.labs.indexOf(l) >= 0; }); }));
    const others = shuffle(pool.filter(function (x) { return sameLab.indexOf(x) < 0; }));
    const distractors = sameLab.concat(others).slice(0, 3);
    const termToDef = Math.random() < 0.55;
    const name = function (x) { return x.full && x.full !== x.t ? x.t + " (" + x.full + ")" : x.t; };
    const labsTxt = "Трапляється в: " + g.labs.map(function (l) { return "ЛР" + l; }).join(", ");

    return {
      id: g.id,
      k: "blitz",
      lab: g.labs[0],
      q: termToDef ? "Що означає «" + g.t + "»?" : "Який термін відповідає опису: «" + g.d + "»",
      o: [termToDef ? g.d : name(g)].concat(distractors.map(function (x) { return termToDef ? x.d : name(x); })),
      e: name(g) + ": " + g.d + (g.ex ? " У моїй роботі: " + g.ex : ""),
      w: distractors.map(function (x) { return "Це опис іншого терміна, «" + x.t + "»" + (termToDef ? "." : ": " + x.d); }),
      r: labsTxt
    };
  }
  function blitzItems() { return shuffle(GLOSSARY).slice(0, BLITZ_SIZE).map(makeTermQuestion); }
  function startBlitz() {
    startQuiz({ title: "Терміни й абревіатури · бліц", items: blitzItems(), timer: BLITZ_SECONDS, bestKey: "blitz", regen: blitzItems, back: renderHome });
  }

  /* ═════════ РУШІЙ ТЕСТУ ═════════ */
  function prepare(q) {
    const opts = q.o.map(function (t, i) {
      return { t: t, ok: i === 0, why: i === 0 ? q.e : ((q.w && q.w[i - 1]) || "") };
    });
    return { src: q, opts: shuffle(opts), teacher: q.k === "evil" ? pick(TEACHER) : null };
  }

  function startQuiz(cfg) {
    const items = cfg.items.map(prepare);
    let idx = 0, picked = null, score = 0, timedOut = false;
    const results = [];
    let timerId = null;
    let deadline = null; // дедлайн поточного питання: переживає перемальовування (зміна теми тощо)

    function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

    function choose(i) {
      if (picked !== null) return;
      stopTimer();
      const it = items[idx];
      timedOut = i < 0;
      picked = i;
      const ok = i >= 0 && it.opts[i].ok;
      if (ok) score++;
      results.push({ it: it, picked: i, ok: ok });
      record(it.src.id, ok);
      render(true);
    }

    function next() {
      if (picked === null) return;
      idx++; picked = null; timedOut = false; deadline = null;
      if (idx >= items.length) finish(); else render(false);
    }

    function render(keepScroll) {
      rerender = function () { render(true); };
      const it = items[idx];
      const q = it.src;
      const answered = picked !== null;

      const optButtons = it.opts.map(function (o, i) {
        let cls = "opt";
        if (answered) {
          if (o.ok) cls += " correct";
          else if (i === picked) cls += " wrong";
          else cls += " dim";
        }
        return h("button", { class: cls, disabled: answered, onclick: function () { choose(i); } },
          h("span", { class: "k" }, String(i + 1)),
          h("span", null, o.t));
      });

      let timerEl = null, timerFill = null;
      if (cfg.timer && !answered) {
        timerFill = h("i");
        timerFill.style.width = "100%";
        timerEl = h("div", { class: "timer" }, h("div", { class: "bar" }, timerFill));
      }

      const node = h("div", { class: "qwrap" },
        topbar(backBtn("Вийти", cfg.back), cfg.title),
        bar((idx + (answered ? 1 : 0)) * 100 / items.length),
        h("div", { class: "qmeta" },
          h("span", { class: "chip accent" }, KIND[q.k] || "Питання"),
          cfg.showLab || q.k === "blitz" ? h("span", { class: "chip" }, labTag(q.lab)) : null,
          h("span", { class: "spacer" }),
          h("span", { class: "score" }, "Питання " + (idx + 1) + " з " + items.length + " · правильно: " + score)),
        it.teacher ? h("div", { class: "teacher" }, "😠 ", h("span", null, it.teacher)) : null,
        h("p", { class: "qtext" }, q.q),
        timerEl,
        h("div", { class: "opts" }, optButtons),
        answered ? feedback(it) : h("p", { class: "hint keys" }, "Оберіть відповідь: ", kbd("1"), "–", kbd(String(it.opts.length)), " або мишею")
      );

      mount(node, { evil: cfg.evil, keepScroll: keepScroll });

      if (timerEl) {
        const total = cfg.timer * 1000;
        if (!deadline) deadline = Date.now() + total;
        timerFill.style.width = Math.max(0, (deadline - Date.now()) * 100 / total) + "%";
        timerId = setInterval(function () {
          const left = deadline - Date.now();
          timerFill.style.width = Math.max(0, left * 100 / total) + "%";
          timerEl.classList.toggle("low", left < 4000);
          if (left <= 0) choose(-1);
        }, 100);
      }
      cleanup = stopTimer;

      keyHandler = function (e) {
        if (!answered) {
          const n = parseInt(e.key, 10);
          if (n >= 1 && n <= it.opts.length) { e.preventDefault(); choose(n - 1); }
        } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); next(); }
        if (e.key === "Escape") { e.preventDefault(); cfg.back(); }
      };

      if (answered) {
        const fb = app.querySelector(".feedback");
        if (fb && fb.scrollIntoView) fb.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }

    function feedback(it) {
      const q = it.src;
      const correct = it.opts.filter(function (o) { return o.ok; })[0];
      const mine = picked >= 0 ? it.opts[picked] : null;
      const ok = mine && mine.ok;

      return h("div", { class: "feedback" },
        h("div", { class: "verdict " + (ok ? "ok" : "bad") },
          ok ? "✓ Правильно" : timedOut ? "⏱ Час вийшов" : "✗ Неправильно"),
        !ok ? h("div", { class: "fb-block" }, h("b", null, "Правильна відповідь"), h("p", null, correct.t)) : null,
        h("div", { class: "fb-block" }, h("b", null, "Чому це правильно"), h("p", null, q.e)),
        mine && !ok && mine.why ? h("div", { class: "fb-block" }, h("b", null, "Чому ваш варіант неправильний"), h("p", null, mine.why)) : null,
        h("div", { class: "ref" }, q.r),
        q.esc ? h("div", { class: "escape" }, h("b", null, "Як гарно викрутитися на захисті"), h("p", null, q.esc)) : null,
        h("details", { class: "all" },
          h("summary", null, "Розбір усіх варіантів"),
          h("ul", null, it.opts.map(function (o) {
            return h("li", { class: o.ok ? "c" : "" }, (o.ok ? "✓ " : "✗ ") + o.t + (o.ok ? "" : o.why ? ": " + o.why : ""));
          }))),
        h("div", { class: "actions" },
          h("button", { class: "btn primary", onclick: next },
            idx + 1 >= items.length ? "Результати" : "Далі", " ", kbd("Enter")))
      );
    }

    function finish() {
      stopTimer();
      const pct = Math.round(score * 100 / items.length);
      if (cfg.bestKey) {
        S.best[cfg.bestKey] = Math.max(S.best[cfg.bestKey] || 0, pct);
        save();
      }
      const mistakes = results.filter(function (r) { return !r.ok; });
      const tone = pct >= 80 ? "good" : pct >= 50 ? "mid" : "bad";
      const verdict = cfg.evil
        ? (pct >= 80 ? "Ну… припустимо. Можете йти на захист." : pct >= 50 ? "Слабенько. Перечитайте розбори й блоки «як викрутитися»." : "Перескладання. Але розбори нижче допоможуть.")
        : (pct >= 80 ? "Чудово. З цієї частини ви готові." : pct >= 50 ? "Непогано, але є прогалини. Повторіть помилки." : "Поки зарано на захист. Пройдіть помилки ще раз.");

      rerender = finish;
      mount(h("div", { class: "qwrap" },
        topbar(backBtn("Назад", cfg.back), cfg.title),
        h("div", { class: "result" },
          h("div", { class: "pct " + tone }, pct + "%"),
          h("p", null, "Правильно " + score + " з " + items.length + ". " + verdict)),
        h("div", { class: "actions" },
          mistakes.length ? h("button", { class: "btn warn", onclick: function () {
            startQuiz(Object.assign({}, cfg, { items: mistakes.map(function (m) { return m.it.src; }), bestKey: null, regen: null, title: cfg.title + " · помилки" }));
          } }, "↻ Повторити помилки (" + mistakes.length + ")") : null,
          h("button", { class: "btn", onclick: function () {
            startQuiz(Object.assign({}, cfg, { items: cfg.regen ? cfg.regen() : shuffle(cfg.items) }));
          } }, "Ще раз"),
          h("button", { class: "btn primary", onclick: cfg.back }, "Готово ", kbd("Enter"))),
        mistakes.length ? h("h2", { class: "section" }, "Розбір помилок") : null,
        h("div", { class: "mistakes" }, mistakes.map(function (m) {
          const correct = m.it.opts.filter(function (o) { return o.ok; })[0];
          return h("div", { class: "mistake" },
            h("div", { class: "q" }, m.it.src.q),
            h("div", { class: "a" }, "✓ " + correct.t),
            h("div", { class: "ref" }, m.it.src.r));
        }))
      ), { evil: cfg.evil });
      keyHandler = function (e) {
        if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); cfg.back(); }
      };
    }

    if (!items.length) { cfg.back(); return; }
    render(false);
  }

  /* ═════════ КАРТКИ ДЛЯ УСНОЇ ВІДПОВІДІ ═════════ */
  function startFlash(cfg) {
    const items = cfg.items;
    let idx = 0, shown = false;
    const marks = [];

    function rate(v) {
      if (!shown) return;
      S.flash[items[idx].id] = v;
      save();
      marks.push({ f: items[idx], v: v });
      idx++; shown = false;
      if (idx >= items.length) finish(); else render();
    }
    function reveal() { if (!shown) { shown = true; render(); } }

    function render() {
      rerender = render;
      const f = items[idx];
      const prev = S.flash[f.id];
      mount(h("div", { class: "qwrap" },
        topbar(backBtn("Вийти", cfg.back), cfg.title),
        bar(idx * 100 / items.length),
        h("div", { class: "qmeta" },
          h("span", { class: "chip accent" }, "Усна відповідь"),
          prev ? h("span", { class: "chip " + (prev === "know" ? "ready" : "progress") }, prev === "know" ? "минулого разу: знаю" : "минулого разу: повторити") : null,
          h("span", { class: "spacer" }),
          h("span", { class: "score" }, "Картка " + (idx + 1) + " з " + items.length)),
        h("div", { class: "flash" },
          h("div", { class: "who" }, "Викладач питає"),
          h("p", { class: "qtext" }, f.q),
          shown
            ? h("div", { class: "answer" },
                h("b", null, "Еталонна відповідь простими словами"),
                h("p", null, f.a),
                h("div", { class: "ref" }, f.r))
            : h("p", { class: "hint" }, "Спершу дайте відповідь уголос, як на захисті. Потім відкрийте еталон.")),
        h("div", { class: "actions" },
          shown
            ? [h("button", { class: "btn warn", onclick: function () { rate("repeat"); } }, "Треба повторити ", kbd("2")),
               h("button", { class: "btn ok", onclick: function () { rate("know"); } }, "Знаю ", kbd("1"))]
            : h("button", { class: "btn primary", onclick: reveal }, "Показати еталонну відповідь простими словами ", kbd("Space")))
      ));
      keyHandler = function (e) {
        if (e.key === "Escape") { e.preventDefault(); cfg.back(); return; }
        if (!shown) {
          if (e.key === " " || e.key === "Enter") { e.preventDefault(); reveal(); }
        } else {
          if (e.key === "1") { e.preventDefault(); rate("know"); }
          else if (e.key === "2") { e.preventDefault(); rate("repeat"); }
        }
      };
    }

    function finish() {
      rerender = finish;
      const know = marks.filter(function (m) { return m.v === "know"; }).length;
      const again = marks.filter(function (m) { return m.v === "repeat"; });
      const pct = Math.round(know * 100 / marks.length);
      mount(h("div", { class: "qwrap" },
        topbar(backBtn("Назад", cfg.back), cfg.title),
        h("div", { class: "result" },
          h("div", { class: "pct " + (pct >= 80 ? "good" : pct >= 50 ? "mid" : "bad") }, know + " / " + marks.length),
          h("p", null, again.length ? "Відкладено на повтор: " + again.length + ". Проговоріть їх ще раз уголос." : "Усі картки позначено як «знаю». Чудово!")),
        h("div", { class: "actions" },
          again.length ? h("button", { class: "btn warn", onclick: function () {
            startFlash(Object.assign({}, cfg, { items: shuffle(again.map(function (m) { return m.f; })) }));
          } }, "↻ Повторити відкладені (" + again.length + ")") : null,
          h("button", { class: "btn primary", onclick: cfg.back }, "Готово ", kbd("Enter"))),
        again.length ? h("h2", { class: "section" }, "Повторити") : null,
        h("div", { class: "mistakes" }, again.map(function (m) {
          return h("div", { class: "mistake" }, h("div", { class: "q" }, m.f.q), h("div", { class: "ref" }, m.f.r));
        }))
      ));
      keyHandler = function (e) { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); cfg.back(); } };
    }

    if (!items.length) { cfg.back(); return; }
    render();
  }

  /* ═════════ СЛОВНИК ═════════ */
  function openGlossary() {
    if (modal) return;
    let filterLab = 0;
    const input = h("input", { class: "search", type: "search", placeholder: "Пошук: термін, розшифровка або слово з пояснення…", autocomplete: "off", spellcheck: "false" });
    const list = h("div", { class: "modal-body" });
    const count = h("div", { class: "count" });
    const labs = [0].concat(LAB_IDS);
    const filterBtns = labs.map(function (id) {
      return h("button", { class: id === 0 ? "on" : "", onclick: function () {
        filterLab = id;
        filterBtns.forEach(function (b, i) { b.classList.toggle("on", labs[i] === id); });
        draw();
      } }, id === 0 ? "Усі" : "ЛР" + id);
    });

    const norm = function (s) { return String(s).toLowerCase().replace(/ё/g, "е").replace(/[’ʼ']/g, ""); };

    function draw() {
      const q = norm(input.value.trim());
      const found = GLOSSARY.filter(function (g) {
        if (filterLab && g.labs.indexOf(filterLab) < 0) return false;
        if (!q) return true;
        return norm(g.t + " " + g.full + " " + g.d + " " + g.ex).indexOf(q) >= 0;
      }).sort(function (a, b) {
        if (!q) return 0;
        const as = norm(a.t).indexOf(q) === 0 ? 0 : 1, bs = norm(b.t).indexOf(q) === 0 ? 0 : 1;
        return as - bs;
      });
      count.textContent = "Знайдено: " + found.length + " з " + GLOSSARY.length;
      list.replaceChildren.apply(list, found.length ? found.map(function (g) {
        return h("div", { class: "term" },
          h("div", null, h("span", { class: "t" }, g.t), g.full && g.full !== g.t ? h("span", { class: "full" }, " · " + g.full) : null),
          h("p", null, g.d),
          g.ex ? h("div", { class: "ex" }, "У моїй роботі: " + g.ex) : null,
          h("div", { class: "labs" }, g.labs.map(function (l) { return h("span", { class: "chip" }, "ЛР" + l); })));
      }) : [h("div", { class: "empty" }, "Нічого не знайдено. Спробуйте інше слово.")]);
    }
    input.addEventListener("input", draw);

    const box = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "Словник термінів" },
      h("div", { class: "modal-head" },
        h("div", { class: "row" },
          h("h2", null, "📖 Словник термінів із лабораторних"),
          h("button", { class: "btn ghost", onclick: closeModal, title: "Закрити (Esc)" }, "✕")),
        input,
        h("div", { class: "filters" }, filterBtns),
        count),
      list);
    const overlay = h("div", { class: "overlay", onclick: function (e) { if (e.target === overlay) closeModal(); } }, box);
    document.body.append(overlay);
    modal = overlay;
    draw();
    input.focus();
  }
  function closeModal() {
    if (!modal) return;
    modal.remove();
    modal = null;
  }

  /* ═════════ Клавіатура ═════════ */
  document.addEventListener("keydown", function (e) {
    if (modal) {
      if (e.key === "Escape") { e.preventDefault(); closeModal(); }
      return;
    }
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "/" || e.key === ".") { e.preventDefault(); openGlossary(); return; }
    if (keyHandler) keyHandler(e);
  });

  applyTheme();
  renderHome();
})();
