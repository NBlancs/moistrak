import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Supabase } from '../src/supabase.ts';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEVICE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function baseConfig(overrides: Record<string, string> = {}) {
  return loadConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_000000',
    LOG_REQUESTS: 'false',
    RATE_LIMIT: 'false',
    ...overrides,
  });
}

function createFakeAdminDb() {
  const now = new Date().toISOString();
  const authUsers = [
    {
      id: ADMIN_ID,
      email: 'demo@moistrak.app',
      email_confirmed_at: now,
      created_at: now,
      last_sign_in_at: now,
      user_metadata: { name: 'Demo Gardener' },
      app_metadata: { role: 'admin' },
    },
    {
      id: USER_ID,
      email: 'gardener@example.com',
      email_confirmed_at: null,
      created_at: now,
      last_sign_in_at: null,
      user_metadata: { name: 'Ana' },
      app_metadata: {},
    },
  ];

  const tables: Record<string, Record<string, unknown>[]> = {
    profiles: [
      { id: ADMIN_ID, name: 'Demo Gardener', avatar_url: 'https://example.com/a.png', created_at: now },
      { id: USER_ID, name: 'Ana', avatar_url: null, created_at: now },
    ],
    devices: [
      {
        id: DEVICE_ID,
        user_id: ADMIN_ID,
        name: 'ESP32 Controller',
        online: true,
        last_seen_at: now,
        updated_at: now,
        wifi_ssid: 'Garden-WiFi',
        wifi_rssi: -58,
        ip_address: '192.168.1.50',
        firmware_version: 'v1.4.0',
        demo_offline: false,
        simulated: true,
        live_channels: [1],
        created_at: now,
      },
    ],
    zones: [
      { id: '11111111-1111-4111-8111-111111111111', user_id: ADMIN_ID, pump_state: 'idle', created_at: now },
    ],
    sensor_readings: [
      { id: 1, user_id: ADMIN_ID, zone_id: '11111111-1111-4111-8111-111111111111', moisture: 55, recorded_at: now },
    ],
    watering_events: [
      {
        id: 1,
        record_no: 1,
        user_id: ADMIN_ID,
        zone_id: '11111111-1111-4111-8111-111111111111',
        zone_name: 'Mango Pot',
        started_at: now,
        ended_at: now,
        duration_sec: 120,
        water_used_l: 1.5,
        moisture_before: 35,
        moisture_after: 55,
      },
    ],
    notifications: [
      {
        id: 1,
        user_id: ADMIN_ID,
        kind: 'irrigation_completed',
        title: 'Watered',
        message: 'Done',
        zone_id: null,
        created_at: now,
        read_at: null,
      },
      {
        id: 2,
        user_id: ADMIN_ID,
        kind: 'device_online',
        title: 'Online',
        message: 'Connected',
        zone_id: null,
        created_at: now,
        read_at: now,
      },
    ],
    user_settings: [{ user_id: ADMIN_ID, irrigation_mode: 'auto', updated_at: now }],
  };

  const updateUserById = vi.fn(async () => ({ data: { user: authUsers[1] }, error: null }));
  const getUserById = vi.fn(async (id: string) => {
    const found = authUsers.find((u) => u.id === id);
    return found ? { data: { user: found }, error: null } : { data: { user: null }, error: { message: 'Not found' } };
  });

  function buildTableQuery(table: string) {
    let rows = [...(tables[table] ?? [])];
    let isHead = false;
    let isDelete = false;
    let patch: Record<string, unknown> | null = null;
    let rangeStart = 0;
    let rangeEnd = rows.length - 1;

    const builder = {
      select(_cols?: string, opts?: { count?: 'exact'; head?: boolean }) {
        isHead = Boolean(opts?.head);
        return builder;
      },
      update(values: Record<string, unknown>) {
        patch = values;
        return builder;
      },
      delete() {
        isDelete = true;
        return builder;
      },
      eq(col: string, val: unknown) {
        rows = rows.filter((r) => r[col] === val);
        return builder;
      },
      is(col: string, val: unknown) {
        rows = rows.filter((r) => r[col] === val);
        return builder;
      },
      not(col: string, op: string, val: unknown) {
        if (op === 'is' && val === null) {
          rows = rows.filter((r) => r[col] !== null && r[col] !== undefined);
        }
        return builder;
      },
      lt() {
        return builder;
      },
      gte() {
        return builder;
      },
      order() {
        return builder;
      },
      range(from: number, to: number) {
        rangeStart = from;
        rangeEnd = to;
        return builder;
      },
      limit(n: number) {
        rows = rows.slice(0, n);
        return builder;
      },
      maybeSingle() {
        if (patch && rows[0]) Object.assign(rows[0], patch);
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      },
      then<TResult>(onfulfilled: (val: { data: unknown; count: number; error: null }) => TResult) {
        if (isDelete) {
          const count = rows.length;
          return Promise.resolve({ data: null, count, error: null }).then(onfulfilled);
        }
        if (isHead) {
          return Promise.resolve({ data: null, count: rows.length, error: null }).then(onfulfilled);
        }
        const sliced = rows.slice(rangeStart, rangeEnd + 1);
        return Promise.resolve({ data: sliced, count: rows.length, error: null }).then(onfulfilled);
      },
    };
    return builder;
  }

  return {
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
    updateUserById,
    getUserById,
    adminClient: {
      auth: {
        admin: {
          listUsers: vi.fn(async () => ({ data: { users: authUsers }, error: null })),
          getUserById,
          updateUserById,
        },
      },
      from: (table: string) => buildTableQuery(table),
    },
  };
}

function makeSupabase(fake: ReturnType<typeof createFakeAdminDb>, withAdmin = true): Supabase {
  return {
    url: 'https://example.supabase.co',
    admin: withAdmin ? (fake.adminClient as unknown as Supabase['admin']) : null,
    verifyToken: async (token: string) => {
      if (token === 'admin-tok') {
        return { id: ADMIN_ID, email: 'demo@moistrak.app', token, expiresAt: 9999999999, isAdmin: true };
      }
      if (token === 'user-tok') {
        return { id: USER_ID, email: 'gardener@example.com', token, expiresAt: 9999999999, isAdmin: false };
      }
      return null;
    },
    ping: async () => true,
    authClient: () =>
      ({
        auth: {
          resetPasswordForEmail: fake.resetPasswordForEmail,
        },
      }) as unknown as ReturnType<Supabase['authClient']>,
    asUser: () => ({}) as unknown as ReturnType<Supabase['asUser']>,
  };
}

describe('admin routes', () => {
  it('rejects unauthenticated and non-admin callers, and requires SUPABASE_SECRET_KEY', async () => {
    const fake = createFakeAdminDb();
    const app = createApp({ config: baseConfig(), supabase: makeSupabase(fake) });

    expect((await request(app).get('/api/admin/overview')).status).toBe(401);

    const forbidden = await request(app).get('/api/admin/overview').set('Authorization', 'Bearer user-tok');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.message).toMatch(/Administrator access/i);

    const noKeyApp = createApp({ config: baseConfig(), supabase: makeSupabase(fake, false) });
    const noKey = await request(noKeyApp).get('/api/admin/overview').set('Authorization', 'Bearer admin-tok');
    expect(noKey.status).toBe(503);
  });

  it('returns overview, users, and paginated Supabase table rows for admins', async () => {
    const fake = createFakeAdminDb();
    const app = createApp({ config: baseConfig(), supabase: makeSupabase(fake) });

    const overview = await request(app).get('/api/admin/overview').set('Authorization', 'Bearer admin-tok');
    expect(overview.status).toBe(200);
    expect(overview.body.counts).toMatchObject({
      users: 2,
      unconfirmedUsers: 1,
      devices: 1,
      devicesOnline: 1,
      zones: 1,
      wateringEvents: 1,
      notifications: 2,
      unreadNotifications: 1,
    });
    expect(overview.body.totalWaterUsedL).toBe(1.5);

    const users = await request(app).get('/api/admin/users').set('Authorization', 'Bearer admin-tok');
    expect(users.status).toBe(200);
    expect(users.body).toHaveLength(2);
    expect(users.body[0]).toMatchObject({ email: 'demo@moistrak.app', role: 'admin', zoneCount: 1 });

    const table = await request(app).get('/api/admin/tables/zones?limit=10&offset=0').set('Authorization', 'Bearer admin-tok');
    expect(table.status).toBe(200);
    expect(table.body).toMatchObject({ table: 'zones', total: 1, limit: 10, offset: 0 });
    expect(table.body.rows).toHaveLength(1);

    const badTable = await request(app).get('/api/admin/tables/secret_stuff').set('Authorization', 'Bearer admin-tok');
    expect(badTable.status).toBe(400);
  });

  it('supports password recovery, email confirmation, role changes, and maintenance', async () => {
    const fake = createFakeAdminDb();
    const app = createApp({ config: baseConfig(), supabase: makeSupabase(fake) });

    const resetEmail = await request(app)
      .post(`/api/admin/users/${USER_ID}/recovery`)
      .set('Authorization', 'Bearer admin-tok')
      .send({ mode: 'email' });
    expect(resetEmail.status).toBe(200);
    expect(fake.resetPasswordForEmail).toHaveBeenCalledWith('gardener@example.com');

    const badPassword = await request(app)
      .post(`/api/admin/users/${USER_ID}/recovery`)
      .set('Authorization', 'Bearer admin-tok')
      .send({ mode: 'set_password', newPassword: '123' });
    expect(badPassword.status).toBe(400);

    const setPassword = await request(app)
      .post(`/api/admin/users/${USER_ID}/recovery`)
      .set('Authorization', 'Bearer admin-tok')
      .send({ mode: 'set_password', newPassword: 'new-temp-password' });
    expect(setPassword.status).toBe(200);
    expect(fake.updateUserById).toHaveBeenCalledWith(USER_ID, { password: 'new-temp-password' });

    const confirmRes = await request(app)
      .post(`/api/admin/users/${USER_ID}/confirm`)
      .set('Authorization', 'Bearer admin-tok');
    expect(confirmRes.status).toBe(200);
    expect(fake.updateUserById).toHaveBeenCalledWith(USER_ID, { email_confirm: true });

    const selfDemote = await request(app)
      .patch(`/api/admin/users/${ADMIN_ID}/role`)
      .set('Authorization', 'Bearer admin-tok')
      .send({ role: 'user' });
    expect(selfDemote.status).toBe(400);

    const promote = await request(app)
      .patch(`/api/admin/users/${USER_ID}/role`)
      .set('Authorization', 'Bearer admin-tok')
      .send({ role: 'admin' });
    expect(promote.status).toBe(200);
    expect(promote.body).toEqual({ id: USER_ID, role: 'admin' });

    const devicePatch = await request(app)
      .patch(`/api/admin/devices/${DEVICE_ID}`)
      .set('Authorization', 'Bearer admin-tok')
      .send({ simulated: false });
    expect(devicePatch.status).toBe(204);

    const cleanup = await request(app)
      .post('/api/admin/maintenance/cleanup')
      .set('Authorization', 'Bearer admin-tok')
      .send({ readingsDays: 14, notificationsDays: 30, wateringDays: 90 });
    expect(cleanup.status).toBe(200);
    expect(cleanup.body).toMatchObject({ deletedReadings: 1, deletedNotifications: 2, deletedWateringEvents: 1 });

    const clearRead = await request(app)
      .post('/api/admin/maintenance/clear-notifications')
      .set('Authorization', 'Bearer admin-tok')
      .send({ readOnly: true });
    expect(clearRead.status).toBe(200);
    expect(clearRead.body).toEqual({ deletedCount: 1 });
  });
});
