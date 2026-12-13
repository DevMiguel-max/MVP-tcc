"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import type { User, Role } from "@/lib/accounts";
import { Navbar } from "./Navbar";

const RoleContext = createContext<Role>("visualizador");
export function useRole() { return useContext(RoleContext); }

export function AccessGate({ children }: { children: ReactNode }) {
  const page = usePathname();
  const [user, setUser] = useState<User | null>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user === null) return;
    const controller = new AbortController();
    async function check() {
      try {
        const res = await fetch("/api/session", { cache: "no-store", signal: controller.signal });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error();
        if (!user) setUser(data.user);
        else if (!data.user || user.username !== data.user.username || user.role !== data.user.role) {
          setUser(null);
          setMessage("A sessão mudou ou expirou. Entre novamente.");
        }
      } catch {
        if (!controller.signal.aborted && !user) {
          setUser(null);
          setMessage("Não foi possível consultar a sessão. Confira a conexão e o endereço.");
        }
      }
    }
    if (!user) void check();
    const interval = setInterval(check, 30000);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    window.addEventListener("storage", check);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener("focus", check);
      window.removeEventListener("storage", check);
      window.removeEventListener("pageshow", check);
    };
  }, [user]);

  function notifyTabs() {
    try { localStorage.setItem("oremetrix-session-changed", String(Date.now())); }
    catch { /* Em modo privado as outras abas ainda conferem a sessão periodicamente. */ }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/session", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(fields)),
      });
      const data = await res.json();
      if (res.ok) { setUser(data.user); notifyTabs(); }
      else setMessage(data.message);
    } catch { setMessage("Não foi possível entrar. Confira a conexão."); }
    finally { setBusy(false); }
  }

  async function logout() {
    try {
      const res = await fetch("/api/session", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setUser(null);
      notifyTabs();
      setMessage("");
    } catch { setMessage("Falha ao encerrar a sessão. Tente sair novamente."); }
  }

  if (user === undefined) return <main className="shell page-content" role="status">Verificando acesso…</main>;
  if (user === null) return <main className="login-screen">
    <form onSubmit={login} className="card point-settings">
      <div className="brand"><img alt="" src="/icon.svg" width="35" height="35"/>OREMETRIX</div>
      <div><h1 className="font-display text-2xl font-semibold">Entrar no painel</h1>
        <p className="text-sm muted mt-1">Monitoramento de umidade do minério</p></div>
      <label>Usuário<input required name="username" autoComplete="username" autoCapitalize="none" maxLength={48}/></label>
      <label>Senha<input required name="password" type="password" autoComplete="current-password" maxLength={256}/></label>
      {message && <p role="alert" className="text-sm danger">{message}</p>}
      <button type="submit" disabled={busy} className="point-primary justify-center"><LockKeyhole size={16}/>{busy ? "Entrando…" : "Entrar"}</button>
    </form>
  </main>;

  const denied = (page === "/configuracoes" && user.role !== "admin") ||
    (page === "/calibracao" && user.role === "visualizador");
  return <RoleContext.Provider value={user.role}>
    <Navbar user={user} logout={logout}/>
    <main className="shell page-content">
      {message && <p role="alert" className="notice danger">{message}</p>}
      {denied ? <div className="notice">Seu perfil não tem acesso a esta área. <Link href="/">Voltar ao painel</Link></div> : children}
    </main>
  </RoleContext.Provider>;
}
