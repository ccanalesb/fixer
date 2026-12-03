/**
 * Server entrypoint.
 *
 * Binds 5001 by default (see config): macOS AirPlay Receiver owns :5000 and
 * answers requests there, which masquerades as a broken backend.
 *
 * This is where the side effects live — the socket server, the job processor and
 * the restart-recovery pass. `createApp()` stays pure so that the OpenAPI export
 * and the test suite can build the app without starting background work.
 */
import { createServer } from 'node:net';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config.js';
import {
  ensureLibraryBeforeCatalogChosen,
  legacyUpgradeFailureMessage,
  legacyUpgradeLines,
  runLegacyUpgradeOnce,
  type LegacyUpgradeResult,
} from './catalog-library.js';
import { resolveOpenLibraryPaths } from './open-library.js';
import { createApp } from './app.js';
import { serveApp } from './http-server.js';
import { upgradeLibraryDb } from './api/library-db.js';
import { startJobProcessor } from './jobs/processor.js';
import { startAutoSync } from './jobs/auto-sync.js';
import { assertLoopbackSocketHandshake } from './middleware/loopback.js';
import { registerGracefulShutdown } from './lifecycle/shutdown.js';
import { registerSocketEvents } from './websocket/events.js';
import { migrateCullingModelsIfNeeded } from './providers/migrate-culling-models.js';
import { migrateProvidersConfigIfNeeded } from './providers/migrate-providers.js';

/**
 * Exit rather than start a second backend on the same port.
 *
 * Two backends against one SQLite file produce write-lock contention and
 * intermittent 500s on cancel and retry. Refusing to start is a far clearer
 * failure than debugging that.
 */
async function refuseIfPortInUse(host: string, port: number): Promise<void> {
  await new Promise<void>((resolve) => {
    const probe = createServer();
    probe.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        process.stderr.write(
          `Refusing to start: something is already listening on ${host}:${port}. ` +
            'Two backends sharing one SQLite file cause write-lock contention.\n',
        );
        process.exit(1);
      }
      resolve();
    });
    probe.once('listening', () => probe.close(() => resolve()));
    probe.listen(port, host);
  });
}

await refuseIfPortInUse(config.HOST, config.PORT);

migrateProvidersConfigIfNeeded();
migrateCullingModelsIfNeeded();

// Moving an older install into catalogs/ must finish before any library is opened:
// starting without it would open a new, empty library for the catalog.
let legacyUpgrade: LegacyUpgradeResult | null;
try {
  legacyUpgrade = runLegacyUpgradeOnce();
} catch (e) {
  process.stderr.write(`${legacyUpgradeFailureMessage(e)}\n`);
  process.exit(1);
}
for (const line of legacyUpgrade ? legacyUpgradeLines(legacyUpgrade) : []) {
  process.stderr.write(`${line}\n`);
}

// A library.db that cannot be found or upgraded still lets the server start; its requests answer 500 saying why.
try {
  ensureLibraryBeforeCatalogChosen();
  upgradeLibraryDb(resolveOpenLibraryPaths().libraryDbPath);
} catch (e) {
  process.stderr.write(`library.db not upgraded: ${e instanceof Error ? e.message : String(e)}\n`);
}

const app = createApp();

const server = serveApp({
  fetch: app.fetch,
  hostname: config.HOST,
  port: config.PORT,
  onListening: (info) => process.stderr.write(`backend listening on http://${config.HOST}:${info.port}\n`),
});

/**
 * SocketIO shares the HTTP server. Job progress is pushed over this channel —
 * the frontend must never poll for job status.
 */
export const io = new SocketIOServer(server as never, {
  cors: { origin: config.FRONTEND_ORIGINS, credentials: true },
});
io.engine.use((req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: (err?: Error) => void) => {
  const headers = {
    host: req.headers.host,
    origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
  };
  if (!assertLoopbackSocketHandshake(headers, config.PORT)) {
    res.writeHead(403);
    res.end();
    return;
  }
  next();
});
registerSocketEvents(io);

// Registered after the socket server, so the recovery pass can broadcast the ids
// it re-queued to any client already connected.
startJobProcessor();

// After the processor, so jobs re-queued by its recovery pass count as work already queued.
startAutoSync();

registerGracefulShutdown({
  io,
  server: server as import('node:http').Server,
  onSignal: (signal) => process.stderr.write(`\n${signal} received, shutting down\n`),
});
