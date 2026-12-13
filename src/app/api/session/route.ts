import { checkOrigin, currentUser, sessionCookie, sessionHash } from "@/lib/access";
import { authenticate, loginSchema } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { fail, guard, json, readJson } from "@/lib/http";

export function GET(req: Request) {
  return guard(() => checkOrigin(req) ?? json({ user: currentUser(req, getDb()) ?? null }));
}

export function POST(req: Request) {
  return guard(async () => {
    const denied = checkOrigin(req);
    if (denied) return denied;
    const body = await readJson(req);
    if (!body.ok) return body.res;
    const parsed = loginSchema.safeParse(body.data);
    const invalid = () => fail(401, "acesso_negado", "Usuário ou senha inválidos.");
    if (!parsed.success) return invalid();
    const result = await authenticate(getDb(), parsed.data.username, parsed.data.password);
    if (result === "limited") return fail(429, "limite", "Muitas tentativas. Aguarde alguns minutos.");
    if (!result) return invalid();
    const res = json({ user: result.user });
    res.headers.set("Set-Cookie", sessionCookie(result.secret));
    return res;
  });
}

export function DELETE(req: Request) {
  return guard(() => {
    const denied = checkOrigin(req);
    if (denied) return denied;
    getDb().prepare("DELETE FROM sessions WHERE hash=?").run(sessionHash(req));
    const res = json({ user: null });
    res.headers.set("Set-Cookie", sessionCookie(""));
    return res;
  });
}
