// Local (Node.js) entry point — the fallback server. The same app runs on Supabase Edge via edge/index.ts.
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createSupabase } from './supabase.ts';

const config = loadConfig();
const supabase = createSupabase(config);
const server = createServer(createApp({ config, supabase, basePath: '/api', runtime: 'local' }));

/** LAN addresses a phone on the same Wi-Fi can use to reach this server. */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net !== undefined && net.family === 'IPv4' && !net.internal)
    .map((net) => net!.address);
}

server.listen(config.PORT, config.HOST, () => {
  console.log(`MOISTRAK backend (local) listening on port ${config.PORT}`);
  for (const address of ['localhost', ...lanAddresses()]) {
    console.log(`  http://${address}:${config.PORT}/api`);
  }
  if (!supabase.admin) {
    console.log('  Note: SUPABASE_SECRET_KEY not set — new sign-ups follow the project’s email-confirmation setting.');
  }
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
