import { z } from "zod";

function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  const calc = (digits: string, weights: number[]) =>
    digits.split("").reduce((sum, d, i) => sum + Number(d) * weights[i], 0);

  const w1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
  const r1 = (calc(cpf.slice(0, 9), w1) * 10) % 11;
  const d1 = r1 >= 10 ? 0 : r1;
  if (d1 !== Number(cpf[9])) return false;

  const w2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
  const r2 = (calc(cpf.slice(0, 10), w2) * 10) % 11;
  const d2 = r2 >= 10 ? 0 : r2;
  return d2 === Number(cpf[10]);
}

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
  profession: z.string().trim().max(100).default("")
});

export const updateClientBodySchema = clientBodySchema.extend({
  // Omitir CPF na edição preserva o valor salvo; não aplicar o default de criação.
  cpf: clientBodySchema.shape.cpf.removeDefault().optional(),
  // Cliente antigo que não envia endereço não apaga o que está salvo.
  address: clientBodySchema.shape.address.removeDefault().optional(),
  city: clientBodySchema.shape.city.removeDefault().optional(),
  state: clientBodySchema.shape.state.removeDefault().optional(),
  profession: clientBodySchema.shape.profession.removeDefault().optional()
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
