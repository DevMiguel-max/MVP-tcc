import { assess } from "../integrity";
import { LIVE_WINDOW_MS } from "../defaults";
import { credential } from "../security";
import { exportCsv } from "../csv";
import { evaluateAlert } from "../alert-engine";
import { fail, guard, issuesOf, json, parseInstant, readJson } from "../http";
import { getPoint, insertReading, liveReadings, queryReadings, withTransaction } from "../repo";
import type { Db } from "../types";
import { readingPayloadSchema } from "../validation";

/** Antes de 2020 o relógio do dispositivo certamente não foi sincronizado (NTP). */
const MIN_VALID_TS = Date.UTC(2020, 0, 1);
const MAX_FUTURE_MS = 10 * 60 * 1000;

/** Se o timestamp do dispositivo for absurdo, usa o horário do servidor. */
export function normalizeTs(ts: number, now: number): { ts: number; source: "dispositivo" | "servidor" } {
  if (ts < MIN_VALID_TS || ts > now + MAX_FUTURE_MS) return { ts: now, source: "servidor" };
  return { ts, source: "dispositivo" };
}

export function postReading(req: Request, db: Db, now: number = Date.now()): Promise<Response> {
  return guard(async () => {
    const key = credential(req, db);
    if (!key) return fail(401, "chave_invalida", "Credencial inválida ou ausente.");

    const body = await readJson(req);
    if (!body.ok) return body.res;

    const parsed = readingPayloadSchema.safeParse(body.data);
    if (!parsed.success) return fail(422, "payload_invalido", "Payload inválido.", issuesOf(parsed.error));
    const p = parsed.data;

    if (key.simulated !== p.simulated || (!key.simulated && key.deviceId !== p.deviceId))
      return fail(403, "sem_permissao", "Origem ou dispositivo não autorizado.");

    const { ts, source } = normalizeTs(p.ts, now);
    return withTransaction(db, () => {
      // A chave pode ter sido revogada durante a leitura do corpo.
      if (!credential(req, db)) return fail(401, "chave_invalida", "Credencial expirada.");
      const point = getPoint(db, p.pointId);
      if (!point) return fail(404, "ponto_desconhecido", `O ponto ${p.pointId} não existe.`);
      if (point.deviceId !== p.deviceId) {
        return fail(409, "dispositivo_incompativel", `O ponto ${p.pointId} não está associado ao dispositivo ${p.deviceId}.`);
      }

      if (p.sampleId && !p.simulated) {
        const previous = db.prepare("SELECT reading_id FROM receipts WHERE device_id=? AND sample_id=?")
          .get(p.deviceId, p.sampleId) as { reading_id: number } | undefined;
        if (previous) return json({ ok: true, id: previous.reading_id, duplicate: true });
      }
      const last = liveReadings(db, point.id, 1, p.simulated)[0];
      const timing = source === "servidor" || p.ts > now + LIVE_WINDOW_MS ? "clock"
        : p.ts < now - LIVE_WINDOW_MS ? "backlog"
        : last && p.ts <= last.ts ? "out_of_order" : "live";
      const assessment = assess(point, p);
      const id = insertReading(db, {
        deviceTs: p.ts,
        timing,
        pointId: point.id,
        deviceId: p.deviceId,
        ts,
        receivedAt: now,
        raw: p.raw,
        tempC: p.tempC ?? null,
        ...assessment,
        simulated: p.simulated,
      });
      if (p.sampleId && !p.simulated)
        db.prepare("INSERT INTO receipts VALUES (?, ?, ?)").run(p.deviceId, p.sampleId, id);
      return json({ ok: true, id, ts, tsSource: source, timing, ...assessment,
        alert: timing === "live" ? evaluateAlert(db, point, p.simulated) : null }, 201);
    });
  });
}

export function getReadings(req: Request, db: Db): Promise<Response> {
  return guard(() => {
    const sp = new URL(req.url).searchParams;

    const pointId = sp.get("pointId") || undefined;
    const fromRaw = sp.get("from");
    const toRaw = sp.get("to");
    const from = fromRaw ? parseInstant(fromRaw) : undefined;
    const to = toRaw ? parseInstant(toRaw) : undefined;
    if (from === null) return fail(422, "parametro_invalido", "O parâmetro 'from' não é uma data válida (use epoch em ms ou ISO 8601).");
    if (to === null) return fail(422, "parametro_invalido", "O parâmetro 'to' não é uma data válida (use epoch em ms ou ISO 8601).");
    if (from !== undefined && to !== undefined && from > to) {
      return fail(422, "parametro_invalido", "'from' não pode ser maior que 'to'.");
    }

    const limitRaw = sp.get("limit");
    const limit = limitRaw === null ? 500 : Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 10000) {
      return fail(422, "parametro_invalido", "'limit' deve ser um inteiro entre 1 e 10000.");
    }
    const order = sp.get("order") ?? "asc";
    if (order !== "asc" && order !== "desc") {
      return fail(422, "parametro_invalido", "'order' deve ser 'asc' ou 'desc'.");
    }
    if (pointId && !getPoint(db, pointId)) {
      return fail(404, "ponto_desconhecido", `O ponto ${pointId} não existe.`);
    }

    const source = sp.get("source");
    if (source && source !== "hardware" && source !== "simulated") {
      return fail(422, "parametro_invalido", "Origem desconhecida.");
    }
    const filters = { pointId, from, to, simulated: source ? source === "simulated" : undefined };
    if (sp.get("format") === "csv") return exportCsv(db, filters, sp.get("details") === "1");
    return json({ readings: queryReadings(db, { ...filters, limit, order }) });
  });
}
