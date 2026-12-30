import { withTransaction } from "./repo";
import type { Db, PointKind } from "./types";
import { DEFAULT_CAL, DEFAULT_LIMIT } from "./defaults";

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS points (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pilha','correia')),
  device_id TEXT NOT NULL UNIQUE,
  limit_pct REAL NOT NULL DEFAULT ${DEFAULT_LIMIT},
  cal_a REAL NOT NULL,
  cal_b REAL NOT NULL,
  cal_r2 REAL,
  cal_updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id TEXT NOT NULL REFERENCES points(id),
  device_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  raw REAL NOT NULL,
  temp_c REAL,
  moisture REAL NOT NULL,
  simulated INTEGER NOT NULL DEFAULT 0 CHECK (simulated IN (0,1))
);
CREATE INDEX IF NOT EXISTS idx_readings_point_ts ON readings(point_id, ts);
CREATE INDEX IF NOT EXISTS idx_readings_source_ts ON readings(point_id, simulated, ts);
CREATE INDEX IF NOT EXISTS idx_readings_ts ON readings(ts);
CREATE INDEX IF NOT EXISTS idx_readings_simulator ON readings(id) WHERE simulated=1;

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id TEXT NOT NULL REFERENCES points(id),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  moisture REAL NOT NULL,
  limit_pct REAL NOT NULL,
  simulated INTEGER NOT NULL DEFAULT 0 CHECK (simulated IN (0,1))
);
-- Substitui o índice antigo somente depois de garantir unicidade por origem.
CREATE UNIQUE INDEX IF NOT EXISTS idx_alerts_open_source ON alerts(point_id, simulated) WHERE resolved_at IS NULL;
DROP INDEX IF EXISTS idx_alerts_one_open;

CREATE TABLE IF NOT EXISTS calibrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id TEXT NOT NULL REFERENCES points(id),
  created_at INTEGER NOT NULL,
  a REAL NOT NULL,
  b REAL NOT NULL,
  r2 REAL NOT NULL,
  n INTEGER NOT NULL,
  pairs_json TEXT NOT NULL,
  applied_at INTEGER
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin','operador','visualizador')),
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS attempts (
  subject TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS device_keys (
  device_id TEXT PRIMARY KEY REFERENCES points(device_id),
  hash TEXT UNIQUE NOT NULL,
  issued_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS simulator (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hash TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS receipts (
  device_id TEXT NOT NULL,
  sample_id TEXT NOT NULL,
  reading_id INTEGER NOT NULL REFERENCES readings(id) ON DELETE CASCADE,
  PRIMARY KEY (device_id, sample_id)
);
DELETE FROM settings WHERE key = 'api_key';
`;

export const EXAMPLE_POINTS: { id: string; name: string; kind: PointKind; deviceId: string }[] = [
  { id: "P-01", name: "Pilha 1", kind: "pilha", deviceId: "esp32-p01" },
  { id: "P-03", name: "Pilha 2", kind: "pilha", deviceId: "esp32-p03" },
  { id: "C-01", name: "Correia 1", kind: "correia", deviceId: "esp32-c01" },
];

// Colunas novas são opcionais. Linhas existentes não ganham hora ou confiança inventada.
function addColumns(db: Db, table: string, definitions: string[]) {
  const existing = db.prepare("PRAGMA table_info(" + table + ")").all() as { name: string }[];
  for (const def of definitions) {
    if (!existing.some(c => c.name === def.split(" ")[0])) db.exec("ALTER TABLE " + table + " ADD COLUMN " + def);
  }
}

/** Migração atômica. A credencial global antiga perde a validade. */
export function initDatabase(db: Db): void {
  withTransaction(db, () => {
    db.exec(SCHEMA_SQL);
    addColumns(db, "readings", [
      "device_ts INTEGER", "timing TEXT", "declared REAL", "calculated REAL",
      "firmware_version INTEGER", "server_version INTEGER", "integrity TEXT", "divergent INTEGER",
    ]);
    addColumns(db, "alerts", ["kind TEXT", "confirmed_at INTEGER"]);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_live_readings ON readings(point_id, simulated, ts, id) WHERE timing='live';
      CREATE INDEX IF NOT EXISTS idx_recent_fault ON readings(point_id, simulated, id) WHERE timing <> 'live';`);
    const insert = db.prepare(
      `INSERT OR IGNORE INTO points (id, name, kind, device_id, limit_pct, cal_a, cal_b)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of EXAMPLE_POINTS) {
      insert.run(p.id, p.name, p.kind, p.deviceId, DEFAULT_LIMIT, DEFAULT_CAL.a, DEFAULT_CAL.b);
    }
  });
}
