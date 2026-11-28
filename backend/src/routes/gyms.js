const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../lib/validate');
const statsService = require('../services/statsService');

const idParam = z.object({ id: z.string().uuid() });
const analyticsQuery = z.object({
  dateRange: z.enum(['7d', '30d', '90d']).default('30d'),
});

function createGymsRouter(db) {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      res.json(await statsService.getGyms(db));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/live', validate({ params: idParam }), async (req, res, next) => {
    try {
      res.json(await statsService.getGymLive(db, req.input.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id/analytics',
    validate({ params: idParam, query: analyticsQuery }),
    async (req, res, next) => {
      try {
        res.json(
          await statsService.getGymAnalytics(db, req.input.params.id, req.input.query.dateRange),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

module.exports = { createGymsRouter };
