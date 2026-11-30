import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Supabase } from '../src/supabase.ts';

const config = loadConfig({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_000000',
  LOG_REQUESTS: 'false',
  RATE_LIMIT: 'false',
});

/** Supabase stand-in: nothing reaches the network, every token is rejected. */
const supabase = {
  url: config.SUPABASE_URL,
  admin: null,
  verifyToken: async () => null,
  ping: async () => true,
  authClient: () => {
    throw new Error('not used');
  },
  asUser: () => {
    throw new Error('not used');
  },
} as unknown as Supabase;

const app = createApp({ config, supabase });

describe('HTTP contract', () => {
  it('reports health', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, runtime: 'local', version: '1.0.0' });
  });

  it.each([
    ['get', '/api/snapshot'],
    ['get', '/api/live'],
    ['put', '/api/zones/11111111-1111-4111-8111-111111111111/threshold'],
    ['post', '/api/zones'],
    ['patch', '/api/zones/11111111-1111-4111-8111-111111111111'],
    ['delete', '/api/zones/11111111-1111-4111-8111-111111111111'],
    ['post', '/api/zones/photo'],
    ['patch', '/api/settings'],
    ['post', '/api/notifications/read'],
    ['post', '/api/demo/device'],
    ['post', '/api/device/sync'],
    ['patch', '/api/auth/profile'],
    ['post', '/api/auth/avatar'],
    ['post', '/api/auth/password'],
  ] as const)('%s %s requires a signed-in user', async (method, path) => {
    const response = await request(app)[method](path).send({});
    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Please sign in.');
  });

  it('rejects an invalid or expired token with a friendly message', async () => {
    const response = await request(app).get('/api/snapshot').set('Authorization', 'Bearer not-a-real-token');
    expect(response.status).toBe(401);
    expect(response.body.message).toMatch(/session has expired/i);
  });

  it('validates credentials before calling Supabase', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'not-an-email', password: 'x' });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("That email doesn't look right.");

    const signUp = await request(app).post('/api/auth/register').send({ name: 'A', email: 'a@b.co', password: '123' });
    expect(signUp.status).toBe(400);
  });

  it('returns JSON errors for bad JSON and unknown routes', async () => {
    const badJson = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{oops');
    expect(badJson.status).toBe(400);
    expect(badJson.body.message).toMatch(/not valid JSON/);

    const missing = await request(app).get('/api/nope');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ message: 'Not found.' });
  });

  it('mounts under a custom base path (Supabase Edge)', async () => {
    const edge = createApp({ config, supabase, basePath: '/moistrak-api', runtime: 'supabase-edge' });
    const response = await request(edge).get('/moistrak-api/health');
    expect(response.body.runtime).toBe('supabase-edge');
    expect((await request(edge).get('/moistrak-api/snapshot')).status).toBe(401);
  });

  it('requires SUPABASE_SECRET_KEY and valid payload on POST /api/device/sync', async () => {
    const authedSupabase = {
      ...supabase,
      asUser: () => ({}) as unknown as ReturnType<Supabase['asUser']>,
      verifyToken: async () => ({ id: 'user-1', email: 'demo@moistrak.app', token: 'tok', expiresAt: 9999999999 }),
    } as unknown as Supabase;
    const authedApp = createApp({ config, supabase: authedSupabase });

    const noAdmin = await request(authedApp)
      .post('/api/device/sync')
      .set('Authorization', 'Bearer tok')
      .send({ readings: [{ sensorChannel: 1, moisture: 55 }] });
    expect(noAdmin.status).toBe(503);

    const withAdminApp = createApp({
      config,
      supabase: { ...authedSupabase, admin: {} } as unknown as Supabase,
    });
    const badBody = await request(withAdminApp)
      .post('/api/device/sync')
      .set('Authorization', 'Bearer tok')
      .send({ readings: [] });
    expect(badBody.status).toBe(400);

    const badPh = await request(withAdminApp)
      .post('/api/device/sync')
      .set('Authorization', 'Bearer tok')
      .send({ readings: [{ sensorChannel: 4, moisture: 55, temperature: 27.5, ph: 15, nitrogen: 45, phosphorus: 30, potassium: 120 }] });
    expect(badPh.status).toBe(400);

    const badNpk = await request(withAdminApp)
      .post('/api/device/sync')
      .set('Authorization', 'Bearer tok')
      .send({ readings: [{ sensorChannel: 4, moisture: 55, nitrogen: -5 }] });
    expect(badNpk.status).toBe(400);

    const badDemo = await request(authedApp)
      .post('/api/demo/device')
      .set('Authorization', 'Bearer tok')
      .send({});
    expect(badDemo.status).toBe(400);

    const demoSimNoAdmin = await request(authedApp)
      .post('/api/demo/device')
      .set('Authorization', 'Bearer tok')
      .send({ simulated: false });
    expect(demoSimNoAdmin.status).toBe(503);

    const photoNoAdmin = await request(authedApp)
      .post('/api/zones/photo')
      .set('Authorization', 'Bearer tok')
      .send({ base64: 'AAAAAAAAAAAAAAAAAAAA', mimeType: 'image/jpeg' });
    expect(photoNoAdmin.status).toBe(503);
  });

  it('blocks registration when ALLOW_SIGNUPS is false', async () => {
    const lockedConfig = loadConfig({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_000000',
      LOG_REQUESTS: 'false',
      RATE_LIMIT: 'false',
      ALLOW_SIGNUPS: 'false',
    });
    const lockedApp = createApp({ config: lockedConfig, supabase });
    const response = await request(lockedApp)
      .post('/api/auth/register')
      .send({ name: 'Spammer', email: 'spam@example.com', password: 'password123' });
    expect(response.status).toBe(403);
    expect(response.body.message).toMatch(/disabled/i);
  });

  it('uses public signUp() instead of admin.createUser() by default', async () => {
    let adminCalled = false;
    let publicSignUpCalled = false;
    const mockSupabase = {
      ...supabase,
      admin: {
        auth: {
          admin: {
            createUser: async () => {
              adminCalled = true;
              return { error: null };
            },
          },
        },
      },
      authClient: () => ({
        auth: {
          signUp: async () => {
            publicSignUpCalled = true;
            return { data: { user: { id: 'u1', identities: [{}] }, session: null }, error: null };
          },
        },
      }),
    } as unknown as Supabase;

    const testApp = createApp({ config, supabase: mockSupabase });
    const response = await request(testApp)
      .post('/api/auth/register')
      .send({ name: 'New User', email: 'new@example.com', password: 'password123' });
    expect(response.status).toBe(403);
    expect(response.body.message).toMatch(/confirm your email/i);
    expect(publicSignUpCalled).toBe(true);
    expect(adminCalled).toBe(false);
  });
});
