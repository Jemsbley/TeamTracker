import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from './helpers';

describe('health and fallbacks', () => {
  it('reports healthy', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('404s unknown routes as JSON', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/Not found/);
  });

  it('does not advertise Express', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
