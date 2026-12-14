import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { lookupCep } from "./cep.service.js";

export const cepRouter = Router();

const cepParamsSchema = z.object({ cep: z.string().regex(/^\d{5}-?\d{3}$/, "Informe o CEP com 8 dígitos.") });

cepRouter.get(
  "/cep/:cep",
  validate({ params: cepParamsSchema }),
  asyncHandler(async (req, res) => {
    const result = await lookupCep(req.params.cep);
    if (result.status === "not_found") throw new HttpError(404, "CEP não encontrado. Confira os números ou preencha o endereço.");
    if (result.status === "unavailable") throw new HttpError(503, "A busca de CEP não respondeu agora. Preencha o endereço à mão.");
    res.set("Cache-Control", "private, max-age=86400");
    res.json(result.address);
  })
);
