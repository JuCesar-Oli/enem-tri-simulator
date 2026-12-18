// store.js — onde os dados ficam guardados no navegador.
// - IndexedDB: cache das questões de cada ano (é grande, não cabe bem no localStorage).
// - localStorage: prova em andamento, histórico de resultados e questões já vistas.

const Store = (() => {
  const DB_NAME = "simulado-enem";
  // Subir a versão apaga o cache antigo: as questões são baixadas de novo já no formato novo.
  // v2: idiomas corrigidos, área/matéria/assunto e parâmetros TRI do INEP.
  // v3: assuntos específicos em Sociologia, Filosofia, Literatura e Artes.
  const DB_VERSION = 3;
  let dbPromise = null;

  function openDB() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (db.objectStoreNames.contains("years")) db.deleteObjectStore("years");
          db.createObjectStore("years");
        };
        req.onsuccess = () => {
          const db = req.result;
          // Se outra aba precisar atualizar o cache, esta solta a conexão (e reabre na próxima vez).
          db.onversionchange = () => { db.close(); dbPromise = null; };
          resolve(db);
        };
        req.onerror = () => reject(req.error);
        // Uma aba aberta com a versão antiga do app segura o cache e impede a atualização.
        req.onblocked = () => {
          if (document.getElementById("db-blocked")) return;
          const d = document.createElement("div");
          d.id = "db-blocked"; d.className = "toast";
          d.textContent = "O Simulado ENEM está aberto em outra aba com uma versão antiga. Feche as outras abas para continuar.";
          document.body.appendChild(d);
          req.addEventListener("success", () => d.remove());
        };
      });
    }
    return dbPromise;
  }

  async function idb(mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("years", mode);
      const req = fn(tx.objectStore("years"));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  const getYear = (year) => idb("readonly", (s) => s.get(year));
  const putYear = (year, questions) => idb("readwrite", (s) => s.put(questions, year));
  const cachedYears = () => idb("readonly", (s) => s.getAllKeys());
  const clearCache = () => idb("readwrite", (s) => s.clear());

  // ---- localStorage com JSON ----
  const PREFIX = "enem.";
  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  // Grava e devolve true/false. Falha se o espaço do navegador acabar (~5 MB): quem chama decide o que fazer.
  function save(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(PREFIX + key);
      else localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error("Falha ao salvar", key, e);
      return false;
    }
  }
  // Grava e lê de volta para conferir que ficou igual.
  function saveVerified(key, value) {
    return save(key, value) && localStorage.getItem(PREFIX + key) === JSON.stringify(value);
  }

  // Backup: tudo que é "seu" (histórico, vistas, prova ativa). O cache de questões é rebaixável.
  function exportBackup() {
    return { app: "simulado-enem", version: 1, exportedAt: new Date().toISOString(),
      history: load("history", []), seen: load("seen", {}), active: load("active", null), focus: load("focus", null) };
  }
  function importBackup(data) {
    if (!data || data.app !== "simulado-enem") throw new Error("Arquivo não é um backup deste simulado.");
    const okHist = Array.isArray(data.history) && data.history.every((r) => r && Array.isArray(r.items) && r.byArea);
    if (!okHist) throw new Error("Backup corrompido: o histórico não está no formato esperado.");
    save("history", data.history || []);
    save("seen", data.seen || {});
    save("active", data.active || null);
    save("focus", data.focus || null);
  }

  return { getYear, putYear, cachedYears, clearCache, load, save, saveVerified, exportBackup, importBackup };
})();
