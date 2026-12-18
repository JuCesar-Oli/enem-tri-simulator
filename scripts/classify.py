"""Classifica cada questão em matéria e assunto.
- Matemática e Linguagens: pela habilidade oficial do INEP (H1..H30), refinada por palavras-chave.
- Natureza e Humanas: classificação manual, lida questão a questão (classificacao-manual.json).
Gera: meta.js  ->  window.ENEM_META = { id: [area, materia, assunto, hab, a, b, c] }"""
import json, re, sys, unicodedata

S, OUT = sys.argv[1], sys.argv[2]

def norm(t):
    t = unicodedata.normalize("NFD", (t or "").lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn")

# matéria -> assunto -> termos (sem acento, minúsculos; prefixos valem: "fotossint" pega fotossíntese)
# Natureza e Humanas: classificação feita lendo cada questão (scripts/classificacao-manual.json)
CODES = {
 "B1": ("Biologia", "Citologia e metabolismo celular"), "B2": ("Biologia", "Genética e biotecnologia"),
 "B3": ("Biologia", "Ecologia e meio ambiente"), "B4": ("Biologia", "Evolução e origem da vida"),
 "B5": ("Biologia", "Fisiologia humana e saúde"), "B6": ("Biologia", "Botânica, zoologia e microbiologia"),
 "Q1": ("Química", "Estequiometria e soluções"), "Q2": ("Química", "Química orgânica"),
 "Q3": ("Química", "Reações, ácido-base e equilíbrio"), "Q4": ("Química", "Eletroquímica"),
 "Q5": ("Química", "Termoquímica"), "Q6": ("Química", "Atomística, ligações e radioatividade"),
 "Q7": ("Química", "Química ambiental"), "Q8": ("Química", "Separação de misturas e propriedades da matéria"),
 "F1": ("Física", "Mecânica"), "F2": ("Física", "Eletricidade e magnetismo"), "F3": ("Física", "Ondas e acústica"),
 "F4": ("Física", "Óptica"), "F5": ("Física", "Termologia"), "F6": ("Física", "Hidrostática"), "F7": ("Física", "Energia e usinas"),
 "H1": ("História", "Brasil Colônia e Império"), "H2": ("História", "Brasil República"),
 "H3": ("História", "Antiguidade e Idade Média"), "H4": ("História", "Idade Moderna e revoluções"), "H5": ("História", "Mundo contemporâneo"),
 "G1": ("Geografia", "Geografia física e ambiental"), "G2": ("Geografia", "Urbanização e população"), "G3": ("Geografia", "Espaço agrário"),
 "G4": ("Geografia", "Economia, indústria e energia"), "G5": ("Geografia", "Geopolítica e cartografia"),
 "P1": ("Filosofia", "Filosofia antiga (pré-socráticos, Sócrates, Platão, Aristóteles, helenismo)"), "P2": ("Filosofia", "Filosofia medieval"),
 "P3": ("Filosofia", "Teoria do conhecimento e ciência"), "P4": ("Filosofia", "Ética e moral"), "P5": ("Filosofia", "Filosofia política"),
 "P6": ("Filosofia", "Filosofia contemporânea (existencialismo, Nietzsche, Foucault, Frankfurt)"),
 "S1": ("Sociologia", "Trabalho e capitalismo"), "S2": ("Sociologia", "Cultura, identidade e patrimônio"),
 "S3": ("Sociologia", "Cidadania, Estado e democracia"), "S4": ("Sociologia", "Movimentos sociais, gênero e desigualdades"),
 "S5": ("Sociologia", "Mídia, tecnologia e consumo"), "S6": ("Sociologia", "Teorias sociológicas (Durkheim, Weber, Marx, Elias)"),
 # Linguagens com classificação manual (Literatura e Artes)
 "L1": ("Literatura", "Quinhentismo, Barroco e Arcadismo"), "L2": ("Literatura", "Romantismo"),
 "L3": ("Literatura", "Realismo, Naturalismo, Parnasianismo e Simbolismo"), "L4": ("Literatura", "Pré-Modernismo e Modernismo"),
 "L5": ("Literatura", "Literatura contemporânea"),
 "A1": ("Artes", "Movimentos artísticos e vanguardas"), "A2": ("Artes", "Arte contemporânea (performance, instalação, grafite)"),
 "A3": ("Artes", "Música"), "A4": ("Artes", "Teatro e dança"), "A5": ("Artes", "Arte brasileira, cultura popular e patrimônio"),
 "EF": ("Educação Física", "Educação física e corpo"),
 "LP": ("Língua Portuguesa", "Gêneros e interpretação de texto"),  # questões de Linguagens que a API marcou como Humanas
}
MANUAL = json.load(open(__import__("os").path.join(__import__("os").path.dirname(__file__), "classificacao-manual.json"), encoding="utf-8"))

# Habilidades INEP -> assunto (Matriz de Referência do ENEM)
MT_HAB = {**{h: "Números e operações" for h in (1, 2, 3, 4, 5)}, **{h: "Geometria" for h in (6, 7, 8, 9)},
          **{h: "Grandezas e medidas" for h in (10, 11, 12, 13, 14)}, **{h: "Proporcionalidade" for h in (15, 16, 17, 18)},
          **{h: "Álgebra e funções" for h in (19, 20, 21, 22, 23)}, **{h: "Leitura de gráficos e tabelas" for h in (24, 25, 26)},
          **{h: "Estatística e probabilidade" for h in (27, 28, 29, 30)}}
MT_KW = {"Porcentagem e juros": "porcentagem percentual juros desconto acrescimo lucro taxa de", "Probabilidade e contagem": "probabilidade chance sorteio combinacao arranjo permutacao maneiras distintas",
         "Estatística": "media mediana moda desvio padrao", "Geometria espacial": "volume cilindro cubo esfera prisma piramide cone paralelepipedo", "Trigonometria": "seno cosseno tangente trigonometr",
         "Escalas": "escala 1:", "Funções": "funcao grafico da funcao parabola exponencial logaritmo"}
LC_HAB = {**{h: "Comunicação e tecnologias" for h in (1, 2, 3, 4)}, **{h: "Língua estrangeira" for h in (5, 6, 7, 8)},
          **{h: "Educação física e corpo" for h in (9, 10, 11)}, **{h: "Artes" for h in (12, 13, 14)},
          **{h: "Literatura" for h in (15, 16, 17)}, **{h: "Gêneros e interpretação de texto" for h in (18, 19, 20, 21, 22, 23, 24)},
          **{h: "Gramática e variação linguística" for h in (25, 26, 27)}, **{h: "Comunicação e tecnologias" for h in (28, 29, 30)}}
LC_KW = {"Literatura": "poema poeta romance modernismo romantismo barroco parnasian simbolismo realismo naturalismo machado de assis drummond verso estrofe soneto", "Artes": "pintura obra de arte escultura artista musica danca teatro exposicao", "Gramática e variação linguística": "variacao linguistica norma-padrao regionalismo gramatical conjuncao pronome verbo concordancia", "Educação física e corpo": "esporte atividade fisica exercicio jogo corporal futebol ginastica"}


def best_kw(text, d):
    best, bs = None, 0
    for top, terms in d.items():
        s = sum(len(re.findall(r"\b" + re.escape(norm(w)), text)) for w in terms.split() if len(w) >= 4)
        if s > bs: best, bs = top, s
    return best, bs

meta = json.load(open(f"{S}/inep-itens.json", encoding="utf-8"))

# No ENEM a área é definida pela posição: cada bloco de 45 questões é uma área.
# (Confere 100% com o INEP; serve para as questões que não deu para ligar ao INEP, como Linguagens 2017.)
def area_by_position(year, idx):
    order = (["ciencias-natureza", "ciencias-humanas", "linguagens", "matematica"] if year == 2009 else
             ["ciencias-humanas", "ciencias-natureza", "linguagens", "matematica"] if year <= 2016 else
             ["linguagens", "ciencias-humanas", "ciencias-natureza", "matematica"])
    return order[min((idx - 1) // 45, 3)]
out, stats = {}, {}
for y in range(2009, 2024):
    for q in json.load(open(f"{S}/api/{y}.json", encoding="utf-8")):
        qid = f"{y}-{q['index']}-{q.get('language') or 'x'}"
        m = meta.get(qid, {})
        area = m.get("area") or area_by_position(y, q["index"])
        hab = m.get("hab")
        text = norm(" ".join([q.get("context") or "", q.get("alternativesIntroduction") or ""] + [a.get("text") or "" for a in q.get("alternatives", [])]))
        if area == "matematica":
            mat = "Matemática"
            kw, s = best_kw(text, MT_KW)
            top = kw if s >= 2 else MT_HAB.get(hab) or kw or "Outros"
        elif area == "linguagens":
            if q.get("language"):
                mat, top = ("Inglês" if q["language"] == "ingles" else "Espanhol"), "Interpretação em língua estrangeira"
            elif MANUAL.get(qid) in CODES:  # Literatura/Artes classificadas lendo a questão
                mat, top = CODES[MANUAL[qid]]
            else:
                mat = "Língua Portuguesa"
                kw, s = best_kw(text, LC_KW)
                top = kw if s >= 3 else LC_HAB.get(hab) or kw or "Gêneros e interpretação de texto"
                if top in ("Artes", "Educação física e corpo"): mat = top if top == "Artes" else "Educação Física"
                if top == "Literatura": mat = "Literatura"
        else:
            code = MANUAL.get(qid)
            mat, top = CODES[code] if code else (("Ciências da Natureza" if area == "ciencias-natureza" else "Ciências Humanas"), "Não identificado")
            if code and (code[0] in "LA" or code == "EF"): area = "linguagens"  # questão de Linguagens
        tri = m.get("tri") or [None, None, None]
        out[qid] = [area, mat, top, hab] + tri
        stats[(area, mat)] = stats.get((area, mat), 0) + 1

open(OUT, "w", encoding="utf-8").write("// Gerado por scripts/classify.py — não editar à mão.\n// [area, materia, assunto, habilidade INEP, TRI a, TRI b, TRI c]\nwindow.ENEM_META=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
for k, v in sorted(stats.items()): print(k, v)
