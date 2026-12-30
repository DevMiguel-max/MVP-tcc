"use client";

import { useState, useEffect } from "react";
import { useRole } from "@/components/AccessGate";
import { SimulatedBadge } from "@/components/SimulatedBadge";
import { integrityLabel } from "@/lib/integrity";
import type { Reading } from "@/lib/types";

interface PointOption {
  id: string;
  name: string;
}

export default function HistoricoPage() {
  const canExport = useRole() !== "visualizador";
  const [points, setPoints] = useState<PointOption[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [selectedPoint, setSelectedPoint] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);

  const [source, setSource] = useState("");
  const [pointsError, setPointsError] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [more, setMore] = useState(false);

  // Carrega pontos
  useEffect(() => {
    fetch("/api/points")
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: { points: PointOption[] }) => { setPoints(d.points); setPointsError(false); })
      .catch(() => setPointsError(true));
  }, [refresh]);

  const params = new URLSearchParams();
  if (selectedPoint) params.set("pointId", selectedPoint);
  if (source) params.set("source", source);
  if (from) params.set("from", String(new Date(from).getTime()));
  if (to) params.set("to", String(new Date(to).getTime() + 59999));
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/readings?limit=1001&order=desc&${query}`, { signal: controller.signal })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        if (controller.signal.aborted) return;
        setMore(data.readings.length > 1000);
        setReadings(data.readings.slice(0, 1000));
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setReadings([]);
        setError(err instanceof TypeError ? "Falha de conexão. Tente novamente." : err.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, refresh]);

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-accent mb-6">Histórico de Leituras</h1>

      {pointsError && <p role="alert" className="notice warn">Falha ao carregar os pontos. Clique em Buscar para tentar novamente.</p>}
      {/* Filtros */}
      <div className="card mb-6">
        <div className="flex flex-wrap gap-4 items-end">
          <div>
            <label htmlFor="point-select" className="block text-xs text-slate-400 mb-1">
              Ponto
            </label>
            <select
              id="point-select"
              value={selectedPoint}
              onChange={(e) => setSelectedPoint(e.target.value)}
              className="bg-navy-700 border border-white/15 rounded-lg px-3 py-2 text-sm text-slate-100 min-w-[160px]"
            >
              <option value="">Todos</option>
              {points.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="origin" className="block text-xs text-slate-400 mb-1">Origem</label>
            <select id="origin" value={source} onChange={e => setSource(e.target.value)}
              className="bg-navy-700 border border-white/15 rounded-lg px-3 py-2 text-sm">
              <option value="">Todas</option>
              <option value="hardware">Hardware</option>
              <option value="simulated">Simulador</option>
            </select>
          </div>
          <div>
            <label htmlFor="from-date" className="block text-xs text-slate-400 mb-1">
              De
            </label>
            <input
              id="from-date"
              type="datetime-local"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="bg-navy-700 border border-white/15 rounded-lg px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="to-date" className="block text-xs text-slate-400 mb-1">
              Até
            </label>
            <input
              id="to-date"
              type="datetime-local"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="bg-navy-700 border border-white/15 rounded-lg px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <button
            onClick={() => setRefresh(n => n + 1)}
            disabled={loading}
            className="bg-accent hover:bg-accent-dark text-navy font-semibold px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {loading ? "Buscando…" : "Buscar"}
          </button>
          {canExport && <button
            onClick={() => { window.location.href = `/api/readings?format=csv&details=1&${query}`; }}
            disabled={loading || readings.length === 0}
            className="border border-accent/50 text-accent hover:bg-accent/10 font-semibold px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-30"
          >
            Exportar CSV
          </button>}
        </div>
      </div>

      {/* Tabela */}
      <div className="card overflow-x-auto">
        {loading ? <p role="status">Buscando leituras…</p> : error ?
          <p role="alert" className="danger">{error}</p> : readings.length === 0 ? (
          <p className="text-center text-slate-500 py-8">Nenhuma leitura encontrada.</p>
        ) : (
          <>
            <div className="text-xs text-slate-400 mb-3">{more ? "Exibindo as 1.000 leituras mais recentes." + (canExport ? " O CSV inclui todo o período filtrado." : "") : readings.length + " leituras"}</div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ponto</th>
                  <th>Data/Hora</th><th>Recebimento e tempo</th>
                  <th>Umidade (%)</th>
                  <th>Placa / cálculo (%)</th>
                  <th>Ajuste placa / servidor (ms)</th>
                  <th>Raw</th>
                  <th>Temp (°C)</th>
                  <th>Origem</th>
                </tr>
              </thead>
              <tbody>
                {readings.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.pointId}</td>
                    <td>{new Date(r.ts).toLocaleString("pt-BR")}
                      {r.deviceTs !== null && r.deviceTs !== r.ts && <div>Placa (ms) {r.deviceTs}</div>}
                    </td>
                    <td>{new Date(r.receivedAt).toLocaleString("pt-BR")} · {{
                      live: "Em tempo", clock: "Relógio", backlog: "Atrasada", out_of_order: "Fora de ordem", legacy: "Legado",
                    }[r.timing]}</td>
                    <td className="font-mono">{r.moisture.toFixed(2)}</td>
                    <td>{r.declared.toFixed(2)} / {r.calculated?.toFixed(2) ?? "—"}
                      <div>{integrityLabel[r.integrity]}{r.divergent && r.integrity !== "divergent" && " · divergente"}</div>
                    </td>
                    <td>{r.firmwareVersion ?? "—"} / {r.serverVersion ?? "—"}</td>
                    <td className="font-mono text-slate-400">{r.raw.toFixed(1)}</td>
                    <td>{r.tempC !== null ? r.tempC.toFixed(1) : "—"}</td>
                    <td>{r.simulated ? <SimulatedBadge /> : <span className="text-xs text-slate-400">Hardware</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}
