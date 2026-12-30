import { liveStation, selectSource } from "../dashboard";
import { fail, guard, issuesOf, json, readJson } from "../http";
import { audit, withTransaction, createPoint, getPoint, listPoints, updatePoint } from "../repo";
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
export function listPointsHandler(db: Db, requested = "auto", now = Date.now()): Promise<Response> {
  return guard(() => {
    if (requested !== "auto" && requested !== "hardware" && requested !== "simulated")
      return fail(422, "parametro_invalido", "Origem desconhecida.");
    const stations = listPoints(db);
    const { source, hardwareAlerts } = selectSource(db, stations, requested);
    const points = stations.map((p) => {
      const state = liveStation(db, p, source === "simulated", now);
      const { latest, margin, provisional, stale, timingIssue, trusted, alertKind, status } = state;
      return {
        ...pointDto(p),
        latest: latest
          ? { ts: latest.ts, moisture: latest.moisture, tempC: latest.tempC, raw: latest.raw, simulated: latest.simulated }
          : null,
        margin, provisional, stale, timingIssue, trusted, alertKind, status,
        alertOpen: state.open,
      };
    });
    return json({ points, source, hardwareAlerts });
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
