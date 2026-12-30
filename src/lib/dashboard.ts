import { risk, verifiedFor } from "./integrity";
import { computeStatus } from "./alert-engine";
import { CONSECUTIVE_READINGS, LIVE_WINDOW_MS } from "./defaults";
import { getOpenAlert, lastReadings, listAlerts, listPoints, liveReadings, recentTimingFault, queryReadings } from "./repo";
import type { Alert, Db, Point, PointStatus, Reading } from "./types";

export type Source = "hardware" | "simulated" | "demo";
type Station = Pick<Point, "name" | "id" | "kind" | "limit" | "calibratedAt" | "r2" | "a" | "b">;
type Sample = Pick<Reading, "ts" | "receivedAt" | "moisture" | "tempC" | "simulated"> & Partial<Reading>;

// Preserva os extremos ao reduzir as séries para a tela. O CSV mantém todos os pontos.
function series(samples: Sample[]) {
  const result: { ts: number; moisture: number }[] = [];
  const step = Math.ceil(samples.length / 120) || 1;
  for (let i = 0; i < samples.length; i += step) {
    let low = samples[i], high = samples[i];
    for (let j = i + 1; j < Math.min(i + step, samples.length); j++) {
      if (samples[j].moisture < low.moisture) low = samples[j];
      if (samples[j].moisture > high.moisture) high = samples[j];
    }
    const pair = low === high ? [low] : low.ts < high.ts ? [low, high] : [high, low];
    for (const { ts, moisture } of pair) result.push({ ts, moisture });
  }
  const end = samples.at(-1);
  if (end && result.at(-1)?.ts !== end.ts) result.push({ ts: end.ts, moisture: end.moisture });
  return result;
}

function station(p: Station, latest: Sample | null, samples: Sample[], open: boolean, now: number, fault: Reading | null = null, alertKind: Alert["kind"] | null = null) {
  const stale = !!latest && now - Math.min(latest.receivedAt, latest.ts) > LIVE_WINDOW_MS;
  const provisional = !!latest && !verifiedFor(latest, p);
  const timingIssue = fault && (!latest || fault.receivedAt >= latest.receivedAt || now - fault.receivedAt <= 60000)
    ? fault.timing : null;
  const current = !!latest && !stale && !provisional && !timingIssue;
  const moisture = latest ? risk(latest) : null;
  const level = computeStatus({ limit: p.limit, moisture, alertOpen: open });
  const status: PointStatus = level === "ok" && !current ? "atencao" : level;
  // Preserve o excesso observado, mas não ofereça folga em recuperação ou incerteza.
  const margin = moisture !== null && (moisture > p.limit || (current && !open)) ? p.limit - moisture : null;
  return {
    id: p.id, name: p.name, kind: p.kind, limit: p.limit, latest, stale, open,
    timingIssue, margin, trusted: current && !latest.simulated,
    clockSkew: fault?.timing === "clock" && now - fault.receivedAt <= 60000,
    provisional, alertKind,
    recovering: current && open && moisture !== null && moisture <= p.limit,
    status, series: series(samples),
  };
}

// Cenário didático independente. Nunca recebe credenciais, grava leituras ou aplica calibrações.
function demonstration(stations: Station[], now: number, from: number) {
  const alerts: Alert[] = [];
  const points = stations.map((p, i) => {
    const samples: Sample[] = [];
    const { limit } = p;
    let active: Alert | null = null;
    let streak = 0;
    const tick = Math.floor(now / 5000);
    for (let t = tick - 780; t <= tick; t++) {
      const wave = Math.sin(t * .39 + i) * .16 + Math.sin(t * 1.7 + i) * .105;
      const moisture = p.kind === "correia"
        ? 7.83 + Math.sin(t * .27 + i - 2) * .33 + wave * 1.7
        : p.id === "P-03"
          ? 8.54 + Math.sin(t * .14) * .98 + wave
          : 7.1 + Math.cos(t * .18 + i) * .35 + wave;
      const ts = t * 5000;
      if (ts >= from) samples.push({ ts, receivedAt: ts, moisture, simulated: true, tempC: 26 + i % 5 + wave });
      streak = (active ? moisture <= limit : moisture > limit) ? streak + 1 : 0;
      if (streak === CONSECUTIVE_READINGS) {
        if (active) {
          active.resolvedAt = ts;
          active = null;
        } else {
          active = { kind: "simulated", confirmedAt: null, id: alerts.length + 1, createdAt: ts, resolvedAt: null, pointId: p.id, limit, moisture, simulated: true };
          alerts.push(active);
        }
        streak = 0;
      }
    }
    return station(p, samples.at(-1) ?? null, samples, !!active, now);
  });
  return { points, alerts: alerts.sort((a, b) => b.createdAt - a.createdAt).slice(0, 12) };
}

// O alerta pertence ao ponto e à origem, mesmo sem leitura apta após uma migração.
export function liveStation(db: Db, p: Point, simulated: boolean, now: number, rows: Reading[] = []) {
  const latest = rows.at(-1) ?? liveReadings(db, p.id, 1, simulated)[0] ?? null;
  const open = getOpenAlert(db, p.id, simulated);
  return station(p, latest, rows, !!open, now, recentTimingFault(db, p.id, simulated), open?.kind);
}

export function selectSource(db: Db, stations: Point[], requested: Source | "auto") {
  const hardwareAlerts = listAlerts(db, { activeOnly: true, simulated: false, limit: 1000 }).length;
  const hasData = (sim: boolean) => stations.some(p => lastReadings(db, p.id, 1, sim).length > 0);
  const source: Source = requested !== "auto" ? requested
    : !hardwareAlerts && !hasData(false) && hasData(true) ? "simulated" : "hardware";
  return { source, hardwareAlerts };
}

export function dashboard(db: Db, requested: Source | "auto", minutes: number, now = Date.now()) {
  const from = now - minutes * 60000;
  const stations = listPoints(db).sort((a, b) => b.kind.localeCompare(a.kind) || a.id.localeCompare(b.id));
  const { source, hardwareAlerts } = selectSource(db, stations, requested);
  const base = { source, now, from, hardwareAlerts };
  if (source === "demo") return { ...base, ...demonstration(stations, now, from) };
  const simulated = source === "simulated";
  const points = stations.map(p => {
    const rows = queryReadings(db, { pointId: p.id, from, simulated, liveOnly: true, limit: 10000, order: "asc" });
    return liveStation(db, p, simulated, now, rows);
  });
  return { ...base, points, alerts: listAlerts(db, { simulated, limit: 12 }) };
}

export type Dashboard = ReturnType<typeof dashboard>;
export type StationData = Dashboard["points"][number];
