// The HTTP side of heath-backend: reads each request (up to a size limit) and passes it to the API.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { handleApiRequest, type ApiResponse } from './api.ts';
import type { ProjectStore } from './projects.ts';

/** The largest body accepted (the contract's 5 MB); a session without results is far smaller. */
export const MAX_BODY_BYTES = 5 * 1024 * 1024;

/**
 * Reads a request's body as text, or 'too large' if it passes `limit` bytes. Past the limit it keeps reading without
 * keeping anything: answering before the client has finished sending resets the connection, and the client would see
 * a network error instead of the 413.
 */
export const readBody = async (request: AsyncIterable<Buffer | string>, limit: number): Promise<string | 'too large'> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buffer.length;
    if (size <= limit) chunks.push(buffer);
  }
  return size > limit ? 'too large' : Buffer.concat(chunks).toString('utf8');
};

/** Answers one HTTP request through the API, as JSON. */
const answer = async (request: IncomingMessage, store: ProjectStore): Promise<ApiResponse> => {
  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === 'too large') return { status: 413, body: { error: 'too large' } };
  return handleApiRequest({
    method: request.method ?? 'GET',
    path: new URL(request.url ?? '/', 'http://backend').pathname,
    user: request.headers['x-ace-user'] as string | undefined,
    contentType: request.headers['content-type'],
    body,
  }, store);
};

/**
 * The backend's HTTP server, not yet listening. No CORS headers, on purpose (see api.ts). Each call is logged as one
 * line (method, path, status, time taken), without the user: no CIDs in the logs (#55).
 */
export const createBackendServer = (store: ProjectStore, log: (line: string) => void = console.log): Server => createServer((request, response) => {
  const started = performance.now();
  const path = new URL(request.url ?? '/', 'http://backend').pathname;
  response.on('finish', () => log(`${request.method} ${path} ${response.statusCode} ${Math.round(performance.now() - started)} ms`));
  answer(request, store)
    .catch(err => {
      // Logged without the user: no CIDs in the logs (#55).
      console.error(`${request.method} ${path} failed:`, err);
      return { status: 500, body: { error: 'internal error' } } as ApiResponse;
    })
    .then(({ status, body }) => {
      response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(JSON.stringify(body));
    });
});
