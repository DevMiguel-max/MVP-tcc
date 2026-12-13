import { scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { audit, withTransaction } from "./repo";
import { token, digest } from "./security";
import type { Db } from "./types";

export const roles = ["visualizador", "operador", "admin"] as const;
export type Role = typeof roles[number];
export type User = { username: string; role: Role };
const username = z.string().trim().toLowerCase().refine(name => name !== "terminal" && name !== "sistema").regex(/^[a-z0-9][a-z0-9_.-]{2,47}$/);
export const loginSchema = z.object({ username, password: z.string().min(1).max(256) }).strict();
export const sessionSeconds = 8 * 3600;

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => err ? reject(err) : resolve(key));
  });
}

// Só acessível pelo terminal do servidor. Alterações encerram as sessões da conta.
export async function provision(db: Db, name: string, role: string, password?: string) {
  const user = username.parse(name);
  const remove = role === "remover";
  if (!remove) z.enum(roles).parse(role);
  const salt = token();
  const hash = remove ? null : (await derive(z.string().min(14).max(256).refine(p => p.trim().length >= 14)
    .parse(password), salt)).toString("hex");
  withTransaction(db, () => {
    if (role !== "admin" && !db.prepare("SELECT 1 FROM users WHERE role='admin' AND username<>?").get(user))
      throw new Error("Mantenha pelo menos uma conta admin.");
    if (remove) {
      if (!db.prepare("DELETE FROM users WHERE username = ?").run(user).changes)
        throw new Error("Conta inexistente.");
    } else {
      db.prepare(`INSERT INTO users (username, role, salt, password_hash) VALUES (?, ?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET role=excluded.role, salt=excluded.salt, password_hash=excluded.password_hash`)
        .run(user, role, salt, hash);
    }
    db.prepare("DELETE FROM sessions WHERE username = ?").run(user);
    db.prepare("DELETE FROM attempts WHERE subject = ?").run(user);
    audit(db, "terminal", remove ? "Conta removida" : "Conta configurada · " + role, user);
  });
}

// Reserva antes de calcular o hash. Limita também nomes inventados e requisições simultâneas.
function reserve(db: Db, name: string, now: number) {
  return withTransaction(db, () => {
    db.prepare("DELETE FROM attempts WHERE expires <= ?").run(now);
    const count = (subject: string) => (db.prepare("SELECT count FROM attempts WHERE subject=?")
      .get(subject) as { count: number } | undefined)?.count ?? 0;
    const bump = db.prepare(`INSERT INTO attempts VALUES (?, 1, ?)
      ON CONFLICT(subject) DO UPDATE SET count=count+1`);
    if (count("*") >= 60 || count(name) >= 5) return false;
    bump.run("*", now + 60_000);
    bump.run(name, now + 5 * 60_000);
    return true;
  });
}

let hashing = 0;
export async function authenticate(db: Db, name: string, password: string, now = Date.now()) {
  if (hashing >= 3 || !reserve(db, name, now)) return "limited";
  const record = db.prepare("SELECT salt, password_hash, role FROM users WHERE username=?")
    .get(name) as { salt: string; password_hash: string; role: Role } | undefined;
  hashing++;
  let actual;
  try {
    actual = await derive(password, record?.salt ?? token());
  } finally { hashing--; }
  if (!record || !timingSafeEqual(actual, Buffer.from(record.password_hash, "hex"))) return null;
  return withTransaction(db, () => {
    if (!db.prepare("SELECT 1 FROM users WHERE username=? AND salt=?").get(name, record.salt)) return null;
    db.prepare("DELETE FROM attempts WHERE subject=?").run(name);
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
    const secret = token();
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(secret), name, now + sessionSeconds * 1000);
    audit(db, name, "Entrada", "Painel");
    return { secret, user: { username: name, role: record.role } };
  });
}
