import Database from "better-sqlite3";
import { resolveDbPath } from "../src/lib/db";
import { backup } from "../src/lib/backup";

// Não inicializa nem migra o banco de origem.
const db = new Database(resolveDbPath(), { readonly: true, fileMustExist: true });
backup(db).then(path => console.log("Cópia verificada em", path))
  .catch(err => { console.error(err.message); process.exitCode = 1; })
  .finally(() => db.close());
