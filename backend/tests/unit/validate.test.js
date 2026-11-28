const { z } = require('zod');
const { validate } = require('../../src/lib/validate');

function run(schemas, req) {
  return new Promise((resolve) => validate(schemas)(req, {}, (err) => resolve({ err, req })));
}

describe('validate middleware', () => {
  const schemas = {
    params: z.object({ id: z.uuid() }),
    query: z.object({ range: z.enum(['7d', '30d']).default('30d') }),
  };

  test('passes parsed input with defaults', async () => {
    const id = '7f1c2a7e-3a1b-4c55-9a6e-2f1d3c4b5a69';
    const { err, req } = await run(schemas, { params: { id }, query: {} });
    expect(err).toBeUndefined();
    expect(req.input).toEqual({ params: { id }, query: { range: '30d' } });
  });

  test('rejects invalid input with a 400 and field paths', async () => {
    const { err } = await run(schemas, { params: { id: 'nope' }, query: {} });
    expect(err.status).toBe(400);
    expect(err.code).toBe('BAD_REQUEST');
    expect(err.details[0].path).toBe('params.id');
  });

  test('treats a missing request part as empty', async () => {
    const { err, req } = await run({ body: z.object({}).strict() }, {});
    expect(err).toBeUndefined();
    expect(req.input.body).toEqual({});
  });
});
