/*
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  OREMETRIX — Firmware do sensor de umidade (ESP32)
 *
 *  Lê o sensor capacitivo (ADC) e o DS18B20, filtra, aplica
 *  a calibração linear e envia por HTTPS (intervalo nominal de 5 s).
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 */

#include <Arduino.h>
#include <time.h>
#include <sys/time.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <esp_random.h>
#include <esp_sntp.h>
#include <atomic>
#include <Preferences.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ArduinoJson.h>

#include "config.h"
#include "delivery.h"

// Se o secrets.h não existir, o build falha com uma mensagem clara.
#if __has_include("../include/secrets.h")
  #include "../include/secrets.h"
#else
  #error "Copie firmware/include/secrets.h.example para firmware/include/secrets.h e preencha as credenciais."
#endif

// ── Globais ──────────────────────────────────────────────────

Preferences prefs;
OneWire oneWire(PIN_DS18B20);
DallasTemperature ds18(&oneWire);

// Calibração vigente (atualizada via GET /api/config)
float calA = DEFAULT_CAL_A;
float calB = DEFAULT_CAL_B;
uint64_t calibrationVersion = 0;

// EMA (média móvel exponencial)
float emaValue = -1.0f;  // -1 indica "não inicializado"

// Fila de leituras pendentes (buffer offline)
struct QueuedReading {
  float raw;
  float tempC;
  float moisture;
  uint64_t ts;   // epoch em ms: precisa de 64 bits (unsigned long tem 32 bits no ESP32)
  uint64_t version; // Revisão usada na coleta, mesmo após reconexão.
  char sampleId[33];
};
QueuedReading offlineQueue[QUEUE_MAX_SIZE];
int queueHead = 0;
int queueCount = 0;
RetryWindow retry;
bool resync = false;
unsigned long invalidSamples = 0, overflowLosses = 0, startupLosses = 0;
unsigned long cycle = 0, failures = 0;
int maxQueue = 0, lastPost = 0, lastConfig = 0;
std::atomic<bool> synced{false};

unsigned long lastSendMs = 0;
unsigned long lastWifiAttemptMs = 0;
const unsigned long WIFI_RETRY_INTERVAL = 10000; // tenta reconectar a cada 10 s sem travar as leituras
unsigned long lastConfigFetchMs = 0;
bool configReady = false;
const unsigned long CONFIG_FETCH_INTERVAL = 60000; // busca config a cada 60 s

// ── Filtragem ────────────────────────────────────────────────

/**
 * Mediana de N amostras do ADC.
 */
float readMedian(int pin, int n) {
  int samples[MEDIAN_SAMPLES];
  for (int i = 0; i < n; i++) {
    samples[i] = analogRead(pin);
    delayMicroseconds(500);
  }
  // Insertion sort (N pequeno)
  for (int i = 1; i < n; i++) {
    int key = samples[i];
    int j = i - 1;
    while (j >= 0 && samples[j] > key) {
      samples[j + 1] = samples[j];
      j--;
    }
    samples[j + 1] = key;
  }
  return (float)samples[n / 2];
}

/**
 * Média móvel exponencial.
 */
float applyEMA(float newValue) {
  if (emaValue < 0) {
    emaValue = newValue;  // primeiro valor
  } else {
    emaValue = EMA_ALPHA * newValue + (1.0f - EMA_ALPHA) * emaValue;
  }
  return emaValue;
}

// ── Temperatura ──────────────────────────────────────────────

/**
 * Lê o DS18B20. Retorna NAN se falhar.
 */
float readTemperature() {
  ds18.requestTemperatures();
  float t = ds18.getTempCByIndex(0);
  if (t == DEVICE_DISCONNECTED_C || t < -55.0f || t > 125.0f) {
    return NAN;
  }
  return t;
}

// ── Wi-Fi ────────────────────────────────────────────────────

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;

  WiFi.persistent(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

bool beginSecure(HTTPClient &http, NetworkClientSecure &client, const String &url) {
  if (!url.startsWith("https://") || strlen(API_KEY) != 47 || time(nullptr) < 1700000000L ||
      strlen(SERVER_CA) < 64) return false;
  client.setCACert(SERVER_CA);
  client.setHandshakeTimeout(6);
  if (!http.begin(client, url)) return false;
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  http.setConnectTimeout(3000);
  http.setTimeout(5000);
  http.addHeader("x-api-key", API_KEY);
  return true;
}

// ── Fila offline ─────────────────────────────────────────────

void enqueue(float raw, float tempC, float moisture, uint64_t ts) {
  if (queueCount >= QUEUE_MAX_SIZE) {
    ++overflowLosses;
    Serial.println("[fila] Cheia — descartando a mais antiga.");
    queueHead = (queueHead + 1) % QUEUE_MAX_SIZE;
    queueCount--;
  }
  int idx = (queueHead + queueCount) % QUEUE_MAX_SIZE;
  QueuedReading &q = offlineQueue[idx];
  q = { raw, tempC, moisture, ts, calibrationVersion, {} };
  for (int i = 0; i < 4; i++) {
    snprintf(q.sampleId + i * 8, 9, "%08lx", (unsigned long)esp_random());
  }
  queueCount++;
  if (queueCount > maxQueue) maxQueue = queueCount;
}

void dequeue() {
  queueHead = (queueHead + 1) % QUEUE_MAX_SIZE;
  queueCount--;
}

// ── HTTP ─────────────────────────────────────────────────────

// Transportes sem resposta usam código não positivo.
int sendReading(const QueuedReading &q) {
  const float raw = q.raw, tempC = q.tempC, moisture = q.moisture;
  if (WiFi.status() != WL_CONNECTED) return 0;

  NetworkClientSecure client;
  HTTPClient http;
  String url = String(SERVER_URL) + "/api/readings";
  if (!beginSecure(http, client, url)) return 0;
  http.addHeader("Content-Type", "application/json");

  JsonDocument doc;
  doc["deviceId"] = DEVICE_ID;
  doc["pointId"] = POINT_ID;
  doc["raw"] = raw;
  if (!isnan(tempC)) doc["tempC"] = tempC;
  doc["moisture"] = moisture;
  doc["ts"] = q.ts;
  doc["sampleId"] = q.sampleId;
  if (q.version) doc["calibrationVersion"] = q.version;

  String body;
  serializeJson(doc, body);

  int code = http.POST(body);
  bool ok = (code >= 200 && code < 300);

  if (ok) {
    Serial.printf("[http] Enviado: moisture=%.2f%% raw=%.1f temp=%.1f°C → %d\n",
                  moisture, raw, tempC, code);
  } else {
    Serial.printf("[http] Erro %d ao enviar.\n", code);
  }

  http.end();
  return code;
}

void drainQueue() {
  if (WiFi.status() != WL_CONNECTED || resync || !retry.ready(millis())) return;
  for (int i = 0; i < 5 && queueCount > 0; ++i) {
    const int code = sendReading(offlineQueue[queueHead]);
    lastPost = code;
    const Delivery result = classifyDelivery(code);
    if (result != Delivery::Accepted) ++failures;
    if (result == Delivery::Retry || result == Delivery::Reconfigure) {
      resync = result == Delivery::Reconfigure;
      retry.defer(millis(), resync);
      if (resync) Serial.println("[cfg] Verifique chave, ponto e dispositivo. Fila preservada.");
      return;
    }
    if (result == Delivery::InvalidSample) {
      ++invalidSamples;
      Serial.println("[fila] Descarte HTTP 422. Amostra inválida.");
    }
    dequeue();
    retry.reset();
  }
}

/**
 * Busca a calibração e o limite atuais do servidor.
 */
bool fetchConfig() {
  bool valid = false;
  lastConfig = 0;
  if (WiFi.status() != WL_CONNECTED) return false;

  NetworkClientSecure client;
  HTTPClient http;
  String url = String(SERVER_URL) + "/api/config/" + DEVICE_ID;
  if (!beginSecure(http, client, url)) {
    Serial.println("[cfg] Confira a URL HTTPS, a chave, o certificado e o relógio.");
    return false;
  }

  int code = http.GET();
  lastConfig = code;
  if (code == 200) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getString());
    if (!err && doc["a"].is<float>() && doc["b"].is<float>() &&
        isfinite(doc["a"].as<float>()) && isfinite(doc["b"].as<float>())) {
      calibrationVersion = doc["calibrationVersion"] | uint64_t(0);
      valid = true;
      configReady = true;
      float newA = doc["a"].as<float>();
      float newB = doc["b"].as<float>();
      if (newA != calA || newB != calB) {
        calA = newA;
        calB = newB;
        // Salva na NVS para sobreviver a resets
        prefs.begin("oremetrix", false);
        prefs.putFloat("calA", calA);
        prefs.putFloat("calB", calB);
        prefs.end();
        Serial.printf("[cfg] Nova calibração: a=%.6f b=%.4f\n", calA, calB);
      }
    }
  } else {
    Serial.printf("[cfg] Erro %d ao buscar config.\n", code);
  }
  http.end();
  return valid;
}

// ── Setup ────────────────────────────────────────────────────

void setup() {
  Serial.begin(115200);
  delay(100);
  Serial.println("\n=== OREMETRIX — Sensor de Umidade ===");
  Serial.printf("Device: %s  Point: %s\n", DEVICE_ID, POINT_ID);

  // ADC
  analogReadResolution(12);       // 0–4095
  analogSetAttenuation(ADC_11db); // 0–3.3 V

  // DS18B20
  ds18.begin();
  Serial.printf("[ds18] %d sensor(es) encontrado(s).\n", ds18.getDeviceCount());

  // Calibração salva na NVS
  prefs.begin("oremetrix", true);  // somente leitura
  calA = prefs.getFloat("calA", DEFAULT_CAL_A);
  calB = prefs.getFloat("calB", DEFAULT_CAL_B);
  prefs.end();
  Serial.printf("[cal] a=%.6f b=%.4f\n", calA, calB);

  // Wi-Fi
  connectWiFi();

  // O relógio permite verificar a validade do certificado e datar as leituras.
  esp_sntp_set_time_sync_notification_cb([](struct timeval *) { synced.store(true); });
  configTime(0, 0, "pool.ntp.org", "time.google.com");

  // O loop aguarda Wi-Fi e sincronização do relógio antes da primeira conexão TLS.
}

// ── Loop ─────────────────────────────────────────────────────

// Apenas campos numéricos. Sem corpo HTTP, URL, SSID ou credenciais.
void diagnostics(unsigned long started, bool clockReady) {
  Serial.printf("[diag] ciclo=%lu wifi=%d hora=%d ntp=%d configReady=%d resync=%d "
                "get=%d post=%d fila=%d pico=%d invalidas=%lu excesso=%lu inicio=%lu "
                "erros=%lu espera_ms=%lu ciclo_ms=%lu\n",
                ++cycle, WiFi.status() == WL_CONNECTED, clockReady, synced.load(), configReady,
                resync, lastConfig, lastPost, queueCount, maxQueue, invalidSamples, overflowLosses,
                startupLosses, failures, retry.waitMs, millis() - started);
}

void loop() {
  unsigned long now = millis();

  // Reconexão não bloqueante: se o Wi-Fi cair, as leituras continuam e vão para a fila.
  if (WiFi.status() != WL_CONNECTED && now - lastWifiAttemptMs >= WIFI_RETRY_INTERVAL) {
    lastWifiAttemptMs = now;
    WiFi.reconnect();
  }

  // Busca config periodicamente
  const bool clockReady = time(nullptr) > 1700000000L;
  const bool configDue = lastConfigFetchMs == 0 ||
      now - lastConfigFetchMs >= CONFIG_FETCH_INTERVAL;
  if (clockReady && WiFi.status() == WL_CONNECTED &&
      (resync ? retry.ready(now) : configDue)) {
    const bool valid = fetchConfig();
    lastConfigFetchMs = millis();
    if (!valid) {
      ++failures;
      resync = true;
      retry.defer(lastConfigFetchMs, true);
    } else {
      // Um GET válido não confirma que o POST já funciona.
      resync = false;
    }
  }

  // Leitura + envio no intervalo configurado
  if (now - lastSendMs >= SEND_INTERVAL_MS) {
    lastSendMs = now;

    // 1. Leitura com mediana
    float rawMedian = readMedian(PIN_MOISTURE_ADC, MEDIAN_SAMPLES);

    // 2. EMA
    float rawFiltered = applyEMA(rawMedian);

    // 3. Calibração: umidade = a * raw + b
    float moisture = calA * rawFiltered + calB;
    moisture = constrain(moisture, 0.0f, 100.0f);

    // 4. Temperatura
    float tempC = readTemperature();

    // Não atribua o horário da reconexão a uma amostra sem hora conhecida.
    if (!clockReady || !configReady) {
      ++startupLosses;
      diagnostics(now, clockReady);
      Serial.println("[leitura] Aguardando hora e configuração do servidor. Amostra local descartada.");
      return;
    }
    struct timeval tv;
    gettimeofday(&tv, NULL);
    uint64_t tsMs = (tv.tv_sec > 1700000000L)
                        ? (uint64_t)tv.tv_sec * 1000ULL + (uint64_t)(tv.tv_usec / 1000)
                        : 0ULL;

    Serial.printf("[leitura] raw=%.1f filtrada=%.1f moisture=%.2f%% temp=%.1f°C\n",
                  rawMedian, rawFiltered, moisture, tempC);

    // O identificador permanece o mesmo se o servidor gravar e a resposta se perder.
    enqueue(rawFiltered, tempC, moisture, tsMs);
    drainQueue();
    diagnostics(now, clockReady);
  }
  delay(100);
}
