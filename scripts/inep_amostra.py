"""Lê só as primeiras N linhas de MICRODADOS_ENEM_<ano>.csv dentro do ZIP remoto (HTTP Range),
guardando apenas as colunas de respostas, gabarito, caderno e nota (dados anônimos)."""
import io, sys, csv, zipfile
sys.path.insert(0, __import__("os").path.dirname(__file__))
from inep_itens import HttpFile

year, n, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
zf = zipfile.ZipFile(io.BufferedReader(HttpFile(f"https://download.inep.gov.br/microdados/microdados_enem_{year}.zip"), buffer_size=1 << 20))
name = next(x for x in zf.namelist() if x.upper().rsplit("/", 1)[-1].startswith("MICRODADOS_ENEM") and x.lower().endswith(".csv"))
keep = None
with zf.open(name) as raw, open(out, "w", newline="", encoding="utf-8") as fo:
    rd = csv.reader(io.TextIOWrapper(raw, encoding="latin-1"), delimiter=";")
    head = next(rd)
    keep = [i for i, h in enumerate(head) if h.startswith(("CO_PROVA_", "TX_RESPOSTAS_", "TX_GABARITO_", "NU_NOTA_")) or h == "TP_LINGUA"]
    w = csv.writer(fo, delimiter=";")
    w.writerow([head[i] for i in keep])
    got = 0
    for row in rd:
        r = [row[i] for i in keep]
        if any(r): w.writerow(r); got += 1
        if got >= n: break
print(name, got)
