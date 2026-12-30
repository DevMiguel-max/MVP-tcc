import { z } from "zod";
import { ADC_MAX, DEFAULT_LIMIT } from "./defaults";

/** Payload enviado pelo firmware (ou simulador) em POST /api/readings. */
export const readingPayloadSchema = z.object({
  calibrationVersion: z.number().int().nonnegative().optional(),
  sampleId: z.string().regex(/^[0-9a-f]{32}$/).optional(),
  deviceId: z.string().trim().min(1).max(64),
  pointId: z.string().trim().min(1).max(32),
  /** leitura bruta JÁ FILTRADA (mediana + média móvel exponencial), em contagens do ADC */
  raw: z.number().finite().min(0).max(ADC_MAX),
  /** °C; null/ausente quando o DS18B20 não responde */
  tempC: z.number().finite().min(-55).max(125).nullish(),
  /** umidade % calculada no dispositivo com a calibração vigente */
  moisture: z.number().finite().min(0).max(100),
  /** epoch em milissegundos */
  ts: z.number().int().nonnegative(),
  /** true somente para dados do simulador — vira a etiqueta "SIMULADO" na interface */
  simulated: z.boolean().optional().default(false),
});
export type ReadingPayload = z.infer<typeof readingPayloadSchema>;

const pointFields = z.object({
  name: z.string().trim().min(1, "Informe o nome do ponto.").max(60, "Use até 60 caracteres no nome."),
  limit: z.number().finite().gt(0, "O limite deve ser maior que zero.").max(100, "O limite máximo é 100%."),
});

const identifier = z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/,
  "Comece com uma letra ou número. Use apenas letras sem acento, números, hífen e sublinhado.");

export const pointCreateSchema = pointFields.extend({
  id: identifier.max(32).toUpperCase(),
  kind: z.enum(["pilha", "correia"]),
  deviceId: identifier.max(64),
  limit: pointFields.shape.limit.default(DEFAULT_LIMIT),
}).strict();

export const pointUpdateSchema = pointFields.partial()
  .refine((v) => v.name !== undefined || v.limit !== undefined, {
    message: "Informe name e/ou limit.",
  });

const pairSchema = z.object({
  raw: z.number().finite().min(0).max(ADC_MAX),
  moisture: z.number().finite().min(0).max(100),
});

export const calibrationRequestSchema = z.object({
  pointId: z.string().trim().min(1).max(32),
  pairs: z
    .array(pairSchema)
    .min(3, "Informe ao menos 3 pares (leitura bruta, umidade real).")
    .max(50),
});
