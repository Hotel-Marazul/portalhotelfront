import { AuthUser } from "./auth.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      /** Preenchido pelo authMiddleware a partir do cadastro. */
      account?: { name: string; mustChangePassword: boolean };
    }
  }
}

export {};
