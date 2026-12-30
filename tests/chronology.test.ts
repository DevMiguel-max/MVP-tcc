import assert from "node:assert/strict";
import { test } from "node:test";
import { postReading } from "@/lib/api/readings";
import { dashboard } from "@/lib/dashboard";
import { getOpenAlert, queryReadings } from "@/lib/repo";
import { initDatabase } from "@/lib/schema";
import { createTestDb, keyOf, reading, req } from "./helpers";

const now = Date.UTC(2026, 10, 11);

function bench() {
  const db = createTestDb();
  const key = keyOf(db);
  const view = (at = now + 100) => dashboard(db, "hardware", 5, at).points.find(p => p.id === "P-03")!;
  async function send(ts: number, moisture: number, received = now, sampleId?: string) {
    const res = await postReading(req("POST", "/", { key, body: reading({ ts, moisture, sampleId }) }), db, received);
    assert.ok(res.ok);
    return res.json();
  }
  return { db, view, send };
}

test("relógio +5 min fica no histórico, retomada usa o relógio correto", async () => {
  const { db, view, send } = bench();
  for (let i = 0; i < 3; i++) assert.equal((await send(now + 300000 + i, 10)).timing, "clock");
  assert.equal(view().latest, null);
  assert.equal(view().clockSkew, true);
  for (let i = 0; i < 3; i++) await send(now + i, 7);
  assert.equal(view().open, false);
  assert.equal(view().latest?.moisture, 7);
  assert.equal(view().series.length, 3);
  assert.equal(queryReadings(db, { limit: 10, order: "asc" }).length, 6);
});

test("hora original, normalização e deduplicação sobrevivem à reinicialização", async () => {
  const { db, send, view } = bench();
  const id = "a".repeat(32);
  await send(0, 11, now, id);
  initDatabase(db);
  assert.equal((await send(0, 11, now + 4000, id)).duplicate, true);
  const rows = queryReadings(db, { limit: 10, order: "asc" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].deviceTs, 0);
  assert.equal(rows[0].ts, now);
  assert.equal(rows[0].receivedAt, now);
  assert.equal(view().latest, null);
});

test("atraso, empate e retrocesso não renovam sinal nem encerram alerta", async () => {
  const { db, send, view } = bench();
  for (const i of [0, 1, 2]) await send(now + i, 10);
  assert.equal((await send(now + 2, 6)).timing, "out_of_order");
  assert.equal((await send(now + 1, 6)).timing, "out_of_order");
  assert.equal((await send(now - 30000, 6, now + 20000)).timing, "backlog");
  assert.ok(getOpenAlert(db, "P-03", false));
  assert.equal(view(now + 20001).stale, true);
  assert.equal(view(now + 20001).latest?.moisture, 10);
});

test("picos separados por queda de sinal não são consecutivos", async () => {
  const { send, view } = bench();
  await send(now, 10);
  await send(now + 1, 10);
  await send(now + 20000, 10, now + 20000);
  assert.equal(view(now + 20000).open, false);
});
