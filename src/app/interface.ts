/** Puts the interface on the page, before there is an engine. */
import { Digicam } from '../ui/digicam';
import { Glass } from '../ui/glass';
import type { Player } from '../ui/player';
import { level } from '../ui/sounds';
import { gaveUp } from '../ui/say';
import { Album } from '../ui/album';
import { downloadBlob } from '../ui/download';
import type { EngineNews } from '../engine/gpu/context';
import { connectConsole } from '../core/messages';
import { Files, seenBefore } from './files';

export interface Interface { digicam: Digicam; glass: Glass; album: Album; files: Files }

declare global { interface Window { /** For tools and tests. */ __interface?: Interface } }
/** Plain words for the ways a start or a picture can fail. The full message stays in the console. */
export function faultWords(text: string): string {
  // The browser knows WebGPU but gives no device: after crashes of the graphics driver it stays so until it is started again.
  if (/No graphics adapter/i.test(text) && globalThis.navigator?.gpu) return gaveUp(navigator.userAgent ?? '');
  if (/No graphics adapter|requestAdapter|WebGPU is unavailable|navigator\.gpu/i.test(text)) return 'This browser has no WebGPU. Safari 26, Chrome or Edge can show this.';
  if (/dynamically imported|Importing a module|module script/i.test(text)) return 'The engine did not load.';
  if (/timed out/i.test(text)) return 'The graphics chip did not answer.';
  if (/memory/i.test(text)) return 'Out of graphics memory.';
  return text.replace(/^(Graphics unavailable|Renderer failed to start)[.:]\s*/, '').slice(0, 220);
}

/** `script`: the page's own, by which a visitor who was here before is known. */
export function startInterface(script = ''): Interface {
  const root = document.getElementById('viewport-root')!, scene = document.getElementById('galaxy-canvas') as HTMLCanvasElement, album = new Album();
  let player: Promise<Player> | null = null;
  let store: Storage | undefined;
  try { store = localStorage; } catch { /* not allowed here */ }
  const pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'image/png,application/json,.json'; pick.hidden = true; pick.ariaLabel = 'Open a file'; root.append(pick);
  // A kept picture that is opened fills the window, under the interface; the scene goes on behind it.
  const shown = document.createElement('img'); shown.className = 'shown'; shown.alt = ''; shown.draggable = false; shown.hidden = true;
  const digicam: Digicam = new Digicam({
    store,
    sound: id => {
      if (!level(digicam.settings.audio, 'interface')) return;
      player ??= import('../ui/player').then(p => new p.Player());
      digicam.heard(player.then(p => { p.play(id, digicam.settings.audio); }), 'The sound did not start');
    },
    copy: async hash => { try { window.history.replaceState(null, '', hash); await navigator.clipboard.writeText(location.href); return true; } catch { return false; } },
    copyText: async text => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
    show: file => { shown.hidden = !file; if (shown.src) URL.revokeObjectURL(shown.src); if (file) shown.src = URL.createObjectURL(file); else shown.removeAttribute('src'); },
    // Until the engine is there (app/instruments.ts): what is kept of earlier losses.
    report: async () => { try { const { Losses, lossLines } = await import('../engine/gpu/losses'); await navigator.clipboard.writeText(['Almagest report, without an engine', 'Browser: ' + navigator.userAgent, 'Losses kept on this device:', ...lossLines(new Losses().all())].join('\n')); return true; } catch { return false; } },
    copyPicture: async file => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]); return true; } catch { return false; } },
    copyView: async hash => { try { await navigator.clipboard.writeText(location.href.split('#')[0] + hash); return true; } catch { return false; } },
    keepPicture: p => album.keep(p),
    dropPicture: id => { album.drop(id).catch((e: unknown) => { console.error(e); digicam.console.error('Not removed from this device'); glass.ask(); }); },
    lockPointer: () => { if (document.pointerLockElement) document.exitPointerLock(); else void Promise.resolve(scene.requestPointerLock?.()).catch(() => digicam.tell('The pointer stays free', 'amber')); },
    holdPointer: on => { const held = document.pointerLockElement === scene; if (on === held) return; if (!on) document.exitPointerLock(); else void Promise.resolve(scene.requestPointerLock?.()).catch(() => { /* a click into the picture asks again */ }); },
  });
  // The dark screen of the start lies over the picture and under the interface. A page that reloaded to get its graphics back shows the
  // picture it left instead (engine/gpu/last-picture.ts).
  const veil = document.createElement('div'); veil.id = 'veil';
  let left: string | null = null;
  try { left = sessionStorage.getItem('almagest.recovery.picture'); } catch { /* not allowed here */ }
  digicam.out.unveil = softly => { if (softly) root.classList.add('reveal'); else { veil.remove(); root.classList.remove('reveal'); } };
  const files = new Files(), opens = !left && (files.list.length > 0 || !!script) && !digicam.wait.visited && !seenBefore(script);
  if (opens) root.append(veil);
  root.append(shown);
  const glass = new Glass(root, scene, digicam);
  const take = async (file: File | undefined) => {
    if (!file) return;
    if (/\.json$/i.test(file.name) || file.type === 'application/json') { const text = file.size > 2 ** 25 ? '' : await file.text(); if (digicam.flights?.known(text)) digicam.flights.open(text); else if (digicam.universe) digicam.universe.take(text); else digicam.tell('Nothing to open in this file', 'amber'); glass.ask(); return; }
    if (digicam.photos) await digicam.photos.drop(file); else digicam.tell('Not ready yet', 'amber');
    glass.ask();
  };
  const open = (file: File | undefined) => { take(file).catch((e: unknown) => { console.error(e); digicam.console.error('That picture did not open'); glass.ask(); }); };
  pick.onchange = () => { open(pick.files?.[0]); pick.value = ''; };
  addEventListener('pagehide', () => digicam.universe?.stamp());
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); if (digicam.told?.text !== 'Drop it here') { digicam.wake(); digicam.tell('Drop it here', 'green'); glass.ask(); } } });
  addEventListener('drop', e => { if (e.dataTransfer?.files.length) { e.preventDefault(); open(e.dataTransfer.files[0]); } });
  void album.all().then(list => { digicam.pictures = [...digicam.pictures, ...list]; digicam.touch(); glass.ask(); }, (e: unknown) => { console.error(e); digicam.console.error('The kept pictures did not open'); glass.ask(); });
  addEventListener('almagest:engine', e => {
    const { state, text, act, label, progress, seconds, note } = (e as CustomEvent<EngineNews>).detail;
    if (progress) { if (digicam.hear(progress)) glass.ask(); return; }
    if (note) { digicam.console.warn(note, { ms: 10_000 }); glass.ask(); return; }
    if (state === 'stopped') digicam.opened();
    // While it starts or recovers there may be nothing to do but wait; a button is there when only a click can help.
    const waits = seconds !== undefined;
    const words = faultWords(text), bare = words.startsWith('This browser has no WebGPU');
    const faultObj = act || waits || state === 'stopped' ? { ...(waits ? { text: `${text} Next try in ${seconds} s.`, said: text } : { text: words }), ...bare ? { short: 'WebGPU unavailable', bare } : digicam.engine || /graphics|device/i.test(words) ? {} : { short: 'Not started' }, ...(act ? { retry: act, label } : {}) } : null;
    digicam.fault = faultObj;
    if (faultObj) digicam.console.error(faultObj.text, { ...(act ? { act, label: label ?? 'Retry', actionId: 'retry' } : {}) });
    else if (state === 'running') digicam.console.clearAction('retry');
    if (state === 'starting') { digicam.starting = 'Starting'; if (!opens && text) digicam.console.info(text); }
    if (state === 'recovering' && !waits && digicam.engine) digicam.console.warn('Starting again', { ms: 4000 });
    // No picture can be drawn at all: kept ones stand in.
    if (state === 'stopped' && !digicam.engine && !left && !digicam.stills) import('../ui/kept').then(k => k.keptPictures(digicam)).then(() => glass.ask(), (e: unknown) => console.error(e));
    else if (state === 'running' && digicam.stills) { digicam.stills = null; digicam.out.show?.(null); }
    digicam.touch(); glass.ask();
  });
  // Route all global messages and worker faults into the one console.
  connectConsole(digicam.console);
  Object.assign(globalThis, { almagestPlace: () => digicam.engine && { rows: digicam.engine.rows().flat() } });
  window.almagest = {
    get ready() { return !!(digicam.engine || digicam.fault); },
    ask: async (words, signal) => {
      const { askEngine } = await import('./agent-hook');
      const reply = await askEngine(digicam, words, signal);
      glass.ask();
      return reply;
    },
    run: async line => {
      const { pageRequest } = await import('../ui/agent-verbs.mjs');
      const { wordsOf } = await import('../ui/verbs.mjs');
      const words = wordsOf(line.trim().replace(/^\//, ''));
      if (words[0] !== 'clear') pageRequest(words);
      const answer = await digicam.runCommand(line);
      glass.ask();
      return answer;
    },
    console: { get entries() { return digicam.console.entries.map(({kind,text})=>({kind,text})); } },
  };
  if (opens) digicam.begin();
  glass.draw();
  return window.__interface = { digicam, glass, album, files };
}
