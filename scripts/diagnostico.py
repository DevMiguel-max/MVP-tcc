"""Resumo offline da captura OREMETRIX. Não imprime linhas nem campos livres."""

from collections import Counter
from pathlib import Path
import re
import sys

CAMPOS = ("ciclo wifi hora ntp configReady resync get post fila pico invalidas "
          "excesso inicio erros espera_ms ciclo_ms").split()


def analisar(texto):
    contagem = Counter()
    ultimo = {}
    for linha in texto.splitlines():
        if "=== OREMETRIX" in linha:
            contagem["boots"] += 1
            ultimo = {}
        if "[ds18] 0 sensor" in linha:
            contagem["sem_sonda"] += 1
        if "[leitura] Aguardando" in linha:
            contagem["aguardando"] += 1
        if "[leitura] raw=" in linha:
            contagem["leituras"] += 1
            if re.search(r"temp=-?nan", linha, re.I):
                contagem["sem_temperatura"] += 1
            if re.search(r"raw=(?:0|4095)\.0 ", linha):
                contagem["extremos_adc"] += 1
        if "[fila] Cheia" in linha:
            contagem["fila_cheia"] += 1
        if "[fila] Descarte HTTP 422" in linha:
            contagem["descarte_422"] += 1
        if "[http] Enviado" in linha:
            contagem["envios_2xx"] += 1
        if "[cfg] Confira" in linha:
            contagem["pre_tls"] += 1
        erro = re.search(r"\[(cfg|http)\] Erro (-?\d{1,5})\b", linha)
        if erro:
            contagem[erro[1] + " " + erro[2]] += 1
        if "[diag] " in linha:
            pares = dict(re.findall(r"\b(\w+)=(-?\d{1,12})\b", linha.split("[diag] ", 1)[1]))
            if all(k in pares for k in CAMPOS):
                ultimo = {k: int(pares[k]) for k in CAMPOS}
                contagem["ciclos"] += 1
            else:
                contagem["diagnostico_incompleto"] += 1
    return contagem, ultimo


def dicas(c, dados):
    if c["boots"] > 1:
        yield "Houve mais de um boot. Confira alimentação e perdas da fila em RAM."
    if c["sem_sonda"] or c["sem_temperatura"]:
        yield "Confira DS18B20, GPIO4, alimentação e pull-up."
    if c["extremos_adc"]:
        yield "Confira GPIO34 e a saída do módulo antes de calibrar."
    if dados.get("wifi") == 0:
        yield "Confira Wi-Fi e alcance do ponto de acesso."
    if dados.get("ntp") == 0 or dados.get("hora") == 0:
        yield "Verifique DNS e sincronização NTP antes de diagnosticar TLS."
    if c["pre_tls"] or c["aguardando"] or dados.get("resync") or dados.get("configReady") == 0:
        yield "Confira hora, nome do servidor, CA, chave e resposta de configuração."
    if c["fila_cheia"] or dados.get("excesso"):
        yield "Fila lotada. Registre perdas e confira o primeiro erro antes de reiniciar."
    if c["descarte_422"] or dados.get("invalidas"):
        yield "Amostra rejeitada. Confira formato, limites e identificador."
    for k in sorted(c):
        if not k.startswith(("cfg ", "http ")):
            continue
        codigo = int(k.split()[1])
        if codigo <= 0:
            dica = "Confira rede, DNS, hora, certificado e porta."
        elif codigo in (401, 403):
            dica = "Confira chave ativa, placa e origem."
        elif codigo in (404, 409):
            dica = "Confira rota, ponto cadastrado e vínculo."
        elif codigo == 422:
            dica = "Revise formato e faixas."
        elif codigo == 429 or codigo >= 500:
            dica = "Confira o serviço e aguarde a retentativa."
        else:
            dica = "Verifique a resposta do servidor."
        yield k + " • " + dica


def main():
    if len(sys.argv) != 2:
        sys.exit("Uso: python3 scripts/diagnostico.py captura.txt")
    arquivo = Path(sys.argv[1])
    if not arquivo.is_file() or arquivo.stat().st_size > 8 * 1024 * 1024:
        sys.exit("Use arquivo de texto local com até 8 MiB.")
    c, dados = analisar(arquivo.read_text(encoding="utf-8", errors="replace"))
    if not c:
        sys.exit("Sem padrões reconhecidos. Confira a captura serial a 115200.")
    print("Contagem de linhas. Um retorno 2xx também pode indicar duplicata.")
    for k in sorted(c):
        print(k, c[k])
    if dados:
        print("Último diagnóstico válido desde o boot")
        for k, valor in dados.items():
            print(k, valor)
    for dica in dicas(c, dados):
        print("-", dica)


if __name__ == "__main__":
    main()
