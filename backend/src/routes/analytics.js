const { Router } = require('express');
const statsService = require('../services/statsService');

function createAnalyticsRouter(db) {
  const router = Router();

  router.get('/cross-gym', async (req, res, next) => {
    try {
      res.json(await statsService.getCrossGymRevenue(db));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAnalyticsRouter };
