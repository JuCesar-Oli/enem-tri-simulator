"""Extrai só ITENS_PROVA_*.csv de dentro do ZIP de microdados do INEP, usando HTTP Range."""
import io, sys, os, zipfile, urllib.request

class HttpFile(io.RawIOBase):
    def __init__(self, url):
        self.url, self.pos = url, 0
        req = urllib.request.Request(url, method="HEAD")
        with urllib.request.urlopen(req, timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos
    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos
    def read(self, n=-1):
        if n < 0: n = self.size - self.pos
        if n == 0 or self.pos >= self.size: return b""
        end = min(self.pos + n, self.size) - 1
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={self.pos}-{end}"})
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
        self.pos += len(data)
        return data
    def readinto(self, b):
        d = self.read(len(b)); b[:len(d)] = d; return len(d)

def main(year, outdir):
    url = f"https://download.inep.gov.br/microdados/microdados_enem_{year}.zip"
    zf = zipfile.ZipFile(io.BufferedReader(HttpFile(url), buffer_size=1 << 20))
    names = [n for n in zf.namelist() if "ITENS" in n.upper() and n.lower().endswith(".csv")]
    if not names:
        print(year, "SEM ITENS. Arquivos:", [n for n in zf.namelist() if n.lower().endswith(".csv")][:20]); return
    for n in names:
        dest = os.path.join(outdir, f"ITENS_{year}.csv")
        with zf.open(n) as src, open(dest, "wb") as out:
            out.write(src.read())
        print(year, "ok", n, os.path.getsize(dest))

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
