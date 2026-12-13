import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import next from "next";

const { OREMETRIX_ORIGIN: origin, OREMETRIX_TLS_KEY: key, OREMETRIX_TLS_CERT: cert } = process.env;
if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin || !key || !cert)
  throw new Error("Defina OREMETRIX_ORIGIN (HTTPS, sem barra final), OREMETRIX_TLS_KEY e OREMETRIX_TLS_CERT.");

const url = new URL(origin);
const port = Number(url.port || 443);
const hostname = process.env.OREMETRIX_BIND || "127.0.0.1";
const tls = { key: readFileSync(key), cert: readFileSync(cert), minVersion: "TLSv1.2" };
const app = next({ dev: false, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
const server = createServer(tls, async (req, res) => {
  if (req.headers.host !== url.host) return res.writeHead(421).end();
  res.setHeader("Strict-Transport-Security", "max-age=86400");
  try {
    await handle(req, res);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.requestTimeout = 30000;
server.headersTimeout = 10000;
server.listen(port, hostname, () => console.log("OREMETRIX em", origin));
