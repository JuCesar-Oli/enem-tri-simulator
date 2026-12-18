"""Baixa todas as questões da enem-api para api/<ano>.json (respeita o limite de pedidos)."""
import json, os, sys, time, urllib.request, urllib.error

out = sys.argv[1]
os.makedirs(out, exist_ok=True)

def get(url):
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "simulado-enem"}), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503): time.sleep(12); continue
            raise
    raise RuntimeError(url)

for year in range(2009, 2024):
    path = os.path.join(out, f"{year}.json")
    if os.path.exists(path): continue
    qs, off = [], 0
    while True:
        d = get(f"https://api.enem.dev/v1/exams/{year}/questions?limit=50&offset={off}")
        qs += d["questions"]; off += 50
        time.sleep(1.2)
        if not d["metadata"]["hasMore"]: break
    # mesmas correções do js/api.js: remove repetidas e marca o Inglês nas posições de idioma
    langpos = range(1, 6) if year >= 2017 else range(91, 96)
    fixed, seen = [], set()
    for q in qs:
        if year >= 2010 and q["index"] in langpos and not q.get("language"): q["language"] = "ingles"
        k = (q["index"], q.get("language"))
        if k not in seen: seen.add(k); fixed.append(q)
    qs = fixed
    json.dump(qs, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    print(year, len(qs), flush=True)
