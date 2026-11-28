const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../lib/validate');

const startBody = z.object({
  speed: z.union([z.literal(1), z.literal(5), z.literal(10)]),
});

function createSimulatorRouter(simulator) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json(simulator.getStatus());
  });

  router.post('/start', validate({ body: startBody }), (req, res) => {
    res.json(simulator.start(req.input.body.speed));
  });

  router.post('/stop', (req, res) => {
    res.json(simulator.stop());
  });

  router.post('/reset', async (req, res, next) => {
    try {
      res.json(await simulator.reset());
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createSimulatorRouter };
