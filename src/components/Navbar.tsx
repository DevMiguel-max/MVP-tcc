"use client";

import type { User } from "@/lib/accounts";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { LayoutDashboard, History, SlidersHorizontal, Settings, Maximize, Minimize, Clock3, LogOut } from "lucide-react";

const links = [
  { href: "/", label: "Painel", Icon: LayoutDashboard },
  { href: "/historico", label: "Histórico", Icon: History },
  { href: "/calibracao", label: "Calibração", Icon: SlidersHorizontal },
  { href: "/configuracoes", label: "Configurações", Icon: Settings },
];

export function Navbar({ user, logout }: { user: User; logout: () => void }) {
  const visible = links.slice(0, user.role === "admin" ? 4 : user.role === "operador" ? 3 : 2);
  const pathname = usePathname();
  const [clock, setClock] = useState("");
  const [full, setFull] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("pt-BR"));
    const sync = () => setFull(!!document.fullscreenElement);
    setSupported(document.fullscreenEnabled);
    tick();
    sync();
    const timer = setInterval(tick, 1000);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  const label = full ? "Sair da tela cheia" : "Tela cheia";
  return (
    <header className="topbar">
      <div className="shell bar-inner">
        <Link href="/" className="brand"><img src="/icon.svg" width="35" height="35" alt="" />OREMETRIX</Link>
        <nav aria-label="Navegação principal">
          {visible.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
              <Icon size={17} />{label}
            </Link>
          ))}
        </nav>
        <div className="clock"><Clock3 size={16} />{clock}
          {supported && <button title={label} aria-label={label} onClick={async () => {
            try {
              if (full) await document.exitFullscreen();
              else await document.documentElement.requestFullscreen();
            } catch { setSupported(false); }
          }}>{full ? <Minimize size={17}/> : <Maximize size={17}/>}</button>}
          <button onClick={logout} title={user.username + " · " + user.role} aria-label="Sair" className="gap-2">
            <LogOut size={16}/><span>Sair</span>
          </button>
        </div>
      </div>
    </header>
  );
}
