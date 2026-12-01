import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

describe('Workspaces API (integration & ownership)', () => {
  const app = createApp({
    clientOrigin: 'http://localhost:3000',
    jwtSecret: 'workspace-test-jwt-secret-at-least-32-chars',
    jwtExpiresIn: '7d',
    isProduction: false,
    isTest: true,
  });

  const emailA = `ws-a-${Date.now()}@example.com`;
  const emailB = `ws-b-${Date.now()}@example.com`;
  const agentA = request.agent(app);
  const agentB = request.agent(app);
  let workspaceAId = '';

  beforeAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });

    const regA = await agentA
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'User A', email: emailA, password: 'password123' });
    expect(regA.status).toBe(201);

    const regB = await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'User B', email: emailB, password: 'password123' });
    expect(regB.status).toBe(201);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it('rejects unauthenticated requests to /api/workspaces with 401', async () => {
    const res = await request(app).get('/api/workspaces');
    expect(res.status).toBe(401);
  });

  it('creates, lists, reads, and updates a workspace for its owner', async () => {
    const createRes = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'DBMS Notes', description: 'Normalization and indexing' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.workspace.name).toBe('DBMS Notes');
    expect(createRes.body.workspace.documentCount).toBe(0);
    expect(createRes.body.workspace.chatCount).toBe(0);
    workspaceAId = createRes.body.workspace.id;

    const listRes = await agentA.get('/api/workspaces');
    expect(listRes.status).toBe(200);
    expect(listRes.body.workspaces).toHaveLength(1);
    expect(listRes.body.workspaces[0].id).toBe(workspaceAId);

    const getRes = await agentA.get(`/api/workspaces/${workspaceAId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.workspace.name).toBe('DBMS Notes');

    const patchRes = await agentA
      .patch(`/api/workspaces/${workspaceAId}`)
      .set(CSRF)
      .send({ name: 'DBMS Study Space', description: 'Updated notes' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.workspace.name).toBe('DBMS Study Space');
    expect(patchRes.body.workspace.description).toBe('Updated notes');
  });

  it('rejects invalid workspace payloads and unknown fields with 400', async () => {
    const emptyName = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: '   ' });
    expect(emptyName.status).toBe(400);
    expect(emptyName.body.error.code).toBe('VALIDATION_ERROR');

    const extraField = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'Valid', userId: 'spoofed-id' });
    expect(extraField.status).toBe(400);
    expect(extraField.body.error.code).toBe('VALIDATION_ERROR');

    const emptyPatch = await agentA
      .patch(`/api/workspaces/${workspaceAId}`)
      .set(CSRF)
      .send({});
    expect(emptyPatch.status).toBe(400);
    expect(emptyPatch.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when User B accesses, updates, or deletes User A workspace', async () => {
    const listB = await agentB.get('/api/workspaces');
    expect(listB.status).toBe(200);
    expect(listB.body.workspaces).toHaveLength(0);

    const getB = await agentB.get(`/api/workspaces/${workspaceAId}`);
    expect(getB.status).toBe(404);
    expect(getB.body.error.code).toBe('NOT_FOUND');

    const patchB = await agentB
      .patch(`/api/workspaces/${workspaceAId}`)
      .set(CSRF)
      .send({ name: 'Hijacked' });
    expect(patchB.status).toBe(404);
    expect(patchB.body.error.code).toBe('NOT_FOUND');

    const delB = await agentB
      .delete(`/api/workspaces/${workspaceAId}`)
      .set(CSRF);
    expect(delB.status).toBe(404);
    expect(delB.body.error.code).toBe('NOT_FOUND');

    // Confirm User A's workspace was untouched
    const verifyA = await agentA.get(`/api/workspaces/${workspaceAId}`);
    expect(verifyA.status).toBe(200);
    expect(verifyA.body.workspace.name).toBe('DBMS Study Space');
  });

  it('deletes the workspace when requested by its owner', async () => {
    const delA = await agentA
      .delete(`/api/workspaces/${workspaceAId}`)
      .set(CSRF);
    expect(delA.status).toBe(204);

    const getAfterDel = await agentA.get(`/api/workspaces/${workspaceAId}`);
    expect(getAfterDel.status).toBe(404);
  });
});

