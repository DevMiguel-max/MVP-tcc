import assert from "node:assert/strict";
import { test } from "node:test";
import { postReading, getReadings } from "@/lib/api/readings";
import { applyCalibration, postCalibration } from "@/lib/api/calibration";
import { getDeviceConfig } from "@/lib/api/config";
import { dashboard } from "@/lib/dashboard";
import { getOpenAlert, queryReadings, listAlerts } from "@/lib/repo";
import { initDatabase } from "@/lib/schema";
import { createTestDb, keyOf, reading, req } from "./helpers";

const epoch = Date.UTC(2026, 10, 15);
const pointId = "P-03";

function setup() {
  const db = createTestDb();
  const key = keyOf(db);
  let ts = epoch;
  const view = () => dashboard(db, "hardware", 5, ts).points.find(p => p.id === pointId)!;
  const open = () => getOpenAlert(db, pointId, false);
  async function calibrate() {
    const pairs = [12, 10, 8, 6, 4].map((moisture, i) => ({ raw: 1000 + i * 500, moisture }));
    const cal = await (await postCalibration(req("POST", "/", { body: { pointId, pairs } }), db, ts)).json();
    const applied = await (await applyCalibration(db, String(cal.id), ts)).json();
    const cfg = await (await getDeviceConfig(req("GET", "/", { key }), db, "esp32-p03")).json();
    assert.equal(cfg.calibrationVersion, applied.appliedAt);
    return cfg.calibrationVersion as number;
  }
  async function send(raw: number, moisture: number, calibrationVersion?: number, extra = {}) {
    const body = reading({ ts: ++ts, raw, moisture, calibrationVersion, ...extra });
    const res = await postReading(req("POST", "/", { key, body }), db, ts);
    return { status: res.status, ...await res.json() };
  }
  return { db, view, open, calibrate, send };
}

test("11 declarado e 8 calculado gera alerta preventivo, sem liberação por valor duvidoso", async () => {
  const { db, view, open, calibrate, send } = setup();
  const v = await calibrate();
  for (let i = 0; i < 3; i++) {
    const result = await send(2000, 11, v);
    assert.equal(result.declared, 11);
    assert.equal(result.calculated, 8);
    assert.equal(result.divergent, true);
    assert.equal(result.integrity, "divergent");
    assert.equal(result.alert, i === 2 ? "opened" : null);
  }
  assert.equal(view().latest?.moisture, 8);
  assert.equal(view().alertKind, "preventive");
  assert.equal(view().recovering, false);
  for (let i = 0; i < 3; i++) await send(2000, 6, v);
  assert.ok(open());
  assert.equal(await send(2000, 8, v).then(r => r.alert), null);
  await send(2000, 8, v);
  assert.equal((await send(2000, 8, v)).alert, "resolved");
  const rows = queryReadings(db, { limit: 10, order: "asc" });
  assert.equal(rows[0].declared, 11);
  assert.equal(rows[0].calculated, 8);
  assert.equal(rows[0].firmwareVersion, v);
  const csv = await (await getReadings(req("GET", "/?format=csv&details=1"), db)).text();
  assert.ok(csv.includes("11,8," + v + "," + v + ",divergent,1,NÃO"));
});

test("subdeclaração não oculta risco e confirmação reaproveita o alerta", async () => {
  const { db, open, calibrate, send } = setup();
  const v = await calibrate();
  for (let i = 0; i < 3; i++) await send(1250, 7, v);
  assert.equal(open()?.kind, "preventive");
  const id = open()?.id;
  for (let i = 0; i < 3; i++) await send(1250, 11, v);
  assert.equal(open()?.kind, "validated");
  assert.ok(open()?.confirmedAt);
  assert.equal(open()?.id, id);
  assert.equal(listAlerts(db, { limit: 10 }).length, 1);
});

test("sem calibração ou sem versão fica provisório e não encerra alerta", async () => {
  const { view, open, calibrate, send } = setup();
  for (let i = 0; i < 3; i++) await send(1500, 10);
  assert.equal(open()?.kind, "preventive");
  for (let i = 0; i < 3; i++) assert.equal((await send(2000, 8)).integrity, "uncalibrated");
  assert.ok(open());
  await calibrate();
  for (let i = 0; i < 3; i++) assert.equal((await send(2000, 8)).integrity, "version");
  assert.equal(view().provisional, true);
  assert.ok(open());
});

test("reaplicação invalida a série de recuperação, incluindo pacotes retidos", async () => {
  const { open, view, calibrate, send } = setup();
  const v = await calibrate();
  for (let i = 0; i < 3; i++) await send(1500, 10, v);
  assert.equal(open()?.kind, "validated");
  await send(2000, 8, v);
  await send(2000, 8, v);
  const next = await calibrate();
  assert.ok(next > v);
  assert.equal(view().provisional, true);
  await send(2000, 8, next);
  assert.ok(open());
  for (let i = 0; i < 3; i++) assert.equal((await send(2000, 8, v)).integrity, "version");
  assert.ok(open());
  for (let i = 0; i < 3; i++) await send(1750, 9, next);
  assert.equal(open(), null);
});

test("limites de ADC, versão malformada, divergência no limiar e duplicata", async () => {
  const { db, send, calibrate } = setup();
  const v = await calibrate();
  assert.equal((await send(-1, 10, v)).status, 422);
  assert.equal((await send(4096, 10, v)).status, 422);
  assert.equal((await send(2000, 8, -1)).status, 422);
  assert.equal((await send(0, 16, v)).integrity, "extreme");
  assert.equal((await send(4095, 0, v)).integrity, "extreme");
  assert.equal((await send(1750, 9.01, v)).divergent, true);
  const sampleId = "b".repeat(32);
  const first = await send(2000, 8, v, { sampleId });
  const duplicate = await send(1500, 10, v, { sampleId });
  assert.equal(duplicate.id, first.id);
  assert.equal(duplicate.duplicate, true);
  assert.equal(queryReadings(db, { limit: 1, order: "desc" })[0].declared, 8);
});

test("atualização aditiva preserva leitura antiga sem inventar revisão ou frescor", () => {
  const { db, view } = setup();
  db.exec("DROP INDEX idx_live_readings; DROP INDEX idx_recent_fault");
  for (const name of ["device_ts", "timing", "declared", "calculated", "firmware_version", "server_version", "integrity", "divergent"]) {
    db.exec("ALTER TABLE readings DROP COLUMN " + name);
  }
  db.exec("ALTER TABLE alerts DROP COLUMN kind; ALTER TABLE alerts DROP COLUMN confirmed_at");
  db.prepare("INSERT INTO readings VALUES (1, ?, ?, ?, ?, 2000, NULL, 8, 0)").run(pointId, "esp32-p03", epoch, epoch);
  initDatabase(db);
  initDatabase(db);
  const [old] = queryReadings(db, { order: "asc", limit: 1 });
  assert.equal(old.declared, 8);
  assert.equal(old.calculated, null);
  assert.equal(old.deviceTs, null);
  assert.equal(old.timing, "legacy");
  assert.equal(view().latest, null);
});
