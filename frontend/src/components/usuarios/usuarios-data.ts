import type { UserRole } from "../../config/navigation";

export const PASSWORD_MIN_LENGTH = 12;

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  deactivatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export function validatePasswordChange(current: string, next: string, confirmation: string): string | null {
  if (!current) return "Digite a senha atual.";
  if (next.length < PASSWORD_MIN_LENGTH) return `A nova senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  if (next === current) return "A nova senha precisa ser diferente da atual.";
  if (next !== confirmation) return "A confirmação não confere com a nova senha.";
  return null;
}

export interface UserFormState {
  name: string;
  email: string;
  role: UserRole;
  password: string;
}

export type UserFormErrors = Partial<Record<keyof UserFormState, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ao editar, e-mail e senha não vão: só nome e perfil mudam. */
export function validateUserForm(form: UserFormState, editing: boolean): UserFormErrors {
  const errors: UserFormErrors = {};
  if (form.name.trim().length < 2) errors.name = "Informe o nome.";
  if (!editing) {
    if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = "Informe um e-mail válido.";
    if (form.password.length < PASSWORD_MIN_LENGTH) errors.password = `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  return errors;
}

/** "Hoje, 14:05", "Ontem, 09:12", "12/11/2026" ou "Nunca entrou". */
export function lastAccessLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "Nunca entrou";
  const date = new Date(iso);
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(date)) / 86_400_000);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 0) return `Hoje, ${time}`;
  if (diffDays === 1) return `Ontem, ${time}`;
  return date.toLocaleDateString("pt-BR");
}

/** Ativos primeiro; dentro de cada grupo, Administrador, Gerente e Recepção, por nome. */
export function sortUsers(users: ManagedUser[]): ManagedUser[] {
  const order: Record<UserRole, number> = { platform_admin: 0, admin: 1, receptionist: 2 };
  return [...users].sort((a, b) =>
    Number(b.active) - Number(a.active) || order[a.role] - order[b.role] || a.name.localeCompare(b.name, "pt-BR"));
}

export const AUDIT_ACTION_LABELS = {
  login_succeeded: "Entrou",
  login_failed: "Falha no login",
  user_created: "Usuário criado",
  user_updated: "Usuário alterado",
  user_deactivated: "Usuário desativado",
  user_reactivated: "Usuário reativado",
  user_password_reset: "Senha redefinida",
  password_changed: "Senha trocada",
  payment_reversed: "Estorno",
  category_price_changed: "Diária alterada",
  pricing_rule_changed: "Regra de preço alterada",
  rate_plan_changed: "Plano tarifário alterado",
  season_created: "Temporada cadastrada",
  season_updated: "Temporada alterada",
  expense_created: "Despesa lançada",
  expense_updated: "Despesa alterada",
  expense_voided: "Despesa anulada",
  consumption_item_changed: "Item de consumo alterado",
  client_updated: "Hóspede alterado",
  whatsapp_automatic_reply_added: "Mensagem automática cadastrada",
  whatsapp_automatic_reply_removed: "Mensagem automática removida",
  hotel_rules_changed: "Regras do hotel alteradas",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTION_LABELS;

export interface AuditEventDto {
  id: string;
  occurredAt: string;
  action: AuditAction;
  actor: { id: string | null; email: string | null; name: string | null } | null;
  target: { type: string; id: string | null; name: string | null } | null;
  ip: string | null;
  userAgent: string | null;
  details: Record<string, unknown>;
}

export interface AuditPage {
  items: AuditEventDto[];
  total: number;
  limit: number;
  offset: number;
  from: string;
  to: string;
}

const ROLE_NAMES: Record<string, string> = { platform_admin: "Administrador", admin: "Gerente", receptionist: "Recepção" };

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  role: "Perfil",
  couplePrice: "Casal",
  singlePrice: "Solteiro · só café",
  singleHalfBoardPrice: "Solteiro · meia pensão",
  halfBoardPrice: "Meia pensão",
  rateValidFrom: "Validade de",
  rateValidUntil: "Validade até",
  price: "Valor",
  minAge: "Idade mínima",
  maxAge: "Idade máxima",
  billingBasis: "Cobrança",
  active: "Ativo",
  billingMode: "Cobrança",
  validFrom: "Válido de",
  validUntil: "Válido até",
  minimumNights: "Mínimo de noites",
  startsOn: "Início",
  endsOn: "Fim",
  season: "Temporada",
  supplier: "Fornecedor",
  category: "Categoria",
  description: "Descrição",
  invoiceDate: "Data da nota",
  dueDate: "Vencimento",
  paidOn: "Pago em",
  amount: "Total",
  unitPrice: "Preço",
  fullName: "Nome",
  email: "E-mail",
  fone: "Telefone",
  automovel: "Automóvel",
  placa: "Placa",
  address: "Endereço",
  city: "Cidade",
  state: "UF",
  profession: "Profissão",
};

const EXPENSE_CATEGORY_NAMES: Record<string, string> = {
  food_beverage: "Alimentos e bebidas",
  cleaning_laundry: "Limpeza e lavanderia",
  maintenance: "Manutenção",
  staff: "Pessoal",
  utilities: "Energia, água e gás",
  taxes_fees: "Impostos e taxas",
  other: "Outros",
};

const MONEY_FIELDS = new Set(["couplePrice", "singlePrice", "singleHalfBoardPrice", "halfBoardPrice", "price", "amount", "unitPrice"]);
const DATE_FIELDS = new Set(["startsOn", "endsOn", "invoiceDate", "dueDate", "paidOn", "validFrom", "validUntil", "rateValidFrom", "rateValidUntil"]);
const isoToBr = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : iso;

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Valores de plano tarifário chegam como "amount:Categoria · café · casal".
const AMOUNT_PREFIX = "amount:";

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.startsWith(AMOUNT_PREFIX) && typeof value === "number") return money(value);
  if (field === "category" && typeof value === "string") return EXPENSE_CATEGORY_NAMES[value] ?? value;
  if (DATE_FIELDS.has(field) && typeof value === "string") return isoToBr(value);
  if (field === "billingMode") return value === "package" ? "pacote" : value === "daily" ? "por diária" : String(value);
  if (field === "role" && typeof value === "string") return ROLE_NAMES[value] ?? value;
  if (MONEY_FIELDS.has(field) && typeof value === "number") return money(value);
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (field === "billingBasis") return value === "per_stay" ? "por hospedagem" : value === "per_daily" ? "por diária" : String(value);
  return String(value);
}

function describeChanges(changes: unknown): string {
  if (!changes || typeof changes !== "object") return "";
  return Object.entries(changes as Record<string, { before?: unknown; after?: unknown }>)
    .map(([field, change]) => {
      const label = field.startsWith(AMOUNT_PREFIX) ? field.slice(AMOUNT_PREFIX.length) : FIELD_LABELS[field] ?? field;
      return `${label}: ${formatValue(field, change?.before)} → ${formatValue(field, change?.after)}`;
    })
    .join(" · ");
}

const LOGIN_REASONS: Record<string, string> = {
  wrong_password: "Senha errada",
  unknown_email: "E-mail não cadastrado",
  inactive: "Conta desativada",
};

/** Uma linha em português com o alvo e o antes e depois do que mudou. */
/** "+ Silêncio depois das 22h. · − Não aceitamos animais de estimação." */
function describeRulesChange(before: unknown, after: unknown): string {
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((rule): rule is string => typeof rule === "string") : []);
  const previous = list(before);
  const next = list(after);
  const added = next.filter((rule) => !previous.includes(rule)).map((rule) => `+ ${rule}`);
  const removed = previous.filter((rule) => !next.includes(rule)).map((rule) => `− ${rule}`);
  return [...added, ...removed].join(" · ") || "Ordem das regras alterada";
}

export function describeAuditEvent(event: AuditEventDto): string {
  const details = event.details ?? {};
  const targetName = event.target?.name ?? (typeof details.email === "string" ? details.email : "");
  switch (event.action) {
    case "login_failed": {
      const reason = LOGIN_REASONS[String(details.reason)] ?? "Falha";
      return details.reason === "unknown_email" && event.actor?.email ? `${reason}: ${event.actor.email}` : reason;
    }
    case "login_succeeded":
    case "password_changed":
      return "";
    case "user_created":
      return `${String(details.name ?? targetName)} · ${formatValue("role", details.role)}`;
    case "user_updated":
      return [targetName, describeChanges(details)].filter(Boolean).join(" · ");
    case "user_deactivated":
    case "user_reactivated":
    case "user_password_reset":
      return targetName;
    case "payment_reversed":
      return [
        typeof details.amount === "number" ? money(details.amount) : "",
        typeof details.method === "string" ? details.method : "",
        typeof details.reason === "string" ? `“${details.reason}”` : "",
      ].filter(Boolean).join(" · ");
    case "category_price_changed":
    case "rate_plan_changed":
      return [String(details.name ?? ""), describeChanges(details.changes)].filter(Boolean).join(" · ");
    case "pricing_rule_changed":
      return [String(details.label ?? ""), describeChanges(details.changes)].filter(Boolean).join(" · ");
    case "season_created":
      return `${String(details.name ?? "")} · ${formatValue("startsOn", details.startsOn)} a ${formatValue("endsOn", details.endsOn)}`;
    case "consumption_item_changed":
    case "season_updated":
    case "client_updated":
      return [String(details.name ?? ""), describeChanges(details.changes)].filter(Boolean).join(" · ");
    case "expense_created":
      return [String(details.supplier ?? ""), formatValue("amount", details.amount), `vence ${formatValue("dueDate", details.dueDate)}`, formatValue("category", details.category)].join(" · ");
    case "expense_updated":
      return [String(details.supplier ?? ""), describeChanges(details.changes)].filter(Boolean).join(" · ");
    case "expense_voided":
      return [String(details.supplier ?? ""), formatValue("amount", details.amount), typeof details.reason === "string" ? `“${details.reason}”` : ""].filter(Boolean).join(" · ");
    case "whatsapp_automatic_reply_added":
    case "whatsapp_automatic_reply_removed":
      return typeof details.preview === "string" ? `“${details.preview}”` : "";
    case "hotel_rules_changed":
      return describeRulesChange(details.before, details.after);
    default:
      return "";
  }
}

/** "Chrome · Windows", "Safari · iPhone". */
export function summarizeUserAgent(userAgent: string | null): string {
  if (!userAgent) return "—";
  const browser = /Edg\//.test(userAgent) ? "Edge"
    : /OPR\//.test(userAgent) ? "Opera"
    : /Firefox\//.test(userAgent) ? "Firefox"
    : /Chrome\//.test(userAgent) ? "Chrome"
    : /Safari\//.test(userAgent) ? "Safari"
    : "Outro";
  const system = /iPhone/.test(userAgent) ? "iPhone"
    : /iPad/.test(userAgent) ? "iPad"
    : /Android/.test(userAgent) ? "Android"
    : /Windows/.test(userAgent) ? "Windows"
    : /Mac OS X/.test(userAgent) ? "Mac"
    : /Linux/.test(userAgent) ? "Linux"
    : "";
  return system ? `${browser} · ${system}` : browser;
}

/** Datas do filtro: os últimos `days` dias até hoje, inclusive. */
export function periodRange(days: number, today = new Date()): { from: string; to: string } {
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
  return { from: iso(start), to: iso(today) };
}
