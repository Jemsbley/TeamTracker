import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, as, createRoster, createSeries, createUser, prisma } from './helpers';
import { uid } from '../src/util';

/** A tracker.gg-shaped blob of roughly `kb` kilobytes, like an imported game's rawJson. */
function bigRawJson(kb: number) {
  const segments = [];
  for (let i = 0; segments.length * 200 < kb * 1024; i++) {
    segments.push({
      type: 'player-round-kills',
      attributes: { platformUserIdentifier: `Player#${i % 10}`, round: i % 24 },
      metadata: { agentName: 'Jett', weaponName: 'Vandal', isHeadshot: i % 3 === 0 },
      stats: { kills: { value: i % 5 }, damage: { value: (i * 37) % 300 } },
    });
  }
  return { data: { metadata: { mapName: 'Ascent' }, segments } };
}

/** GET over a real socket and keep the body exactly as it came off the wire
 * (supertest would transparently decode it). */
function rawGet(path: string, headers: Record<string, string>) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>(
    (resolve, reject) => {
      const server = app.listen(0, () => {
        const { port } = server.address() as AddressInfo;
        http
          .get({ host: '127.0.0.1', port, path, headers }, (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => {
              server.close();
              resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
            });
          })
          .on('error', (err) => {
            server.close();
            reject(err);
          });
      });
    }
  );
}

async function userWithBigGame() {
  const user = await createUser();
  const rosterId = await createRoster(user);
  const series = await createSeries(rosterId);
  const rawJson = bigRawJson(300);
  await prisma.game.create({
    data: { id: uid(), seriesId: series.id, map: 'Ascent', date: '2026-10-01', stats: [], rawJson },
  });
  return { user, rawJson };
}

describe('response compression', () => {
  it('gzips a large /me/state when the client accepts gzip, without changing the data', async () => {
    const { user, rawJson } = await userWithBigGame();
    const res = await as(user).get('/me/state').set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['vary']).toMatch(/Accept-Encoding/i);
    // supertest decodes gzip; the payload is the same JSON, rawJson included.
    expect(res.body.games).toHaveLength(1);
    expect(res.body.games[0].rawJson).toEqual(rawJson);
  });

  it('prefers brotli when the client offers it', async () => {
    const { user, rawJson } = await userWithBigGame();
    const res = await rawGet('/me/state', {
      Authorization: `Bearer ${user.token}`,
      'Accept-Encoding': 'br, gzip',
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('br');
    const encoded = res.body;
    const decoded = JSON.parse(zlib.brotliDecompressSync(encoded).toString('utf8'));
    expect(decoded.games[0].rawJson).toEqual(rawJson);
    // The point of it all: far fewer bytes on the wire than the JSON itself.
    expect(encoded.length).toBeLessThan(JSON.stringify(decoded).length / 5);
  });

  it('sends plain JSON to a client that does not accept compression', async () => {
    const { user, rawJson } = await userWithBigGame();
    const res = await as(user).get('/me/state').set('Accept-Encoding', 'identity');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.body.games[0].rawJson).toEqual(rawJson);
  });

  it('leaves tiny responses like /health uncompressed and working', async () => {
    const res = await request(app).get('/health').set('Accept-Encoding', 'gzip, br');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.body).toEqual({ ok: true });
  });

  it('still returns error bodies intact', async () => {
    const res = await request(app).get('/nope').set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found: GET /nope' });
  });
});
