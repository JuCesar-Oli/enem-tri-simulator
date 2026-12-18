"""Valida o cálculo da TRI (3PL + EAP) contra as notas oficiais de uma amostra de participantes."""
import csv, math, sys, statistics as st

S, year = sys.argv[1], sys.argv[2]
items = list(csv.DictReader(open(f"{S}/inep/ITENS_{year}.csv", encoding="latin-1"), delimiter=";"))
book = {}
for r in items:
    book.setdefault(r["CO_PROVA"], []).append(r)
START = {"LC": 1, "CH": 46, "CN": 91, "MT": 136}
Q = [-4 + i * 0.05 for i in range(161)]
PRIOR = [math.exp(-t * t / 2) for t in Q]

def eap(resp, D):
    post = PRIOR[:]
    for (a, b, c), ok in resp:
        for k, t in enumerate(Q):
            p = c + (1 - c) / (1 + math.exp(-D * a * (t - b)))
            post[k] *= p if ok else 1 - p
    s = sum(post)
    return sum(t * w for t, w in zip(Q, post)) / s

rows = list(csv.DictReader(open(f"{S}/inep/amostra_{year}.csv", encoding="utf-8"), delimiter=";"))
for area in ("MT", "CN", "CH", "LC"):
    pts = []
    for row in rows[:600]:
        prova, nota, ans = row[f"CO_PROVA_{area}"], row[f"NU_NOTA_{area}"], row[f"TX_RESPOSTAS_{area}"]
        if not prova or not nota or not ans or float(nota) == 0 or prova not in book: continue
        lang = row["TP_LINGUA"]
        its = sorted((r for r in book[prova] if area != "LC" or not r["TP_LINGUA"] or r["TP_LINGUA"] == lang),
                     key=lambda r: int(r["CO_POSICAO"]))
        if len(its) != len(ans): continue
        resp = [((float(r["NU_PARAM_A"]), float(r["NU_PARAM_B"]), float(r["NU_PARAM_C"])), ch == r["TX_GABARITO"])
                for r, ch in zip(its, ans) if r["IN_ITEM_ABAN"] == "0" and r["NU_PARAM_A"]]
        pts.append((resp, float(nota)))
    for D in (1.0,):
        th = [eap(r, D) for r, _ in pts]; nt = [n for _, n in pts]
        # ajuste linear nota = A + B*theta
        mt, mn = st.mean(th), st.mean(nt)
        B = sum((t - mt) * (n - mn) for t, n in zip(th, nt)) / sum((t - mt) ** 2 for t in th); A = mn - B * mt
        err = [abs(A + B * t - n) for t, n in zip(th, nt)]
        print(f"{area} D={D}: n={len(pts)} nota≈{A:.2f}+{B:.2f}·θ  erro médio={st.mean(err):.1f}  máx={max(err):.1f}")
