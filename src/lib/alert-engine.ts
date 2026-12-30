import { CONSECUTIVE_READINGS, LIVE_WINDOW_MS, ATTENTION_RATIO } from "./defaults";
import { getOpenAlert, insertAlert, liveReadings, recentTimingFault, resolveAlert } from "./repo";
import { risk, verifiedFor } from "./integrity";
import type { Db, Point, PointStatus } from "./types";

export type AlertEvent = "opened" | "resolved" | null;

/**
 * Regra de alerta (anti falso alarme por pico):
 *  - abre um alerta quando as últimas 3 leituras estão TODAS acima do limite;
 *  - fecha o alerta com 3 leituras coerentes na revisão vigente e dentro do limite;
 *  - nunca há mais de um alerta aberto por ponto e origem.
 * Deve ser chamada logo após gravar uma leitura (dentro da mesma transação).
 */
export function evaluateAlert(db: Db, point: Point, simulated: boolean): AlertEvent {
  const last = liveReadings(db, point.id, CONSECUTIVE_READINGS, simulated); // da mais nova para a mais antiga
  if (last.length < CONSECUTIVE_READINGS) return null;

  // Não juntar sequências separadas por uma queda prolongada.
  if (last.some((r, i) => i > 0 && (last[i-1].ts - r.ts > LIVE_WINDOW_MS ||
      last[i-1].receivedAt - r.receivedAt > LIVE_WINDOW_MS))) return null;
  const newest = last[0];
  const open = getOpenAlert(db, point.id, simulated);
  const allOver = last.every(r => risk(r) > point.limit);
  const fault = recentTimingFault(db, point.id, simulated);
  const trusted = (!fault || fault.id < last[last.length - 1].id) && last.every(r => verifiedFor(r, point));
  const validated = trusted && last.every(r => r.moisture > point.limit);
  const allWithin = trusted && last.every(r => risk(r) <= point.limit);

  if (!open && allOver) {
    insertAlert(db, {
      pointId: point.id,
      createdAt: newest.ts,
      kind: simulated ? "simulated" : validated ? "validated" : "preventive",
      confirmedAt: validated && !simulated ? newest.ts : null,
      moisture: validated ? newest.moisture : risk(newest),
      limit: point.limit,
      simulated: newest.simulated,
    });
    return "opened";
  }
  if (open?.kind === "preventive" && validated) {
    db.prepare("UPDATE alerts SET kind='validated', confirmed_at=? WHERE id=?").run(newest.ts, open.id);
  }
  if (open && allWithin) {
    resolveAlert(db, open.id, newest.ts);
    return "resolved";
  }
  return null;
}

/** Status mostrado no card: alerta (alerta aberto) > atenção (>90% do limite) > dentro do limite. */
export function computeStatus(input: { limit: number; moisture: number | null; alertOpen: boolean }): PointStatus {
  if (input.alertOpen) return "alerta";
  if (input.moisture === null) return "sem_dados";
  if (input.moisture > input.limit * ATTENTION_RATIO) return "atencao";
  return "ok";
}
