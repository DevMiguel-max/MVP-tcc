import { getDb, resolveDbPath } from "../src/lib/db";

getDb();
console.log("[seed] Banco criado ou atualizado em", resolveDbPath());
