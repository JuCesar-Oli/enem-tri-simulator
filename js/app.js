// app.js — telas e regras do simulado.
// Telas: início (montar simulado) → prova → resultado; e histórico/estatísticas.

const AREAS = {
  linguagens: { label: "Linguagens", color: "#2563eb" },
  "ciencias-humanas": { label: "Ciências Humanas", color: "#d97706" },
  "ciencias-natureza": { label: "Ciências da Natureza", color: "#059669" },
  matematica: { label: "Matemática", color: "#dc2626" },
};
const AREA_ORDER = Object.keys(AREAS);
const DAYS = {
  1: { areas: ["linguagens", "ciencias-humanas"], minutes: 330, label: "1º dia (Linguagens + Humanas)" },
  2: { areas: ["ciencias-natureza", "matematica"], minutes: 300, label: "2º dia (Natureza + Matemática)" },
};

const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
const qMap = new Map(); // id -> questão (carregadas do cache)
let ticker = null;

// ---------------- utilidades ----------------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ":" : "") + String(m).padStart(h ? 2 : 1, "0") + ":" + String(s).padStart(2, "0");
}
const fmtDate = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Markdown mínimo usado pela API: imagens, negrito, itálico e quebras de linha.
function md(text) {
  if (!text) return "";
  let h = esc(text);
  h = h.replace(/!\[[^\]]*\]\((https?:[^)\s]+)\)/g, (_, url) =>
    url.includes("broken-image")
      ? `<span class="broken">⚠ Imagem indisponível na fonte</span>`
      : `<img src="${url}" alt="Imagem da questão" loading="lazy">`);
  h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  return h.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}
// Imagem faltando: a API marca algumas como "broken-image", mas em outras ela simplesmente
// não manda a imagem. Detectamos quando o texto cita gráfico/figura/etc. e não há nenhuma imagem.
const IMG_REF = /\b(gr[aá]fico|figura|imagem|tabela|mapa|quadro|esquema|charge|tirinha|ilustra\w*|infogr[aá]fico|cartum|fotografia|foto)\b/i;
// Imagens extras: a API repete na lista "files" imagens que já estão dentro do texto. Mostra só as que faltam.
const extraFiles = (q) => (q.files || []).filter((u) => !(q.context + " " + q.intro).includes(u));
const hasImage = (q) => q.files.length > 0 || /!\[/.test(q.context + q.intro) || q.alternatives.some((a) => a.file);
const missingImage = (q) => !hasImage(q) && IMG_REF.test(q.context + " " + q.intro);
// Alternativas faltando ou vazias (a API perdeu a alternativa E de algumas questões).
const badAlternatives = (q) => q.alternatives.length !== 5 || q.alternatives.some((a) => !(a.text || "").trim() && !a.file);
const isBroken = (q) => missingImage(q) || badAlternatives(q) || [q.context, q.intro, ...q.alternatives.map((a) => a.text)].some((t) => t && t.includes("broken-image"));

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ---------------- carregamento de questões ----------------
async function loadYears(years) {
  const box = $("#loading-msg");
  for (const y of years) {
    const qs = await Api.getYearQuestions(y, (yr, n, total) => { if (box) box.textContent = `Baixando ENEM ${yr}: ${n}/${total} questões…`; });
    qs.forEach((q) => qMap.set(q.id, q));
  }
}
function showLoading(msg) {
  app.innerHTML = `<div class="card center"><div class="spinner"></div><p id="loading-msg">${esc(msg)}</p>
    <p class="muted small">Cada ano é baixado só uma vez e fica salvo neste navegador.</p></div>`;
}

// ---------------- montagem do simulado ----------------
function poolFor({ years, areas, language, skipBroken }) {
  return [...qMap.values()].filter((q) =>
    years.includes(q.year) && areas.includes(q.area) &&
    (!q.language || q.language === language) && !(skipBroken && isBroken(q)));
}

function pick(pool, n, preferUnseen) {
  const seen = Store.load("seen", {});
  const list = shuffle([...pool]);
  if (preferUnseen) list.sort((a, b) => (seen[a.id] ? 1 : 0) - (seen[b.id] ? 1 : 0));
  return list.slice(0, n);
}

function sortQuestions(qs) {
  return qs.sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area) || a.year - b.year || a.index - b.index);
}

function newExam({ label, mode, questions, timeLimit }) {
  const exam = {
    id: Date.now().toString(36), label, mode, createdAt: new Date().toISOString(),
    ids: questions.map((q) => q.id), answers: {}, marked: {}, timeSpent: {},
    current: 0, elapsed: 0, timeLimit,
  };
  Store.save("active", exam);
  return exam;
}

async function startOriginal(year, day, language) {
  const v = ++view;
  showLoading(`Preparando ENEM ${year}…`);
  try { await loadYears([year]); } catch (e) { return stale(v) || fail(e); }
  if (stale(v)) return;
  const d = DAYS[day];
  const qs = poolFor({ years: [year], areas: d.areas, language, skipBroken: false })
    .sort((a, b) => a.index - b.index);
  if (!qs.length) return fail(new Error("Nenhuma questão encontrada para essa prova."));
  runExam(newExam({ label: `ENEM ${year} — ${d.label}`, mode: "original", questions: qs, timeLimit: d.minutes * 60 }));
}

async function startCustom(opts) {
  const v = ++view;
  showLoading("Preparando simulado…");
  try { await loadYears(opts.years); } catch (e) { return stale(v) || fail(e); }
  if (stale(v)) return;
  let qs = [];
  for (const area of opts.areas) {
    const got = pick(poolFor({ ...opts, areas: [area] }), opts.perArea, opts.preferUnseen);
    qs.push(...got);
  }
  if (!qs.length) return fail(new Error("Nenhuma questão disponível com esses filtros."));
  qs = sortQuestions(qs);
  const names = opts.areas.map((a) => AREAS[a].label).join(", ");
  runExam(newExam({ label: `Personalizado — ${names}`, mode: "custom", questions: qs,
    timeLimit: opts.timed ? Math.round(qs.length * 3 * 60) : null }));
}

async function startFromIds(ids, label) {
  const v = ++view;
  const years = [...new Set(ids.map((id) => +id.split("-")[0]))];
  showLoading("Preparando revisão…");
  try { await loadYears(years); } catch (e) { return stale(v) || fail(e); }
  if (stale(v)) return;
  const qs = sortQuestions(ids.map((id) => qMap.get(id)).filter(Boolean));
  if (!qs.length) return fail(new Error("Nenhuma questão para revisar."));
  runExam(newExam({ label, mode: "errors", questions: qs, timeLimit: null }));
}

function wrongIds(limit) {
  const seen = Store.load("seen", {});
  // "Ainda pendente": a última tentativa da questão foi errada ou em branco.
  return shuffle(Object.keys(seen).filter((id) => !seen[id].lastOk)).slice(0, limit);
}

function fail(e) {
  app.innerHTML = `<div class="card center"><h2>Algo deu errado</h2><p>${esc(e.message)}</p>
    <button class="btn" onclick="renderHome()">Voltar</button></div>`;
}

// ---------------- tela inicial ----------------
function focusHome() {
  let f = Melhorias.getFocus();
  // quem já tinha simulados antes desta versão: calcula o foco a partir do histórico
  const history = Store.load("history", []);
  if (!f && history.length) f = Melhorias.updateFocus(history, null).focus;
  if (!f) return "";
  const items = f.items.slice(0, 5);
  return `<div class="card focus"><div class="row between">
      <div><strong>Seu foco agora</strong><div class="muted small">Atualizado em ${fmtDate(f.updatedAt)}</div></div>
      <button class="btn ghost" id="home-focus">Ver tudo em Melhorias</button></div>
    ${items.length ? `<ol>${items.map((x) => `<li>${esc(x.key)} — ${x.pct}% de acerto (${x.ok}/${x.n})</li>`).join("")}</ol>`
      : `<p class="muted">Nenhum assunto abaixo de 50%. Continue assim!</p>`}</div>`;
}

async function renderHome() {
  const v = ++view;
  stopTicker();
  const active = Store.load("active", null);
  const history = Store.load("history", []);
  const pending = wrongIds(1e9).length;
  let exams = [];
  try { exams = await Api.listExams(); } catch { /* sem internet: só os anos em cache */ }
  const cached = await Store.cachedYears();
  if (stale(v)) return;
  const years = exams.length ? exams.map((e) => e.year) : cached.sort((a, b) => b - a);
  const yearOpts = years.map((y) => `<option value="${y}">${y}${cached.includes(y) ? " ✓" : ""}</option>`).join("");
  const yearChecks = years.map((y) => `<label class="chip"><input type="checkbox" name="years" value="${y}" ${y >= years[0] - 4 ? "checked" : ""}> ${y}</label>`).join("");
  const areaChecks = AREA_ORDER.map((a) => `<label class="chip"><input type="checkbox" name="areas" value="${a}" checked> ${AREAS[a].label}</label>`).join("");
  const last = history[history.length - 1];

  app.innerHTML = `
    ${active ? `<div class="card highlight"><div class="row between">
      <div><strong>Simulado em andamento</strong><div class="muted">${esc(active.label)} · ${Object.keys(active.answers).length}/${active.ids.length} respondidas</div></div>
      <div class="row"><button class="btn ghost" id="discard">Descartar</button><button class="btn" id="resume">Continuar</button></div></div></div>` : ""}

    ${focusHome()}

    ${last ? `<div class="card"><div class="row between"><div><strong>Último resultado</strong>
      <div class="muted">${esc(last.label)} · ${fmtDate(last.finishedAt)}</div></div>
      <div class="big">${pct(last.correct, last.total)}%</div></div></div>` : ""}

    <div class="grid2">
      <form class="card" id="f-original">
        <h2>Prova original</h2>
        <p class="muted">Um dia inteiro de uma prova real, na ordem original e com o tempo oficial.</p>
        <label>Ano <select name="year">${yearOpts}</select></label>
        <label>Dia <select name="day"><option value="1">${DAYS[1].label} — 5h30</option><option value="2">${DAYS[2].label} — 5h</option></select></label>
        <label>Língua estrangeira <select name="language"><option value="ingles">Inglês</option><option value="espanhol">Espanhol</option></select></label>
        <p class="muted small">Inglês: a fonte das questões só tem a versão em inglês de alguns anos; nos outros, Linguagens fica com 40 questões.</p>
        <button class="btn" ${years.length ? "" : "disabled"}>Começar prova</button>
      </form>

      <form class="card" id="f-custom">
        <h2>Simulado personalizado</h2>
        <p class="muted">Questões sorteadas de vários anos, priorizando as que você ainda não fez.</p>
        <div class="field"><span>Áreas</span><div class="chips">${areaChecks}</div></div>
        <div class="field"><span>Anos</span><div class="chips">${yearChecks}</div></div>
        <div class="row">
          <label>Questões por área <input type="number" name="perArea" min="1" max="45" value="10"></label>
          <label>Língua <select name="language"><option value="ingles">Inglês</option><option value="espanhol">Espanhol</option></select></label>
        </div>
        <label class="check"><input type="checkbox" name="timed" checked> Cronometrar (3 min por questão, ritmo do ENEM)</label>
        <label class="check"><input type="checkbox" name="preferUnseen" checked> Priorizar questões inéditas para mim</label>
        <label class="check"><input type="checkbox" name="skipBroken" checked> Pular questões com imagem faltando na fonte</label>
        <button class="btn">Montar simulado</button>
      </form>
    </div>

    <div class="card row between">
      <div><strong>Revisar erros</strong><div class="muted">${pending} questões que você errou ou deixou em branco na última vez que fez.</div></div>
      <button class="btn" id="errors" ${pending ? "" : "disabled"}>Refazer até 30</button>
    </div>`;

  $("#resume")?.addEventListener("click", resumeExam);
  $("#home-focus")?.addEventListener("click", renderMelhorias);
  $("#discard")?.addEventListener("click", () => { if (confirm("Descartar o simulado em andamento?")) { Store.save("active", null); renderHome(); } });
  $("#errors")?.addEventListener("click", () => startFromIds(wrongIds(30), "Revisão de erros"));
  const guard = () => !Store.load("active", null) || confirm("Isso substitui o simulado em andamento. Continuar?");

  $("#f-original").addEventListener("submit", (e) => {
    e.preventDefault(); if (!guard()) return;
    const f = new FormData(e.target);
    startOriginal(+f.get("year"), +f.get("day"), f.get("language"));
  });
  $("#f-custom").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const opts = { areas: f.getAll("areas"), years: f.getAll("years").map(Number), perArea: Math.min(45, Math.max(1, +f.get("perArea") || 10)),
      language: f.get("language"), timed: !!f.get("timed"), preferUnseen: !!f.get("preferUnseen"), skipBroken: !!f.get("skipBroken") };
    if (!opts.areas.length || !opts.years.length) return toast("Escolha ao menos uma área e um ano.");
    if (guard()) startCustom(opts);
  });
}

// ---------------- prova ----------------
let exam = null;
// Cada tela nova ganha um número. Uma tela que ainda estava esperando a internet confere
// se continua sendo a atual antes de desenhar, para não sobrescrever a tela mais nova.
let view = 0;
const stale = (v) => v !== view;

async function resumeExam() {
  const v = ++view;
  const a = Store.load("active", null);
  if (!a) return renderHome();
  showLoading("Carregando simulado…");
  try { await loadYears([...new Set(a.ids.map((id) => +id.split("-")[0]))]); } catch (e) { return stale(v) || fail(e); }
  if (stale(v)) return;
  a.ids = a.ids.filter((id) => qMap.has(id)); // ids de uma versão antiga dos dados que não existem mais
  if (!a.ids.length) { Store.save("active", null); return fail(new Error("Esse simulado era de uma versão antiga e não pôde ser retomado.")); }
  a.current = Math.min(a.current, a.ids.length - 1);
  // Reordena pela área atual: um simulado criado com dados antigos (área errada da API) ficaria
  // com as áreas misturadas na barra lateral. Mantém a questão em que você estava.
  const curId = a.ids[a.current];
  if (a.mode === "original") a.ids.sort((x, y) => qMap.get(x).index - qMap.get(y).index);
  else a.ids = sortQuestions(a.ids.map((id) => qMap.get(id))).map((q) => q.id);
  a.current = a.ids.indexOf(curId);
  runExam(a);
}

function runExam(e) {
  view++;
  exam = e;
  renderExam();
  startTicker();
}

const persist = () => Store.save("active", exam);

function startTicker() {
  stopTicker();
  let n = 0;
  ticker = setInterval(() => {
    if (document.hidden || exam.paused) return;
    exam.elapsed++;
    const id = exam.ids[exam.current];
    exam.timeSpent[id] = (exam.timeSpent[id] || 0) + 1;
    updateClock();
    if (++n % 5 === 0) persist();
    if (exam.timeLimit && exam.elapsed >= exam.timeLimit) { toast("Tempo esgotado!"); finishExam(); }
  }, 1000);
}
function stopTicker() { clearInterval(ticker); ticker = null; }

function updateClock() {
  const c = $("#clock"); if (!c) return;
  if (exam.timeLimit) {
    const left = exam.timeLimit - exam.elapsed;
    c.textContent = "⏱ " + fmtTime(left);
    c.classList.toggle("warn", left < 15 * 60);
  } else c.textContent = "⏱ " + fmtTime(exam.elapsed);
}

function renderExam() {
  const q = qMap.get(exam.ids[exam.current]);
  const chosen = exam.answers[q.id];
  const answered = Object.keys(exam.answers).length;
  const files = extraFiles(q).map((u) => `<img src="${esc(u)}" alt="Imagem da questão" loading="lazy">`).join("");
  const alts = q.alternatives.map((a) => `
    <button class="alt ${chosen === a.letter ? "chosen" : ""}" data-letter="${a.letter}">
      <span class="letter">${a.letter}</span>
      <span class="alt-body">${md(a.text)}${a.file ? `<img src="${esc(a.file)}" alt="Alternativa ${a.letter}" loading="lazy">` : ""}</span>
    </button>`).join("");

  let lastArea = null;
  const nav = exam.ids.map((id, i) => {
    const qq = qMap.get(id);
    const head = qq.area !== lastArea ? `<div class="nav-area" style="color:${AREAS[qq.area].color}">${AREAS[qq.area].label}</div>` : "";
    lastArea = qq.area;
    const cls = [exam.answers[id] ? "done" : "", exam.marked[id] ? "marked" : "", i === exam.current ? "current" : ""].join(" ");
    return `${head}<button class="nav-btn ${cls}" data-i="${i}">${i + 1}</button>`;
  }).join("");

  app.innerHTML = `
    <div class="exam-bar">
      <div class="exam-title">${esc(exam.label)}</div>
      <div class="muted">${answered}/${exam.ids.length} respondidas</div>
      <div id="clock" class="clock"></div>
      <button class="btn ghost" id="pause">${exam.paused ? "Retomar" : "Pausar"}</button>
      <button class="btn ghost" id="home">Sair (salvo)</button>
      <button class="btn" id="finish">Finalizar</button>
    </div>
    <div class="exam">
      <article class="card question ${exam.paused ? "blur" : ""}">
        <div class="q-meta"><span class="tag" style="background:${AREAS[q.area].color}">${AREAS[q.area].label}</span>
          Questão ${exam.current + 1} de ${exam.ids.length} · ENEM ${q.year}, nº ${q.index}${q.language ? ` (${q.language === "ingles" ? "Inglês" : "Espanhol"})` : ""}</div>
        ${badAlternatives(q) ? `<p class="broken">⚠ A fonte das questões entregou esta questão com alternativa(s) faltando ou em branco. Se não der para resolver, pule (ENEM ${q.year}, questão ${q.index}, no site do INEP).</p>` : ""}
        ${missingImage(q) ? `<p class="broken">⚠ Esta questão cita uma imagem (gráfico, figura, tabela…) que não veio da fonte das questões. Se não der para resolver sem ela, pule. Prova original: ENEM ${q.year}, questão ${q.index}, no site do INEP.</p>` : ""}
        <div class="text">${md(q.context)}${files}</div>
        <div class="text intro">${md(q.intro)}</div>
        <div class="alts">${alts}</div>
        <div class="row between q-foot">
          <button class="btn ghost" id="prev" ${exam.current ? "" : "disabled"}>← Anterior</button>
          <button class="btn ghost ${exam.marked[q.id] ? "on" : ""}" id="mark">${exam.marked[q.id] ? "★ Marcada" : "☆ Marcar p/ revisar"}</button>
          <button class="btn ghost" id="next" ${exam.current < exam.ids.length - 1 ? "" : "disabled"}>Próxima →</button>
        </div>
        <p class="muted small">Atalhos: A–E responde · ← → navega · M marca</p>
      </article>
      <aside class="card nav">${nav}</aside>
    </div>`;
  updateClock();

  app.querySelectorAll(".alt").forEach((b) => b.addEventListener("click", () => answer(b.dataset.letter)));
  app.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => go(+b.dataset.i)));
  $("#prev").onclick = () => go(exam.current - 1);
  $("#next").onclick = () => go(exam.current + 1);
  $("#mark").onclick = toggleMark;
  $("#pause").onclick = () => { exam.paused = !exam.paused; persist(); renderExam(); };
  $("#home").onclick = () => { persist(); exam = null; renderHome(); };
  $("#finish").onclick = () => {
    const blank = exam.ids.length - Object.keys(exam.answers).length;
    if (confirm(blank ? `Você deixou ${blank} questão(ões) em branco. Finalizar mesmo assim?` : "Finalizar o simulado?")) finishExam();
  };
}

function answer(letter) {
  const id = exam.ids[exam.current];
  if (exam.answers[id] === letter) delete exam.answers[id]; // clicar de novo desmarca
  else exam.answers[id] = letter;
  persist(); renderExam();
}
function go(i) {
  if (i < 0 || i >= exam.ids.length) return;
  exam.current = i; persist(); renderExam(); window.scrollTo(0, 0);
}
function toggleMark() {
  const id = exam.ids[exam.current];
  exam.marked[id] ? delete exam.marked[id] : (exam.marked[id] = true);
  persist(); renderExam();
}

document.addEventListener("keydown", (e) => {
  if (!exam || exam.paused || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof Element && e.target.matches("input, select, textarea")) return;
  const k = e.key.toUpperCase();
  if ("ABCDE".includes(k) && k.length === 1) answer(k);
  else if (e.key === "ArrowRight") go(exam.current + 1);
  else if (e.key === "ArrowLeft") go(exam.current - 1);
  else if (k === "M") toggleMark();
});
window.addEventListener("beforeunload", () => exam && persist());

// ---------------- resultado ----------------
function finishExam() {
  stopTicker();
  const items = exam.ids.map((id) => {
    const q = qMap.get(id);
    return { id, area: q.area, subject: q.subject, topic: q.topic, tri: q.tri,
      chosen: exam.answers[id] || null, correct: q.correct, time: exam.timeSpent[id] || 0 };
  });
  // nota TRI estimada por área (só com questões que têm parâmetros oficiais)
  const tri = {};
  for (const area of AREA_ORDER) {
    const its = items.filter((i) => i.area === area).map((i) => ({ params: i.tri, correct: i.chosen === i.correct }));
    tri[area] = its.length ? Tri.estimate(area, its) : null;
  }
  const byArea = {};
  for (const it of items) {
    const a = (byArea[it.area] ||= { total: 0, correct: 0 });
    a.total++; if (it.chosen === it.correct) a.correct++;
  }
  const result = {
    id: exam.id, label: exam.label, mode: exam.mode, startedAt: exam.createdAt, finishedAt: new Date().toISOString(),
    duration: exam.elapsed, total: items.length, correct: items.filter((i) => i.chosen === i.correct).length, byArea, items, tri,
  };
  const history = Store.load("history", []);
  history.push(result);
  // Grava o resultado e confere. Se falhar (espaço do navegador cheio), a prova NÃO é perdida:
  // continua salva como "em andamento" e aparece um aviso com o que fazer.
  if (!Store.saveVerified("history", history)) {
    persist();
    app.innerHTML = `<div class="card center"><h2>Não consegui salvar o resultado</h2>
      <p>O espaço de armazenamento do navegador parece cheio. Sua prova continua salva como "em andamento".</p>
      <p class="muted">Vá em Histórico → Exportar backup, depois limpe dados antigos do navegador e finalize de novo.</p>
      <button class="btn" id="back">Voltar à prova</button></div>`;
    $("#back").onclick = () => runExam(exam);
    return;
  }

  const seen = Store.load("seen", {});
  for (const it of items) {
    const s = (seen[it.id] ||= { n: 0, ok: 0 });
    s.n++; s.lastOk = it.chosen === it.correct; if (s.lastOk) s.ok++; s.last = result.finishedAt;
  }
  Store.save("seen", seen);
  Store.save("active", null);
  exam = null;
  // Plano de foco: recalcula com todos os simulados, salva e confere.
  const focusStatus = Melhorias.updateFocus(history, result.id);
  renderResult(result, false, focusStatus);
  // atualiza o documento de melhorias no arquivo escolhido (se houver)
  Melhorias.autoSave(history).then((name) => name && toast(`Melhorias atualizadas em ${name}`));
}

function areaBars(byArea) {
  return AREA_ORDER.filter((a) => byArea[a]).map((a) => {
    const { correct, total } = byArea[a]; const p = pct(correct, total);
    return `<div class="bar-row"><span>${AREAS[a].label}</span>
      <div class="bar"><div style="width:${p}%;background:${AREAS[a].color}"></div></div>
      <strong>${correct}/${total} · ${p}%</strong></div>`;
  }).join("");
}

async function renderResult(r, onlyWrong = false, focusStatus = null) {
  const v = ++view;
  stopTicker();
  try { await loadYears([...new Set(r.items.map((i) => +i.id.split("-")[0]))]); } catch { /* sem rede: mostra o que tiver */ }
  if (stale(v)) return;
  // resultados antigos (antes do relatório) não guardavam matéria/assunto: completa com os dados atuais
  for (const it of r.items) {
    const q = qMap.get(it.id);
    if (q) Object.assign(it, { subject: q.subject, topic: q.topic, tri: it.tri || q.tri });
  }
  const history = Store.load("history", []);
  const upTo = history.findIndex((h) => h.id === r.id);
  const reportMd = Report.toMarkdown(Report.build(r, upTo >= 0 ? history.slice(0, upTo + 1) : [...history, r]));
  const wrong = r.items.filter((i) => i.chosen !== i.correct);
  const list = (onlyWrong ? wrong : r.items).map((it) => {
    const q = qMap.get(it.id);
    const n = r.items.indexOf(it) + 1;
    const ok = it.chosen === it.correct;
    if (!q) return `<div class="card">Questão ${n}: conteúdo indisponível offline.</div>`;
    const alts = q.alternatives.map((a) => `<div class="alt static ${a.letter === q.correct ? "right" : ""} ${a.letter === it.chosen && !ok ? "wrong" : ""}">
      <span class="letter">${a.letter}</span><span class="alt-body">${md(a.text)}${a.file ? `<img src="${esc(a.file)}" loading="lazy" alt="">` : ""}</span></div>`).join("");
    return `<details class="card review ${ok ? "ok" : "bad"}">
      <summary><span class="badge ${ok ? "ok" : "bad"}">${ok ? "✓" : "✗"}</span> Questão ${n} · ${esc(q.subject ? `${q.subject} — ${q.topic}` : AREAS[q.area].label)} · ENEM ${q.year} nº ${q.index}
        <span class="muted"> — sua: ${it.chosen || "branco"} · gabarito: ${q.correct} · ${fmtTime(it.time)}</span></summary>
      <div class="text">${md(q.context)}${extraFiles(q).map((u) => `<img src="${esc(u)}" loading="lazy" alt="">`).join("")}</div>
      <div class="text intro">${md(q.intro)}</div><div class="alts">${alts}</div></details>`;
  }).join("");

  app.innerHTML = `
    <div class="card">
      <div class="row between"><div><h2>${esc(r.label)}</h2><div class="muted">${fmtDate(r.finishedAt)} · duração ${fmtTime(r.duration)} · média ${fmtTime(r.duration / r.total)} por questão</div></div>
        <div class="big">${pct(r.correct, r.total)}%<div class="muted small">${r.correct} de ${r.total}</div></div></div>
      ${areaBars(r.byArea)}
      <p class="muted small">Barras = % de acerto. A nota estimada pela TRI (mesmo cálculo do INEP) está no relatório abaixo.</p>
      <div class="row">
        <button class="btn" id="redo" ${wrong.length ? "" : "disabled"}>Refazer as ${wrong.length} erradas</button>
        <button class="btn ghost" id="toggle">${onlyWrong ? "Mostrar todas" : "Mostrar só erradas"}</button>
        <button class="btn ghost" id="home">Início</button>
      </div>
    </div>
    ${focusStatus ? focusCard(focusStatus) : ""}
    <div class="card report" id="report">
      ${Report.toHtml(reportMd)}
      <div class="row no-print">
        <button class="btn ghost" id="dl-md">Baixar relatório (.md)</button>
        <button class="btn ghost" id="print">Imprimir / salvar PDF</button>
      </div>
    </div>
    ${list}`;
  $("#dl-md").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([reportMd], { type: "text/markdown" }));
    a.download = `relatorio-enem-${r.finishedAt.slice(0, 10)}.md`; a.click();
  };
  $("#print").onclick = () => { document.body.classList.add("printing-report"); window.print(); document.body.classList.remove("printing-report"); };
  $("#redo").onclick = () => startFromIds(wrong.map((i) => i.id), `Refazer erros — ${r.label}`);
  $("#toggle").onclick = () => renderResult(r, !onlyWrong, focusStatus);
  $("#see-focus")?.addEventListener("click", renderMelhorias);
  $("#home").onclick = renderHome;
}

// Cartão "foco salvo" mostrado ao finalizar: confirma a gravação e diz o que mudou.
function focusCard({ ok, focus, added, removed }) {
  if (!ok) return `<div class="card highlight"><strong>⚠ Não consegui salvar seu plano de foco.</strong>
    <p class="muted">O resultado foi salvo, mas o foco não. Abra Melhorias para ver a lista calculada na hora.</p></div>`;
  const items = focus.items;
  return `<div class="card focus">
    <div class="row between"><strong>✓ Plano de foco salvo e conferido — ${items.length} assunto(s) para focar</strong>
      <button class="btn ghost" id="see-focus">Ver em Melhorias</button></div>
    ${added.length ? `<p>🆕 Entraram no foco: ${added.map(esc).join("; ")}</p>` : ""}
    ${removed.length ? `<p>🎉 Saíram do foco (passaram de 50%): ${removed.map(esc).join("; ")}</p>` : ""}
    ${!added.length && !removed.length ? `<p class="muted">Nenhuma mudança no foco neste simulado.</p>` : ""}
    ${items.length ? `<ol>${items.slice(0, 5).map((f) => `<li>${esc(f.key)} — ${f.ok}/${f.n} (${f.pct}%)</li>`).join("")}</ol>` : `<p class="muted">Nenhum assunto abaixo de 50% por enquanto.</p>`}
  </div>`;
}

// ---------------- histórico e estatísticas ----------------
function evolutionChart(history) {
  const data = history.slice(-20);
  if (data.length < 2) return `<p class="muted">Faça pelo menos 2 simulados para ver sua evolução.</p>`;
  const W = 640, H = 220, P = 30;
  const x = (i) => P + (i * (W - 2 * P)) / (data.length - 1);
  const y = (p) => H - P - (p * (H - 2 * P)) / 100;
  const grid = [0, 25, 50, 75, 100].map((p) => `<line x1="${P}" x2="${W - P}" y1="${y(p)}" y2="${y(p)}" class="gridline"/><text x="4" y="${y(p) + 4}" class="axis">${p}%</text>`).join("");
  const lines = AREA_ORDER.map((a) => {
    const pts = data.map((r, i) => (r.byArea[a] ? [x(i), y(pct(r.byArea[a].correct, r.byArea[a].total))] : null)).filter(Boolean);
    if (!pts.length) return "";
    return `<polyline fill="none" stroke="${AREAS[a].color}" stroke-width="2.5" points="${pts.map((p) => p.join(",")).join(" ")}"/>` +
      pts.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${AREAS[a].color}"/>`).join("");
  }).join("");
  const legend = AREA_ORDER.map((a) => `<span class="legend"><i style="background:${AREAS[a].color}"></i>${AREAS[a].label}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Evolução do acerto por área">${grid}${lines}</svg><div>${legend}</div>`;
}

async function renderHistory() {
  const v = ++view;
  stopTicker();
  const history = Store.load("history", []);
  const seen = Store.load("seen", {});
  // acerto acumulado por área (todas as tentativas)
  const total = {};
  for (const r of history) for (const [a, v] of Object.entries(r.byArea)) {
    const t = (total[a] ||= { total: 0, correct: 0 }); t.total += v.total; t.correct += v.correct;
  }
  const rows = [...history].reverse().map((r, i) => `<tr data-i="${history.length - 1 - i}">
    <td>${fmtDate(r.finishedAt)}</td><td>${esc(r.label)}</td><td>${r.correct}/${r.total}</td><td><strong>${pct(r.correct, r.total)}%</strong></td><td>${fmtTime(r.duration)}</td></tr>`).join("");
  const cached = (await Store.cachedYears()).sort();
  if (stale(v)) return;

  app.innerHTML = `
    <div class="card"><h2>Evolução por área</h2>${evolutionChart(history)}</div>
    <div class="grid2">
      <div class="card"><h2>Acerto acumulado</h2>${history.length ? areaBars(total) : `<p class="muted">Nenhum simulado concluído ainda.</p>`}
        <p class="muted small">${Object.keys(seen).length} questões diferentes já feitas.</p></div>
      <div class="card"><h2>Dados</h2>
        <p class="muted small">Tudo fica salvo só neste navegador. Faça backup de vez em quando.</p>
        <div class="row wrap">
          <button class="btn ghost" id="export">Exportar backup</button>
          <label class="btn ghost">Importar backup<input type="file" id="import" accept=".json" hidden></label>
          <button class="btn ghost" id="clear">Limpar cache de questões</button>
        </div>
        <p class="muted small">Anos em cache: ${cached.join(", ") || "nenhum"}</p></div>
    </div>
    <div class="card"><h2>Simulados feitos</h2>
      ${history.length ? `<table><thead><tr><th>Data</th><th>Simulado</th><th>Acertos</th><th>%</th><th>Tempo</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">Clique numa linha para ver a correção.</p>` : `<p class="muted">Nada por aqui ainda.</p>`}</div>`;

  app.querySelectorAll("tbody tr").forEach((tr) => tr.addEventListener("click", () => renderResult(history[+tr.dataset.i])));
  $("#export").onclick = () => {
    const blob = new Blob([JSON.stringify(Store.exportBackup(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `simulado-enem-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $("#import").onchange = async (e) => {
    try {
      Store.importBackup(JSON.parse(await e.target.files[0].text()));
      toast("Backup importado."); renderHistory();
    } catch (err) { toast(err.message); }
  };
  $("#clear").onclick = async () => {
    if (!confirm("Apagar as questões baixadas? Seu histórico continua. Elas serão baixadas de novo quando precisar.")) return;
    await Store.clearCache(); qMap.clear(); toast("Cache limpo."); renderHistory();
  };
}

// ---------------- melhorias (todos os simulados) ----------------
async function renderMelhorias() {
  const v = ++view;
  stopTicker();
  const history = Store.load("history", []);
  const melhoriasMd = Melhorias.toMarkdown(history);
  const handle = Melhorias.supported() ? await Melhorias.getHandle() : null;
  if (stale(v)) return;
  app.innerHTML = `
    <div class="card report" id="report">
      ${Report.toHtml(melhoriasMd)}
      <div class="row no-print">
        <button class="btn" id="m-dl">Baixar melhorias.md</button>
        ${Melhorias.supported() ? `<button class="btn ghost" id="m-file">${handle ? `Salvando em ${esc(handle.name)} · trocar arquivo` : "Salvar automaticamente num arquivo"}</button>` : ""}
        <button class="btn ghost" id="m-print">Imprimir / PDF</button>
      </div>
      ${Melhorias.supported() ? `<p class="muted small no-print">Com um arquivo escolhido, ele é regravado sozinho ao fim de cada simulado.</p>` : ""}
    </div>`;
  $("#m-dl").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([melhoriasMd], { type: "text/markdown" }));
    a.download = "melhorias.md"; a.click();
  };
  $("#m-print").onclick = () => { document.body.classList.add("printing-report"); window.print(); document.body.classList.remove("printing-report"); };
  const f = $("#m-file");
  if (f) f.onclick = async () => {
    try { toast(`Salvo em ${await Melhorias.chooseFile(history)}`); renderMelhorias(); }
    catch (e) { if (e.name !== "AbortError") toast("Não deu para salvar: " + e.message); }
  };
}

// ---------------- navegação do topo ----------------
$("#nav-home").onclick = () => { if (exam) { persist(); exam = null; } renderHome(); };
$("#nav-history").onclick = () => { if (exam) { persist(); exam = null; } renderHistory(); };
$("#nav-melhorias").onclick = () => { if (exam) { persist(); exam = null; } renderMelhorias(); };
renderHome();
