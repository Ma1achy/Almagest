import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { existsSync, lstatSync, unlinkSync } from 'node:fs';
import { common, nearest, parse, usage, verbs } from '../src/ui/verbs.mjs';

const argv = process.argv.slice(2);
console.log = console.info = console.debug = console.error;
const socketOf = name => '.almagest-' + name + '.sock';
const failed = error => ({ ok: false, error: error?.message ?? String(error), status: error?.status ?? 1 });
const encode = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v);
const success = (result, on) => ({ ok: true, on, result:result ?? null });
const stopped = () => failed(Object.assign(Error('Graphics stopped. Check GPU_STOP_FILE and GPU_JOB_STOP before another run'), { status: 86 }));
let wrote = false;
function answer(reply) {
  wrote = true;
  const { status, ...body } = reply;
  process.stdout.write(encode({ asked: argv, ...body }) + '\n');
  if (!body.ok) { console.error(body.error); process.exitCode = status; }
}
function contact(session) {
  return new Promise((resolve, reject) => {
    const file = socketOf(session), client = createConnection(file);
    const gone = () => reject(Object.assign(Error('Session ended or unknown. Start another with open'), { status: 3 }));
    let raw = '';
    client.setEncoding('utf8').on('connect', () => client.write(encode(argv) + '\n'))
      .on('data', part => { raw += part; }).on('end', () => {
        try { resolve(JSON.parse(raw)); } catch { gone(); }
      }).on('error', error => {
        if (error.code === 'ECONNREFUSED') {
          try { if (existsSync(file) && lstatSync(file).isSocket()) unlinkSync(file); }
          catch (e) { if (e.code !== 'ENOENT') return reject(e); }
        }
        gone();
      });
  });
}
function open() {
  return new Promise((resolve, reject) => {
    const child = fork(new URL(import.meta.url), argv, { detached: true, stdio: ['ignore','ignore','ignore','ipc'] });
    child.once('message', reply => { child.disconnect(); child.unref(); resolve(reply); });
    child.once('error', reject);
    child.once('exit', code => resolve(code === 86 ? stopped() : failed(Error('Session failed to start. Try state with the same --on option'))));
  });
}
async function serve(engine, idleSeconds) {
  const session = randomBytes(12).toString('hex'), file = socketOf(session);
  process.umask(0o077);
  let idle, closing = false, work = Promise.resolve(), pending = 0;
  const stop = async () => {
    if (closing) return;
    closing = true;
    clearTimeout(idle);
    server.close();
    await engine.close();
  };
  const arm = () => { if (!closing && !pending) idle = setTimeout(stop, idleSeconds * 1000); };
  const server = createServer(client => {
    client.on('error', () => client.destroy());
    client.setEncoding('utf8');
    let input = '';
    const read = part => {
      input += part;
      if (!input.includes('\n')) return;
      client.off('data', read);
      clearTimeout(idle);
      pending++;
      work = work.then(async () => {
        try {
          const ask = parse(JSON.parse(input));
          if (closing || ask.flags.session !== session || ask.name === 'open') usage('Use the session returned by open');
          if (ask.flags.on && ask.flags.on !== engine.on) usage('This session runs on ' + engine.on);
          if (ask.name === 'close') await stop();
          client.end(encode(success(ask.name === 'close' ? { closed: session } : await engine.run(ask), engine.on)));
        } catch (error) { client.end(encode(failed(error))); }
        finally { pending--; arm(); }
      });
    };
    client.on('data', read);
    client.setTimeout(idleSeconds * 1000, () => { if (!input.includes('\n')) client.destroy(); });
  });
  await new Promise((resolve,reject) => server.once('error', reject).listen(file, resolve));
  for (const sig of ['SIGTERM','SIGHUP','SIGINT']) process.once(sig, stop);
  engine.onDeath?.(stop);
  arm();
  process.send(success({ session, idleSeconds, pid: process.pid, ...engine.info }, engine.on));
}
async function main() {
  const ask = parse(argv), { flags, name, args } = ask;
  if (name === 'help') {
    const list = args.length ? verbs.filter(v => v.name === args[0]) : verbs;
    if (!list.length) usage('Try help ' + nearest(args[0], verbs.map(v => v.name)));
    if (!flags.json) console.error(list.map(v => `${v.name} ${v.words}  ${v.help}`).join('\n'));
    return success({ verbs: list, common, exitCodes:{0:'success',1:'execution failed',2:'usage',3:'session ended',4:'condition failed',86:'graphics stopped'},
      devices:{twin:'No graphics. Scene data, geometry and WGSL interpreter.', soft:'SwiftShader, reduced gas maps and one ground layer. Use --settled for convergence. The first visible preview can lack diffuse light and dust (volumePending). Default split tiles, --march whole for the undivided ray.', chip:'Guarded device. Requires GPU_STOP_FILE, GALAXY_GPU_LOCK and GPU_LANE.'},
      defaults: 'twin for numbers, soft for pictures. Use --session NAME after open. --soft means --on soft.' });
  }
  if (flags.session) {
    if (name === 'open') usage('open returns a new name. Omit --session');
    return contact(flags.session);
  }
  if (name === 'close') usage('Use close --session NAME');
  if (name === 'open' && !process.send) return open();
  const { start } = await import('./look/driver.mjs');
  const engine = await start(ask);
  try {
    if (name === 'open') {
      await serve(engine, Number(flags.idle ?? 120));
      return;
    }
    const result = await engine.run(ask);
    await engine.close();
    return success(result, engine.on);
  } catch (error) { await engine.close(); throw error; }
}
if (!process.send) process.on('exit', code => { if (!wrote && code === 86) answer(stopped()); });
try {
  const reply = await main();
  if (reply) answer(reply);
} catch (error) {
  if (process.send) process.send(failed(error));
  else answer(failed(error));
}
