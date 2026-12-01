import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';

describe('M0 API skeleton', () => {
  const app = createApp({ clientOrigin: 'http://localhost:3000', isProduction: false });

  it('GET /api/health returns 200 ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('unknown route returns 404 in standard error shape', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });
});

