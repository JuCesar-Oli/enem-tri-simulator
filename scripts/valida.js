// Validação: roda o código real (api.js + funções do app.js) sobre os dados crus da API.
const fs = require("fs"), [,, S, P] = process.argv;
global.window = {}; eval(fs.readFileSync(P + "/data/meta.js", "utf8").replace("window.ENEM_META", "global.window.ENEM_META"));
global.Store = { load: (k, d) => d };
const apiSrc = fs.readFileSync(P + "/js/api.js", "utf8").replace(/^const Api =/m, "global.Api =");
// expõe fixYear/normalize para o teste
eval(apiSrc.replace(/return \{([^}]*)\};\s*\}\)\(\);\s*$/, "return {$1, fixYear, normalize};})();"));
const app = fs.readFileSync(P + "/js/app.js", "utf8");
const grab = (re) => { const m = app.match(re); if (!m) throw new Error("não achei " + re); return m[0]; };
eval([grab(/const AREAS = [\s\S]*?\n\};/), grab(/const AREA_ORDER[^\n]*/), grab(/const DAYS = [\s\S]*?\n\};/),
  grab(/const IMG_REF[^\n]*/), grab(/const hasImage[^\n]*/), grab(/const missingImage[^\n]*/), grab(/const badAlternatives[^\n]*/), grab(/const isBroken[^\n]*/),
  grab(/function poolFor[\s\S]*?\n\}/), grab(/function sortQuestions[\s\S]*?\n\}/)].join("\n").replace(/^const /gm, "var "));
const qMap = new Map(); let erros = 0; const err = (m) => { erros++; console.log("ERRO:", m); };
for (let y = 2009; y <= 2023; y++) {
  const orig = JSON.parse(fs.readFileSync(`${S}/api/${y}.json`, "utf8"));
  // simula a API crua: Inglês sem idioma marcado e repetidas nas posições 50/100/150
  const raw = orig.map((q) => ({ ...q, language: q.language === "ingles" ? null : q.language }));
  const list = Api.fixYear(y, [...raw, ...raw.filter((q) => [50, 100, 150].includes(q.index)).map((q) => ({ ...q }))]).map(Api.normalize);
  if (list.length !== orig.length) err(`${y}: ${list.length} após correção, esperado ${orig.length}`);
  list.forEach((q) => qMap.set(q.id, q));
}
// 1) dados de cada questão
const all = [...qMap.values()];
for (const q of all) {
  if (!AREA_ORDER.includes(q.area)) err(`${q.id} área inválida ${q.area}`);
  if (!q.subject || !q.topic) err(`${q.id} sem matéria/assunto`);
  if (badAlternatives(q) && !isBroken(q)) err(`${q.id} alternativas ruins sem ser marcada`);
  if (!q.alternatives.some((a) => a.letter === q.correct)) err(`${q.id} gabarito ${q.correct} fora das alternativas`);
}
console.log("questões:", all.length, "| defeituosas (puladas no personalizado):", all.filter(isBroken).length, "| com TRI:", all.filter((q) => q.tri).length, "| imagem faltando:", all.filter(missingImage).length);
// 2) provas originais: áreas em bloco, sem repetidas, contagem por área
for (let y = 2009; y <= 2023; y++) for (const day of [1, 2]) for (const lang of ["ingles", "espanhol"]) {
  const qs = poolFor({ years: [y], areas: DAYS[day].areas, language: lang, skipBroken: false }).sort((a, b) => a.index - b.index);
  const seq = qs.map((q) => q.area).filter((a, i, s) => a !== s[i - 1]);
  if (seq.length !== new Set(seq).size) err(`${y} dia ${day} ${lang}: áreas intercaladas ${seq}`);
  if (new Set(qs.map((q) => q.index)).size !== qs.length) err(`${y} dia ${day} ${lang}: posição repetida`);
  if (qs.some((q) => q.language && q.language !== lang)) err(`${y} dia ${day} ${lang}: questão de outro idioma`);
  const c = {}; qs.forEach((q) => (c[q.area] = (c[q.area] || 0) + 1));
  const fonte = {}; all.filter((q) => q.year === y && DAYS[day].areas.includes(q.area) && (!q.language || q.language === lang)).forEach((q) => (fonte[q.area] = (fonte[q.area] || 0) + 1));
  if (JSON.stringify(c) !== JSON.stringify(fonte) || Object.values(c).some((n) => n > 45)) err(`${y} dia ${day} ${lang}: contagem ${JSON.stringify(c)}`);
}
// 3) simulado personalizado: 300 sorteios, áreas sempre em bloco e quantidade certa
for (let t = 0; t < 300; t++) {
  const years = [2009 + (t % 15), 2009 + ((t * 7) % 15)], per = 1 + (t % 45), lang = t % 2 ? "ingles" : "espanhol";
  let qs = [];
  for (const area of AREA_ORDER) qs.push(...poolFor({ years, areas: [area], language: lang, skipBroken: true }).sort(() => Math.random() - 0.5).slice(0, per));
  qs = sortQuestions(qs);
  const seq = qs.map((q) => q.area).filter((a, i, s) => a !== s[i - 1]);
  if (seq.join() !== AREA_ORDER.filter((a) => seq.includes(a)).join()) err(`sorteio ${t}: ordem ${seq}`);
  for (const a of AREA_ORDER) if (qs.filter((q) => q.area === a).length !== per && poolFor({ years, areas: [a], language: lang, skipBroken: true }).length >= per) err(`sorteio ${t}: ${a} com quantidade errada`);
  if (new Set(qs.map((q) => q.id)).size !== qs.length) err(`sorteio ${t}: repetida`);
}
console.log(erros ? `${erros} ERROS` : "TUDO OK");
