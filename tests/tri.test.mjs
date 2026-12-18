// Testes do cálculo da nota TRI (js/tri.js).
// O tri.js é um script de navegador (cria a variável global Tri), então ele é
// carregado aqui num "contexto isolado" do Node (vm), sem precisar mudar o arquivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const codigo = readFileSync(new URL('../js/tri.js', import.meta.url), 'utf8');
const contexto = {};
vm.runInNewContext(`${codigo}\nthis.Tri = Tri;`, contexto);
const { Tri } = contexto;

const media = [1.5, 0, 0.2]; // questão de dificuldade média

test('probabilidade de acerto: c quando θ é muito baixo e quase 1 quando é muito alto', () => {
  assert.ok(Math.abs(Tri.prob(media, -10) - 0.2) < 0.001);
  assert.ok(Tri.prob(media, 10) > 0.999);
});

test('no θ igual à dificuldade, a chance é c + (1 - c) / 2', () => {
  assert.ok(Math.abs(Tri.prob(media, 0) - 0.6) < 1e-9);
});

test('acertar tudo dá nota maior que errar tudo', () => {
  const itens = (ok) => Array.from({ length: 10 }, () => ({ params: media, correct: ok }));
  const alta = Tri.estimate('matematica', itens(true));
  const baixa = Tri.estimate('matematica', itens(false));
  assert.ok(alta.score > baixa.score);
});

test('a faixa provável contém a nota e diminui com mais questões', () => {
  const r5 = Tri.estimate('matematica', Array.from({ length: 5 }, (_, i) => ({ params: media, correct: i % 2 === 0 })));
  const r45 = Tri.estimate('matematica', Array.from({ length: 45 }, (_, i) => ({ params: media, correct: i % 2 === 0 })));
  assert.ok(r5.low <= r5.score && r5.score <= r5.high);
  assert.ok(r45.high - r45.low < r5.high - r5.low);
});

test('área desconhecida ou sem parâmetros devolve null', () => {
  assert.equal(Tri.estimate('astronomia', [{ params: media, correct: true }]), null);
  assert.equal(Tri.estimate('matematica', [{ params: null, correct: true }]), null);
});
