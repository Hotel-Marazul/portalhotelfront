import "dotenv/config";
import { z } from "zod";

const optionalEnvEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().email().optional()
);

const optionalEnvPassword = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(12).optional()
);

const optionalEnvUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().url().optional()
);

const envBoolean = z.preprocess((value) => {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}, z.boolean().default(false));

const hotelTimezone = z.string().trim().default("America/Sao_Paulo").refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}, "HOTEL_TIMEZONE deve ser um identificador IANA válido.");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5000),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default("8h"),
  AUTH_COOKIE_NAME: z.string().default("auth_token"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  /** Endereço do portal que o hóspede abre (link de assinatura). Sem ele, a primeira origem do CORS. */
  APP_PUBLIC_URL: optionalEnvUrl,
  // Quantos proxies confiáveis ficam na frente (Caddy = 1). Nunca "true": o cliente forjaria o IP.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(0),
  DB_HOST: z.string().default("localhost"),
  DB_PORT: z.coerce.number().default(5432),
  DB_NAME: z.string().default("portal_hotel"),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  HOTEL_TIMEZONE: hotelTimezone,
  AGENTS_API_URL: z.string().url().optional(),
  AGENTS_API_KEY: z.string().min(32).optional(),
  ASSISTANT_ENABLED: envBoolean,
  ASSISTANT_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(100),
  WHATSAPP_ENABLED: envBoolean,
  EVOLUTION_API_URL: optionalEnvUrl,
  // URL interna do backend que a Evolution chama (ex.: http://backend:5000/api/whatsapp/webhook).
  WHATSAPP_WEBHOOK_URL: optionalEnvUrl,
  EVOLUTION_API_KEY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(16).optional()
  ),
  EVOLUTION_INSTANCE: z.string().trim().min(1).default("marazul"),
  WHATSAPP_WEBHOOK_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(32).optional()
  ),
  WHATSAPP_AI_ENABLED: envBoolean,
  WHATSAPP_AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(10000).default(400),
  WHATSAPP_MEDIA_MAX_BYTES: z.coerce.number().int().min(1024).max(100 * 1024 * 1024).default(16 * 1024 * 1024),
  WHATSAPP_RETENTION_MONTHS: z.coerce.number().int().min(1).max(60).default(12),
  WHATSAPP_PRIVACY_NOTICE: z.string().max(300).default(
    "Esta conversa fica registrada no sistema do Hotel Marazul para o seu atendimento."
  ),
  BOOTSTRAP_ADMIN_NAME: z.string().trim().min(1).default("Administrador"),
  BOOTSTRAP_ADMIN_EMAIL: optionalEnvEmail,
  BOOTSTRAP_ADMIN_PASSWORD: optionalEnvPassword,
  SEED_RECEPTIONIST_EMAIL: optionalEnvEmail,
  SEED_RECEPTIONIST_PASSWORD: optionalEnvPassword
}).superRefine((values, context) => {
  if (Boolean(values.BOOTSTRAP_ADMIN_EMAIL) !== Boolean(values.BOOTSTRAP_ADMIN_PASSWORD)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["BOOTSTRAP_ADMIN_EMAIL"],
      message: "BOOTSTRAP_ADMIN_EMAIL e BOOTSTRAP_ADMIN_PASSWORD devem ser informados juntos."
    });
  }

  if (Boolean(values.SEED_RECEPTIONIST_EMAIL) !== Boolean(values.SEED_RECEPTIONIST_PASSWORD)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SEED_RECEPTIONIST_EMAIL"],
      message: "SEED_RECEPTIONIST_EMAIL e SEED_RECEPTIONIST_PASSWORD devem ser informados juntos."
    });
  }

  if (values.WHATSAPP_ENABLED && !values.EVOLUTION_API_URL) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["EVOLUTION_API_URL"],
      message: "EVOLUTION_API_URL é obrigatório quando WHATSAPP_ENABLED=true."
    });
  }
  if (values.WHATSAPP_ENABLED && !values.EVOLUTION_API_KEY) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["EVOLUTION_API_KEY"],
      message: "EVOLUTION_API_KEY é obrigatório quando WHATSAPP_ENABLED=true."
    });
  }
  if (values.WHATSAPP_ENABLED && !values.WHATSAPP_WEBHOOK_SECRET) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["WHATSAPP_WEBHOOK_SECRET"],
      message: "WHATSAPP_WEBHOOK_SECRET é obrigatório quando WHATSAPP_ENABLED=true."
    });
  }

  if (values.NODE_ENV === "production" && values.JWT_SECRET.length < 32) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["JWT_SECRET"],
      message: "Em produção, JWT_SECRET precisa de pelo menos 32 caracteres (openssl rand -hex 32)."
    });
  }

  if ((values.WHATSAPP_AI_ENABLED || values.ASSISTANT_ENABLED) && (!values.AGENTS_API_URL || !values.AGENTS_API_KEY)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["AGENTS_API_URL"],
      message: "AGENTS_API_URL e AGENTS_API_KEY são obrigatórios quando a IA do WhatsApp ou o assistente está habilitado."
    });
  }
});

export const env = envSchema.parse(process.env);
