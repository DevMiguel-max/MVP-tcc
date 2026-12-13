import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { getDb } from "../src/lib/db";
import { provision } from "../src/lib/accounts";
import { ZodError } from "zod";

async function password() {
  const input = process.stdin;
  if (!input.isTTY) {
    const lines = createInterface({ input });
    for await (const line of lines) return line;
    throw new Error("Informe a senha pela entrada padrão.");
  }
  const rl = createInterface({ input, output: new Writable({ write(_c, _e, done) { done(); } }), terminal: true });
  rl.on("SIGINT", () => { rl.close(); process.exit(1); });
  try {
    process.stderr.write("Senha (14 a 256 caracteres, oculta): ");
    const first = await rl.question("");
    process.stderr.write("\nRepita a senha: ");
    if (await rl.question("") !== first) throw new Error("Senhas diferentes.");
    return first;
  } finally { rl.close(); process.stderr.write("\n"); }
}

async function main() {
  const [name, role, extra] = process.argv.slice(2);
  if (!name || !["admin","operador","visualizador","remover"].includes(role) || extra)
    throw new Error("Uso: npm run user -- nome admin|operador|visualizador|remover");
  const secret = role === "remover" ? undefined : await password();
  await provision(getDb(), name, role, secret);
  console.log(role === "remover" ? "Conta removida." : "Conta salva. Sessões anteriores encerradas.");
}

main().catch(error => {
  console.error(error instanceof ZodError ? "Confira o nome (3 a 48 caracteres, comece com letra ou número, exceto terminal e sistema) e a senha (14 a 256 caracteres)." : error.message);
  process.exitCode = 1;
});
