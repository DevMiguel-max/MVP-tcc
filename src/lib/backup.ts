import Database from "better-sqlite3";
import { randomUUID, createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import path from "node:path";

export async function backup(db: Database.Database, automatic = false, now = Date.now()) {
  const source = path.resolve(db.name);
  const folder = process.env.OREMETRIX_BACKUP_DIR || path.join(path.dirname(source), "backups");
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const tag = createHash("sha256").update(source).digest("hex").slice(0, 12);
  const prefix = "oremetrix-" + tag + "-";
  const stamp = new Date(now).toISOString().slice(0, 10);
  const file = automatic ? prefix + stamp + ".db" : "manual-" + stamp + "-" + randomUUID() + ".db";
  const dest = path.join(folder, file);
  // O diretório existe só no servidor. Os backups ficam fora dos arquivos da aplicação.
  const entries = await fs.readdir(/* turbopackIgnore: true */ folder);
  if (automatic && entries.includes(file)) return dest;
  const tmp = path.join(folder, randomUUID() + ".tmp");
  await fs.writeFile(tmp, "", { mode: 0o600, flag: "wx" });
  try {
    await db.backup(tmp);
    const copy = new Database(tmp, { fileMustExist: true });
    try {
      copy.pragma("journal_mode = DELETE");
      for (const table of ["sessions", "simulator", "attempts"]) {
        if (copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
          copy.exec("DELETE FROM " + table);
      }
      if (copy.pragma("quick_check", { simple: true }) !== "ok" || copy.prepare("PRAGMA foreign_key_check").get())
        throw new Error("A verificação da cópia falhou.");
    } finally { copy.close(); }
    await fs.rename(tmp, dest);
  } catch (error) {
    await fs.unlink(tmp).catch(() => {});
    throw error;
  }
  if (automatic) {
    const previous = entries.filter(f => f.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}\.db$/.test(f.slice(prefix.length)));
    for (const old of previous.sort().reverse().slice(6)) await fs.unlink(path.join(folder, old));
  }
  return dest;
}

export function scheduleBackups(db: Database.Database) {
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      const file = await backup(db, true);
      db.prepare("INSERT OR REPLACE INTO settings VALUES ('auto_backup', ?)").run(file.slice(-13, -3));
    } catch (error) {
      console.error("[backup] Falha na cópia automática", error);
      try {
        db.prepare("INSERT OR REPLACE INTO settings VALUES ('auto_backup', 'falha na última tentativa')").run();
      } catch { console.error("[backup] Não foi possível registrar a falha no banco."); }
    } finally { running = false; }
  };
  void check();
  setInterval(check, 3600_000).unref();
}
