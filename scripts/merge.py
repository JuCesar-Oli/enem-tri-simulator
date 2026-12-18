"""Liga cada questão da API ao item oficial do INEP (área, habilidade, parâmetros TRI).
Para cada ano e área, escolhe o caderno (CO_PROVA) cujos gabaritos por posição mais batem com os da API."""
import csv, json, sys, collections

S, OUT = sys.argv[1], sys.argv[2]
AREA = {"LC": "linguagens", "CH": "ciencias-humanas", "CN": "ciencias-natureza", "MT": "matematica"}
LANG = {"0": "ingles", "1": "espanhol"}
result, report = {}, []

def fnum(s):
    try: return float(s.replace(",", "."))
    except: return None

for year in range(2009, 2024):
    api = json.load(open(f"{S}/api/{year}.json", encoding="utf-8"))
    apikey = {(q["index"], q.get("language")): q for q in api}
    rows = list(csv.DictReader(open(f"{S}/inep/ITENS_{year}.csv", encoding="latin-1"), delimiter=";"))
    books = collections.defaultdict(list)
    for r in rows:
        if r.get("IN_ITEM_ADAPTADO", "0") == "1": continue
        books[(r["CO_PROVA"], r["SG_AREA"])].append(r)

    best = {}  # área -> (acertos, total, caderno, linhas)
    for (prova, area), rs0 in books.items():
      for shift in range(-135, 181, 45):
        rs = [dict(r, POS=int(r["CO_POSICAO"]) + shift) for r in rs0]
        hit = tot = 0
        for r in rs:
            lang = LANG.get(r.get("TP_LINGUA", "").strip()) if area == "LC" else None
            q = apikey.get((r["POS"], lang)) or apikey.get((r["POS"], None))
            if not q or not q.get("correctAlternative"): continue
            tot += 1
            hit += r["TX_GABARITO"].strip() == q["correctAlternative"]
        if tot and (area not in best or hit > best[area][0]):
            best[area] = (hit, tot, prova, rs)

    for area, (hit, tot, prova, rs) in best.items():
        report.append(f"{year} {area}: caderno {prova} ({rs[0].get('TX_COR','')}) {hit}/{tot}")
        if hit / tot < 0.85:
            report.append(f"  -> DESCARTADO (coincidência baixa, poderia ligar questão errada)")
            continue
        for r in rs:
            lang = LANG.get(r.get("TP_LINGUA", "").strip()) if area == "LC" else None
            pos = r["POS"]
            q = apikey.get((pos, lang)) or apikey.get((pos, None))
            if not q: continue
            gab_ok = r["TX_GABARITO"].strip() == q.get("correctAlternative")
            qid = f"{year}-{pos}-{q.get('language') or 'x'}"
            a, b, c = fnum(r["NU_PARAM_A"]), fnum(r["NU_PARAM_B"]), fnum(r["NU_PARAM_C"])
            result[qid] = {
                "area": AREA[area],
                "hab": int(r["CO_HABILIDADE"]) if r["CO_HABILIDADE"].strip().isdigit() else None,
                # parâmetros só quando o gabarito bate (garante que é a mesma questão) e o item não foi anulado
                "tri": [a, b, c] if gab_ok and r["IN_ITEM_ABAN"] == "0" and None not in (a, b, c) else None,
                "aban": r["IN_ITEM_ABAN"] == "1",
                "match": gab_ok,
            }

json.dump(result, open(OUT, "w", encoding="utf-8"), separators=(",", ":"))
print("\n".join(report))
tot = len(result); ok = sum(v["match"] for v in result.values()); tri = sum(bool(v["tri"]) for v in result.values())
print(f"TOTAL ligadas: {tot} | gabarito bate: {ok} | com TRI: {tri}")
