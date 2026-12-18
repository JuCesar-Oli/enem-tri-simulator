// melhorias.js — documento "Melhorias": junta TODOS os simulados e lista as matérias e
// assuntos em que você mais erra, do pior para o melhor. É atualizado a cada simulado.
//
// Salvar no computador: no Chrome/Edge dá para escolher um arquivo uma vez (melhorias.md)
// e o app regrava esse arquivo sozinho ao fim de cada simulado (File System Access API).
// Nos outros navegadores fica o botão "Baixar".

const Melhorias = (() => {
  const AREA_LABEL = { linguagens: "Linguagens", "ciencias-humanas": "Ciências Humanas", "ciencias-natureza": "Ciências da Natureza", matematica: "Matemática" };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  // Matéria/assunto: o que foi salvo no resultado ou, para resultados antigos, o data/meta.js
  function info(it) {
    const m = (window.ENEM_META || {})[it.id]; // classificação mais recente primeiro
    if (m) return [m[1], m[2]];
    return [it.subject || null, it.topic || null];
  }

  function build(history) {
    const topics = new Map(), subjects = new Map();
    history.forEach((r, ri) => r.items.forEach((it) => {
      const [sub, top] = info(it);
      if (!sub) return;
      const ok = it.chosen === it.correct;
      for (const [map, key] of [[subjects, sub], [topics, top && top !== sub ? `${sub} › ${top}` : sub]]) {
        const g = map.get(key) || { key, n: 0, ok: 0, last: [] };
        g.n++; if (ok) g.ok++;
        g.last.push({ ri, ok });
        map.set(key, g);
      }
    }));
    // tendência: acerto nas 5 últimas questões do assunto comparado ao acerto geral dele
    const finish = (g) => {
      const rec = g.last.slice(-5), recPct = pct(rec.filter((x) => x.ok).length, rec.length);
      const total = pct(g.ok, g.n);
      return { ...g, pct: total, trend: g.n >= 6 ? (recPct >= total + 15 ? "melhorando" : recPct <= total - 15 ? "piorando" : "estável") : "" };
    };
    const order = (a, b) => a.pct - b.pct || b.n - a.n;
    const tri = {};
    history.forEach((r) => Object.entries(r.tri || {}).forEach(([a, e]) => { if (e && e.n >= 10) (tri[a] ||= []).push(e.score); }));
    return {
      nSim: history.length,
      nQ: history.reduce((s, r) => s + r.items.length, 0),
      topics: [...topics.values()].map(finish).filter((g) => g.n >= 2).sort(order),
      subjects: [...subjects.values()].map(finish).sort(order),
      tri,
    };
  }

  // ---- Plano de foco ----
  // Os assuntos que você precisa focar (acerto abaixo de 50%, com 2+ questões feitas).
  // É recalculado e SALVO ao fim de cada simulado (localStorage "enem.focus"), com o registro
  // do que entrou e saiu do foco, e a gravação é conferida lendo de volta.
  const FOCUS_MAX = 10;
  const focusFrom = (history) => build(history).topics.filter((g) => g.pct < 50).slice(0, FOCUS_MAX)
    .map(({ key, ok, n, pct, trend }) => ({ key, ok, n, pct, trend }));

  function updateFocus(history, examId) {
    const prev = Store.load("focus", null);
    const items = focusFrom(history);
    const before = new Set((prev ? prev.items : []).map((f) => f.key)), now = new Set(items.map((f) => f.key));
    const added = items.filter((f) => !before.has(f.key)).map((f) => f.key);
    const removed = [...before].filter((k) => !now.has(k));
    const focus = {
      updatedAt: new Date().toISOString(), examId, items,
      // histórico das mudanças do foco (últimas 50)
      log: [...(prev ? prev.log : []), { at: new Date().toISOString(), examId, added, removed }].slice(-50),
    };
    const ok = Store.saveVerified("focus", focus);
    return { ok, focus, added, removed };
  }
  const getFocus = () => Store.load("focus", null);

  function toMarkdown(history) {
    const d = build(history), L = [];
    L.push("# Melhorias — onde estou errando", `Atualizado em ${new Date().toLocaleString("pt-BR")} · ${d.nSim} simulado(s), ${d.nQ} questões`, "");
    if (!d.nSim) return L.concat("Faça um simulado para gerar este documento.").join("\n");
    const urgent = d.topics.filter((g) => g.pct < 50).slice(0, FOCUS_MAX);
    L.push("## Prioridade de estudo (acerto abaixo de 50%)");
    const f = getFocus(), last = f && f.log[f.log.length - 1];
    if (last && (last.added.length || last.removed.length)) {
      if (last.added.length) L.push(`Entrou no foco no último simulado: ${last.added.join("; ")}.`);
      if (last.removed.length) L.push(`Saiu do foco (passou de 50%): ${last.removed.join("; ")}. 🎉`);
      L.push("");
    }
    if (urgent.length) urgent.forEach((g, i) => L.push(`${i + 1}. **${g.key}** — ${g.ok}/${g.n} (${g.pct}%)${g.trend ? ` · ${g.trend}` : ""}`));
    else L.push("Nenhum assunto abaixo de 50% (com pelo menos 2 questões feitas).");
    L.push("", "## Por matéria");
    d.subjects.forEach((g) => L.push(`- ${g.key}: ${g.ok}/${g.n} (${g.pct}%)${g.trend ? ` · ${g.trend}` : ""}`));
    L.push("", "## Todos os assuntos (do pior para o melhor)");
    d.topics.forEach((g) => L.push(`- ${g.key}: ${g.ok}/${g.n} (${g.pct}%)${g.trend ? ` · ${g.trend}` : ""}`));
    const triAreas = Object.entries(d.tri);
    if (triAreas.length) {
      L.push("", "## Nota TRI estimada ao longo do tempo (simulados com 10+ questões na área)");
      triAreas.forEach(([a, s]) => L.push(`- ${AREA_LABEL[a]}: ${s.join(" → ")}`));
    }
    L.push("", "_Assuntos com só 1 questão feita não entram na lista: ainda é cedo para dizer._");
    return L.join("\n");
  }

  // ---- salvar automaticamente num arquivo escolhido (Chrome/Edge) ----
  const supported = () => "showSaveFilePicker" in window;
  const DB = "simulado-enem-arquivo";
  const idb = (mode, fn) => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onerror = () => rej(r.error);
    r.onsuccess = () => { const t = r.result.transaction("kv", mode); const q = fn(t.objectStore("kv")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); };
  });
  const getHandle = () => idb("readonly", (s) => s.get("melhorias")).catch(() => null);

  async function write(handle, text) {
    const w = await handle.createWritable();
    await w.write(text); await w.close();
  }

  async function chooseFile(history) {
    const handle = await window.showSaveFilePicker({ suggestedName: "melhorias.md", types: [{ description: "Markdown", accept: { "text/markdown": [".md"] } }] });
    await idb("readwrite", (s) => s.put(handle, "melhorias"));
    await write(handle, toMarkdown(history));
    return handle.name;
  }

  // Chamado ao finalizar cada simulado. Retorna o nome do arquivo salvo, ou null.
  async function autoSave(history) {
    if (!supported()) return null;
    const handle = await getHandle();
    if (!handle) return null;
    try {
      let p = await handle.queryPermission({ mode: "readwrite" });
      if (p !== "granted") p = await handle.requestPermission({ mode: "readwrite" });
      if (p !== "granted") return null;
      await write(handle, toMarkdown(history));
      return handle.name;
    } catch { return null; }
  }

  return { build, toMarkdown, updateFocus, getFocus, supported, getHandle, chooseFile, autoSave };
})();
