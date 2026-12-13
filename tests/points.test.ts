import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "@/app/api/points/route";
import { getDeviceConfig } from "@/lib/api/config";
import { listPointsHandler, postPoint } from "@/lib/api/points";
import { getReadings, postReading } from "@/lib/api/readings";
import { dashboard } from "@/lib/dashboard";
import { DEFAULT_CAL, DEFAULT_LIMIT } from "@/lib/defaults";
import { getPoint, listPoints } from "@/lib/repo";
import { initDatabase } from "@/lib/schema";
import { createTestDb, keyOf, req, reading } from "./helpers";

const pile = { id: "P-04", kind: "pilha", name: "Pilha Norte", deviceId: "esp32-p04" };
const belt = { id: "C-02", kind: "correia", name: "Esteira Sul", deviceId: "esp32-c02", limit: 8.5 };
const register = (db: ReturnType<typeof createTestDb>, body: unknown) =>
  postPoint(req("POST", "/api/points", { body }), db);

test("cadastro persiste sem substituir os pontos existentes e começa sem leituras", async () => {
  const db = createTestDb();
  const before = listPoints(db);
  const response = await register(db, { ...pile, id: " p-04 ", name: " Pilha Norte " });
  assert.equal(response.status, 201);
  assert.deepEqual((await response.json()).point, {
    ...pile, limit: DEFAULT_LIMIT, calibration: { ...DEFAULT_CAL, r2: null, updatedAt: null },
  });
  assert.equal((await register(db, belt)).status, 201);
  initDatabase(db);
  assert.equal(listPoints(db).length, before.length + 2);
  for (const p of before) assert.deepEqual(getPoint(db, p.id), p);
  const { points } = await (await listPointsHandler(db)).json();
  for (const p of [pile, belt]) {
    const item = points.find((x: { id: string }) => x.id === p.id);
    assert.equal(item.status, "sem_dados");
    assert.equal(item.latest, null);
    assert.equal(item.alertOpen, false);
  }
});

test("cadastro rejeita dados inválidos, campos de calibração e identificadores inseguros", async () => {
  const db = createTestDb();
  for (const patch of [
    { kind: "desconhecido" }, { id: "  " }, { id: "P/04" }, { id: "X".repeat(33) },
    { deviceId: "" }, { deviceId: "a?b" }, { deviceId: "X".repeat(65) }, { name: " " },
    { name: "X".repeat(61) }, { limit: 0 }, { limit: 101 }, { limit: "9" }, { a: 5 },
  ]) {
    assert.equal((await register(db, { ...pile, ...patch })).status, 422, JSON.stringify(patch));
  }
  assert.equal((await postPoint(req("POST", "/", { rawBody: "{" }), db)).status, 400);
  assert.equal(listPoints(db).length, 3);
});

test("cadastros concorrentes ou com o mesmo ESP32 não sobrescrevem dados", async () => {
  const db = createTestDb();
  const results = await Promise.all([register(db, pile), register(db, pile)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const duplicate = await register(db, { ...belt, deviceId: pile.deviceId.toUpperCase() });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error, "dispositivo_duplicado");
  assert.equal(getPoint(db, belt.id), null);
  assert.equal(listPoints(db).length, 4);
});

test("nova esteira recebe a configuração, mede, abre alerta e aparece no histórico", async () => {
  const db = createTestDb();
  await register(db, belt);
  const key = keyOf(db, belt.deviceId);
  const config = await getDeviceConfig(req("GET", "/", { key }), db, belt.deviceId);
  assert.deepEqual(await config.json(), { ...DEFAULT_CAL, limit: belt.limit });
  const now = Date.now();
  const push = (deviceId: string, ts: number) => postReading(req("POST", "/", {
    key, body: reading({ pointId: belt.id, deviceId, ts, moisture: 8.7 }),
  }), db, now);
  assert.equal((await push("esp32-p03", now)).status, 403);
  for (let i = 2; i >= 0; i--) assert.equal((await push(belt.deviceId, now - i)).status, 201);
  const view = dashboard(db, "hardware", 5, now);
  assert.equal(view.points.find(p => p.id === belt.id)?.status, "alerta");
  assert.equal(view.alerts[0].pointId, belt.id);
  const history = await getReadings(req("GET", "/api/readings?pointId=C-02"), db);
  assert.equal((await history.json()).readings.length, 3);
});

test("demonstração inclui novos pontos e respeita limites sem registrar leituras", async () => {
  const db = createTestDb();
  await register(db, belt);
  await register(db, pile);
  const demo = dashboard(db, "demo", 5);
  assert.equal(demo.points.length, 5);
  assert.equal(demo.points.find(p => p.id === belt.id)?.limit, belt.limit);
  assert.ok(demo.points.every(p => p.latest?.simulated && p.series.every(r => Number.isFinite(r.moisture))));
  assert.ok(dashboard(db, "auto", 5).points.every(p => !p.latest));
});

test("a rota de cadastro usa a proteção administrativa", async () => {
  const request = new Request("http://localhost:3000/api/points", {
    method: "POST", headers: { origin: "https://example.org" }, body: JSON.stringify(pile),
  });
  assert.equal((await POST(request)).status, 403);
});
