// Starts heath-backend. Locally: `npm run backend` (Node runs TypeScript directly), on port 8787 of this machine only,
// with the projects in backend/heath.db. Settings: PORT, HOST and HEATH_DB; the container image sets them to 8080, all
// interfaces (the container's own network; the VM publishes it on localhost only) and its volume, /data/heath.db.
import { fileURLToPath } from 'node:url';
import { openProjectStore } from './projects.ts';
import { createBackendServer } from './server.ts';

const port = Number(process.env.PORT ?? 8787);
// This machine only by default: anyone who reaches the backend can name any user in X-Ace-User.
const host = process.env.HOST ?? '127.0.0.1';
const store = openProjectStore(process.env.HEATH_DB ?? fileURLToPath(new URL('heath.db', import.meta.url)));
const server = createBackendServer(store);

server.on('error', error => {
  const busy = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
  console.error(busy ? `Port ${port} is already in use: is heath-backend already running (npm run backend or fullstack)?` : error);
  process.exit(1);
});
server.listen(port, host, () => console.log(`heath-backend listening on ${host}:${port}`));

// Podman stops the container with SIGTERM: finish open requests, close the file, then exit.
const stop = () => server.close(() => {
  store.close();
  process.exit(0);
});
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
