export type UserRole = "platform_admin" | "admin" | "receptionist";

export const USER_ROLES: readonly UserRole[] = ["platform_admin", "admin", "receptionist"];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

/** Gerente (`admin`) e Administrador (`platform_admin`): o Administrador herda tudo do Gerente. */
export function canManage(role: string | null | undefined): boolean {
  return role === "admin" || role === "platform_admin";
}

/** Mesma regra do backend: o Administrador passa onde o Gerente passa. */
function roleAllowed(role: UserRole, allowed: readonly UserRole[]): boolean {
  return allowed.includes(role) || (role === "platform_admin" && allowed.includes("admin"));
}

export interface NavItem {
  key: string;
  path: string;
  label: string;
  /** Sem `roles`, o item aparece para todos os papéis. */
  roles?: UserRole[];
}

// Ordem do menu do desenho. Gestão só para o gerente, no topo.
export const NAV_ITEMS: NavItem[] = [
  { key: "gestao", path: "/gestao", label: "Gestão", roles: ["admin"] },
  { key: "financeiro", path: "/financeiro", label: "Financeiro", roles: ["platform_admin"] },
  { key: "dashboard", path: "/dashboard", label: "Hoje" },
  { key: "reservas", path: "/reservas", label: "Agenda" },
  { key: "hospedes", path: "/cliente", label: "Hóspedes" },
  { key: "quartos", path: "/quarto", label: "Quartos" },
  { key: "categorias", path: "/categoria", label: "Tarifas" },
  { key: "whatsapp", path: "/whatsapp", label: "WhatsApp" },
  { key: "usuarios", path: "/usuarios", label: "Usuários", roles: ["platform_admin"] },
];

export function navItemsFor(role: UserRole | null | undefined): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.roles || (role && roleAllowed(role, item.roles)));
}

/** Primeira tela depois do login: Gerente e Administrador entram pela Gestão. */
export function homePathFor(role: string | null | undefined): string {
  return canManage(role) ? "/gestao" : "/dashboard";
}

// Telas com a barra de busca do topo e o atalho Ctrl/⌘ K.
export const COMMAND_BAR_PATHS = ["/dashboard", "/gestao", "/reservas", "/cliente", "/quarto"];

export const APP_ROUTES = {
  home: "/dashboard",
  login: "/login",
  dashboard: "/dashboard",
  gestao: "/gestao",
  reservas: "/reservas",
  quartos: "/quarto",
  hospedes: "/cliente",
  categorias: "/categoria",
  whatsapp: "/whatsapp",
  usuarios: "/usuarios",
  financeiro: "/financeiro",
} as const;

