import { risk, verifiedFor } from "../integrity";
import { computeStatus } from "../alert-engine";
import { fail, guard, issuesOf, json, readJson } from "../http";
import { audit, withTransaction, createPoint, getOpenAlert, getPoint, latestReading, listPoints, updatePoint } from "../repo";
import type { Db, Point } from "../types";
import { pointCreateSchema, pointUpdateSchema } from "../validation";

export function pointDto(p: Point) {
  return {
    id: p.id,
    name: p.name,
    kind: p.kind,
    deviceId: p.deviceId,
    limit: p.limit,
    calibration: { a: p.a, b: p.b, r2: p.r2, updatedAt: p.calibratedAt },
  };
}

/** GET /api/points — um item por ponto, já com a última leitura, a margem e o status. */
export function listPointsHandler(db: Db): Promise<Response> {
  return guard(() => {
    const points = listPoints(db).map((p) => {
      const latest = latestReading(db, p.id);
      const alertOpen = latest !== null && getOpenAlert(db, p.id, latest.simulated) !== null;
      return {
        ...pointDto(p),
        latest: latest
          ? { ts: latest.ts, moisture: latest.moisture, tempC: latest.tempC, raw: latest.raw, simulated: latest.simulated }
          : null,
        /** limite − umidade atual (positivo = folga) */
        margin: latest ? p.limit - risk(latest) : null,
        provisional: !!latest && !verifiedFor(latest, p),
        alertOpen,
        status: computeStatus({ limit: p.limit, moisture: latest ? risk(latest) : null, alertOpen }),
      };
    });
    return json({ points });
  });
}

export async function postPoint(req: Request, db: Db, actor = "sistema"): Promise<Response> {
  return guard(async () => {
    const body = await readJson(req);
    if (!body.ok) return body.res;
    const parsed = pointCreateSchema.safeParse(body.data);
    if (!parsed.success) return fail(422, "payload_invalido", "Revise os dados do ponto.", issuesOf(parsed.error));

    const result = createPoint(db, parsed.data, actor);
    if (result.conflict === "id") return fail(409, "ponto_duplicado", "Esse código de ponto já está em uso.");
    if (result.conflict === "deviceId") return fail(409, "dispositivo_duplicado", "Esse ESP32 já está vinculado a outro ponto.");
    return json({ point: pointDto(result.point) }, 201);
  });
}

/** PUT /api/points/:id — altera nome e/ou limite de umidade. */
export function putPoint(req: Request, db: Db, id: string, actor = "sistema"): Promise<Response> {
  return guard(async () => {
    if (!getPoint(db, id)) return fail(404, "ponto_desconhecido", `O ponto ${id} não existe.`);
    const body = await readJson(req);
    if (!body.ok) return body.res;
    const parsed = pointUpdateSchema.safeParse(body.data);
    if (!parsed.success) return fail(422, "payload_invalido", "Payload inválido.", issuesOf(parsed.error));

    const updated = withTransaction(db, () => {
      const point = updatePoint(db, id, parsed.data);
      audit(db, actor, "Ponto atualizado", id + " · " + point?.name + " · " + point?.limit + "%");
      return point;
    });
    return json({ point: pointDto(updated as Point) });
  });
}
