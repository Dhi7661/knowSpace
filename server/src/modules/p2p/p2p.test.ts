import http from 'http';
import { AddressInfo } from 'net';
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

  it('streams SSE ready and queued events with optional or explicit role and rejects bad queries with 400', async () => {
    const createRes = await request(app).post('/api/p2p/rooms').set(CSRF);
    const { roomCode, pin, senderToken } = createRes.body as {
      roomCode: string;
      pin: string;
      senderToken: string;
    };

    // Missing token returns 400 VALIDATION_ERROR (never 500)
    const missingToken = await request(app).get(`/api/p2p/rooms/${roomCode}/events`);
    expect(missingToken.status).toBe(400);

    // Mismatched explicit role returns 403
    const wrongRole = await request(app).get(
      `/api/p2p/rooms/${roomCode}/events?role=receiver&token=${senderToken}`
    );
    expect(wrongRole.status).toBe(403);

    // Join as receiver so peer_joined is queued for sender, then send offer so signal is queued for receiver
    const joinRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    expect(joinRes.status).toBe(200);
    const { receiverToken } = joinRes.body as { receiverToken: string };

    await request(app)
      .post(`/api/p2p/rooms/${roomCode}/signal`)
      .set(CSRF)
      .send({ token: senderToken, type: 'offer', payload: { sdp: 'offer-sdp' } });

    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;

    try {
      const readFirstSseChunk = (path: string) =>
        new Promise<{ status: number; body: string }>((resolve, reject) => {
          const req = http.get(`http://127.0.0.1:${port}${path}`, (res) => {
            let body = '';
            res.on('data', (chunk: Buffer) => {
              body += chunk.toString('utf8');
              if (body.includes('\n\n') && body.split('\n\n').length >= 3) {
                req.destroy();
                resolve({ status: res.statusCode ?? 0, body });
              }
            });
          });
          req.on('error', reject);
        });

      // Omit role query param (regression test for previous 500 INTERNAL_ERROR)
      const senderSse = await readFirstSseChunk(
        `/api/p2p/rooms/${roomCode}/events?token=${senderToken}`
      );
      expect(senderSse.status).toBe(200);
      expect(senderSse.body).toContain('event: ready');
      expect(senderSse.body).toContain('"role":"sender"');
      expect(senderSse.body).toContain('event: peer_joined');

      // Explicit role=receiver receives queued offer signal
      const receiverSse = await readFirstSseChunk(
        `/api/p2p/rooms/${roomCode}/events?role=receiver&token=${receiverToken}`
      );
      expect(receiverSse.status).toBe(200);
      expect(receiverSse.body).toContain('event: ready');
      expect(receiverSse.body).toContain('event: signal');
      expect(receiverSse.body).toContain('offer-sdp');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('drains queued signaling events via GET /poll without long-lived streams', async () => {
    const createRes = await request(app).post('/api/p2p/rooms').set(CSRF);
    const { roomCode, pin, senderToken } = createRes.body as {
      roomCode: string;
      pin: string;
      senderToken: string;
    };

    const badPoll = await request(app).get(`/api/p2p/rooms/${roomCode}/poll`);
    expect(badPoll.status).toBe(400);

    const joinRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    const { receiverToken } = joinRes.body as { receiverToken: string };

    const senderPoll1 = await request(app).get(
      `/api/p2p/rooms/${roomCode}/poll?role=sender&token=${senderToken}`
    );
    expect(senderPoll1.status).toBe(200);
    expect(senderPoll1.body.role).toBe('sender');
    expect(senderPoll1.body.events).toHaveLength(1);
    expect(senderPoll1.body.events[0].event).toBe('peer_joined');

    // Drained queue returns empty on subsequent poll
    const senderPoll2 = await request(app).get(
      `/api/p2p/rooms/${roomCode}/poll?role=sender&token=${senderToken}`
    );
    expect(senderPoll2.status).toBe(200);
    expect(senderPoll2.body.events).toHaveLength(0);

    await request(app)
      .post(`/api/p2p/rooms/${roomCode}/signal`)
      .set(CSRF)
      .send({ token: senderToken, type: 'offer', payload: { sdp: 'poll-offer' } });

    const receiverPoll = await request(app).get(
      `/api/p2p/rooms/${roomCode}/poll?role=receiver&token=${receiverToken}`
    );
    expect(receiverPoll.status).toBe(200);
    expect(receiverPoll.body.role).toBe('receiver');
    expect(receiverPoll.body.events).toHaveLength(1);
    expect(receiverPoll.body.events[0].event).toBe('signal');
    expect(receiverPoll.body.events[0].data.payload.sdp).toBe('poll-offer');
  });

  it('relays E2EE fallback control and chunks with backpressure and drains via poll', async () => {
    const createRes = await request(app).post('/api/p2p/rooms').set(CSRF);
    const { roomCode, pin, senderToken } = createRes.body as {
      roomCode: string;
      pin: string;
      senderToken: string;
    };

    const joinRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/join`)
      .set(CSRF)
      .send({ pin });
    const { receiverToken } = joinRes.body as { receiverToken: string };

    // Notify relay_start
    const sigRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/signal`)
      .set(CSRF)
      .send({ token: senderToken, type: 'relay_start', payload: {} });
    expect(sigRes.status).toBe(204);

    // Invalid token rejected
    const badRelay = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/relay`)
      .set(CSRF)
      .send({ token: 'b'.repeat(32), kind: 'control', data: '{}' });
    expect(badRelay.status).toBe(403);

    // Queue control + chunks until backpressure triggers (MAX_RELAY_QUEUE_ITEMS = 32)
    const ctrlRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/relay`)
      .set(CSRF)
      .send({ token: senderToken, kind: 'control', fileIndex: 0, data: '{"type":"meta"}' });
    expect(ctrlRes.status).toBe(200);
    expect(ctrlRes.body.queued).toBe(true);

    // Binary octet-stream chunk relay works without Base64 upload overhead
    const binRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/relay`)
      .set({
        ...CSRF,
        'Content-Type': 'application/octet-stream',
        'X-P2P-Token': senderToken,
        'X-P2P-File-Index': '0',
        'X-P2P-Seq': '0',
      })
      .send(Buffer.from('hello-binary'));
    expect(binRes.status).toBe(200);
    expect(binRes.body.queued).toBe(true);

    for (let i = 1; i < 31; i += 1) {
      const r = await request(app)
        .post(`/api/p2p/rooms/${roomCode}/relay`)
        .set(CSRF)
        .send({ token: senderToken, kind: 'chunk', fileIndex: 0, seq: i, data: 'AAAA' });
      expect(r.status).toBe(200);
      expect(r.body.queued).toBe(true);
    }

    // 33rd item hits chunk queue limit -> queued: false (202) instead of dropping data
    const fullRes = await request(app)
      .post(`/api/p2p/rooms/${roomCode}/relay`)
      .set(CSRF)
      .send({ token: senderToken, kind: 'chunk', fileIndex: 0, seq: 31, data: 'AAAA' });
    expect(fullRes.status).toBe(202);
    expect(fullRes.body.queued).toBe(false);

    // Receiver drains up to 8 relay events per poll (plus signal event)
    const poll1 = await request(app).get(
      `/api/p2p/rooms/${roomCode}/poll?role=receiver&token=${receiverToken}`
    );
    expect(poll1.status).toBe(200);
    expect(poll1.body.events[0].event).toBe('signal');
    expect(poll1.body.events[0].data.type).toBe('relay_start');
    expect(poll1.body.events.length).toBe(9); // 1 signal + 8 relay_msg
    expect(poll1.body.events[2].data.data).toBe(Buffer.from('hello-binary').toString('base64'));
  });
});

