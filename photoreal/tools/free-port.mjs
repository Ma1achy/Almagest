import { createServer } from 'node:net';
/** A free port from the system. Vite reads port 0 as unset and takes 5173, which may be someone's own server. */
export const freePort = () => new Promise((done, fail) => {
  const s = createServer().once('error', fail).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});
