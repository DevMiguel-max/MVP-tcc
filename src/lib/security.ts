import { createHash, randomBytes } from "node:crypto";
import { audit, withTransaction } from "./repo";
import type { Db } from "./types";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("base64url");

export function changeDeviceKey(db: Db, actor: string, deviceId: string, revoke = false) {
  return withTransaction(db, () => {
    db.prepare("DELETE FROM device_keys WHERE device_id = ?").run(deviceId);
    const key = revoke ? null : "esp_" + token();
    if (key) db.prepare("INSERT INTO device_keys (device_id, hash, issued_at) VALUES (?, ?, ?)")
      .run(deviceId, digest(key), Date.now());
    audit(db, actor, revoke ? "Chave revogada" : "Chave emitida", deviceId);
    return key;
  });
}

export function simulatorKey(db: Db) {
  const key = "sim_" + token();
  db.prepare("INSERT OR REPLACE INTO simulator (id, hash, expires) VALUES (1, ?, ?)")
    .run(digest(key), Date.now() + 8 * 3600_000);
  return key;
}

export function credential(req: Request, db: Db) {
  const value = req.headers.get("x-api-key");
  if (!value || value.length !== 47) return null;
  const hash = digest(value);
  if (value.startsWith("sim_") && db.prepare("SELECT 1 FROM simulator WHERE hash = ? AND expires > ?").get(hash, Date.now()))
    return { simulated: true, deviceId: null };
  const row = db.prepare("SELECT device_id FROM device_keys WHERE hash = ?").get(hash) as { device_id: string } | undefined;
  return row ? { simulated: false, deviceId: row.device_id } : null;
}
