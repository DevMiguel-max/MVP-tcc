import { getDb } from "./db";
import { fail, guard, isLocalRequest } from "./http";
import { roles, type Role, type User, sessionSeconds } from "./accounts";
import { digest } from "./security";
import type { Db } from "./types";

function cookieName() {
  return process.env.OREMETRIX_ORIGIN ? "__Host-oremetrix" : "oremetrix-local";
}

export function sessionCookie(value: string) {
  return cookieName() + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    (value ? sessionSeconds : 0) + (process.env.OREMETRIX_ORIGIN ? "; Secure" : "");
}

export function sessionHash(req: Request) {
  const prefix = cookieName() + "=";
  const entry = req.headers.get("cookie")?.split(";").map(s => s.trim()).find(s => s.startsWith(prefix));
  return digest(entry?.slice(prefix.length) ?? "");
}

export function checkOrigin(req: Request) {
  const configured = process.env.OREMETRIX_ORIGIN;
  const host = req.headers.get("host") ?? new URL(req.url).host;
  const expected = configured || ("http://" + host);
  const origin = req.headers.get("origin");
  if ((configured ? configured !== "https://" + host : !isLocalRequest(req)) ||
      (req.method !== "GET" && origin !== expected) || (origin && origin !== expected) ||
      req.headers.get("sec-fetch-site") === "cross-site")
    return fail(403, "origem_invalida", "Origem não autorizada.");
  return null;
}

export function currentUser(req: Request, db: Db, now = Date.now()) {
  return db.prepare(`SELECT u.username, u.role FROM sessions s JOIN users u ON s.username=u.username
    WHERE s.hash=? AND s.expires>?`).get(sessionHash(req), now) as User | undefined;
}

export function withUser(req: Request, minimum: Role, handler: (db: Db, user: User) => Response | Promise<Response>) {
  return guard(() => {
    const denied = checkOrigin(req);
    if (denied) return denied;
    const db = getDb();
    const user = currentUser(req, db);
    if (!user) return fail(401, "sessao_invalida", "Entre novamente.");
    if (roles.indexOf(user.role) < roles.indexOf(minimum))
      return fail(403, "sem_permissao", "Seu perfil não pode executar esta ação.");
    return handler(db, user);
  });
}
