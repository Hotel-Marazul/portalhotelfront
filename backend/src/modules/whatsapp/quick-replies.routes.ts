import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/require-role.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { libraryQuerySchema, quickReplyBodySchema, quickReplyUpdateSchema, knowledgeBodySchema, knowledgeUpdateSchema, expansionBodySchema } from './quick-replies.contract.js';
import { listLibrary, saveReply, saveFact, expandQuickReply } from './quick-replies.service.js';
import { canManage } from '../../types/auth.js';

export const quickRepliesRouter = Router();
const idSchema = z.object({ id: z.string().uuid() });
quickRepliesRouter.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
quickRepliesRouter.get('/quick-replies', validate({ query: libraryQuerySchema }), asyncHandler(async (req, res) => {
  res.json(await listLibrary('replies', canManage(req.user!.role), libraryQuerySchema.parse(req.query)));
}));
quickRepliesRouter.post('/quick-replies', requireRole('admin'), validate({ body: quickReplyBodySchema }), asyncHandler(async (req, res) => {
  res.status(201).json(await saveReply(req.body, req.user!.id));
}));
quickRepliesRouter.put('/quick-replies/:id', requireRole('admin'), validate({ params: idSchema, body: quickReplyUpdateSchema }), asyncHandler(async (req, res) => {
  res.json(await saveReply(req.body, req.user!.id, req.params.id));
}));
quickRepliesRouter.get('/hotel-knowledge', validate({ query: libraryQuerySchema }), asyncHandler(async (req, res) => {
  res.json(await listLibrary('facts', canManage(req.user!.role), libraryQuerySchema.parse(req.query)));
}));
quickRepliesRouter.post('/hotel-knowledge', requireRole('admin'), validate({ body: knowledgeBodySchema }), asyncHandler(async (req, res) => {
  res.status(201).json(await saveFact(req.body, req.user!.id));
}));
quickRepliesRouter.put('/hotel-knowledge/:id', requireRole('admin'), validate({ params: idSchema, body: knowledgeUpdateSchema }), asyncHandler(async (req, res) => {
  res.json(await saveFact(req.body, req.user!.id, req.params.id));
}));
quickRepliesRouter.post('/conversations/:id/quick-replies/:replyId/expand', validate({ params: idSchema.extend({ replyId: z.string().uuid() }), body: expansionBodySchema }), asyncHandler(async (req, res) => {
  res.json(await expandQuickReply(req.params.id, req.params.replyId, req.user!.id, req.body.reservationId));
}));
