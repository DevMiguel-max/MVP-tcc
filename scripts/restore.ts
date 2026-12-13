import Database from "better-sqlite3";
import { existsSync, linkSync, mkdirSync, openSync, closeSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { initDatabase } from "../src/lib/schema";
import { audit, withTransaction } from "../src/lib/repo";

async function restore() {
  const [source, target, extra] = process.argv.slice(2);
  if (!source || !target || extra) throw new Error("Uso: npm run restore -- arquivo-de-backup novo-arquivo.db");
  const output = resolve(target);
  if (["", "-wal", "-shm", "-journal"].some(s => existsSync(output + s)))
    throw new Error("O destino deve ser novo e não pode ter arquivos auxiliares do SQLite.");
  const input = new Database(source, { readonly: true, fileMustExist: true });
  const temp = output + "." + randomUUID() + ".tmp";
  mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
  closeSync(openSync(temp, "wx", 0o600));
  try {
    for (const table of ["points", "readings", "alerts", "calibrations"]) {
      if (!input.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
        throw new Error("A cópia não contém as tabelas do OREMETRIX.");
    }
    await input.backup(temp);
    const copy = new Database(temp);
    try {
      copy.pragma("journal_mode=DELETE");
      copy.pragma("foreign_keys=ON");
      initDatabase(copy);
      // Uma cópia antiga pode conter credenciais que já foram revogadas.
      withTransaction(copy, () => {
        copy.exec(`DELETE FROM sessions; DELETE FROM simulator; DELETE FROM attempts;
          DELETE FROM users; DELETE FROM device_keys; DELETE FROM settings WHERE key='auto_backup';`);
        audit(copy, "terminal", "Banco restaurado", "Credenciais invalidadas");
      });
      if (copy.pragma("integrity_check", { simple: true }) !== "ok" || copy.prepare("PRAGMA foreign_key_check").get())
        throw new Error("Falha na verificação de integridade.");
    } finally { copy.close(); }
    // Publica o arquivo já verificado de forma exclusiva, sem substituir o banco ativo.
    linkSync(temp, output);
    console.log("Banco recuperado em", output);
    console.log("Aponte OREMETRIX_DB_PATH para esse arquivo, recrie as contas e emita novas chaves.");
  } finally {
    input.close();
    unlinkSync(temp);
  }
}

restore().catch(error => { console.error(error.message); process.exitCode = 1; });
