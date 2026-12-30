# Bancada de março de 2027

Use uma bancada autorizada, isolada do processo. Registre modelo, revisão, firmware, ponto, lote, horário e critério de aceitação combinado com o laboratório. Cada etapa abaixo requer observação real. Uma compilação bem-sucedida não substitui a bancada.

## Antes de energizar

1. Compare esquemas e fichas técnicas com `firmware/src/config.h`. Confirme que o alvo `esp32dev` corresponde à placa adquirida. Desligue a alimentação antes de mudar fios. Não deduza a função pela cor.
2. Na referência de 3,3 V use terra comum, saída analógica do capacitivo em GPIO34 e DQ do DS18B20 em GPIO4 com pull-up de 4,7 kΩ para 3,3 V. Verifique polaridade, alimentação, saída e limites com o laboratório. Nunca aplique 5 V ao ADC. Pare se a tensão for incerta.
3. Prepare banco exclusivo, usuário, ponto e chave de bancada por dispositivo conforme o README. Confira identificadores e origem HTTPS. A placa precisa alcançar o endereço de rede privado do servidor. Configure `OREMETRIX_BIND`, `OREMETRIX_ORIGIN`, DNS e firewall na rede autorizada. O loopback da placa não aponta para o computador.
4. Use o arquivo local ignorado `firmware/include/secrets.h` a partir do exemplo. Instale a CA do servidor e confira nome, validade e cadeia. A chave privada TLS fica no servidor. Não desative a verificação. Proteja chaves, binários, capturas e cópias. Não envie esses arquivos ao Git.
5. Na pasta firmware, compile com `pio run`. Confira porta e placa antes de gravar com `pio run --target upload`. Abra `pio device monitor -b 115200`. Se não houver porta, teste cabo de dados e driver. Se houver resets, desligue, isole módulos e verifique alimentação.

## Ler o diagnóstico

Salve uma captura de texto privada de até 8 MiB. Na raiz, rode `python3 scripts/diagnostico.py captura.txt` para obter contagens e dicas. O leitor aceita também linhas antigas. Um novo boot reinicia os contadores do firmware. Compartilhe apenas o resumo revisado, sem identificadores nem segredos.

| Campo ou sintoma | Como interpretar e agir |
| --- | --- |
| `wifi=0` | Confira rede, sinal, alimentação, DHCP e alcance. |
| `hora`, `ntp` | Hora plausível e notificação de sincronização desde o boot são sinais distintos. Confira NTP, DNS e diferença para o servidor. O sinal de sincronização não mede a deriva. |
| `configReady`, `resync` | Já recebeu configuração válida neste boot e precisa buscá-la de novo, respectivamente. Sem hora ou primeira configuração a amostra é descartada e conta em `inicio`. |
| `get`, `post` | Último código de cada operação. Zero pode indicar ausência de resposta. Código negativo pede conferir rede, hora, CA, nome e porta. Confira no histórico se houve inclusão ou duplicata. |
| 401, 403, 404 ou 409 | Verifique chave ativa, origem, rota e vínculo do ponto. A fila aguarda nova configuração com pausas de 30 a 60 s. Para alterar a chave gravada, recompile localmente e planeje a perda da fila em RAM. |
| 422 no POST | O servidor rejeitou a amostra. O firmware conta em `invalidas`, avança a fila e não registra sucesso para ela. Revise campos e limites. |
| 408, 429, 5xx ou transporte | A tentativa preserva corpo e identificador na RAM. A espera cresce de 5 a 60 s. `espera_ms` é o intervalo programado, não o tempo restante. |
| `fila`, `pico`, `excesso` | Ocupação, máximo e perdas por capacidade. A 21ª entrada substitui a mais antiga. Um reset apaga a fila. |
| `ciclo`, `ciclo_ms`, `erros` | Número e duração do ciclo de coleta e falhas acumuladas de configuração ou envio. Compare com horários reais. A rede pode alongar a cadência nominal de 5 s. |

## Critérios de bancada

- Confira contagem em `[ds18]`. Se zero, revise alimentação, DQ e resistor. Compare a temperatura com referência. A temperatura é opcional e não corrige umidade.
- Compare mediana de 15 amostras e EMA de fator 0,2 em condições repetidas. Valor fixo perto de 0 ou 4095 pede inspeção elétrica antes de ajustar a reta. Mantenha geometria e compactação constantes.
- Confirme GET 200 e POST 201 no banco de bancada. Interrompa apenas a conexão da placa por poucos ciclos após sincronizar. Observe crescimento, drenagem e identificadores únicos. Depois teste capacidade, perdas e reinício separadamente. Confira conservação dos coeficientes na NVS e a nova busca de configuração. Leituras atrasadas devem aparecer no histórico sem renovar o sinal.
- Use cinco ou mais pares distribuídos pela faixa, com referência em estufa conforme método do laboratório. Registre a revisão aplicada e aguarde a placa sincronizar. Reserve outras amostras para medir repetibilidade, MAE, RMSE e viés em pontos percentuais e R² preditivo. Salve a validação antes de sair.
- Verifique três altas e três normais com revisão coerente, sem induzir risco operacional. Em caso de alerta preventivo, divergência ou sinal antigo, preserve o histórico, inspecione e siga o procedimento do responsável. A chave identifica a placa e não garante a condição física.
- Antes da defesa de julho, faça restauração em destino separado e registre versão, evidências sem segredos, limitações e resultados medidos. Identifique demonstração e simulação explicitamente.
