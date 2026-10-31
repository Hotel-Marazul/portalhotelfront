import { z } from 'zod';

export const TEMPLATE_VARIABLES = ['nome', 'quarto', 'entrada', 'saida', 'endereco', 'link_mapa', 'chave_pix', 'horario_entrada', 'horario_saida'] as const;
export type TemplateVariable = typeof TEMPLATE_VARIABLES[number];
const key = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_-]{1,59}$/);
export const quickReplyBodySchema = z.object({
  shortcut: z.string().trim().transform(v => v.replace(/^\//, '').toLowerCase()).pipe(z.string().regex(/^[a-z0-9-]{2,40}$/)),
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(4000).refine(value => {
    const literals = value.replace(/\{([a-z_]+)\}/g, (token, name) => TEMPLATE_VARIABLES.includes(name) ? '' : token);
    return !/[{}]/.test(literals);
  }, 'Use somente as variáveis permitidas.'),
  active: z.boolean().default(true)
}).strict();
export const quickReplyUpdateSchema = quickReplyBodySchema.extend({ version: z.number().int().positive() });
export const knowledgeBodySchema = z.object({
  key,
  title: z.string().trim().min(1).max(100),
  value: z.string().trim().min(1).max(2000),
  visibility: z.enum(['public', 'internal']).default('public'),
  active: z.boolean().default(true)
}).strict().refine(v => !/(senha|password|secret|token|credential)/i.test(v.key + ' ' + v.title + ' ' + v.value), 'Não cadastre senhas ou credenciais na Base.');
export const knowledgeUpdateSchema = knowledgeBodySchema.safeExtend({ version: z.number().int().positive() });
export const libraryQuerySchema = z.object({
  search: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  includeInactive: z.enum(['0', '1']).default('0')
}).strict();
export const expansionBodySchema = z.object({ reservationId: z.string().uuid().nullable().default(null) }).strict();
export const quickReplyUseSchema = z.object({
  expansionId: z.string().uuid(),
  fillings: z.partialRecord(z.enum(TEMPLATE_VARIABLES), z.string().trim().min(1).max(2000)).default({})
}).strict();
export type QuickReplyUse = z.infer<typeof quickReplyUseSchema>;

export function expandTemplate(body: string, values: Partial<Record<TemplateVariable, string>>) {
  const parts: Array<{ text: string; gap: boolean; key?: TemplateVariable }> = [];
  let last = 0;
  for (const match of body.matchAll(/\{([a-z_]+)\}/g)) {
    if (match.index! > last) parts.push({ text: body.slice(last, match.index), gap: false });
    const name = match[1] as TemplateVariable;
    const value = values[name]?.trim();
    parts.push({ text: value || `[completar ${name}]`, gap: !value, ...(!value ? { key: name } : {}) });
    last = match.index! + match[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last), gap: false });
  return { parts, text: parts.map(p => p.text).join(''), gaps: [...new Set(parts.flatMap(p => p.key ? [p.key] : []))] };
}

export function publicKnowledgeContext(rows: Array<{ key: string; value: string; visibility: string; active: boolean }>) {
  const source = rows.filter(r => r.active && r.visibility === 'public').sort((a, b) => a.key.localeCompare(b.key));
  const facts: Array<{ key: string; value: string }> = [];
  for (const { key, value } of source) {
    if (facts.length >= 30 || JSON.stringify([...facts, { key, value }]).length > 12000) break;
    facts.push({ key, value });
  }
  return { facts, truncated: facts.length < source.length };
}
