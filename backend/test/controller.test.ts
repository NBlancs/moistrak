import { createHash, randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Supabase } from '../src/supabase.ts';

const device = '01111111-1111-4111-8111-111111111111';
const other = '02222222-2222-4222-8222-222222222222';
const key = randomBytes(32).toString('hex');
const digest = createHash('sha256').update(key).digest('hex');
const enrolled = JSON.stringify({ [device]: digest });
const configFor = (registry?: string) => loadConfig({
  SUPABASE_URL: 'https://example.invalid', SUPABASE_PUBLISHABLE_KEY: 'x'.repeat(24),
  LOG_REQUESTS: 'false', DEVICE_KEY_HASHES: registry,
});

// Only session and database are fixtures. Run the actual sync service.
function lab(registry?: string) {
  const writes: string[] = [];
  const readings: {moisture: number}[] = [];
  const zone = { id: 'zone', position: 1, sensor_channel: 1, base_threshold: 40,
    temperature: 25, ph: 7, nitrogen: 0, phosphorus: 0, potassium: 0, pump_state: 'idle' };
  const admin = { from(table: string) {
    return {
      eq(field: string, value: string) {
        if (field === 'user_id') expect(value).toBe('owner');
        return this;
      },
      select() { return this; }, limit() { return this; },
      order() { return table === 'zones' ? {data: [zone], error: null} : this; },
      maybeSingle() {
        const data = table === 'devices' ? {id: device, online: true, last_seen_at: new Date().toISOString(),
          simulated: false} : table === 'zones' ? zone : null;
        return {data, error: null};
      },
      update(patch: object) {
        writes.push(table);
        if (table === 'zones') Object.assign(zone, patch);
        return this;
      },
      insert(row: {moisture: number}) {
        writes.push(table);
        if (table === 'sensor_readings') readings.push(row);
        return {error: null};
      },
    };
  }};
  const supabase = {admin, verifyToken: async () => ({id: 'owner'}), asUser: () => ({})} as unknown as Supabase;
  const app = createApp({config: configFor(registry), supabase});
  return {writes, readings, app};
}
it.each([
  ['legacy session', undefined, undefined, 200],
  ['enrolled controller', enrolled, key, 200],
  ['user session alone', enrolled, undefined, 403],
  ['incorrect key', enrolled, randomBytes(32).toString('hex'), 403],
  ['other controller', JSON.stringify({[other]: digest}), key, 403],
  ['revoked controller', '{}', key, 403],
] as const)('%s sync checks status and writes', async (label, registry, presented, status) => {
  const {app, writes, readings} = lab(registry);
  const req = request(app).post('/api/device/sync').set('Authorization', ['Bearer','fixture'].join(' '));
  if (presented) req.set('X-Moistrak-Device-Key', presented);
  const res = await req.send({readings:[{sensorChannel:1,moisture:55}]});
  expect(res.status).toBe(status);
  if (status === 200) {
    expect(res.body).toMatchObject({ok:true,zones:[{sensorChannel:1}]});
    expect(readings).toMatchObject([{moisture:55}]);
    expect(res.headers['cache-control']).toBe('private, no-store');
  } else expect(writes).toEqual([]);
  console.log(label.padEnd(20), 'HTTP',res.status,'| readings',readings.length,'| writes',writes.length);
});
it('rejects malformed registries and reused keys', () => {
  for (const value of ['', 'broken', JSON.stringify({[device]:digest,[other]:digest})])
    expect(() => configFor(value)).toThrow();
});
it('returns a validation message without schema details', async () => {
  const {app} = lab(enrolled);
  const response = await request(app).post('/api/device/sync')
    .set('Authorization', ['Bearer','fixture'].join(' ')).send({readings:[]});
  expect(response.status).toBe(400);
  expect(Object.keys(response.body)).toEqual(['message']);
});
