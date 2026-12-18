// api.js — conversa com a enem-api (https://enem.dev).
// A API devolve no máximo 50 questões por pedido e limita a ~10 pedidos por janela,
// então baixamos cada ano uma vez só, devagar, e guardamos no cache (Store).

const Api = (() => {
  const BASE = "https://api.enem.dev/v1";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function getJSON(url, tries = 5) {
    for (let i = 0; i < tries; i++) {
      let res;
      try { res = await fetch(url); }
      catch { // sem internet ou conexão caiu: espera e tenta de novo
        if (i === tries - 1) throw new Error("Sem conexão com a fonte das questões. Confira sua internet e tente de novo.");
        await sleep(2000 * (i + 1)); continue;
      }
      if (res.ok) return res.json();
      if (res.status === 429) { await sleep(11000); continue; } // limite atingido: espera e tenta de novo
      if (res.status >= 500) { await sleep(2000 * (i + 1)); continue; }
      throw new Error(`Erro ${res.status} ao acessar ${url}`);
    }
    throw new Error("A API não respondeu depois de várias tentativas. Tente mais tarde.");
  }

  // Lista de provas (anos). Guarda por 7 dias.
  async function listExams() {
    const cached = Store.load("exams", null);
    if (cached && Date.now() - cached.at < 7 * 864e5) return cached.data;
    const data = await getJSON(`${BASE}/exams`);
    Store.save("exams", { at: Date.now(), data });
    return data;
  }

  // Correções de dados da API (descobertas cruzando com os microdados do INEP):
  // - as questões 50, 100 e 150 vêm repetidas (efeito da paginação);
  // - nas 5 posições de língua estrangeira (1–5 desde 2017; 91–95 antes), o Inglês vem sem idioma marcado.
  function fixYear(year, list) {
    const langPos = year >= 2017 ? [1, 5] : [91, 95];
    const seen = new Set();
    return list.filter((q) => {
      if (year >= 2010 && !q.language && q.index >= langPos[0] && q.index <= langPos[1]) q.language = "ingles";
      const key = `${q.index}-${q.language}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // Deixa cada questão num formato enxuto, com id único e os dados do INEP (data/meta.js).
  function normalize(q) {
    const id = `${q.year}-${q.index}-${q.language || "x"}`;
    const m = (window.ENEM_META || {})[id]; // [area, matéria, assunto, habilidade, a, b, c]
    return {
      id,
      year: q.year,
      index: q.index,
      area: (m && m[0]) || q.discipline, // a área do INEP corrige erros de área da API
      subject: m ? m[1] : null,
      topic: m ? m[2] : null,
      hab: m ? m[3] : null,
      tri: m && m[4] != null ? [m[4], m[5], m[6]] : null,
      language: q.language || null,
      context: q.context || "",
      files: q.files || [],
      intro: q.alternativesIntroduction || "",
      correct: q.correctAlternative,
      alternatives: (q.alternatives || []).map((a) => ({ letter: a.letter, text: a.text || "", file: a.file || null })),
    };
  }

  // Questões de um ano: do cache, ou baixa tudo (com aviso de progresso).
  async function getYearQuestions(year, onProgress) {
    const cached = await Store.getYear(year);
    if (cached) return cached;
    const all = [];
    let offset = 0, hasMore = true;
    while (hasMore) {
      const data = await getJSON(`${BASE}/exams/${year}/questions?limit=50&offset=${offset}`);
      all.push(...data.questions);
      hasMore = data.metadata.hasMore;
      offset += 50;
      onProgress && onProgress(year, all.length, data.metadata.total);
      if (hasMore) await sleep(400);
    }
    const list = fixYear(year, all).map(normalize);
    await Store.putYear(year, list);
    return list;
  }

  return { listExams, getYearQuestions };
})();
