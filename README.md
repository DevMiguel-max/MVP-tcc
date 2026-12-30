<p align="center">
  <a href="https://feitonobrasil.dev.br"><img src="https://selo.feitonobrasil.dev.br/pt-br/colorido/1x.svg" alt="Feito no Brasil" height="56"></a>
</p>

# OREMETRIX

Protótipo de TCC para acompanhar a umidade de minério de ferro em pilhas e correias. Combina um painel Next.js, SQLite e firmware ESP32. A relação entre a leitura capacitiva e a umidade precisa de validação em estufa para cada aplicação. O projeto ainda não foi homologado para controle industrial.

![Monitoramento de duas pilhas e uma correia com gráfico de umidade e alertas recentes](docs/imagens/painel.png)

*Painel em modo de demonstração. As leituras e os alertas são simulados.*

## Iniciar uma bancada nova

Use Node.js 24 e npm. O SQLite usa um módulo nativo e pode exigir ferramentas de compilação na ausência de binário compatível. Instale também as dependências de desenvolvimento para usar os utilitários de terminal.

```sh
npm ci
npm run user -- gestor admin
npm run dev
```

Defina uma senha exclusiva de 14 a 256 caracteres quando o terminal pedir. Acesse [o painel local](http://127.0.0.1:3000) com a conta criada. A instalação começa sem senha padrão. O modo local escuta em 127.0.0.1. Para testar a versão compilada, pare o servidor de desenvolvimento, execute `npm run build` e depois `npm start`.

O primeiro acesso ao banco cria `data/oremetrix.db` com P-01, P-03 e C-01. Se usar outro arquivo, exporte `OREMETRIX_DB_PATH` com o mesmo caminho absoluto no ambiente do servidor e de **todos** os comandos. Os scripts de terminal usam as variáveis do processo. Definir somente em `.env.local` pode fazer o Next.js e os scripts abrirem bancos diferentes.

## Atualizar uma bancada existente

1. Pare a versão anterior e o simulador. Confira o caminho do banco. Instale as dependências com `npm ci`.
2. **Antes de iniciar o painel ou cadastrar usuários**, execute `npm run backup`. O comando abre a origem em modo de leitura. Guarde a cópia em local protegido, pois ela pode incluir a antiga chave compartilhada.
3. Execute `npm run user -- gestor admin` e defina uma nova senha. A migração atualiza o esquema em transação, retira a chave global e preserva o histórico. As marcações antigas de origem são mantidas. Remova a configuração obsoleta `OREMETRIX_ADMIN_PASSWORD` do serviço.
4. Configure o HTTPS, inicie o servidor, confira os pontos, as leituras e as calibrações. Emita uma chave por placa e atualize o firmware. **Placas com a chave compartilhada deixam de enviar dados nesta versão.**
5. Mantenha o banco anterior e o novo separados caso precise voltar de versão. Não rode dois servidores em versões diferentes sobre o mesmo arquivo.

## Acesso

| Perfil | Permissões no painel |
| --- | --- |
| `visualizador` | Painel, alertas e histórico de leituras |
| `operador` | Também exporta CSV, registra calibrações, aplica ajustes dentro dos critérios e acessa a validação |
| `admin` | Também cadastra e edita pontos, troca ou revoga chaves, consulta a atividade recente e pode confirmar exceções de calibração |

O responsável pelo servidor controla as contas pelo terminal. Use nomes individuais, com 3 a 48 caracteres, iniciados por letra ou número. Também são aceitos ponto, hífen e sublinhado. Os nomes `sistema` e `terminal` são reservados. O mesmo comando de criação redefine a senha e o perfil de uma conta existente.

```sh
npm run user -- ana operador
npm run user -- leo visualizador
npm run user -- leo remover
```

Alterações de conta encerram as sessões correspondentes. O último administrador não pode ser removido ou rebaixado. As senhas usam scrypt com sal aleatório. Sessões expiram em oito horas. O cookie é HttpOnly e SameSite=Strict, com Secure e prefixo `__Host-` na origem HTTPS configurada. Alterações pelo navegador exigem a origem esperada. Há limites de cinco tentativas por nome em cinco minutos e de 60 por minuto no conjunto, com limite adicional de cálculos simultâneos. O sucesso zera o contador do nome.

A aba **Configurações** exibe os últimos 30 registros de atividade. Entradas, mudanças de contas, pontos, calibrações e chaves ficam no SQLite. O ator de mudanças pelo terminal é `terminal`. Restrinja o acesso ao computador e ao arquivo, pois um administrador do sistema pode alterar o banco e o registro de auditoria.

## HTTPS na rede da empresa

Use certificado válido para o nome DNS do servidor e a cadeia completa em PEM. Guarde a chave privada fora do repositório, legível apenas pelo serviço. Substitua os valores ilustrativos do exemplo Bash. A origem deve corresponder exatamente à URL no navegador, sem caminho ou barra final. O endereço de escuta deve pertencer ao servidor.

```sh
npm run build
export OREMETRIX_ORIGIN=https://oremetrix.example:3443
export OREMETRIX_BIND=192.168.1.100
export OREMETRIX_TLS_CERT=/caminho/privado/cadeia.pem
export OREMETRIX_TLS_KEY=/caminho/privado/servidor.key
npm run start:https
```

A porta vem da origem (443 por padrão). Sem `OREMETRIX_BIND`, a escuta fica em 127.0.0.1. Aplique regras de rede para os clientes autorizados e mantenha o protótipo em rede privada. Configure DNS, NTP e a confiança na autoridade certificadora nos clientes. Reinicie o serviço ao renovar o certificado. Não desative a verificação de TLS.

## Operar e demonstrar

- **Hardware** mostra os dados enviados com credenciais de dispositivos. Após 15 segundos sem amostra atual, a tela sinaliza atraso. A perda da conexão com o servidor também é indicada.
- **Demonstração** gera séries didáticas para todos os pontos cadastrados. Não grava amostras. O selo **SIMULADO** identifica os valores.
- **Simulador** grava amostras fictícias dos três pontos iniciais. Com o servidor no ar, execute `npm run sim`, `npm run sim:alert` ou `npm run sim:fast` em outro terminal. Uma execução substitui a credencial temporária da anterior. Ela dura até oito horas e só pode gravar amostras com `simulated: true`. No HTTPS, configure a mesma origem ou `OREMETRIX_URL`. Para uma autoridade privada, informe o PEM via `NODE_EXTRA_CA_CERTS`. O simulador lê a calibração ao iniciar.
- **Automático** prefere hardware se houver histórico ou alerta de hardware aberto. A simulação só entra automaticamente quando há dados simulados sem histórico ou alerta de hardware.
- **Histórico** filtra ponto, origem e período. A tela exibe até 1.000 leituras. O CSV exporta todo o filtro em UTC. No painel, clique em um cartão para isolar a série no gráfico. A linha tracejada representa o limite atual.

Os alertas separam ponto e origem. Três leituras atuais consecutivas com risco acima do limite abrem um alerta. Em hardware, o risco considera o maior valor entre o declarado e o recalculado. Um alerta preventivo pede inspeção. Só três leituras coerentes da revisão vigente acima do limite o validam e só três coerentes no limite ou abaixo o encerram. A simulação mantém sua regra independente. O limite inicial de 9% é ilustrativo. Uma chave válida por si só não comprova a exatidão física da medição.

## Cadastrar uma pilha ou esteira

![Formulário de cadastro com o código da esteira e o identificador do ESP32](docs/imagens/cadastro.png)

*Exemplo de cadastro da esteira C-02 com limite de umidade de 9%.*

1. Acesse **Configurações → Novo ponto** com acesso administrativo. Escolha **Pilha** ou **Esteira**, dê um nome ao ponto e informe o limite de umidade. O valor sugerido de 9% é ilustrativo.
2. Confira o código do ponto e o ID do ESP32. Com os dados iniciais, as sugestões são `P-04` e `esp32-p04` para pilha ou `C-02` e `esp32-c02` para esteira. Ambos podem ser personalizados antes de salvar. Use letras sem acento, números, hífen e sublinhado, começando com uma letra ou número. Os códigos dos pontos são convertidos para maiúsculas.
3. Clique em **Cadastrar ponto**. O ponto aparecerá no painel, nos filtros de histórico e na calibração. Nome e limite continuam editáveis. O código e o vínculo com o dispositivo ficam fixos para preservar o histórico. Cada ESP32 atende um ponto nesta versão.
4. Para leituras reais, use os valores exibidos de `POINT_ID` e `DEVICE_ID` em `firmware/src/config.h`, respeitando maiúsculas e minúsculas. Em **Configurações → Chaves dos dispositivos**, emita a chave do ESP32. Ela é exibida uma só vez. Configure o servidor, o Wi-Fi e o certificado conforme a seção de hardware antes de gravar a placa. Use o atalho **Calibrar** para ajustar os coeficientes do novo sensor com dados de estufa.
5. Confira a primeira leitura em **Painel → Hardware**. Sem ela, o ponto mostra **Sem dados**. Para experimentar o cadastro sem placa, escolha **Demonstração**. Esse modo inclui todos os pontos cadastrados e seus limites, sem gravar leituras. O simulador de terminal mantém os três cenários originais.

## Como ligar o hardware (ESP32)

### Esquema de ligação (texto)

Os pinos são configurados em `firmware/src/config.h`. Confira o pinout do modelo utilizado, pois as cores dos fios podem variar.
- `PIN_MOISTURE_ADC` usa **`GPIO34`** (ADC1_CH6), compatível com o uso de Wi-Fi no ESP32.
- `PIN_DS18B20` usa **`GPIO4`** no barramento OneWire.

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

> Alimente o sensor capacitivo com **3,3 V** (ou use divisor resistivo na saída analógica caso seu módulo opere exclusivamente em 5 V), pois o ADC do ESP32 suporta no máximo **3,3 V** no `GPIO34`. O firmware configura resolução de 12 bits (`0–4095`) e atenuação `ADC_11db`.

### Configurar e gravar

1. Copie `firmware/include/secrets.h.example` para `firmware/include/secrets.h`. Preencha `WIFI_SSID`, `WIFI_PASSWORD`, `API_KEY` e o certificado PEM da autoridade confiável em `SERVER_CA`. A chave privada TLS permanece no servidor.
2. Em `firmware/src/config.h`, configure `SERVER_URL` com a origem HTTPS, `DEVICE_ID` e `POINT_ID`. Confira maiúsculas e minúsculas. A troca ou revogação invalida a chave anterior imediatamente. Guarde o arquivo local e os binários da placa como material sensível.
3. Com PlatformIO instalado, execute os comandos adequados à bancada.

```sh
cd firmware
pio run
pio run --target upload
pio device monitor -b 115200
```

O firmware usa a mediana de 15 amostras do ADC e média móvel exponencial com fator 0,2. Calcula a umidade na faixa de 0 a 100%. A temperatura do DS18B20 é opcional e não corrige a umidade.

Após ligar, o ESP32 aguarda o relógio e a primeira configuração HTTPS válida. Até lá, descarta as amostras locais. Depois consulta os coeficientes a cada 60 segundos, com intervalo nominal de coleta de 5 segundos. O tempo das operações de rede pode atrasar a coleta. A fila em RAM comporta 20 leituras e descarta a mais antiga quando cheia. Reiniciar a placa apaga essa fila. Cada repetição conserva o mesmo `sampleId`, evitando contagem dupla quando a resposta se perde.

O [roteiro de bancada](docs/bancada.md) explica o diagnóstico serial, a recuperação da fila e a validação com amostras independentes. Antes de atualizar, guarde uma cópia verificada com o software anterior. As novas colunas e índices são aditivos. Registros legados continuam no histórico e não contam como sinal atual. Para reverter com segurança, teste a versão anterior sobre uma cópia anterior em destino separado e preserve o banco mais recente para conciliação.

## Calibrar e verificar a precisão

![Tela de calibração com cinco pares de exemplo, gráfico de dispersão e reta ajustada](docs/imagens/calibracao.png)

*Os cinco pares de valores são fictícios e ilustram o cálculo da regressão. O R² exibido não comprova a precisão do sensor em campo.*

1. Separe amostras na faixa de trabalho. Para cada uma, registre a leitura bruta estabilizada e a umidade obtida em estufa pelo método adotado pelo laboratório.
2. Em **Calibração**, selecione o ponto e insira pelo menos três pares. Prefira cinco ou mais distribuídos pela faixa. Os coeficientes iniciais `a = -0,005` e `b = 20` são ilustrativos.
3. Clique em **Calcular Regressão**. Confira a reta, os avisos e o R² antes de aplicar. R² abaixo de 0,95 ou inclinação não negativa exigem revisão e confirmação de um administrador para aplicar uma exceção. A aplicação altera o ponto e preserva os registros anteriores. A placa ainda precisa obter a configuração.
4. O servidor recalcula a umidade com a reta válida aplicada ao ponto. A leitura fica provisória sem ajuste válido, com versão ausente ou diferente, antes da aplicação, nos extremos do ADC, fora da faixa calculada de 0 a 100%, com diferença maior que 0,05 ponto percentual ou em lados distintos do limite. Uma exceção de calibração fora dos critérios não habilita liberação confiável.
5. Em **Validação em estufa**, use amostras independentes. Identifique ponto, lote e data. A diferença usada é sensor menos estufa. MAE, RMSE e viés usam pontos percentuais. R² preditivo pode ser negativo e fica indefinido quando a referência é constante. Imprima ou salve o relatório antes de sair, pois os dados dessa aba são temporários.

O ajuste matemático isolado não comprova precisão em campo. Até validação com minério real, trate leituras e alertas como experimentais.

## Cópias e restauração

- O servidor tenta uma cópia ao abrir o banco e verifica a cada hora se existe a do dia UTC. Mantém sete cópias automáticas por caminho de origem. Falhas são registradas no servidor. Acompanhe a data em **Configurações** e teste periodicamente a recuperação.
- O diretório padrão é `backups/` ao lado do banco. Defina `OREMETRIX_BACKUP_DIR` para usar um volume protegido separado. Guarde uma cópia externa cifrada. O SQLite e as cópias locais não têm criptografia própria.
- `npm run backup` cria uma cópia manual verificada, fora da rotação automática. O arquivo contém os registros e hashes de credenciais. A rotina exclui sessões e o acesso do simulador da cópia. A aplicação não apaga histórico de leituras ou auditoria. Monitore o espaço em disco e defina a retenção com a empresa.

Para recuperar, pare o serviço e o simulador. Use uma cópia confiável e um nome de destino novo em um sistema de arquivos com suporte a links físicos. O comando verifica a integridade, preserva a origem e remove as contas e credenciais do arquivo restaurado para impedir a volta de acessos revogados.

```sh
npm run restore -- /caminho/copia.db /caminho/recuperado.db
export OREMETRIX_DB_PATH=/caminho/recuperado.db
npm run user -- gestor admin
```

Confira os dados antes de retomar a operação. Recrie as demais contas, emita novas chaves e atualize as placas. Mantenha a variável do banco no ambiente do serviço.

## API

Requisições com corpo JSON usam `Content-Type: application/json` e até 16 KiB. Os caminhos abaixo têm prefixo `/api`.

| Rota | Acesso |
| --- | --- |
| `GET /session`, `POST /session`, `DELETE /session` | Consultar a própria sessão, entrar e sair |
| `GET /dashboard`, `GET /alerts`, `GET /points`, `GET /calibration` | Sessão autenticada |
| `GET /readings` | Sessão autenticada. CSV com `format=csv` exige operador ou administrador |
| `POST /points`, `PUT /points/:id` | Administrador |
| `POST /calibration`, `POST /calibration/:id/apply` | Operador ou administrador. A opção `force=1` exige administrador |
| `GET /settings/api-key` | Administrador. Retorna estado das chaves, atividade e informações de backup e simulação |
| `POST /settings/api-key`, `DELETE /settings/api-key` | Administrador. Emite ou revoga por `deviceId` |
| `GET /config/:deviceId` | Chave da placa correspondente ou simulador |
| `POST /readings` | Chave da placa vinculada ao ponto ou credencial de simulação para dados simulados |

O dispositivo envia `x-api-key`, com `deviceId`, `pointId`, `raw`, `moisture`, `ts` em milissegundos e `tempC` opcional no JSON. O firmware inclui `sampleId` com 32 dígitos hexadecimais minúsculos. Clientes que omitem esse campo não têm deduplicação por identificador. A API substitui datas anteriores a 2020 ou mais de dez minutos no futuro pelo horário de recebimento e sinaliza a origem em `tsSource`.

Em `GET /api/points`, o parâmetro `source` aceita `auto` (padrão do painel), `hardware` ou `simulated`. A resposta indica a origem efetiva e a contagem de alertas de hardware (até 1.000) em `hardwareAlerts`, inclusive em simulação. Por ponto, `alertOpen` e `alertKind` descrevem a origem escolhida mesmo sem leitura atual. Confira `stale`, `timingIssue` e `provisional`. O campo `trusted` indica uma leitura atual e coerente de hardware, inclusive se estiver acima do limite. A simulação tem estado próprio e nunca recebe essa confiança. Um alerta aberto prevalece no estado. Na incerteza ou com alerta aberto, a margem só mostra excesso negativo e fica nula nos demais casos.

Quando há ajuste, o GET de configuração inclui `calibrationVersion` (revisão crescente por ponto, em milissegundos). O firmware preserva essa versão na fila e a envia no POST. Clientes antigos podem continuar enviando dados sem versão, identificados como provisórios. O histórico guarda `deviceTs` original, `receivedAt`, umidade declarada, eventual recálculo e versões. Para incluir esses detalhes no CSV, use `format=csv&details=1`.

Somente `timing=live` atualiza o painel e os alertas. O relógio deve estar a até 15 s do recebimento, sem substituição de data, e avançar em relação à última leitura atual do ponto e origem. As demais ficam no histórico como `clock`, `backlog` ou `out_of_order`. Intervalos superiores a 15 s quebram a sequência. Após uma anomalia temporal, são necessárias três novas leituras elegíveis para confirmar ou encerrar o alerta.

## Verificação do software

```sh
npm test
npm run typecheck
npm run build
npm audit --package-lock-only
```

Os testes cobrem cadastro, autenticação, permissões, separação de origens, alertas, reenvio, calibração, CSV, migração e recuperação. A compilação PlatformIO e os testes de software não substituem a verificação de Wi-Fi, TLS, sensor, fila offline e precisão na placa física.

## Contribuidores

- **Codex (OpenAI)** — assistente de IA que contribuiu para o painel de monitoramento, o cadastro de pilhas e esteiras, a autenticação de usuários e dispositivos, os backups, os testes automatizados e a documentação.
