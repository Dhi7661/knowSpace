import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

describe('Auth API (integration)', () => {
  const app = createApp({
    clientOrigin: 'http://localhost:3000',
    jwtSecret: 'integration-test-jwt-secret-at-least-32-chars',
    jwtExpiresIn: '7d',
    isProduction: false,
    isTest: true,
  });

  const testEmailA = `m1-test-a-${Date.now()}@example.com`;
  const testEmailB = `m1-test-b-${Date.now()}@example.com`;

  beforeAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [testEmailA, testEmailB] } },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [testEmailA, testEmailB] } },
    });
    await prisma.$disconnect();
  });

  it('rejects state-changing requests without X-Requested-With header', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: testEmailA, password: 'password123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('validates registration input and rejects unknown fields', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Alice', email: testEmailA, password: 'short', extra: 'bad' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('registers a user, sets httpOnly cookie, and returns user on /api/auth/me', async () => {
    const agent = request.agent(app);

    const reg = await agent
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Alice', email: testEmailA, password: 'password123' });

    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe(testEmailA);
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(reg.headers['set-cookie']?.[0]).toContain('HttpOnly');

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(testEmailA);
  });

  it('rejects duplicate email registration with 409', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Alice 2', email: testEmailA, password: 'password123' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns the same generic error for wrong email or wrong password', async () => {
    const badEmail = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'nobody-here@example.com', password: 'password123' });

    const badPass = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: testEmailA, password: 'wrongpassword' });

    expect(badEmail.status).toBe(401);
    expect(badPass.status).toBe(401);
    expect(badEmail.body.error.message).toBe('Invalid email or password.');
    expect(badPass.body.error.message).toBe('Invalid email or password.');
  });

  it('logs in, logs out, and rejects unauthenticated /api/auth/me', async () => {
    const agent = request.agent(app);

    const login = await agent
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: testEmailA, password: 'password123' });
    expect(login.status).toBe(200);

    const logout = await agent.post('/api/auth/logout').set(CSRF);
    expect(logout.status).toBe(204);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('deletes account on DELETE /api/auth/me and invalidates session', async () => {
    const agent = request.agent(app);

    const reg = await agent
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Bob', email: testEmailB, password: 'password123' });
    expect(reg.status).toBe(201);

    const del = await agent.delete('/api/auth/me').set(CSRF);
    expect(del.status).toBe(204);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(401);
  });
});

