import { createServer } from 'node:net';

/** Vite's own defaults. They are left to whoever runs `vite` or `vite preview` by hand. */
export const KEPT_PORTS = [5173, 4173];

const ask = () => new Promise((done, fail) => {
  const s = createServer().once('error', fail).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

/** A free port from the system, for `{ port: await freePort(), strictPort: true }`. Vite reads port 0 as unset and takes its default. */
export async function freePort(next = ask) {
  let port;
  do port = await next(); while (KEPT_PORTS.includes(port));
  return port;
}
