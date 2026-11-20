import { Router } from "express";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { auditActor } from "../audit/audit.service.js";
import {
  createUserBodySchema,
  updateUserBodySchema,
  userIdParamSchema
} from "./users.schema.js";
import {
  createUser,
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
