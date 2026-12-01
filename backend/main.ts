// Starts heath-backend. Locally: `npm run backend` (Node runs TypeScript directly), on port 8787 with the projects in
// backend/heath.db. Settings: PORT and HEATH_DB; the container image sets them to 8080 and its volume, /data/heath.db.
import { fileURLToPath } from 'node:url';
import { openProjectStore } from './projects.ts';
import { createBackendServer } from './server.ts';

const port = Number(process.env.PORT ?? 8787);
const store = openProjectStore(process.env.HEATH_DB ?? fileURLToPath(new URL('heath.db', import.meta.url)));
const server = createBackendServer(store);

server.listen(port, () => console.log(`heath-backend listening on port ${port}`));

// Podman stops the container with SIGTERM: finish open requests, close the file, then exit.
const stop = () => server.close(() => {
  store.close();
  process.exit(0);
});
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
