"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, CircleCheck, CircuitBoard, BriefcaseConveyorBelt, Mountain, Plus } from "lucide-react";
import { DEFAULT_LIMIT } from "@/lib/defaults";
import type { Point, PointKind } from "@/lib/types";
import { pointCreateSchema } from "@/lib/validation";

type Station = Pick<Point, "id" | "deviceId" | "name" | "kind" | "limit">;
const kinds = [
  { value: "pilha", label: "Pilha", Icon: Mountain },
  { value: "correia", label: "Esteira", Icon: BriefcaseConveyorBelt },
] as const;

function suggestIds(kind: PointKind, points: Station[]) {
  const prefix = kind === "pilha" ? "P" : "C";
  const devices = new Set(points.map(p => p.deviceId.toLowerCase()));
  let number = 0;
  for (const p of points) {
    const match = /^([PC])-(\d{1,9})$/.exec(p.id);
    if (match?.[1] === prefix) number = Math.max(number, Number(match[2]));
  }
  let id: string, deviceId: string;
  do {
    const suffix = String(++number).padStart(2, "0");
    id = prefix + "-" + suffix;
    deviceId = "esp32-" + prefix.toLowerCase() + suffix;
  } while (devices.has(deviceId) || points.some(p => p.id === id));
  return { id, deviceId };
}

function parseLimit(value: string) {
  return /^\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.replace(",", ".")) : NaN;
}

async function save(url: string, method: "POST" | "PUT", body: Partial<Station>): Promise<Station> {
  const response = await fetch(url, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "Não foi possível salvar o ponto.");
  return data.point;
}

function saveError(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
    ? error.message : "Não foi possível confirmar o cadastro. Confira a conexão e atualize a lista.";
}

function NewPoint({ points, onCancel, onCreated }: {
  points: Station[]; onCancel: () => void; onCreated: (point: Station) => void;
}) {
  const [kind, setKind] = useState<PointKind>("pilha");
  const [ids, setIds] = useState(() => suggestIds("pilha", points));
  const [name, setName] = useState("");
  const [limit, setLimit] = useState(String(DEFAULT_LIMIT));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function selectKind(value: PointKind) {
    const current = suggestIds(kind, points);
    const next = suggestIds(value, points);
    setIds({
      id: ids.id === current.id ? next.id : ids.id,
      deviceId: ids.deviceId === current.deviceId ? next.deviceId : ids.deviceId,
    });
    setKind(value);
    setError("");
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const parsed = pointCreateSchema.safeParse({ kind, name, ...ids, limit: parseLimit(limit) });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue.path[0];
      if (field === "limit") setError("Informe um limite maior que 0 e até 100%.");
      else if (field === "name") setError(issue.message);
      else setError((field === "id" ? "Código do ponto. " : "ID do ESP32. ") + issue.message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      onCreated(await save("/api/points", "POST", parsed.data));
    } catch (err) {
      setError(saveError(err));
      setBusy(false);
    }
  }

  return (
    <form id="new-point" onSubmit={submit} className="new-point">
      <fieldset disabled={busy}>
        <legend className="font-display font-semibold text-lg mb-4">Novo ponto de medição</legend>
        <div className="point-fields">
          <div>
            <span className="field-title" id="kind-label">Tipo</span>
            <div className="switches" role="group" aria-labelledby="kind-label">
              {kinds.map(({value, label, Icon}) => (
                <button type="button" key={value} aria-pressed={kind === value} onClick={() => selectKind(value)}>
                  <Icon size={16}/>{label}
                </button>
              ))}
            </div>
          </div>
          <label>Nome do ponto
            <input required maxLength={60} value={name} onChange={e => setName(e.target.value)}
              placeholder={kind === "pilha" ? "Ex. Pilha Norte" : "Ex. Esteira de saída"} />
          </label>
          <label>Limite de umidade (%)
            <input required inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} />
          </label>
          <label>Código do ponto
            <input required maxLength={32} value={ids.id} spellCheck={false}
              onChange={e => setIds({ ...ids, id: e.target.value.toUpperCase() })} />
          </label>
          <label>ID do ESP32
            <input required maxLength={64} value={ids.deviceId} spellCheck={false}
              onChange={e => setIds({ ...ids, deviceId: e.target.value })} />
          </label>
        </div>
        <p className="text-xs text-slate-400 mt-4">Confira os dois identificadores antes de cadastrar. Eles devem coincidir com os do firmware e ficam fixos após o cadastro.</p>
        {error && <p role="alert" className="danger text-sm mt-4">{error}</p>}
        <div className="flex justify-end items-center gap-4 mt-5">
          <button type="button" className="text-sm text-slate-300 hover:text-white" onClick={onCancel}>Cancelar</button>
          <button type="submit" className="point-primary">{busy ? "Cadastrando…" : "Cadastrar ponto"}</button>
        </div>
      </fieldset>
    </form>
  );
}

function PointRow({ point, onChange }: { point: Station; onChange: () => void }) {
  const [name, setName] = useState(point.name);
  const [limit, setLimit] = useState(String(point.limit));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const { Icon, label } = kinds[point.kind === "pilha" ? 0 : 1];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const value = parseLimit(limit);
    if (!name.trim() || !Number.isFinite(value) || value <= 0 || value > 100) {
      setError("Informe o nome e um limite maior que 0 e até 100%.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const updated = await save("/api/points/" + point.id, "PUT", { name: name.trim(), limit: value });
      setName(updated.name);
      setLimit(String(updated.limit));
      setSaved(true);
      onChange();
    } catch (err) {
      setError(saveError(err));
    } finally {
      setBusy(false);
    }
  }

  return <form className="point-row" aria-label={"Editar " + point.id} onSubmit={submit}
    onChange={() => { setError(""); setSaved(false); }}>
    <div className="point-identity">
      <Icon size={20} className="text-accent shrink-0"/>
      <div><b>{point.id}</b> · {label}<span>{point.deviceId}</span></div>
    </div>
    <label>Nome
      <input id={"name-" + point.id} maxLength={60} required value={name} disabled={busy} onChange={e => setName(e.target.value)} />
    </label>
    <label>Limite (%)
      <input id={"limit-" + point.id} inputMode="decimal" required value={limit} disabled={busy} onChange={e => setLimit(e.target.value)} />
    </label>
    <button type="submit" disabled={busy} className="point-save">{busy ? "Salvando…" : "Salvar"}</button>
    {error && <span role="alert" className="danger text-sm col-span-full">{error}</span>}
    {saved && <span role="status" className="text-accent text-sm col-span-full">Ponto {point.id} atualizado.</span>}
  </form>;
}

export function PointSettings({ onChange }: { onChange: () => void }) {
  const [points, setPoints] = useState<Station[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<Station | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch("/api/points", { cache: "no-store", signal: controller.signal })
      .then(res => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then(data => setPoints(data.points))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [retry]);

  return <section className="card point-settings mb-6">
    <div className="section-head">
      <h2><CircuitBoard size={20}/>Pontos de medição</h2>
      {points && !adding && <button className="point-primary" onClick={() => { setAdding(true); setCreated(null); }}>
        <Plus size={17}/>Novo ponto
      </button>}
    </div>
    {failed ? <p role="alert" className="text-sm mt-4">Não foi possível carregar os pontos.{" "}
      <button className="text-accent" onClick={() => setRetry(n => n+1)}>Tentar novamente</button>
    </p> : !points && <p className="mt-4 text-sm text-slate-400">Carregando…</p>}
    {adding && points && <NewPoint points={points} onCancel={() => setAdding(false)}
      onCreated={p => {
        setPoints([p, ...points]);
        setCreated(p);
        onChange();
        setAdding(false);
      }}/>}
    {created && <div className="point-confirmation">
      <p role="status" className="flex items-center gap-2 text-accent font-semibold"><CircleCheck size={17}/>Ponto {created.id} cadastrado com sucesso.</p>
      <p>Para receber leituras, use estes valores em <code>firmware/src/config.h</code> e emita a chave do ESP32 abaixo. Configure o HTTPS antes de gravar o firmware.</p>
      <code>#define POINT_ID "{created.id}"<br/>#define DEVICE_ID "{created.deviceId}"</code>
      <p>Os coeficientes iniciais são ilustrativos. Calibre o sensor antes de usar as medições.</p>
      <Link href={"/calibracao?pointId=" + created.id} className="inline-flex items-center gap-2 text-accent font-medium">
        Calibrar {created.id}<ArrowRight size={15}/>
      </Link>
    </div>}
    {points?.map(p => <PointRow key={p.id} point={p} onChange={onChange}/>)}
  </section>;
}
