import type { ZodError } from "zod";

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(status: number, error: string, message: string, issues?: unknown): Response {
  return json(issues === undefined ? { error, message } : { error, message, issues }, status);
}

export function issuesOf(err: ZodError): { path: string; message: string }[] {
  return err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}

export async function readJson(
  req: Request,
): Promise<{ ok: true; data: unknown } | { ok: false; res: Response }> {
  const max = 16 * 1024;
  const tooLarge = () => fail(413, "corpo_grande", "Envie até 16 KiB.");
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return { ok: false, res: fail(415, "tipo_invalido", "Envie application/json.") };
  if (Number(req.headers.get("content-length")) > max) return { ok: false, res: tooLarge() };
  try {
    const reader = req.body?.getReader();
    if (!reader) throw new Error();
    const parts: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > max) {
        void reader.cancel().catch(() => {});
        return { ok: false, res: tooLarge() };
      }
      parts.push(chunk.value);
    }
    return { ok: true, data: JSON.parse(Buffer.concat(parts).toString("utf8")) };
  } catch {
    return { ok: false, res: fail(400, "json_invalido", "O corpo da requisição não é um JSON válido.") };
  }
}

/** Evita que uma exceção inesperada vire uma página HTML de erro: sempre responde JSON. */
export async function guard(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    console.error("[oremetrix] erro interno:", err);
    return fail(500, "erro_interno", "Erro interno do servidor.");
  }
}

/** Interpreta um instante em epoch (ms) ou data ISO 8601. Devolve null se inválido. */
export function parseInstant(v: string): number | null {
  if (/^\d+$/.test(v)) return Number(v) <= 8.64e15 ? Number(v) : null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

/** Aceita só requisições feitas no próprio computador (Host = localhost). Não é autenticação: é uma trava mínima. */
export function isLocalRequest(req: Request): boolean {
  const host = (req.headers.get("host") ?? new URL(req.url).host).toLowerCase();
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]";
}
