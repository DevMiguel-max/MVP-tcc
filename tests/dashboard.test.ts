import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboard } from "@/lib/dashboard";
import { getReadings, postReading } from "@/lib/api/readings";
import { getOpenAlert, insertReading, listAlerts } from "@/lib/repo";
import { initDatabase } from "@/lib/schema";
import { adminGuard } from "@/lib/http";
import { createTestDb, keyOf, reading, req } from "./helpers";

const now = Date.UTC(2026, 10, 10);

function setup() {
  const db = createTestDb();
  const key = keyOf(db);
  let ts = now;
  async function send(moisture: number, simulated = false) {
    const body = reading({ ts: ++ts, moisture, simulated });
    const response = await postReading(req("POST", "/", { key, body }), db, ts);
    assert.equal(response.status, 201);
    return (await response.json()).alert;
  }
  return { db, send };
}

test("duas leituras simuladas e uma real não abrem um alerta misto", async () => {
  const { db, send } = setup();
  await send(10, true);
  await send(10, true);
  assert.equal(await send(10), null);
  assert.equal(listAlerts(db, { limit: 10 }).length, 0);
  assert.equal(await send(11, true), "opened");
  await send(10);
  assert.equal(await send(10), "opened");
  assert.equal(listAlerts(db, { limit: 10, activeOnly: true }).length, 2);
  assert.equal(await send(8.45), null);
  const snapshot = dashboard(db, "auto", 5, now + 100);
  assert.equal(snapshot.source, "hardware");
  const point = snapshot.points.find(p => p.id === "P-03")!;
  assert.equal(point.recovering, true);
  assert.equal(point.open, true);
  assert.deepEqual(point.series.map(r => r.moisture), [10,10,10,8.45]);
  await send(9);
  assert.equal(await send(9), "resolved");
  assert.ok(getOpenAlert(db, "P-03", true));
  assert.equal(getOpenAlert(db, "P-03", false), null);
});

test("migração preserva dados da bancada e funciona duas vezes", async () => {
  const { db, send } = setup();
  const key = keyOf(db);
  db.exec("DROP INDEX idx_alerts_open_source; CREATE UNIQUE INDEX idx_alerts_one_open ON alerts(point_id) WHERE resolved_at IS NULL");
  for (let i = 0; i < 3; i++) await send(10);
  const original = getOpenAlert(db, "P-03", false);
  initDatabase(db);
  initDatabase(db);
  for (let i = 0; i < 3; i++) await send(10, true);
  assert.deepEqual(getOpenAlert(db, "P-03", false), original);
  assert.ok(getOpenAlert(db, "P-03", true));
  assert.equal(keyOf(db), key);
});

test("painel identifica leitura atrasada e não grava a demonstração", async () => {
  const { db, send } = setup();
  await send(6, true);
  const snapshot = dashboard(db, "auto", 5, now + 20000);
  assert.equal(snapshot.source, "simulated");
  assert.equal(snapshot.points.find(p => p.id === "P-03")?.stale, true);
  const demo = dashboard(db, "demo", 60, now);
  assert.ok(demo.points.every(p => p.latest?.simulated));
  assert.ok(demo.alerts.length > 0 && demo.alerts.every(a => a.simulated));
  assert.deepEqual(dashboard(db, "auto", 5, now + 20000), snapshot);
});

test("CSV exporta todo o filtro, inclusive horários repetidos, sem inserir leituras posteriores", async () => {
  const db = createTestDb();
  const add = (raw: number, simulated: boolean) => insertReading(db, {
    ...reading(), raw, simulated, receivedAt: now, ts: now,
  });
  for (let i = 1; i <= 1103; i++) add(i, true);
  add(2000, false);
  const res = await getReadings(req("GET", "/?format=csv&source=simulated&pointId=P-03&from=" + now), db);
  add(3000, true);
  const rows = (await res.text()).trim().split("\r\n").slice(1);
  assert.equal(rows.length, 1103);
  assert.equal(new Set(rows).size, 1103);
  assert.ok(rows.every(row => row.endsWith(",SIM")));
  assert.match(rows[0], /,1103,/);
  assert.equal((await getReadings(req("GET", "/?source=x"), db)).status, 422);
});

test("administração local, senha opcional e rejeição de origem externa", () => {
  const local = req("POST", "/");
  assert.equal(adminGuard(local, ""), null);
  assert.equal(adminGuard(new Request("http://oremetrix.test/"), "")?.status, 403);
  assert.equal(adminGuard(new Request(local, { headers: { origin: "https://exemplo.com" } }), "")?.status, 403);
  assert.equal(adminGuard(local, "teste")?.status, 401);
  const authorization = "Basic " + Buffer.from("admin:teste").toString("base64");
  assert.equal(adminGuard(new Request("https://oremetrix.test/", { headers: { authorization } }), "teste"), null);
});
