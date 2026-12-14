import { z } from "zod";
import { isValidCpf } from "../../utils/cpf.js";

export const clientBodySchema = z.object({
  fullName: z.string().trim().min(3),
  cpf: z.string().trim().max(14).refine((value) => value === "" || isValidCpf(value), { message: "CPF inválido." }).default(""),
  email: z.union([z.string().trim().email(), z.literal("")]).default(""),
  fone: z.string().trim().min(8),
  automovel: z.string().optional().default(""),
  placa: z.string().optional().default(""),
  address: z.string().trim().max(200).default(""),
  city: z.string().trim().max(100).default(""),
  state: z
    .string()
    .trim()
    .refine((value) => value === "" || /^[A-Za-z]{2}$/.test(value), { message: "UF deve ter duas letras." })
    .transform((value) => value.toUpperCase())
    .default(""),
  profession: z.string().trim().max(100).default(""),
  // CEP opcional no cadastro, exigido no check-in (exceto quem mora fora do Brasil).
  cep: z.string().trim()
    .refine((value) => value === "" || /^\d{5}-?\d{3}$/.test(value), { message: "CEP deve ter 8 dígitos." })
    .transform((value) => value.replace(/\D/g, ""))
    .default(""),
  neighborhood: z.string().trim().max(100).default(""),
  livesAbroad: z.boolean().default(false),
  country: z.string().trim().max(60).default("")
});

export const updateClientBodySchema = clientBodySchema.extend({
  // Omitir CPF na edição preserva o valor salvo; não aplicar o default de criação.
  cpf: clientBodySchema.shape.cpf.removeDefault().optional(),
  // Cliente antigo que não envia endereço não apaga o que está salvo.
  address: clientBodySchema.shape.address.removeDefault().optional(),
  city: clientBodySchema.shape.city.removeDefault().optional(),
  state: clientBodySchema.shape.state.removeDefault().optional(),
  profession: clientBodySchema.shape.profession.removeDefault().optional(),
  cep: clientBodySchema.shape.cep.removeDefault().optional(),
  neighborhood: clientBodySchema.shape.neighborhood.removeDefault().optional(),
  livesAbroad: clientBodySchema.shape.livesAbroad.removeDefault().optional(),
  country: clientBodySchema.shape.country.removeDefault().optional()
});

export const clientIdSchema = z.object({
  id: z.string().uuid()
});

export const clientListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  includeInactive: z.enum(["true", "false"]).optional()
});
