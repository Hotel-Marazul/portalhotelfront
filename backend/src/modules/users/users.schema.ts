import { z } from "zod";
import { USER_ROLES, type UserRole } from "../../types/auth.js";

const roleSchema = z.enum(USER_ROLES as [UserRole, ...UserRole[]]);
const nameSchema = z.string().trim().min(2).max(120);
// bcrypt considera só os primeiros 72 bytes; acima disso a senha seria cortada sem aviso.
export const passwordSchema = z.string().min(12, "A senha precisa ter pelo menos 12 caracteres.")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "A senha pode ter no máximo 72 bytes.");

export const userIdParamSchema = z.object({ id: z.string().uuid() });

export const createUserBodySchema = z.object({
  name: nameSchema,
  email: z.string().trim().email().max(254),
  role: roleSchema,
  password: passwordSchema
});

export const updateUserBodySchema = z.object({
  name: nameSchema.optional(),
  role: roleSchema.optional()
}).refine((body) => body.name !== undefined || body.role !== undefined, "Informe o nome ou o perfil.");

export const resetPasswordBodySchema = z.object({ password: passwordSchema });

export const changeOwnPasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema
});
