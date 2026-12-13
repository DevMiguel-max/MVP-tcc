"use client";

import { useState, useEffect } from "react";

import { PointSettings } from "@/components/PointSettings";

export default function ConfiguracoesPage() {
  const [apiKey, setApiKey] = useState<string>("");
  const [showKey, setShowKey] = useState(false);
  const [simRunning, setSimRunning] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const accessKey = async (copy: boolean) => {
    if (showKey && !copy) {
      setShowKey(false);
      setApiKey("");
      return;
    }
    try {
      const res = await fetch("/api/settings/api-key", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.apiKey) {
        setMessage({ type: "err", text: data.message ?? "Chave indisponível." });
        return;
      }
      if (copy) {
        await navigator.clipboard.writeText(data.apiKey);
        setMessage({ type: "ok", text: "Chave copiada!" });
      } else {
        setApiKey(data.apiKey);
        setShowKey(true);
        setMessage(null);
      }
    } catch {
      setMessage({ type: "err", text: "Não foi possível acessar a chave ou a área de transferência." });
    }
  };

  // Detectar se o simulador está rodando (se últimas leituras são simuladas e recentes)
  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch("/api/readings?limit=1&order=desc&source=simulated");
        const data = await res.json();
        const recent = data.readings?.filter(
          (r: any) => r.simulated && Date.now() - r.ts < 15000,
        );
        setSimRunning(recent?.length > 0);
      } catch { setSimRunning(false); }
    };
    check();
    const interval = setInterval(check, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-accent mb-6">Configurações</h1>

      <PointSettings />

      {/* Mensagem */}
      {message && (
        <div
          className={`mb-4 p-3 rounded-lg text-sm ${
            message.type === "ok"
              ? "bg-accent/10 text-accent border border-accent/30"
              : "bg-red-500/10 text-red-400 border border-red-500/30"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Simulador */}
      <div className="card mb-6">
        <h2 className="font-display text-lg font-semibold mb-3">Simulador</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className={`status-dot ${simRunning ? "ok" : "sem_dados"}`} />
            <span className="text-sm">
              {simRunning ? "Simulador ativo — leituras chegando" : "Simulador inativo"}
            </span>
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Inicie o simulador com <code className="text-accent">npm run sim</code> em outro terminal.
          Para o cenário de alerta: <code className="text-accent">npm run sim:alert</code>
        </p>
      </div>

      {/* Chave de API */}
      <div className="card mb-6">
        <h2 className="font-display text-lg font-semibold mb-3">Chave de API</h2>
        <div className="flex items-center flex-wrap gap-3">
          <code
            className={`bg-navy-700 px-3 py-2 rounded text-sm font-mono break-all min-w-[130px] flex-1 ${showKey ? "text-slate-200" : "text-transparent select-none"}`}
            style={!showKey ? { textShadow: "0 0 8px rgba(255,255,255,0.3)" } : undefined}
          >
            {showKey ? apiKey : "•".repeat(16)}
          </code>
          <button
            onClick={() => accessKey(false)}
            className="text-sm text-accent hover:text-accent-light transition-colors"
          >
            {showKey ? "Ocultar" : "Mostrar"}
          </button>
          <button
            onClick={() => accessKey(true)}
            className="text-sm text-slate-400 hover:text-slate-200 transition-colors"
          >
            Copiar
          </button>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          Esta chave é usada pelo firmware e pelo simulador no cabeçalho <code>x-api-key</code>.
        </p>
      </div>

    </div>
  );
}
