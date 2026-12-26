import type { ServerResponse } from 'node:http';
import type { Plugin, WebSocketClient } from 'vite';

export function commands(): Plugin {
  let active: WebSocketClient | undefined;
  let pending: ServerResponse | undefined;
  return {
    name: 'almagest-commands', apply: 'serve',
    configureServer(server) {
      server.ws.on('almagest:focus', (_, client) => {
        if (pending) return;
        active = client;
      });
      server.ws.on('almagest:answer', (data, client) => {
        if (active?.socket !== client.socket || !pending) return;
        pending.setHeader('Content-Type', 'application/json');
        pending.end(JSON.stringify(data));
        pending = undefined;
      });
      server.ws.on('connection', socket => {
        socket.once('close', () => {
          if (socket !== active?.socket) return;
          active = undefined;
          pending?.end(JSON.stringify({ error: 'The page closed' }));
          pending = undefined;
        });
      });
      server.middlewares.use('/__almagest', (req, res) => {
        const local = ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
        if (!local || req.method !== 'POST' || req.headers.origin || req.headers['x-almagest'] !== 'command') {
          res.statusCode = 403;
          return res.end();
        }
        if (!active || pending) return res.end(JSON.stringify({ error: pending ? 'The page is busy' : 'Focus an Almagest development page first' }));
        let body = '';
        req.setEncoding('utf8');
        req.on('data', chunk => { body += chunk; if (body.length > 8 * 1024 * 1024) req.destroy(); });
        req.on('end', () => {
          if (!active || pending) return res.end(JSON.stringify({ error: 'No free page' }));
          try {
            const request = JSON.parse(body);
            pending = res;
            res.once('close', () => { if (pending === res) pending = undefined; });
            active.send('almagest:command', request);
          } catch {
            pending = undefined;
            res.end(JSON.stringify({ error: 'Invalid command' }));
          }
        });
      });
    },
  };
}
