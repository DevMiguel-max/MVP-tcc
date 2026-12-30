import assert from "node:assert/strict";
import { test } from "node:test";
import { listPointsHandler } from "@/lib/api/points";
import { postReading } from "@/lib/api/readings";
import { dashboard } from "@/lib/dashboard";
import { initDatabase } from "@/lib/schema";
import { createTestDb, keyOf, reading, req } from "./helpers";

const t = Date.UTC(2026, 10, 13);

function bench() {
  const db = createTestDb();
  db.prepare("UPDATE points SET cal_updated_at=?, cal_r2=1 WHERE id='P-03'").run(t);
  async function send(ms: number, value: number, extra: Record<string, unknown> = {}) {
    const body = reading({ ts: t + ms, raw: (20 - value) * 200, moisture: value, calibrationVersion: t, ...extra });
    const key = keyOf(db, extra.simulated ? "sim" : "esp32-p03");
    const res = await postReading(req("POST", "/", { key, body }), db, t + ms);
    assert.equal(res.status, 201);
  }
  async function view(source: "auto" | "hardware" | "simulated" = "auto", ms = 100) {
    const data = await (await listPointsHandler(db, source, t + ms)).json();
    const panel = dashboard(db, source, 5, t + ms);
    const p = data.points.find((x: { id: string }) => x.id === "P-03");
    const d = panel.points.find(x => x.id === "P-03")!;
    assert.equal(data.source, panel.source);
    assert.equal(data.hardwareAlerts, panel.hardwareAlerts);
    assert.equal(p.latest?.ts, d.latest?.ts);
    assert.equal(p.alertOpen, d.open);
    for (const k of ["status", "stale", "timingIssue", "provisional", "trusted", "margin", "alertKind"] as const)
      assert.equal(p[k], d[k], k);
    return { ...p, source: data.source, hardwareAlerts: data.hardwareAlerts };
  }
  return { db, send, view };
}

test("alerta legado sem amostra apta continua aberto após migração", async () => {
  const { db, view } = bench();
  db.prepare("INSERT INTO alerts(point_id, created_at, moisture, limit_pct) VALUES ('P-03', ?, 12, 9)").run(t);
  db.prepare("INSERT INTO readings(point_id,device_id,ts,received_at,raw,moisture) VALUES ('P-03','esp32-p03',?,?,1600,12)").run(t, t);
  initDatabase(db);
  const p = await view();
  assert.equal(p.latest, null);
  assert.equal(p.trusted, false);
  assert.equal(p.alertOpen, true);
  assert.equal(p.alertKind, "preventive");
  assert.equal(p.status, "alerta");
  assert.equal(p.margin, null);
});

test("simulação mais nova não oculta alerta de hardware nem mistura as margens", async () => {
  const { send, view } = bench();
  for (const ms of [1, 2, 3]) await send(ms, 10);
  await send(4, 6, { simulated: true });
  for (const source of ["auto", "hardware"] as const) {
    const p = await view(source);
    assert.equal(p.source, "hardware");
    assert.equal(p.latest.simulated, false);
    assert.equal(p.alertOpen, true);
    assert.equal(p.alertKind, "validated");
    assert.equal(p.status, "alerta");
    assert.equal(p.margin, -1);
  }
  const sim = await view("simulated");
  assert.equal(sim.hardwareAlerts, 1);
  assert.equal(sim.latest.simulated, true);
  assert.equal(sim.trusted, false);
  assert.equal(sim.alertOpen, false);
  assert.equal(sim.margin, 3);
  await send(5, 7);
  assert.equal((await view()).margin, null);
  assert.equal((await view()).status, "alerta");
});

test("sinal obsoleto ou anomalia recente não oferece folga nem normalidade", async () => {
  const { send, view } = bench();
  await send(0, 7);
  const old = await view("hardware", 15001);
  assert.equal(old.stale, true);
  assert.equal(old.status, "atencao");
  assert.equal(old.trusted, false);
  assert.equal(old.margin, null);
  for (const [offset, timing] of [[300000, "clock"], [-30000, "backlog"], [0, "out_of_order"]] as const) {
    const b = bench();
    await b.send(0, 7);
    await b.send(1, 7, { ts: t + offset });
    await b.send(2, 7);
    const p = await b.view();
    assert.equal(p.timingIssue, timing);
    assert.equal(p.stale, false);
    assert.equal(p.status, "atencao");
    assert.equal(p.trusted, false);
    assert.equal(p.margin, null);
    await b.send(61000, 7);
    assert.equal((await b.view("auto", 61001)).status, "ok");
  }
});

test("amostra provisória abaixo do limite não libera margem positiva", async () => {
  const { send, view } = bench();
  await send(1, 7, { calibrationVersion: undefined });
  const p = await view();
  assert.equal(p.provisional, true);
  assert.equal(p.trusted, false);
  assert.equal(p.margin, null);
  assert.equal(p.status, "atencao");
  await send(2, 7, { moisture: 11 });
  assert.equal((await view()).margin, -2);
});

test("amostra coerente, atual e sem alerta recebe estado normal", async () => {
  const { send, view } = bench();
  await send(0, 7);
  const p = await view("auto", 15000);
  assert.equal(p.source, "hardware");
  assert.equal(p.trusted, true);
  assert.equal(p.provisional, false);
  assert.equal(p.timingIssue, null);
  assert.equal(p.stale, false);
  assert.equal(p.status, "ok");
  assert.equal(p.margin, 2);
});

test("simulação isolada é identificada e nunca concede confiança de hardware", async () => {
  const { db, send, view } = bench();
  await send(0, 7, { simulated: true });
  const p = await view();
  assert.equal(p.source, "simulated");
  assert.equal(p.trusted, false);
  assert.equal((await view("hardware")).status, "sem_dados");
  assert.equal((await listPointsHandler(db, "desconhecida")).status, 422);
});
