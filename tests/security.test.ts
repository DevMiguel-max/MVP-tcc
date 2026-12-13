import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { backup } from "@/lib/backup";
import { getDb } from "@/lib/db";
import { initDatabase } from "@/lib/schema";
import { currentUser, sessionCookie, checkOrigin } from "@/lib/access";
import { authenticate, provision, sessionSeconds } from "@/lib/accounts";
import { readJson } from "@/lib/http";
import { postReading } from "@/lib/api/readings";
import { getDeviceConfig } from "@/lib/api/config";
import { changeDeviceKey, simulatorKey, digest } from "@/lib/security";
import { getPoint, listAlerts, queryReadings } from "@/lib/repo";
import { POST as login, DELETE as logout } from "@/app/api/session/route";
import { GET as dashboard } from "@/app/api/dashboard/route";
import { GET as alerts } from "@/app/api/alerts/route";
import { POST as create, GET as points } from "@/app/api/points/route";
import { GET as history } from "@/app/api/readings/route";
import { POST as fit, GET as calibrations } from "@/app/api/calibration/route";
import { POST as apply } from "@/app/api/calibration/[id]/apply/route";
import { GET as settings, POST as issue, DELETE as revoke } from "@/app/api/settings/api-key/route";
import { BASE, createTestDb, keyOf, reading, req } from "./helpers";

const secret = () => randomBytes(24).toString("hex");
const password = secret();
const call = (method: string, cookie = "", data?: unknown, path = "/") =>
  new Request(BASE + path, { method, headers: { origin: BASE, cookie, "content-type": "application/json" },
    body: data ? JSON.stringify(data) : undefined });

test("migração elimina a credencial global e mantém o vínculo da chave atual", async () => {
  const db = createTestDb();
  const old = secret();
  db.prepare("INSERT INTO settings VALUES ('api_key', ?)").run(old);
  const key = keyOf(db);
  initDatabase(db);
  assert.equal(db.prepare("SELECT 1 FROM settings WHERE key='api_key'").get(), undefined);
  assert.equal((await getDeviceConfig(req("GET","/", { key: old }), db, "esp32-p03")).status, 401);
  assert.equal((await getDeviceConfig(req("GET","/", { key }), db, "esp32-p03")).status, 200);
});

test("a chave fica restrita à placa, à origem e ao intervalo entre emissão e revogação", async () => {
  const db = createTestDb();
  const key = keyOf(db);
  const sim = simulatorKey(db);
  const post = (key: string, params = {}) => postReading(req("POST", "/", { key, body: reading(params) }), db);
  assert.equal((await post(sim)).status, 403);
  assert.equal((await post(key, { simulated: true })).status, 403);
  assert.equal((await post(key, { deviceId: "esp32-c01", pointId: "C-01" })).status, 403);
  assert.equal((await getDeviceConfig(req("GET","/", { key }), db, "esp32-c01")).status, 403);
  assert.equal((await post(sim, { simulated: true })).status, 201);
  db.exec("UPDATE simulator SET expires = 0");
  assert.equal((await post(sim, { simulated: true })).status, 401);
  const replacement = changeDeviceKey(db, "teste", "esp32-p03")!;
  assert.equal((await post(key)).status, 401);
  assert.equal((await post(replacement)).status, 201);
  changeDeviceKey(db, "teste", "esp32-p03", true);
  assert.equal((await post(replacement)).status, 401);
});

test("reenvio com mesmo sampleId não conta três vezes para abrir alerta", async () => {
  const db = createTestDb();
  const key = keyOf(db);
  const body = reading({ sampleId: "a".repeat(32), moisture: 11 });
  const send = () => postReading(req("POST", "/", { key, body }), db);
  assert.equal((await send()).status, 201);
  for (let i = 0; i < 3; i++) assert.equal((await (await send()).json()).duplicate, true);
  assert.equal(queryReadings(db, { order: "asc", limit: 10 }).length, 1);
  assert.equal(listAlerts(db, { limit: 10 }).length, 0);
});

test("bloqueio temporário, senha com sal, expiração e invalidação de sessão", async () => {
  const db = createTestDb();
  await assert.rejects(provision(db, "ana", "admin", "curta"));
  await provision(db, "ana", "admin", password);
  await assert.rejects(provision(db, "ana", "remover"));
  await assert.rejects(provision(db, "ana", "operador", password));
  const now = Date.now();
  for (let i=0; i<5; i++) assert.equal(await authenticate(db, "ana", secret(), now), null);
  assert.equal(await authenticate(db, "ana", password, now), "limited");
  const after = now + 300001;
  const result = await authenticate(db, "ana", password, after);
  assert.ok(result && result !== "limited");
  const request = call("GET", sessionCookie(result.secret));
  assert.equal(currentUser(request, db, after)?.role, "admin");
  assert.equal(currentUser(request, db, after + sessionSeconds * 1000), undefined);
  assert.ok(db.prepare("SELECT 1 FROM sessions WHERE hash=?").get(digest(result.secret)));
  const account = db.prepare("SELECT * FROM users").get();
  assert.ok(!JSON.stringify(account).includes(password));
  await provision(db, "ana", "admin", password);
  assert.notDeepEqual(db.prepare("SELECT * FROM users").get(), account);
  assert.equal(currentUser(request, db, after), undefined);
});

test("corpo excessivo, tipo incorreto e origens não autorizadas são recusados", async () => {
  for (const [request, status] of [
    [call("POST", "", { field: "a".repeat(16384) }), 413],
    [new Request(BASE, { method: "POST", body: "{}" }), 415],
  ] as const) {
    const result = await readJson(request);
    assert.ok(!result.ok);
    assert.equal(result.res.status, status);
  }
  const origin = process.env.OREMETRIX_ORIGIN;
  try {
    process.env.OREMETRIX_ORIGIN = "https://sensor.example";
    assert.equal(checkOrigin(call("POST"))?.status, 403);
    assert.match(sessionCookie(secret()), /^__Host-oremetrix=.*HttpOnly; SameSite=Strict; Max-Age=28800; Secure$/);
  } finally {
    if (origin) process.env.OREMETRIX_ORIGIN = origin;
    else delete process.env.OREMETRIX_ORIGIN;
  }
});

test("as rotas verificam a sessão, os três perfis e o registro de alterações sem expor chaves", async t => {
  const dir = mkdtempSync(join(tmpdir(), "oremetrix-"));
  process.env.OREMETRIX_DB_PATH = join(dir, "test.db");
  delete process.env.OREMETRIX_ORIGIN;
  const db = getDb();
  t.after(() => {
    (db as unknown as Database.Database).close();
    rmSync(dir, { recursive: true });
  });
  for (const handler of [dashboard, alerts, points, history, calibrations, settings])
    assert.equal((await handler(call("GET"))).status, 401);
  const sessions: Record<string,string> = {};
  for (const role of ["admin","operador","visualizador"]) {
    await provision(db, role, role, password);
    const res = await login(call("POST", "", { username: role, password }));
    assert.equal(res.status, 200);
    sessions[role] = res.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await dashboard(call("GET", sessions[role]))).status, 200);
  }
  const { admin, operador, visualizador } = sessions;
  const csv = (cookie: string) => history(call("GET", cookie, undefined, "/?format=csv"));
  assert.equal((await csv(visualizador)).status, 403);
  assert.equal((await csv(operador)).status, 200);
  assert.equal((await settings(call("GET", operador))).status, 403);
  assert.equal((await issue(call("POST", operador))).status, 403);
  const device = { deviceId: "esp32-p03" };
  const issued = await issue(call("POST", admin, device));
  const { key } = await issued.json();
  assert.match(key, /^esp_/);
  const state = await (await settings(call("GET", admin))).text();
  assert.ok(!state.includes(key) && !state.includes(digest(key)));
  assert.equal((await revoke(call("DELETE", admin, device))).status, 200);
  const point = { name: "Teste", kind: "pilha", id: "P-10", deviceId: "esp32-p10" };
  assert.equal((await create(call("POST", operador, point))).status, 403);
  assert.equal(getPoint(db, "P-10"), null);
  assert.equal((await create(call("POST", admin, point))).status, 201);
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE actor='admin' AND action='Ponto criado'").get());
  const data = { pointId: point.id, pairs: [1,2,3].map(raw => ({ raw, moisture: raw })) };
  assert.equal((await fit(call("POST", visualizador, data))).status, 403);
  const { id } = await (await fit(call("POST", operador, data))).json();
  const ctx = { params: Promise.resolve({ id: String(id) }) };
  assert.equal((await apply(call("POST", operador), ctx)).status, 409);
  assert.equal((await apply(call("POST", operador, undefined, "/?force=1"), ctx)).status, 403);
  assert.equal((await apply(call("POST", admin, undefined, "/?force=1"), ctx)).status, 200);
  assert.equal((await logout(call("DELETE", admin))).status, 200);
  assert.equal((await dashboard(call("GET", admin))).status, 401);
});

test("cópias verificadas preservam pontos, excluem sessões e só rotacionam as automáticas", async t => {
  const dir = mkdtempSync(join(tmpdir(), "oremetrix-"));
  const db = new Database(join(dir, "db.sqlite"));
  delete process.env.OREMETRIX_BACKUP_DIR;
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  db.pragma("journal_mode=WAL");
  initDatabase(db);
  db.exec("INSERT INTO users VALUES ('ana','admin','sal','hash'); INSERT INTO sessions VALUES ('hash','ana',123)");
  simulatorKey(db);
  const manual = await backup(db);
  for (let day = 1; day <= 9; day++) await backup(db, true, Date.UTC(2026, 9, day));
  assert.equal(readdirSync(join(dir, "backups")).length, 8);
  if (process.platform !== "win32") assert.equal(statSync(manual).mode & 0o777, 0o600);
  const copy = new Database(manual, { readonly: true });
  try {
    assert.equal(copy.prepare("SELECT * FROM points").all().length, 3);
    assert.equal(copy.prepare("SELECT * FROM sessions").all().length, 0);
    assert.equal(copy.prepare("SELECT * FROM simulator").all().length, 0);
    assert.equal(db.prepare("SELECT * FROM sessions").all().length, 1);
    assert.equal(copy.pragma("integrity_check", { simple: true }), "ok");
  } finally { copy.close(); }
});

test("restauração conserva os dados, invalida credenciais antigas e nunca sobrescreve o destino", async t => {
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "oremetrix-restore-"));
  const db = new Database(join(dir, "online.db"));
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  initDatabase(db);
  const key = changeDeviceKey(db, "teste", "esp32-p03")!;
  const body = reading({ sampleId: "1".repeat(32) });
  assert.equal((await postReading(req("POST", "/", { key, body }), db)).status, 201);
  await provision(db, "ana", "admin", password);
  const copy = await backup(db);
  const target = join(dir, "restored.db");
  const run = () => spawnSync(process.execPath, ["--import", "tsx", "scripts/restore.ts", copy, target], { encoding: "utf8" });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(run().status, 1);
  const restored = new Database(target, { readonly: true });
  try {
    for (const table of ["points", "readings", "receipts", "calibrations", "alerts"]) {
      const sql = "SELECT * FROM " + table + " ORDER BY rowid";
      assert.deepEqual(restored.prepare(sql).all(), db.prepare(sql).all());
    }
    assert.equal(restored.prepare("SELECT * FROM users").all().length, 0);
    assert.equal((await getDeviceConfig(req("GET", "/", { key }), restored, "esp32-p03")).status, 401);
    assert.equal((await getDeviceConfig(req("GET", "/", { key }), db, "esp32-p03")).status, 200);
  } finally { restored.close(); }
});
