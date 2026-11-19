export type UserRole = "platform_admin" | "admin" | "receptionist";

export const USER_ROLES: readonly UserRole[] = ["platform_admin", "admin", "receptionist"];

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
}

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

/** Gerente (`admin`) e Administrador (`platform_admin`): o Administrador herda tudo do Gerente. */
export function canManage(role: UserRole | null | undefined): boolean {
  return role === "admin" || role === "platform_admin";
}
