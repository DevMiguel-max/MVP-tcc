import { credential } from "../security";
import { fail, guard, json } from "../http";
import { getPointByDevice } from "../repo";
import type { Db } from "../types";

/** GET /api/config/:deviceId — calibração e limite vigentes, consumidos pelo firmware. */
export function getDeviceConfig(req: Request, db: Db, deviceId: string): Promise<Response> {
  return guard(() => {
    const key = credential(req, db);
    if (!key) return fail(401, "chave_invalida", "Credencial inválida ou ausente.");

    if (!key.simulated && key.deviceId !== deviceId)
      return fail(403, "sem_permissao", "Dispositivo não autorizado.");
    const point = getPointByDevice(db, deviceId);
    if (!point) return fail(404, "dispositivo_desconhecido", `Nenhum ponto está associado ao dispositivo ${deviceId}.`);
    return json({ a: point.a, b: point.b, limit: point.limit,
      ...(point.calibratedAt === null ? {} : { calibrationVersion: point.calibratedAt }) });
  });
}
