import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env.js";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { signAccessToken } from "../../utils/jwt.js";
import { auditActor } from "../audit/audit.service.js";
import {
  changeOwnPasswordBodySchema,
  createUserBodySchema,
  resetPasswordBodySchema,
  updateUserBodySchema,
  userIdParamSchema
} from "./users.schema.js";
import {
  changeOwnPassword,
  createUser,
  resetUserPassword,
  deactivateUser,
  listUsers,
  reactivateUser,
  updateUser
} from "./users.service.js";

export const usersRouter = Router();

const onlyAdministrator = requireRole("platform_admin");

usersRouter.get("/users", onlyAdministrator, asyncHandler(async (_req, res) => {
  res.json(await listUsers());
}));

usersRouter.post("/users", onlyAdministrator, validate({ body: createUserBodySchema }), asyncHandler(async (req, res) => {
  res.status(201).json(await createUser(auditActor(req), req.body));
}));

usersRouter.patch(
  "/users/:id",
  onlyAdministrator,
  validate({ params: userIdParamSchema, body: updateUserBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await updateUser(auditActor(req), req.params.id, req.body));
  })
);

usersRouter.post("/users/:id/deactivate", onlyAdministrator, validate({ params: userIdParamSchema }), asyncHandler(async (req, res) => {
  res.json(await deactivateUser(auditActor(req), req.params.id));
}));

usersRouter.post("/users/:id/reactivate", onlyAdministrator, validate({ params: userIdParamSchema }), asyncHandler(async (req, res) => {
  res.json(await reactivateUser(auditActor(req), req.params.id));
}));

usersRouter.post(
  "/users/:id/reset-password",
  onlyAdministrator,
  validate({ params: userIdParamSchema, body: resetPasswordBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await resetUserPassword(auditActor(req), req.params.id, req.body.password));
  })
);

// Quem está logado pode errar a senha atual; o limite impede adivinhar por aqui.
const passwordChangeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: "Muitas tentativas. Tente novamente em 15 minutos." }
});

usersRouter.post(
  "/account/password",
  passwordChangeRateLimit,
  validate({ body: changeOwnPasswordBodySchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { sessionVersion } = await changeOwnPassword(
      { ...auditActor(req), userId: user.id },
      req.body.currentPassword,
      req.body.newPassword
    );
    res.cookie(env.AUTH_COOKIE_NAME, signAccessToken(user, sessionVersion), {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/"
    });
    res.json({ flag: true, message: "Senha alterada." });
  })
);
