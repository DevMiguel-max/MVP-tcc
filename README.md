<p align="center">
  <a href="https://feitonobrasil.dev.br"><img src="https://selo.feitonobrasil.dev.br/pt-br/colorido/1x.svg" alt="Feito no Brasil" height="56"></a>
</p>

# OREMETRIX

Protótipo de **medição online da umidade de minério de ferro** para TCC do SENAI (demanda da Vale S/A).
Substitui a coleta manual de amostras com resultado tardio por medição contínua em pilhas e correias transportadoras, com envio em tempo real via HTTP para painel web e alertas automáticos.

> **Regra de honestidade — Protótipo em escala:** este projeto usa **ESP32 + sensor de umidade capacitivo analógico + DS18B20** e **não é uma solução industrial**. O sistema também funciona sem hardware por meio de um simulador (`scripts/simulator.ts`). Todo dado gerado pelo simulador é marcado com `simulated: true` e exibido na interface com a etiqueta visível **SIMULADO**. Nunca apresente dados simulados como medições reais.

---

## Apresentação do protótipo

1. Instale as dependências com `npm ci`, execute `npm run dev` e abra [o painel local](http://localhost:3000).
2. Selecione **Demonstração** no painel. A série didática é gerada sob demanda, sem gravar medições, alterar a calibração ou acionar o ESP32. O selo **SIMULADO** identifica os dados. O botão no canto superior ativa a tela cheia nos navegadores compatíveis.
3. Clique em um cartão para destacar um ponto no gráfico e clique novamente para comparar todos. Alterne entre 5 min, 15 min e 1 h. A linha tracejada representa o limite atual. As ilustrações identificam o tipo do ponto, sem medir volume ou geometria.
4. Para exercitar o fluxo real de gravação com dados fictícios, saia da demonstração, rode `npm run sim:alert` em outro terminal e escolha **Simulador**. A tela **Histórico** filtra a origem e exibe até 1.000 linhas. O CSV inclui todo o filtro, com horários em UTC. A demonstração independente não aparece no histórico.
5. Em **Calibração → Validação em estufa**, compare percentuais medidos pelo sensor e pela estufa nas mesmas amostras, reservadas para validação. Informe o ponto, o lote e a data. Salve o relatório pelo diálogo de impressão antes de sair da página. Os dados desta aba são temporários.

O modo automático prefere hardware sempre que há histórico do ESP32 ou um alerta de hardware em aberto. O simulador é selecionado automaticamente apenas quando só há leituras simuladas. Cada origem mantém sua própria série e seus alertas. O painel sinaliza leituras com mais de 15 segundos, perda de conexão e recuperação antes do fechamento de um alerta. A API do firmware continua a mesma.

### Cadastrar uma pilha ou esteira

1. Acesse **Configurações → Novo ponto** com acesso administrativo. Escolha **Pilha** ou **Esteira**, dê um nome ao ponto e informe o limite de umidade. O valor sugerido de 9% é ilustrativo.
2. Confira o código do ponto e o ID do ESP32. Com os dados iniciais, as sugestões são `P-04` e `esp32-p04` para pilha ou `C-02` e `esp32-c02` para esteira. Ambos podem ser personalizados antes de salvar. Use letras sem acento, números, hífen e sublinhado, começando com uma letra ou número. Os códigos dos pontos são convertidos para maiúsculas.
3. Clique em **Cadastrar ponto**. O ponto aparecerá no painel, nos filtros de histórico e na calibração. Nome e limite continuam editáveis. O código e o vínculo com o dispositivo ficam fixos para preservar o histórico. Cada ESP32 atende um ponto nesta versão.
4. Para leituras reais, use os valores exibidos de `POINT_ID` e `DEVICE_ID` em `firmware/src/config.h`, respeitando maiúsculas e minúsculas. Configure o endereço do servidor, Wi-Fi e chave de API conforme a seção de hardware e grave a placa. Use o atalho **Calibrar** para ajustar os coeficientes do novo sensor com dados de estufa.
5. Confira a primeira leitura em **Painel → Hardware**. Sem ela, o ponto mostra **Sem dados**. Para experimentar o cadastro sem placa, escolha **Demonstração**. Esse modo inclui todos os pontos cadastrados e seus limites, sem gravar leituras. O simulador de terminal mantém os três cenários originais.

### Validação experimental

O erro de cada par é a umidade do sensor menos a da estufa. O relatório informa o erro absoluto médio (MAE), a raiz do erro quadrático médio (RMSE) e o viés médio em pontos percentuais. O R² preditivo é calculado como `1 − soma(erro²) / soma((referência − média das referências)²)`. Pode ser negativo e fica indefinido para referências constantes. Os valores iniciais na aba de ajuste são ilustrativos. Use dados independentes para avaliar o desempenho após a calibração.

### Acesso e atualização

- Sem senha configurada, as operações administrativas ficam restritas a solicitações com host local. Essa restrição depende do cabeçalho Host e não autentica usuários. Use somente em bancada de confiança.
- Para exigir autenticação no cadastro, na edição de pontos e nas calibrações, defina `OREMETRIX_ADMIN_PASSWORD` em `.env.local` e reinicie o servidor. O navegador solicitará o usuário `admin` e a senha por HTTP Basic. Use HTTPS fora do computador local. A consulta à chave do firmware continua restrita ao host local e também exige a senha quando configurada. Leituras e histórico do painel continuam públicos na rede. Não exponha o protótipo à internet.
- Na primeira abertura de um banco antigo, o sistema substitui a restrição de alerta único por ponto pela unicidade por ponto e origem. Preserva os registros históricos com suas marcações originais. Não é possível reclassificar com segurança alertas antigos que tenham misturado origens. Antes de atualizar uma bancada em uso, salve uma cópia de segurança consistente do SQLite e evite executar duas versões no mesmo banco.

---

## Arquitetura do repositório

```text
.
├── firmware/
│   ├── platformio.ini             # Configuração PlatformIO (esp32dev, Arduino)
│   ├── include/secrets.h.example  # Modelo de credenciais Wi-Fi e API Key (nunca commitar secrets.h)
│   └── src/
│       ├── config.h               # Pinos, filtragem, calibração padrão, URL e IDs
│       └── main.cpp               # Leitura ADC + DS18B20, mediana + EMA, Preferences, fila offline e HTTP
├── scripts/
│   ├── seed.ts                    # Inicializa data/oremetrix.db com os 3 pontos de exemplo
│   └── simulator.ts               # Simulador de 3 cenários (estável, deriva, ruidoso)
├── src/
│   ├── app/
│   │   ├── page.tsx               # Tela Painel (cards, faixa de alertas, gráficos Recharts)
│   │   ├── historico/page.tsx     # Tela Histórico (filtros por ponto/período e exportação CSV)
│   │   ├── calibracao/page.tsx    # Tela Calibração (regressão linear, gráfico de dispersão e aplicação)
│   │   ├── configuracoes/page.tsx # Tela Configurações (status do simulador, chave de API, limites)
│   │   └── api/                   # Rotas App Router (readings, config, points, calibration, alerts, settings)
│   ├── components/                # Navbar, PointCard, MoistureChart, AlertBar, SimulatedBadge, StatusDot
│   ├── hooks/usePolling.ts        # Hook de polling automático para o painel
│   └── lib/                       # Banco SQLite, schema, repositório, validação Zod, calibração, alertas
├── tests/                         # Testes unitários e de handlers da API (calibration.test.ts, api.test.ts)
└── data/                          # Diretório onde data/oremetrix.db é criado em tempo de execução
```

Identidade visual configurada em `tailwind.config.js`, `src/app/globals.css` e `src/app/layout.tsx`: fundo azul-marinho `#0b1117`, destaque verde `#4de0b0`, tipografia `Space Grotesk` (títulos) e `Inter` (corpo).

---

## Como rodar

### Pré-requisitos

- **Node.js `>= 20.9`** (testado com Node `v26.13.1` e npm `11.20.0`).
- Em Windows com PowerShell onde `npm.ps1` esteja bloqueado pela ExecutionPolicy, utilize `npm.cmd` ou `cmd /c "npm ..."`.

### 1. Instalar dependências e rodar testes

```bash
npm ci
npm test
```

> **Nota sobre scripts nativos (`better-sqlite3`):** se a instalação do `better-sqlite3` falhar, rode `npm rebuild better-sqlite3` (precisa de Node 20.9+; em Windows, as ferramentas de build do Visual Studio podem ser exigidas).

### 2. Subir o painel e o backend

```bash
npm run dev
```

Acesse **http://localhost:3000**.

- Na primeira execução (ao inicializar a conexão em `src/lib/db.ts`), o banco `data/oremetrix.db` é criado automaticamente com:
  - **3 pontos de exemplo:** `P-01` ("Pilha 1", `esp32-p01`), `P-03` ("Pilha 2", `esp32-p03`) e `C-01` ("Correia 1", `esp32-c01`), todos com limite padrão `9,0%` e calibração ilustrativa (`a = -0,005`, `b = 20`).
  - **Chave de API aleatória:** gerada e salva apenas no banco local (`settings.api_key`). Ela pode ser visualizada e copiada na tela **Configurações** (`/configuracoes`).
- Se quiser inicializar o banco manualmente antes de rodar o simulador (sem abrir o painel antes), execute:

```bash
npm run db:seed
```

### 3. Rodar o simulador (sem hardware)

Em outro terminal, com `npm run dev` ativo (e o banco já criado):

```bash
npm run sim
```

Opções disponíveis (implementadas em `scripts/simulator.ts`):

```bash
npm run sim:fast                     # reduz o intervalo de 2 s para 500 ms
npm run sim:alert                    # ponto P-03 inicia em 8,0% com deriva rápida até cruzar 9,0%
npm run sim -- --fast --scenario=alert
```

Comportamento simulado para os 3 pontos (todos marcados com `simulated: true` e exibidos com o selo **SIMULADO**):

- **`P-01` (estável):** oscila levemente em torno de `7,0%`.
- **`P-03` (deriva):** sobe gradualmente (taxa maior em `--scenario=alert`), ultrapassa `9,0%` (disparando alerta após 3 leituras consecutivas acima do limite) e depois retorna abaixo do limite.
- **`C-01` (ruidoso):** oscila com ruído alto em torno de `8,0%`.

---

## Como ligar o hardware (ESP32)

### Esquema de ligação (texto)

Os pinos são configurados em `firmware/src/config.h`:
- `PIN_MOISTURE_ADC`: **`GPIO34`** (`ADC1_CH6` — escolhido por ser do ADC1, que não conflita com o Wi-Fi do ESP32).
- `PIN_DS18B20`: **`GPIO4`** (barramento OneWire).

```text
                   +-----------------------+
                   |         ESP32         |
                   |                       |
   Sensor          |                       |        DS18B20 (Temperatura)
 Capacitivo        |                       |      +-----------------------+
+----------+       |                       |      |                       |
| VCC  ----+------>| 3V3               3V3 |<-----+ VCC (vermelho)        |
| GND  ----+------>| GND               GND |<-----+ GND (preto)           |
| AOUT ----+------>| GPIO34          GPIO4 |<--+--+ DQ  (amarelo/branco)  |
+----------+       |                       |   |  |                       |
                   +-----------------------+   |  +-----------------------+
                                               |
                                          [Resistor 4,7 kΩ]
                                               |
                                              3V3
```

> **Atenção:** alimente o sensor capacitivo com **3,3 V** (ou use divisor resistivo na saída analógica caso seu módulo opere exclusivamente em 5 V), pois o ADC do ESP32 suporta no máximo **3,3 V** no `GPIO34`. O firmware configura resolução de 12 bits (`0–4095`) e atenuação `ADC_11db`.

### Compilação e gravação do firmware (PlatformIO)

1. Copie `firmware/include/secrets.h.example` para `firmware/include/secrets.h` (o `.gitignore` impede que `secrets.h` seja versionado).
2. Preencha `WIFI_SSID`, `WIFI_PASSWORD` e `API_KEY` (copie a chave gerada pelo backend na tela **Configurações** do painel).
3. Em `firmware/src/config.h`, ajuste `SERVER_URL` para o IP da máquina que executa o Next.js na rede local (ex.: `http://192.168.1.100:3000`) e confira `DEVICE_ID` / `POINT_ID`.
4. Compile (sem precisar de placa conectada) ou grave na placa dentro da pasta `firmware/`:

```bash
cd firmware
pio run                  # compila o firmware
pio run --target upload  # grava no ESP32 conectado via USB
pio device monitor -b 115200
```

### Funcionamento do firmware (`firmware/src/main.cpp`)

- Coleta **15 amostras** (`MEDIAN_SAMPLES`) do ADC, extrai a **mediana** e aplica **média móvel exponencial** (`EMA_ALPHA = 0.2f`).
- Calcula `umidade_% = a * leitura_filtrada + b` (limitada a `0–100%`) e lê o DS18B20.
- Sincroniza o relógio por NTP (`configTime`) e envia o timestamp em epoch ms com 64 bits. Se o NTP ainda não sincronizou, envia `ts = 0` e o servidor usa o próprio horário.
- Envia `POST /api/readings` a cada **5 s** (`SEND_INTERVAL_MS = 5000`) com header `x-api-key` (timeouts de 3 s para conectar e 5 s para responder).
- Tenta reconectar ao Wi-Fi a cada 10 s (a espera pode bloquear o loop por até 10 s) e mantém uma fila circular em RAM (`QUEUE_MAX_SIZE = 20`) que reenvia as leituras pendentes **em ordem** (até 5 por ciclo).
- Consulta `GET /api/config/:deviceId` na inicialização e a cada **60 s**, persistindo `a` e `b` em memória não volátil (`Preferences`, namespace `"oremetrix"`).

---

## Como calibrar o sensor

Os coeficientes padrão de primeiro boot (`a = -0,005`, `b = 20`) são **apenas ilustrativos**. Para calibração em bancada com minério real:

1. Prepare amostras de minério em diferentes faixas de umidade (recomendado **5 ou mais amostras** distribuídas na faixa de operação; o mínimo aceito pela API é **3**).
2. Registre a leitura bruta filtrada (`raw`, de `0` a `4095`) estabilizada no sensor para cada amostra e obtenha a umidade real (%) em estufa (método gravimétrico).
3. No painel web, acesse **Calibração** (`/calibracao`), selecione o ponto (ex.: `P-03`), insira os pares `(leitura bruta, umidade real %)` e clique em **Calcular Regressão**.
4. Analise os valores calculados de `a`, `b`, o coeficiente de determinação `R²` e o gráfico de dispersão com a reta ajustada. O sistema emite avisos se `R² < 0,95`, se houver menos de 5 pares ou se a inclinação `a` for positiva (em sensor capacitivo, quanto mais úmido, menor a leitura: inclinação positiva costuma indicar dado digitado errado).
5. Clique em **Aplicar ao `<ponto>`** (`POST /api/calibration/:id/apply`). Com `R² < 0,95` a API recusa (`409 r2_baixo`); o painel pede confirmação e só então envia com `?force=1`. Os novos coeficientes são gravados no ponto e enviados ao ESP32 na próxima busca de `GET /api/config/:deviceId`.

---

## API do Backend

A coluna abaixo se refere à chave dos dispositivos. As permissões administrativas seguem a seção de acesso.

| Método e rota | Header `x-api-key` | Descrição |
|---|---|---|
| `POST /api/readings` | Sim | Valida payload (`zod`), autentica chave, grava leitura e avalia regra de alerta |
| `GET /api/dashboard` | Não | Resumo do painel com `source=auto, hardware, simulated ou demo` e `minutes=5, 15 ou 60` |
| `GET /api/readings?format=csv` | Não | Download em lotes com filtros de ponto, período e origem, em ordem decrescente |
| `GET /api/readings?pointId=&from=&to=&limit=&order=&source=` | Não | Consulta histórico (`source` opcional, `hardware` ou `simulated`, `from`/`to` em epoch ms ou ISO 8601; `limit` 1–10000, padrão 500; `order` `asc` ou `desc`) |
| `GET /api/config/:deviceId` | Sim | Retorna `{ a, b, limit }` vigentes para o dispositivo |
| `GET /api/points` | Não | Lista pontos com última leitura, margem (`limit - moisture`), `alertOpen` e `status` |
| `POST /api/points` | Não | Acesso administrativo. Recebe `id` (até 32 caracteres), `deviceId` (até 64), `name` (até 60), `kind` (`pilha` ou `correia`) e `limit` opcional (maior que 0 e até 100). Retorna `201` com o ponto criado, `409` para código ou dispositivo repetido e `422` para campos inválidos. |
| `PUT /api/points/:id` | Não | Atualiza `name` e/ou `limit` (padrão `9,0%`) |
| `POST /api/calibration` | Não | Calcula regressão linear (mín. 3 pares), retorna `a`, `b`, `R²`, `warnings` e salva o registro |
| `GET /api/calibration?pointId=` | Não | Lista histórico de calibrações |
| `POST /api/calibration/:id/apply[?force=1]` | Não | Aplica os coeficientes salvos ao ponto. Recusa (`409`) se `R² < 0,95`, a menos que `force=1` |
| `GET /api/alerts?active=1&pointId=&limit=` | Não | Lista alertas abertos ou históricos |
| `GET /api/settings/api-key` | Não (só `localhost`) | Retorna a chave de API local para a tela Configurações; responde `403` para acessos vindos de outro endereço |

---

## Decisões tomadas

Quando faltou especificação explícita, foram adotadas as opções mais simples e registradas abaixo:

1. **Chave de API no SQLite:** gerada aleatoriamente no 1º boot (`randomBytes(24).toString("hex")`) e guardada na tabela `settings` (nunca em arquivo versionado). O simulador lê a chave direto do banco local e a tela Configurações a exibe via `GET /api/settings/api-key`.
2. **Identificação explícita de simulação (`simulated`):** campo booleano opcional (padrão `false`) em `POST /api/readings`. O firmware real não precisa enviá-lo; o simulador sempre envia `simulated: true`, e alertas herdam essa marcação.
3. **Filtragem no ESP32 e persistência do valor reportado:** `raw` enviado no payload corresponde ao valor **já filtrado** (mediana de 15 + EMA α=0,2) usado no cálculo de `moisture`. O servidor persiste `moisture` como recebido.
4. **Normalização de timestamp (`ts`):** esperado em epoch ms; se `ts` vier antes de 01/01/2020 (ESP32 sem NTP) ou mais de 10 min no futuro, o servidor substitui pelo horário do servidor e informa `tsSource: "servidor"`. O `main.cpp` chama `configTime()` (NTP) e envia 64 bits; sem sincronização enviaria `0`, e o servidor assume o horário dele.
5. **Vínculo ponto ↔ dispositivo:** `POST /api/readings` exige que `deviceId` corresponda ao `pointId` cadastrado (`409` se divergir; `404` se o ponto não existir).
6. **Histerese de alertas (anti falso alarme):** um alerta só abre após **3 leituras seguidas** estritamente `> limite` (valor exato no limite não abre), e só é resolvido após **3 leituras seguidas** `<= limite`. Há no máximo 1 alerta aberto por ponto e origem. A recuperação exige três leituras dentro do limite na mesma origem.
7. **Status do card:** `alerta` (alerta aberto) > `atencao` (umidade `> 90%` do limite ou acima do limite antes de completar 3 leituras) > `ok`; `sem_dados` quando não há leituras.
8. **Calibração em duas etapas:** `POST /api/calibration` calcula e registra a regressão; a aplicação ao ponto (`POST /api/calibration/:id/apply`) é explícita e **não recalcula** leituras passadas.
9. **Simulador desacoplado do gerenciador de processos Web:** a tela **Configurações** detecta automaticamente se há leituras simuladas recentes (últimos 15 s) para indicar status ativo/inativo e instrui a execução via CLI (`npm run sim` / `npm run sim:alert`), evitando gerenciar processos filhos a partir das rotas Next.js.
10. **Coeficientes no simulador:** ao iniciar, `scripts/simulator.ts` busca a calibração vigente de cada ponto em `GET /api/config/:deviceId` (se a inclinação for negativa); se o servidor não responder, usa os valores ilustrativos `a = -0,005`, `b = 20`.

---

## Limitações conhecidas e o que ficou de fora

- **Botão interativo ligar/desligar simulador na tela Configurações:** o painel exibe o status do simulador e os comandos de terminal, mas **não possui** botão que inicie/encerre o processo `simulator.ts` diretamente pelo navegador.
- **Modelo físico simplificado:** calibração linear simples por ponto, sem compensação automática por temperatura (o DS18B20 apenas registra/exibe °C), sem validação com minério real e sem rotina automática de retenção/limpeza de dados antigos no SQLite.
- **Simulador lê a calibração só ao iniciar:** se a calibração de um ponto mudar com o simulador rodando, reinicie-o.
- **Segredos:** o `.gitignore` agora exclui `data/`, `.env*`, `firmware/include/secrets.h`, `node_modules/` e `.next/`.

---

## Verificação

- `npm test` executa 40 testes de cadastro, API, migração, alertas, calibração, validação e CSV.
- `npm run typecheck` e `npm run build` verificam o TypeScript e a compilação do Next.js.
- As telas foram verificadas no Chromium em larguras de 320 a 1.366 px. O teste de exportação recuperou as 1.103 leituras de um ponto.
- `pio run` compilou o firmware para `esp32dev` com Espressif 32 9.0.0 e credenciais de exemplo, com avisos de compilação. Ainda faltam o teste em placa física e a validação com minério real.
