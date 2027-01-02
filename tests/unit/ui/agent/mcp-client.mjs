import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export async function client() {
  const child = spawn(process.execPath, ['tools/cli/almagest.mjs', 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  let said = '', id = 0;
  child.stderr.on('data', d => { said = (said + d).slice(-4000); });
  createInterface({ input: child.stdout }).on('line', line => { const m = JSON.parse(line); waiting.get(m.id)?.yes(m); waiting.delete(m.id); });
  child.on('exit', () => { for (const w of waiting.values()) w.no(Error('The server ended. ' + said)); });
  const request = (method, params) => new Promise((yes, no) => {
    waiting.set(++id, { yes, no });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  return {
    request,
    async tool(name, args = {}) {
      const reply = await request('tools/call', { name, arguments: args });
      if (reply.error) throw Error(reply.error.message);
      return { ...reply.result.structuredContent, content: reply.result.content };
    },
    end: () => { child.kill('SIGKILL'); },
    close: () => {
      if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
      return new Promise(done => { child.once('exit', done); child.stdin.end(); });
    },
  };
}
