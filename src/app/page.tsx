"use client";

import { useState } from "react";
import { ChevronDown, Cpu, FlaskConical, Radio, WifiOff, Play, TriangleAlert } from "lucide-react";
import type { Dashboard, Source } from "@/lib/dashboard";
import { usePolling } from "@/hooks/usePolling";
import { PointCard } from "@/components/PointCard";
import { MoistureChart } from "@/components/MoistureChart";
import { AlertBar } from "@/components/AlertBar";
import { SimulatedBadge } from "@/components/SimulatedBadge";

export default function DashboardPage() {
  const [minutes, setMinutes] = useState(5);
  const [source, setSource] = useState<Source | "auto">("auto");
  const [selected, setSelected] = useState("");
  const { data, error } = usePolling<Dashboard>(`/api/dashboard?source=${source}&minutes=${minutes}`);
  const select = (id: string) => setSelected(id === selected ? "" : id);
  const change = (s: typeof source) => {
    setSelected("");
    setSource(s);
  };

  if (!data) return <div className="card blank" role="status">
    {error ? "Falha de conexão. Tentando novamente…" : "Carregando pontos de medição…"}
  </div>;

  const demo = data.source === "demo";
  const simulated = data.source !== "hardware";
  const online = error ? 0 : data.points.filter(p => p.latest && !p.stale).length;
  const empty = data.points.every(p => !p.latest);
  const pending = source !== "auto" && data.source !== source;
  return (
    <>
      <div className="title-row">
        <div>
          <h1>Monitoramento de umidade</h1>
          <div className="subtitle">
            <span className={online ? "normal" : ""}>{online ? <Radio size={16}/> : <WifiOff size={16}/>}
              {error ? "Sem conexão" : online + " de " + data.points.length + (simulated ? " pontos simulados recentes" : " pontos ativos")}</span>
            <span>Minério de ferro</span>
          </div>
        </div>
        <div className="source">
          {simulated && <SimulatedBadge/>}
          <label>
            {simulated ? <FlaskConical size={16}/> : <Cpu size={16}/>}
            <select aria-label="Origem das leituras" value={source} onChange={e => change(e.target.value as typeof source)}>
              <option value="auto">{source === "auto" ? simulated ? "Auto · Simulador" : "Auto · Hardware" : "Automático"}</option>
              <option value="hardware">Hardware</option>
              <option value="simulated">Simulador</option>
              <option value="demo">Demonstração</option>
            </select>
            <ChevronDown size={16}/>
          </label>
        </div>
      </div>
      {error && <p role="alert" className="notice warn">Conexão perdida. Exibindo os últimos dados recebidos.</p>}
      {simulated && data.hardwareAlerts > 0 && <button className="notice danger" onClick={() => change("hardware")}>
        <TriangleAlert size={16}/>Há alertas no hardware. Ver medições
      </button>}
      {pending ? <div className="card blank" role="status">{error ? "Origem indisponível. Tentando novamente…" : "Carregando origem…"}</div> : <>
      {empty && !error && <div className="notice">
        <span>{simulated ? "Inicie o simulador com npm run sim." : "Aguardando a primeira leitura do ESP32."}</span>
        <button onClick={() => change("demo")}><Play size={14}/>Ver demonstração</button>
      </div>}
      {demo && <div className="notice">
        <span>Demonstração com dados simulados. Nenhuma leitura será gravada.</span>
        <button onClick={() => change("auto")}>Sair da demonstração</button>
      </div>}
      <div className="stations">
        {data.points.map((p,i) => <PointCard key={p.id} point={p} index={i} offline={error}
          selected={selected === p.id} select={() => select(p.id)}/>)}
      </div>
      <div className="details">
        <MoistureChart data={data} selected={selected} select={select} minutes={minutes} onMinutes={setMinutes}/>
        <AlertBar data={data} offline={error}/>
      </div>
      </>}
    </>
  );
}
