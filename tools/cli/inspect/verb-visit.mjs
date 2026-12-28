import { maxPartBytes } from '../part.mjs';

export function verbVisit(server) {
  let serial = 0;
  async function rpc(method, params, notification = false) {
    const id = notification ? undefined : ++serial;
    const reply = await server.request(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    if (!notification && (reply?.id !== id || reply.error))
      return { error: reply?.error?.message ?? 'No matching JSON-RPC reply' };
    return reply?.result;
  }
  async function start() {
    const opened = await rpc('initialize', { protocolVersion: '2025-06-18' });
    if (opened.error) return opened;
    await rpc('notifications/initialized', {}, true);
    const list = await rpc('tools/list', {});
    return list.error ? list : { ok: true, data: { ...opened, tools: list.tools } };
  }
  async function call(name, args = {}) {
    const value = await rpc('tools/call', { name, arguments: args });
    return value.structuredContent ?? { ok: false, error: value.error ?? 'No structured MCP answer' };
  }
  const run = (verb, args) => call('do', { verb, args });
  async function bytes(file, firstOnly = false) {
    const chunks = [];
    let offset = 0;
    do {
      const answer = await call('read', { file, offset, count: maxPartBytes });
      if (!answer.ok) return answer;
      const piece = answer.data;
      const raw = Buffer.from(piece.base64, 'base64');
      if (!raw.length || offset !== piece.offset || piece.file !== file ||
          offset + raw.length !== (piece.next ?? piece.bytes)) return { error: 'Read the file again. The offsets disagree' };
      chunks.push(raw);
      offset = piece.next;
    } while (offset !== null && !firstOnly);
    return { ok: true, value: Buffer.concat(chunks) };
  }
  async function unpack(reply) {
    const file = reply.data?.artifact;
    if (!reply.ok || file?.format !== 'json') return reply;
    const data = await bytes(file.file);
    if (!data.ok) return data;
    if (data.value.length !== file.bytes) return { error: 'Read all the saved bytes' };
    return { ...reply, data: JSON.parse(data.value.toString()), saved: file.file };
  }
  return { start, call, run, bytes, unpack };
}
