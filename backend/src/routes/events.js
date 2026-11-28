const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../lib/validate');
const statsService = require('../services/statsService');

const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

function createEventsRouter(db) {
  const router = Router();

  router.get('/', validate({ query: eventsQuery }), async (req, res, next) => {
    try {
      res.json(await statsService.getRecentEvents(db, req.input.query.limit));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createEventsRouter };
