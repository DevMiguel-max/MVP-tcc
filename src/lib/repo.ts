import { DEFAULT_CAL } from "./defaults";
import type { Alert, CalibrationPair, CalibrationRecord, Db, Point, PointKind, Reading } from "./types";

/* ---------- utilitários ---------- */

export function withTransaction<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function audit(db: Db, actor: string, action: string, target: string) {
  db.prepare("INSERT INTO audit_log (at, actor, action, target) VALUES (?, ?, ?, ?)")
    .run(Date.now(), actor, action, target);
}

/* ---------- pontos ---------- */

interface PointRow {
  id: string;
  name: string;
  kind: PointKind;
  device_id: string;
  limit_pct: number;
  cal_a: number;
  cal_b: number;
  cal_r2: number | null;
  cal_updated_at: number | null;
}

function toPoint(r: PointRow): Point {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    deviceId: r.device_id,
    limit: Number(r.limit_pct),
    a: Number(r.cal_a),
    b: Number(r.cal_b),
    r2: r.cal_r2 === null ? null : Number(r.cal_r2),
    calibratedAt: r.cal_updated_at === null ? null : Number(r.cal_updated_at),
  };
}

export function listPoints(db: Db): Point[] {
  const rows = db.prepare("SELECT * FROM points ORDER BY id").all() as PointRow[];
  return rows.map(toPoint);
}

export function getPoint(db: Db, id: string): Point | null {
  const row = db.prepare("SELECT * FROM points WHERE id = ?").get(id) as PointRow | undefined;
  return row ? toPoint(row) : null;
}

export function getPointByDevice(db: Db, deviceId: string): Point | null {
  const row = db.prepare("SELECT * FROM points WHERE device_id = ?").get(deviceId) as PointRow | undefined;
  return row ? toPoint(row) : null;
}

/** Reserva os dois identificadores juntos, inclusive se dois operadores salvarem ao mesmo tempo. */
export function createPoint(db: Db, p: Pick<Point, "id" | "name" | "kind" | "deviceId" | "limit">, actor = "sistema") {
  return withTransaction(db, () => {
    if (db.prepare("SELECT 1 FROM points WHERE id = ? COLLATE NOCASE").get(p.id)) {
      return { conflict: "id" } as const;
    }
    if (db.prepare("SELECT 1 FROM points WHERE device_id = ? COLLATE NOCASE").get(p.deviceId)) {
      return { conflict: "deviceId" } as const;
    }
    db.prepare(
      "INSERT INTO points (id, name, kind, device_id, limit_pct, cal_a, cal_b) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(p.id, p.name, p.kind, p.deviceId, p.limit, DEFAULT_CAL.a, DEFAULT_CAL.b);
    audit(db, actor, "Ponto criado", p.id + " · " + p.deviceId);
    return { point: getPoint(db, p.id)! };
  });
}

export function updatePoint(db: Db, id: string, patch: { name?: string; limit?: number }): Point | null {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    params.push(patch.name);
  }
  if (patch.limit !== undefined) {
    sets.push("limit_pct = ?");
    params.push(patch.limit);
  }
  if (sets.length > 0) {
    db.prepare(`UPDATE points SET ${sets.join(", ")} WHERE id = ?`).run(...params, id);
  }
  return getPoint(db, id);
}

/* ---------- leituras ---------- */

interface ReadingRow {
  declared: number | null;
  calculated: number | null;
  firmware_version: number | null;
  server_version: number | null;
  integrity: Reading["integrity"] | null;
  divergent: number | null;
  device_ts: number | null;
  timing: Reading["timing"] | null;
  id: number;
  point_id: string;
  device_id: string;
  ts: number;
  received_at: number;
  raw: number;
  temp_c: number | null;
  moisture: number;
  simulated: number;
}

function toReading(r: ReadingRow): Reading {
  return {
    id: Number(r.id),
    pointId: r.point_id,
    deviceId: r.device_id,
    ts: Number(r.ts),
    deviceTs: r.device_ts,
    declared: r.declared ?? r.moisture,
    calculated: r.calculated,
    firmwareVersion: r.firmware_version,
    serverVersion: r.server_version,
    integrity: r.integrity ?? "legacy",
    divergent: r.divergent === 1,
    timing: r.timing ?? "legacy",
    receivedAt: Number(r.received_at),
    raw: Number(r.raw),
    tempC: r.temp_c === null ? null : Number(r.temp_c),
    moisture: Number(r.moisture),
    simulated: Number(r.simulated) === 1,
  };
}

export function insertReading(
  db: Db,
  r: {
    pointId: string;
    deviceId: string;
    ts: number;
    declared?: number;
    calculated?: number | null;
    firmwareVersion?: number | null;
    serverVersion?: number | null;
    integrity?: Reading["integrity"];
    divergent?: boolean;
    deviceTs?: number;
    timing?: Reading["timing"];
    receivedAt: number;
    raw: number;
    tempC: number | null;
    moisture: number;
    simulated: boolean;
  },
): number {
  const res = db
    .prepare(
      `INSERT INTO readings (point_id, device_id, ts, received_at, raw, temp_c, moisture, simulated,
        device_ts, timing, declared, calculated, firmware_version, server_version, integrity, divergent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(r.pointId, r.deviceId, r.ts, r.receivedAt, r.raw, r.tempC, r.moisture, r.simulated ? 1 : 0,
      r.deviceTs ?? null, r.timing ?? null, r.declared ?? r.moisture, r.calculated ?? null,
      r.firmwareVersion ?? null, r.serverVersion ?? null, r.integrity ?? null, Number(!!r.divergent));
  return Number(res.lastInsertRowid);
}

export interface ReadingsQuery {
  liveOnly?: boolean;
  simulated?: boolean;
  before?: { ts: number; id: number };
  maxId?: number;
  pointId?: string;
  from?: number;
  to?: number;
  limit: number;
  order: "asc" | "desc";
}

/** Devolve as `limit` leituras mais recentes do intervalo, na ordem pedida (asc é a ideal para gráficos). */
export function queryReadings(db: Db, q: ReadingsQuery): Reading[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (q.liveOnly) where.push("timing = 'live'");
  if (q.pointId) {
    where.push("point_id = ?");
    params.push(q.pointId);
  }
  if (q.simulated !== undefined) {
    where.push("simulated = ?");
    params.push(Number(q.simulated));
  }
  if (q.maxId !== undefined) {
    where.push("id <= ?");
    params.push(q.maxId);
  }
  if (q.before) {
    where.push("(ts, id) < (?, ?)");
    params.push(q.before.ts, q.before.id);
  }
  if (q.from !== undefined) {
    where.push("ts >= ?");
    params.push(q.from);
  }
  if (q.to !== undefined) {
    where.push("ts <= ?");
    params.push(q.to);
  }
  const w = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const inner = `SELECT * FROM readings ${w} ORDER BY ts DESC, id DESC LIMIT ?`;
  const sql = q.order === "asc" ? `SELECT * FROM (${inner}) ORDER BY ts ASC, id ASC` : inner;
  const rows = db.prepare(sql).all(...params, q.limit) as ReadingRow[];
  return rows.map(toReading);
}

/** As últimas `n` leituras do ponto, da mais nova para a mais antiga. */
export function lastReadings(db: Db, pointId: string, n: number, simulated?: boolean): Reading[] {
  return queryReadings(db, { pointId, simulated, limit: n, order: "desc" });
}

export function liveReadings(db: Db, pointId: string, limit: number, simulated?: boolean) {
  return queryReadings(db, { pointId, simulated, limit, liveOnly: true, order: "desc" });
}

export function recentTimingFault(db: Db, pointId: string, simulated: boolean): Reading | null {
  const row = db.prepare("SELECT * FROM readings WHERE point_id=? AND simulated=? AND timing <> 'live' ORDER BY id DESC LIMIT 1")
    .get(pointId, Number(simulated)) as ReadingRow | undefined;
  return row ? toReading(row) : null;
}

export function latestReading(db: Db, pointId: string): Reading | null {
  return liveReadings(db, pointId, 1)[0] ?? null;
}

/* ---------- alertas ---------- */

interface AlertRow {
  kind: Alert["kind"] | null;
  confirmed_at: number | null;
  id: number;
  point_id: string;
  created_at: number;
  resolved_at: number | null;
  moisture: number;
  limit_pct: number;
  simulated: number;
}

function toAlert(r: AlertRow): Alert {
  return {
    id: Number(r.id),
    pointId: r.point_id,
    kind: r.kind ?? (r.simulated ? "simulated" : "preventive"),
    confirmedAt: r.confirmed_at,
    createdAt: Number(r.created_at),
    resolvedAt: r.resolved_at === null ? null : Number(r.resolved_at),
    moisture: Number(r.moisture),
    limit: Number(r.limit_pct),
    simulated: Number(r.simulated) === 1,
  };
}

export function getOpenAlert(db: Db, pointId: string, simulated: boolean): Alert | null {
  const row = db
    .prepare("SELECT * FROM alerts WHERE point_id = ? AND simulated = ? AND resolved_at IS NULL")
    .get(pointId, Number(simulated)) as AlertRow | undefined;
  return row ? toAlert(row) : null;
}

export function insertAlert(
  db: Db,
  a: Omit<Alert, "id" | "resolvedAt">,
): number {
  const res = db
    .prepare("INSERT INTO alerts (point_id, created_at, moisture, limit_pct, simulated, kind, confirmed_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(a.pointId, a.createdAt, a.moisture, a.limit, a.simulated ? 1 : 0, a.kind, a.confirmedAt);
  return Number(res.lastInsertRowid);
}

export function resolveAlert(db: Db, id: number, resolvedAt: number): void {
  db.prepare("UPDATE alerts SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL").run(resolvedAt, id);
}

export function listAlerts(db: Db, q: { pointId?: string; simulated?: boolean; activeOnly?: boolean; limit: number }): Alert[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (q.pointId) {
    where.push("point_id = ?");
    params.push(q.pointId);
  }
  if (q.simulated !== undefined) {
    where.push("simulated = ?");
    params.push(Number(q.simulated));
  }
  if (q.activeOnly) where.push("resolved_at IS NULL");
  const w = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const rows = db
    .prepare(`SELECT * FROM alerts ${w} ORDER BY created_at DESC, id DESC LIMIT ?`)
    .all(...params, q.limit) as AlertRow[];
  return rows.map(toAlert);
}

/* ---------- calibrações ---------- */

interface CalibrationRow {
  id: number;
  point_id: string;
  created_at: number;
  a: number;
  b: number;
  r2: number;
  n: number;
  pairs_json: string;
  applied_at: number | null;
}

function toCalibration(r: CalibrationRow): CalibrationRecord {
  return {
    id: Number(r.id),
    pointId: r.point_id,
    createdAt: Number(r.created_at),
    a: Number(r.a),
    b: Number(r.b),
    r2: Number(r.r2),
    n: Number(r.n),
    pairs: JSON.parse(r.pairs_json) as CalibrationPair[],
    appliedAt: r.applied_at === null ? null : Number(r.applied_at),
  };
}

export function insertCalibration(
  db: Db,
  c: { pointId: string; createdAt: number; a: number; b: number; r2: number; pairs: CalibrationPair[] },
): number {
  const res = db
    .prepare(
      "INSERT INTO calibrations (point_id, created_at, a, b, r2, n, pairs_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(c.pointId, c.createdAt, c.a, c.b, c.r2, c.pairs.length, JSON.stringify(c.pairs));
  return Number(res.lastInsertRowid);
}

export function getCalibration(db: Db, id: number): CalibrationRecord | null {
  const row = db.prepare("SELECT * FROM calibrations WHERE id = ?").get(id) as CalibrationRow | undefined;
  return row ? toCalibration(row) : null;
}

export function listCalibrations(db: Db, q: { pointId?: string; limit: number }): CalibrationRecord[] {
  const rows = (
    q.pointId
      ? db
          .prepare("SELECT * FROM calibrations WHERE point_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
          .all(q.pointId, q.limit)
      : db.prepare("SELECT * FROM calibrations ORDER BY created_at DESC, id DESC LIMIT ?").all(q.limit)
  ) as CalibrationRow[];
  return rows.map(toCalibration);
}

/** Grava a calibração no ponto (a, b, R²) e marca o registro como aplicado. */
export function applyCalibrationToPoint(db: Db, cal: CalibrationRecord, now: number, actor = "sistema", force = false): number {
  return withTransaction(db, () => {
    // A hora de aplicação é também a revisão distribuída à placa.
    const previous = getPoint(db, cal.pointId)?.calibratedAt ?? 0;
    now = Math.max(now, previous + 1);
    db.prepare("UPDATE points SET cal_a = ?, cal_b = ?, cal_r2 = ?, cal_updated_at = ? WHERE id = ?").run(
      cal.a,
      cal.b,
      cal.r2,
      now,
      cal.pointId,
    );
    db.prepare("UPDATE calibrations SET applied_at = ? WHERE id = ?").run(now, cal.id);
    audit(db, actor, force ? "Calibração forçada" : "Calibração aplicada", cal.pointId + " #" + cal.id);
    return now;
  });
}
