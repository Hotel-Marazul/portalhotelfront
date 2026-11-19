import { NextFunction, Request, Response } from "express";
import { UserRole } from "../types/auth.js";

/** O Administrador (`platform_admin`) passa em toda rota que aceita o Gerente (`admin`). */
export function roleAllowed(role: UserRole, allowedRoles: readonly UserRole[]): boolean {
  return allowedRoles.includes(role) || (role === "platform_admin" && allowedRoles.includes("admin"));
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roleAllowed(req.user.role, allowedRoles)) {
      res.status(403).json({ message: "Você não tem permissão para realizar esta operação." });
      return;
    }

    next();
  };
}
