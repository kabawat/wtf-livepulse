const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../lib/validate');
const anomalyService = require('../services/anomalyService');

const listQuery = z.object({
  gym_id: z.string().uuid().optional(),
  severity: z.enum(['warning', 'critical']).optional(),
  include_resolved: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const idParam = z.object({ id: z.string().uuid() });

function createAnomaliesRouter(db) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res, next) => {
    try {
      res.json(await anomalyService.getAnomalies(db, req.input.query));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/dismiss', validate({ params: idParam }), async (req, res, next) => {
    try {
      res.json(await anomalyService.dismissAnomaly(db, req.input.params.id));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAnomaliesRouter };
