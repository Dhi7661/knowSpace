import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

describe('P2P WebRTC signaling API (ephemeral, unauthenticated)', () => {
  const app = createApp({
    clientOrigin: 'http://localhost:3000',
    isProduction: false,
    isTest: true,
  });

  it('creates room without auth, validates PIN, queues signals until SSE attaches, and prevents second join', async () => {
    const createRes = await request(app).post('/api/p2p/rooms').set(CSRF);
    expect(createRes.status).toBe(201);
    const { roomCode, pin, senderToken } = createRes.body as {
      roomCode: string;
      pin: string;
      senderToken: string;
    };
    expect(roomCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(pin).toMatch(/^\d{6}$/);
    expect(senderToken.length).toBeGreaterThan(20);

    // Wrong PIN returns 403
    const badJoin = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin: pin === '000000' ? '111111' : '000000' });
    expect(badJoin.status).toBe(403);

    // Valid PIN joins and issues receiverToken
    const okJoin = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    expect(okJoin.status).toBe(200);
    const { receiverToken } = okJoin.body as { receiverToken: string };
    expect(receiverToken.length).toBeGreaterThan(20);

    // Second receiver is rejected with 409 CONFLICT
    const secondJoin = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    expect(secondJoin.status).toBe(409);

    // Sender relays offer before receiver SSE connects -> queued safely
    const offerRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/signal`)
      .set(CSRF)
      .send({
        token: senderToken,
        type: 'offer',
        payload: { sdp: 'v=0 mock-sdp', type: 'offer' },
      });
    expect(offerRes.status).toBe(204);

    // Invalid token cannot relay signal
    const badSignal = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/signal`)
      .set(CSRF)
      .send({
        token: 'a'.repeat(32),
        type: 'offer',
        payload: { sdp: 'fake' },
      });
    expect(badSignal.status).toBe(403);

    // Close room cleanly
    const delRes = await request(app)
      .delete(`/api/p2p/rooms/${roomCode}`)
      .set(CSRF)
      .send({ token: senderToken });
    expect(delRes.status).toBe(204);

    const afterClose = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    expect(afterClose.status).toBe(404);
  });

  it('locks and deletes the room after 5 failed PIN attempts', async () => {
    const createRes = await request(app).post('/api/p2p/rooms').set(CSRF);
    const { roomCode, pin } = createRes.body as { roomCode: string; pin: string };
    const wrongPin = pin === '000000' ? '999999' : '000000';

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post(`/api/p2p/rooms/${roomCode}/join`)
        .set(CSRF)
        .send({ pin: wrongPin });
      expect(res.status).toBe(403);
    }

    // Room is now deleted even with the correct PIN
    const lockedOut = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    expect(lockedOut.status).toBe(404);
  });
});

