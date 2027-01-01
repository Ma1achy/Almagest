import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { existsSync, lstatSync, unlinkSync } from 'node:fs';
import { answerFor, failure, engineFailure } from './answer.mjs';
import { encode } from './artifacts.mjs';
import { usage } from '../../src/ui/verbs.mjs';
import { parse } from './words.mjs';

const argv = process.argv.slice(2);
console.log = console.info = console.debug = console.error;
const socketOf = name => '.almagest-' + name + '.sock';
const failed = error => failure(argv,error);
const stopped = () => failed(Object.assign(Error('Graphics stopped. Check GPU_STOP_FILE and GPU_JOB_STOP before another run'), { status: 86 }));
let wrote = false;
function answer(reply) {
  wrote = true;
  const { status, ...body } = reply;
  process.stdout.write(encode(body) + '\n');
  if (!argv.includes('--json') && Array.isArray(body.data?.lines)) console.error(body.data.lines.join('\n'));
  if (status || !body.ok) { console.error(body.error); process.exitCode = status; }
}
function contact(session) {
  return new Promise((resolve, reject) => {
    const file = socketOf(session), client = createConnection(file);
    const gone = () => reject(Object.assign(Error('Session ended or unknown. Start another with open'), { status: 3 }));
    let raw = '';
    client.setEncoding('utf8').on('connect', () => client.write(encode(argv) + '\n'))
      .on('data', part => {
        raw += part;
        let line;
        while ((line = raw.indexOf('\n')) >= 0) {
          process.stderr.write(raw.slice(0, line + 1));
          raw = raw.slice(line + 1);
        }
      }).on('end', () => {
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
        let words=[];
        try {
          words=JSON.parse(input);
          const ask = parse(words);
          if (closing || ask.flags.session !== session || ask.name === 'open') usage('Use the session returned by open');
          if (ask.flags.on && ask.flags.on !== engine.on) usage('This session runs on ' + engine.on);
          const progress = ['find', 'doctor'].includes(ask.name) ? page => {
            if (!client.destroyed) client.write(encode({ [ask.name]: page }) + '\n');
          } : undefined;
          const reply=await answerFor(ask,words,engine,undefined,ask.name==='close'?{closed:session}:undefined,progress);
          if (ask.name === 'close') await stop();
          client.end(encode(reply));
        } catch (error) { client.end(encode(await engineFailure(words,error,engine))); }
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
  process.send(await answerFor(parse(argv),argv,engine,undefined,{ session, idleSeconds, pid: process.pid, ...engine.info }));
}
async function main() {
  // A long run that the server started ends with the server (look/jobs.mjs).
  if (process.env.ALMAGEST_OWNED) (await import('./owner.mjs')).endWithCaller(() => {});
  const ask = parse(argv), { flags, name } = ask;
  if (flags.schema || name==='help') {
    const reply=await answerFor(ask,argv);
    if (!flags.schema && !flags.json) console.error(reply.data.verbs.map(v=>v.name+' '+v.words+'  '+v.help).join('\n'));
    return reply;
  }
  if (name==='mcp') {
    const {serveMcp}=await import('./mcp.mjs');
    await serveMcp(flags);
    return;
  }
  if (flags.session) {
    if (name === 'open') usage('open returns a new name. Omit --session');
    return contact(flags.session);
  }
  if (name === 'close') usage('Use close --session NAME');
  if (name === 'open' && !process.send) return open();
  const { start } = await import('./session/driver.mjs');
  const engine = await start(ask);
  try {
    if (name === 'open') {
      await serve(engine, Number(flags.idle ?? 120));
      return;
    }
    const progress = ['find', 'doctor', 'proof', 'first-bad'].includes(name) ? page => process.stderr.write(encode({ [name]: page }) + '\n') : undefined;
    const result = await answerFor(ask,argv,engine,undefined,undefined,progress);
    await engine.close();
    return result;
  } catch (error) {
    const reply=await engineFailure(argv,error,engine);
    await engine.close();
    if (process.send) process.send(reply);
    else return reply;
  }
}
if (!process.send) process.on('exit', code => { if (!wrote && code === 86) answer(stopped()); });
try {
  const reply = await main();
  if (reply) answer(reply);
} catch (error) {
  if (process.send) process.send(failed(error));
  else answer(failed(error));
}
