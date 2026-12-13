"use client";

import { useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import { accuracy } from "@/lib/accuracy";

const blank = () => ({ measured: "", reference: "" });
const fields = ["measured", "reference"] as const;
const titles = { measured: "Sensor (%)", reference: "Estufa (%)" };
const number = (text: string) => /^\d+(?:[.,]\d+)?$/.test(text.trim()) ? Number(text.replace(",", ".")) : NaN;
const format = (n: number, digits = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function Validation() {
  const [rows, setRows] = useState([blank(), blank(), blank()]);
  const [batch, setBatch] = useState("");
  const samples = rows.map(r => ({ measured: number(r.measured), reference: number(r.reference) }));
  const results = accuracy(samples);
  return (
    <section className="validation">
      <p className="text-sm text-slate-400 mb-5">
        Compare o sensor e a estufa na mesma amostra. Use amostras que ficaram fora da calibração.
        Os dados ficam apenas nesta tela. Salve o relatório antes de sair.
      </p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="card">
          <label className="text-sm">Identificação do ensaio
            <input placeholder="Ponto, lote e data" className="block w-full mt-1 mb-5" value={batch}
              onChange={e => setBatch(e.target.value)}/>
          </label>
          <div className="comparison text-xs text-slate-400 mb-2">
            <span>Nº</span><span>Sensor (%)</span><span>Estufa (%)</span>
          </div>
          {rows.map((row, i) => <div className="comparison mb-2" key={i}>
            <span className="text-xs text-slate-400">{i+1}</span>
            {fields.map(field => <input key={field} aria-label={titles[field] + " amostra " + (i+1)}
              value={row[field]} inputMode="decimal" placeholder="0,00"
              onChange={e => setRows(rows.map((r, j) => i === j ? { ...r, [field]: e.target.value } : r))}/>)}
            <button aria-label={"Remover amostra " + (i+1)} disabled={rows.length <= 2}
              className="text-slate-400 disabled:opacity-30 hover:text-red-400"
              onClick={() => setRows(rows.filter((_, j) => i !== j))}><Trash2 size={16}/></button>
          </div>)}
          <button onClick={() => setRows([...rows, blank()])} className="text-sm text-accent mt-4 flex items-center gap-1">
            <Plus size={16}/>Adicionar amostra
          </button>
        </div>
        <div className="card">
          <h2 className="font-display font-semibold text-lg">Validação experimental</h2>
          {!results ? <p className="text-slate-400 text-sm mt-4">Preencha todos os pares com valores de 0 a 100%. Use ao menos duas amostras.</p> :
            <>
              <p className="text-slate-400 text-sm mt-1">{samples.length} amostras · Erros em pontos percentuais (pp)</p>
              <dl className="my-4 text-sm">
                {[
                  ["Erro absoluto médio (MAE)", format(results.mae) + " pp"],
                  ["Raiz do erro quadrático médio (RMSE)", format(results.rmse) + " pp"],
                  ["Viés médio (sensor − estufa)", format(results.bias) + " pp"],
                  ["R² preditivo", results.r2 === null ? "Indefinido" : format(results.r2, 4)],
                ].map(([title,value]) => <div className="flex items-center justify-between gap-4 py-4 border-b border-white/10" key={title}>
                  <dt>{title}</dt><dd className="font-semibold text-accent">{value}</dd>
                </div>)}
              </dl>
              <p className="text-slate-400 text-xs mb-6">
                {results.r2 === null ? "O R² exige valores de referência diferentes." :
                  "O R² preditivo pode ser negativo quando a média das referências prevê melhor que o sensor."}
              </p>
              <button className="bg-accent text-navy rounded-lg text-sm font-semibold flex items-center px-4 py-2 gap-2"
                onClick={() => window.print()}><Printer size={16}/>Imprimir ou salvar em PDF</button>
            </>}
        </div>
      </div>
    </section>
  );
}
