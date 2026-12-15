import { it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { GardenService } from '../src/services/garden.ts';
import type { Supabase } from '../src/supabase.ts';

it('sends both policies on a successful snapshot with fixture identity and data', async () => {
  const config = loadConfig({SUPABASE_URL:'https://example.invalid',
    SUPABASE_PUBLISHABLE_KEY:'x'.repeat(24), LOG_REQUESTS:'false'});
  const db = {verifyToken: async () => ({id:'fixture'}), asUser: () => ({})} as unknown as Supabase;
  const fixture = { zones: [] };
  const get = vi.spyOn(GardenService.prototype,'getSnapshot').mockResolvedValue(
    fixture as unknown as Awaited<ReturnType<GardenService['getSnapshot']>>);
  try {
    const response = await request(createApp({config,supabase:db})).get('/api/snapshot')
      .set('Authorization', ['Bearer','fixture'].join(' '));
    expect(response.status).toBe(200);
    expect(response.body).toEqual(fixture);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
  } finally { get.mockRestore(); }
});
