"use client";

import { useState } from "react";
import { KeyRound, History } from "lucide-react";
import { PointSettings } from "@/components/PointSettings";
import { usePolling } from "@/hooks/usePolling";

type Settings = {
  devices: { deviceId: string; issuedAt: number | null }[];
  events: { at: number; actor: string; action: string; target: string }[];
  backup: string | null;
  lastSimulation: number | null;
};
const endpoint = "/api/settings/api-key";
const date = (ms: number) => new Date(ms).toLocaleString("pt-BR");

export default function ConfiguracoesPage() {
  const [revision, refresh] = useState(0);
  const { data, error } = usePolling<Settings>(endpoint + "?v=" + revision, 15000);
  const [key, setKey] = useState<{deviceId: string; key: string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function change(deviceId: string, revoke: boolean, active: boolean) {
    if ((active || key) && !window.confirm((revoke ? "Revogar" : "Emitir") + " chave de " + deviceId +
      "? A chave anterior deste ESP32 perderá a validade. Salve qualquer chave visível antes de continuar.")) return;
    setBusy(true);
    setMessage("");
    setKey(null);
    try {
      const response = await fetch(endpoint, {
        method: revoke ? "DELETE" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.message); return; }
      if (revoke) setMessage("Chave de " + deviceId + " revogada.");
      else setKey(result);
    } catch { setMessage("Falha de comunicação. Confira o estado da chave antes de tentar novamente."); }
    finally { setBusy(false); refresh(n => n + 1); }
  }

  return <>
    <h1 className="mb-6">Configurações</h1>
    <PointSettings onChange={() => refresh(n => n + 1)}/>
    <section className="card mb-6">
      <div className="section-head"><h2><KeyRound size={20}/>Chaves dos dispositivos</h2></div>
      <p className="muted text-sm mt-2">Cada chave pertence a um ESP32. A troca interrompe o envio até atualizar a placa.</p>
      {error && <p role="alert" className="danger mt-4">Falha ao atualizar os dados. Tentando novamente…</p>}
      {message && <p role="status" className="notice mt-4">{message}</p>}
      {data?.devices.map(d => <div key={d.deviceId} className="mt-4 pt-4 border-t border-white/10">
        <div className="flex justify-between flex-wrap gap-3 items-center">
          <div className="text-sm break-all"><b>{d.deviceId}</b>
            <p className="text-xs muted mt-1">{d.issuedAt ? "Emitida em " + date(d.issuedAt) : "Sem chave"}</p>
          </div>
          <div className="flex gap-4 text-sm">
            {d.issuedAt && <button className="danger" disabled={busy || error} onClick={() => change(d.deviceId, true, true)}>Revogar</button>}
            <button className="text-accent" disabled={busy || error} onClick={() => change(d.deviceId, false, !!d.issuedAt)}>
              {d.issuedAt ? "Trocar chave" : "Emitir chave"}</button>
          </div>
        </div>
        {key?.deviceId === d.deviceId && <div className="point-confirmation" role="status">
          <p>Guarde esta chave agora em <b>API_KEY</b> no arquivo privado <code>secrets.h</code>. Ela só aparece nesta emissão.</p>
          <code className="break-all select-all">{key.key}</code>
          <button className="text-accent text-left" onClick={() => setKey(null)}>Já guardei, ocultar</button>
        </div>}
      </div>)}
    </section>
    <section className="card mb-6">
      <h2 className="font-display text-lg font-semibold">Simulador</h2>
      <p className="muted text-sm mt-2">{!data || error ? "Atualizando estado…" : data.lastSimulation
        ? "Última leitura simulada recebida em " + date(data.lastSimulation)
        : "Nenhuma leitura simulada registrada."}</p>
      <p className="muted text-sm mt-2">Para iniciar no servidor, execute <code>npm run sim</code> ou <code>npm run sim:alert</code>.</p>
    </section>
    <section className="card mb-6">
      <div className="section-head"><h2><History size={20}/>Atividade recente</h2></div>
      <p className="mt-2 text-sm muted">Cópia automática (UTC) · {data?.backup ?? "aguardando confirmação"}</p>
      {data?.events.map((e, i) => <div key={i} className="flex flex-wrap gap-x-4 gap-y-1 text-sm mt-3 border-t border-white/10 pt-3 break-all">
        <time className="muted">{date(e.at)}</time><b>{e.actor}</b><span>{e.action}</span><span className="muted">{e.target}</span>
      </div>)}
    </section>
  </>;
}
