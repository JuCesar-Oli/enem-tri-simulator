# Simulado ENEM

[![Testes](https://github.com/JuCesar-Oli/enem-tri-simulator/actions/workflows/testes.yml/badge.svg)](https://github.com/JuCesar-Oli/enem-tri-simulator/actions/workflows/testes.yml)

**▶ Teste online: [jucesar-oli.github.io/enem-tri-simulator](https://jucesar-oli.github.io/enem-tri-simulator/)**

Simulados com questões reais do ENEM (2009–2023), usando a API aberta [enem.dev](https://enem.dev) ([repositório](https://github.com/yunger7/enem-api)) e os **microdados oficiais do INEP**.

> Projeto pessoal e **não oficial**: não tem ligação com o INEP. As questões vêm da API aberta enem.dev, e os parâmetros TRI vêm dos microdados públicos do INEP.

## Como usar
**Online:** acesse [jucesar-oli.github.io/enem-tri-simulator](https://jucesar-oli.github.io/enem-tri-simulator/).

**No seu computador:** abra o `index.html` no navegador (dois cliques). Não precisa instalar nada.

## O que faz
- **Prova original**: um dia inteiro de uma prova real, na ordem original e com o tempo oficial (5h30 ou 5h).
- **Simulado personalizado**: escolha áreas, anos e quantidade. As questões que você ainda não fez vêm primeiro.
- **Revisar erros**: refaz as questões que você errou ou deixou em branco na última tentativa.
- **Relatório ao finalizar** (pode baixar em .md ou imprimir/salvar em PDF):
  - **nota estimada pela TRI** em cada área, com faixa provável;
  - **onde você errou**, por matéria e assunto (ex.: "Química · Estequiometria e soluções — errou 3 de 4");
  - **erros recorrentes** somando todos os simulados;
  - **sinais de atenção**: erros em questões fáceis para o seu nível, acertos que parecem chute, respostas rápidas demais, questões em branco, matérias em que você demora mais.
- **Plano de foco**: ao finalizar cada simulado, os assuntos com acerto abaixo de 50% são recalculados, salvos e conferidos (o app lê de volta o que gravou). A tela de resultado confirma e mostra o que entrou e saiu do foco; a tela inicial mostra o foco atual.
- **Melhorias** (menu do topo): junta todos os simulados e lista as matérias e assuntos em que você mais erra, do pior para o melhor, com tendência (melhorando/piorando) e a evolução da nota TRI. Baixe como `melhorias.md` ou, no Chrome/Edge, escolha um arquivo uma vez e ele é regravado sozinho ao fim de cada simulado.
- Salva o progresso sozinho, guarda o histórico com gráfico de evolução e faz backup/importação em JSON.

## A nota TRI
Usa o mesmo método do INEP: modelo de 3 parâmetros + estimativa EAP, com os parâmetros oficiais de cada questão.
Foi **validada com participantes reais do ENEM 2023** (amostra de 4.000 inscritos, cerca de 11.600 notas nas 4 áreas): o **erro médio foi de 0,03 ponto** e **99% das notas ficaram a até 0,06 ponto da oficial**. Só 2 notas passaram de 0,1 ponto.
Com poucas questões por área a faixa fica larga. Para uma estimativa confiável, faça a área inteira (45 questões).

## Fontes de dados e o que construí por cima

O projeto se apoia em duas fontes abertas e junta as duas:

| Fonte | O que fornece |
|---|---|
| [**enem.dev**](https://enem.dev) ([repositório](https://github.com/yunger7/enem-api)), projeto open source de [yunger7](https://github.com/yunger7) | As questões (enunciado, imagens, alternativas e gabarito) por uma API pública |
| **Microdados do INEP** (oficiais) | Os parâmetros TRI de cada questão, a habilidade avaliada e notas reais para validação |

**O meu trabalho de integração:**
- **Corrigir falhas da API do meu lado:** removi questões repetidas, tratei o idioma das questões de língua estrangeira e marquei as 94 questões com imagem ou alternativa faltando.
- **Cruzar duas fontes que não têm um identificador em comum:** liguei cada questão da API ao item do INEP comparando a sequência de gabaritos de cada caderno (`merge.py`).
- **Ler só o necessário:** os microdados do INEP vêm em ZIPs de vários GB, e o `inep_itens.py` busca só a tabela de questões por HTTP Range.
- **Construir o que nenhuma das fontes tem:** cálculo da nota TRI validado com notas oficiais, classificação por matéria e assunto, relatórios de erro e plano de foco.

## Tecnologias e por que foram escolhidas
| Escolha | Por quê |
|---|---|
| **HTML + CSS + JavaScript puro**, sem framework nem build | Abre com dois cliques, sem instalar nada nem rodar servidor |
| **IndexedDB** para o cache das questões | Guarda milhares de questões no navegador sem refazer as chamadas à API |
| **localStorage** para o histórico e a prova em andamento | Simples e síncrono: o progresso é salvo a cada resposta |
| **Python** para gerar os dados | É bom para tratar CSV e ZIP grandes. O `inep_itens.py` lê só os pedaços necessários do ZIP do INEP (HTTP Range), sem baixar vários GB |
| **TRI 3PL + EAP**, implementada do zero | É o mesmo método do INEP. Foi validada contra notas oficiais reais |

## Como o código está organizado
| Arquivo | Papel |
|---|---|
| `js/store.js` | Guarda os dados: IndexedDB (cache das questões) e localStorage (histórico e prova em andamento). |
| `js/api.js` | Busca as questões na API, corrige falhas dela (repetidas, idioma) e junta os dados do INEP. |
| `js/tri.js` | Cálculo da nota TRI. |
| `js/report.js` | Monta o relatório do simulado. |
| `js/melhorias.js` | Documento de melhorias acumulado (todos os simulados). |
| `js/app.js` | Telas e regras: montar o simulado, a prova, o resultado e o histórico. |
| `data/meta.js` | Para cada questão: área correta, matéria, assunto, habilidade do INEP e parâmetros TRI. Gerado pelos scripts. |
| `scripts/` | Scripts Python que geram o `data/meta.js` (veja abaixo). |

## Como os dados foram gerados (`scripts/`)
1. `api_dump.py <pasta>/api`: baixa todas as questões da API.
2. `inep_itens.py <ano> <pasta>/inep`: extrai só a tabela de questões (`ITENS_PROVA`) de dentro do ZIP de microdados do INEP, **sem baixar o ZIP inteiro** (lê só os pedaços necessários via HTTP Range).
3. `merge.py <pasta> <pasta>/inep-itens.json`: liga cada questão da API ao item do INEP, comparando a sequência de gabaritos de cada caderno.
4. `classify.py <pasta> ../data/meta.js`: monta o arquivo final. Natureza, Humanas, Literatura e Artes usam `classificacao-manual.json` (classificação feita lendo cada questão); Matemática e Língua Portuguesa usam a habilidade oficial do INEP.
5. `inep_amostra.py` + `tri_valida.py`: conferem a TRI contra notas oficiais.
6. `node valida.js <pasta> ..`: roda o código real do app sobre todas as questões e confere áreas, provas originais, sorteios e questões defeituosas.

## Testes
```bash
npm test
```
São 5 testes automatizados (`node:test`) do cálculo da TRI, que rodam sozinhos no **GitHub Actions** a cada envio de código. Eles conferem os limites da probabilidade de acerto, que a nota cresce com os acertos, que a faixa provável estreita com mais questões e os casos inválidos. Além disso, `scripts/valida.js` roda o código real do app sobre todas as questões, e `scripts/tri_valida.py` compara a nota calculada com as notas oficiais do INEP.

## Limitações
- **Inglês**: a API só tem a versão em inglês das questões de idioma em poucos anos. Nos outros, Linguagens fica com 40 questões.
- **2017, Linguagens**: a ordem das questões na API não bateu com nenhum caderno do INEP, então essas questões ficaram sem TRI e sem habilidade oficial.
- 94 questões vieram da fonte com defeito (imagem ou alternativa faltando). No personalizado são puladas; na prova original aparecem com um aviso.
- A classificação de assunto foi feita a partir de um trecho de cada questão. Pode haver alguns enganos, principalmente nas interdisciplinares.
- Se o armazenamento do navegador encher, o resultado não é perdido: a prova continua "em andamento" e aparece um aviso.
- Os dados ficam só no navegador onde você usa: faça backup em **Histórico → Exportar backup**.

## Licença
[MIT](LICENSE). As questões pertencem ao INEP e são obtidas pela API aberta [enem.dev](https://enem.dev).

---

## 🇺🇸 In English
**ENEM practice exams** (Brazil's national high-school exam), using real questions from 2009 to 2023. It integrates two open sources: the [enem.dev](https://enem.dev) API, with fixes for its data issues on my side, and the official INEP microdata. The two are matched without a shared ID by comparing answer-key sequences. It runs in the browser with plain HTML, CSS and JavaScript, with no build step and no install. It estimates the score with **Item Response Theory** (3PL + EAP, the same method as the official exam), validated against official ENEM 2023 scores (mean error 0.03 points, 99% within 0.06). The app generates per-subject error reports, a focus plan and progress tracking. Python scripts build the dataset from the public INEP microdata, reading only the needed parts of multi-GB ZIP files through HTTP Range requests. Tested with `node:test` on GitHub Actions. Live demo: https://jucesar-oli.github.io/enem-tri-simulator/. MIT licensed.
