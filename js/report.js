// report.js — relatório curto gerado ao finalizar cada simulado.
// Aponta onde você está errando (matéria e assunto), a nota TRI estimada,
// sinais de chute, assuntos que demoram e o que vem errando de forma recorrente.

const Report = (() => {
  const label = (it) => (it.topic && it.topic !== it.subject ? `${it.subject} · ${it.topic}` : it.subject || "?");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const fmtT = (s) => `${Math.floor(s / 60)}min${String(Math.round(s % 60)).padStart(2, "0")}s`;

  function groupBy(items, keyFn) {
    const m = new Map();
    for (const it of items) {
      const k = keyFn(it);
      const g = m.get(k) || { key: k, total: 0, wrong: 0, time: 0, subject: it.subject, topic: it.topic };
      g.total++; g.time += it.time || 0;
      if (it.chosen !== it.correct) g.wrong++;
      m.set(k, g);
    }
    return [...m.values()];
  }

  // Monta os dados do relatório. history = todos os resultados (inclui o atual, no fim).
  function build(result, history) {
    const items = result.items.filter((i) => i.subject);
    const avgTime = result.items.reduce((s, i) => s + (i.time || 0), 0) / Math.max(1, result.items.length);

    // 1) onde errou neste simulado
    const weak = groupBy(items, label).filter((g) => g.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || b.wrong / b.total - a.wrong / a.total).slice(0, 6);

    // 2) recorrente: acerto acumulado baixo em vários simulados
    const all = history.flatMap((r) => r.items.filter((i) => i.subject));
    const recurrent = groupBy(all, label)
      .filter((g) => g.total >= 4 && (g.total - g.wrong) / g.total < 0.5)
      .sort((a, b) => (a.total - a.wrong) / a.total - (b.total - b.wrong) / b.total).slice(0, 5);

    // 3) sinais da TRI: erros em questões fáceis para o seu nível e acertos improváveis (chute)
    const easyMiss = [], lucky = [];
    for (const it of items) {
      const est = result.tri && result.tri[it.area];
      if (!it.tri || !est) continue;
      const p = Tri.prob(it.tri, est.theta);
      if (it.chosen !== it.correct && it.chosen && p >= 0.7) easyMiss.push(it);
      if (it.chosen === it.correct && p <= 0.3) lucky.push(it);
    }

    // 4) tempo: assuntos que levam bem mais que sua média, e respostas rápidas demais que erraram
    const slow = groupBy(items, (i) => i.subject).filter((g) => g.total >= 2 && g.time / g.total >= avgTime * 1.5)
      .sort((a, b) => b.time / b.total - a.time / a.total).slice(0, 3);
    const rushed = result.items.filter((i) => i.chosen && i.chosen !== i.correct && i.time > 0 && i.time < 40).length;
    const blank = result.items.filter((i) => !i.chosen).length;

    // 5) prioridades: junta o que mais errou agora com o que é recorrente
    const prio = [];
    for (const g of [...recurrent, ...weak]) if (!prio.includes(g.key) && prio.length < 3) prio.push(g.key);

    return { result, weak, recurrent, easyMiss, lucky, slow, rushed, blank, avgTime, prio, nPrev: history.length - 1 };
  }

  const AREA_LABEL = { linguagens: "Linguagens", "ciencias-humanas": "Ciências Humanas", "ciencias-natureza": "Ciências da Natureza", matematica: "Matemática" };

  function triLines(r) {
    return Object.entries(r.result.tri || {}).filter(([, e]) => e).map(([a, e]) => ({
      area: AREA_LABEL[a], score: e.score, low: e.low, high: e.high, n: e.n,
      note: e.n < 15 ? "poucas questões: faixa larga" : e.n < 40 ? "estimativa razoável" : "estimativa confiável",
    }));
  }

  // Texto em Markdown (para baixar ou colar onde quiser)
  function toMarkdown(r) {
    const R = r.result, L = [];
    L.push(`# Relatório — ${R.label}`, `${new Date(R.finishedAt).toLocaleString("pt-BR")} · ${R.correct}/${R.total} acertos (${pct(R.correct, R.total)}%)`, "");
    const tri = triLines(r);
    if (tri.length) {
      L.push("## Nota estimada (TRI)");
      tri.forEach((t) => L.push(`- **${t.area}: ${t.score}** (faixa provável ${t.low}–${t.high}; ${t.n} questões — ${t.note})`));
      L.push("");
    }
    if (r.prio.length) { L.push("## Estude primeiro"); r.prio.forEach((p, i) => L.push(`${i + 1}. ${p}`)); L.push(""); }
    if (r.weak.length) {
      L.push("## Onde você errou neste simulado");
      r.weak.forEach((g) => L.push(`- ${g.key} — errou ${g.wrong} de ${g.total}`));
      L.push("");
    }
    if (r.recurrent.length) {
      L.push("## Erros recorrentes (todos os simulados)");
      r.recurrent.forEach((g) => L.push(`- ${g.key} — acerto acumulado ${pct(g.total - g.wrong, g.total)}% em ${g.total} questões`));
      L.push("");
    }
    const sig = [];
    if (r.easyMiss.length) sig.push(`Errou ${r.easyMiss.length} questão(ões) fácil(eis) para o seu nível (${[...new Set(r.easyMiss.map(label))].join("; ")}). Na TRI isso pesa: revise com calma, pode ser falta de atenção.`);
    if (r.lucky.length) sig.push(`${r.lucky.length} acerto(s) parecem chute (questões bem acima do seu nível). A TRI dá pouco valor a eles.`);
    if (r.rushed) sig.push(`${r.rushed} erro(s) em respostas dadas em menos de 40 s: leia o comando até o fim.`);
    if (r.blank) sig.push(`${r.blank} em branco: no ENEM não há desconto por erro, então vale sempre marcar.`);
    r.slow.forEach((g) => sig.push(`Tempo alto em ${g.key}: ${fmtT(g.time / g.total)} por questão (sua média: ${fmtT(r.avgTime)}).`));
    if (sig.length) { L.push("## Sinais de atenção"); sig.forEach((s) => L.push(`- ${s}`)); L.push(""); }
    if (!r.weak.length && !sig.length) L.push("Nenhum erro neste simulado. 🎉");
    return L.join("\n");
  }

  // HTML do relatório na tela de resultado (mesmo conteúdo do Markdown, convertido de forma simples)
  function toHtml(md) {
    const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    let html = "", list = null;
    const close = () => { if (list) { html += `</${list}>`; list = null; } };
    for (const raw of md.split("\n")) {
      const line = esc(raw).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      if (line.startsWith("# ")) { close(); html += `<h2>${line.slice(2)}</h2>`; }
      else if (line.startsWith("## ")) { close(); html += `<h3>${line.slice(3)}</h3>`; }
      else if (/^- /.test(line)) { if (list !== "ul") { close(); html += "<ul>"; list = "ul"; } html += `<li>${line.slice(2)}</li>`; }
      else if (/^\d+\. /.test(line)) { if (list !== "ol") { close(); html += "<ol>"; list = "ol"; } html += `<li>${line.replace(/^\d+\. /, "")}</li>`; }
      else if (line.trim()) { close(); html += `<p class="muted">${line}</p>`; }
    }
    close();
    return html;
  }

  return { build, toMarkdown, toHtml };
})();
