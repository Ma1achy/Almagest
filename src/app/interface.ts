/** Puts the interface on the page, before there is an engine. */
import { Digicam } from '../ui/digicam';
import { Glass } from '../ui/glass';
import { Player } from '../ui/sounds';
import { Album, readPlace } from '../ui/album';
import { downloadBlob } from '../ui/download';
import type { EngineNews } from '../photometric/gpu/context';
import { onNote } from '../status-banner';
import { Files, seenBefore } from './files';

export interface Interface { digicam: Digicam; glass: Glass; album: Album; files: Files }

declare global { interface Window { /** For tools and tests. */ __interface?: Interface } }
/** Plain words for the ways a start or a picture can fail. The full message stays in the console. */
export function faultWords(text: string): string {
  // The browser knows WebGPU but gives no device: after crashes of the graphics driver it stays so until it is started again.
  if (/No graphics adapter/i.test(text) && globalThis.navigator?.gpu) return 'The browser has stopped using the graphics card. Close it fully and open it again.';
  if (/No graphics adapter|requestAdapter|WebGPU is unavailable|navigator\.gpu/i.test(text)) return 'This browser has no WebGPU. Safari 26, Chrome or Edge can show this.';
  if (/dynamically imported|Importing a module|module script/i.test(text)) return 'The engine did not load.';
  if (/timed out/i.test(text)) return 'The graphics chip did not answer.';
  if (/memory/i.test(text)) return 'Out of graphics memory.';
  return text.replace(/^(Graphics unavailable|Renderer failed to start)[.:]\s*/, '').slice(0, 220);
}

/** `script`: the page's own, by which a visitor who was here before is known. */
export function startInterface(script = ''): Interface {
  const root = document.getElementById('viewport-root')!, scene = document.getElementById('galaxy-canvas') as HTMLCanvasElement, album = new Album(), player = new Player();
  let store: Storage | undefined;
  try { store = localStorage; } catch { /* not allowed here */ }
  const pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'image/png'; pick.hidden = true; pick.ariaLabel = 'Open a picture'; root.append(pick);
  const digicam: Digicam = new Digicam({
    store,
    sound: id => player.play(id, digicam.settings.audio),
    copy: async hash => { window.history.replaceState(null, '', hash); try { await navigator.clipboard.writeText(location.href); return true; } catch { return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
    keepPicture: p => album.keep(p),
    dropPicture: id => void album.drop(id),
    lockPointer: () => { if (document.pointerLockElement) document.exitPointerLock(); else void scene.requestPointerLock?.(); },
  });
  // The dark screen of the start lies over the picture and under the interface. A page that reloaded to get its graphics back shows the
  // picture it left instead (gpu/last-picture.ts).
  const veil = document.createElement('div'); veil.id = 'veil';
  let left: string | null = null;
  try { left = sessionStorage.getItem('almagest.recovery.picture'); } catch { /* not allowed here */ }
  digicam.out.unveil = softly => { if (softly) root.classList.add('reveal'); else { veil.remove(); root.classList.remove('reveal'); } };
  const files = new Files(), opens = !left && (files.list.length > 0 || !!script);
  if (opens) root.append(veil);
  const glass = new Glass(root, scene, digicam);
  const take = async (file: File | undefined) => {
    if (!file) return;
    const place = await readPlace(file);
    if (place && digicam.engine) digicam.openPicture(place); else digicam.tell(place ? 'Not ready yet' : 'No place in this picture', 'amber');
    glass.ask();
  };
  pick.onchange = () => { void take(pick.files?.[0]); pick.value = ''; };
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); if (digicam.told?.text !== 'Drop it here') { digicam.wake(); digicam.tell('Drop it here', 'green'); glass.ask(); } } });
  addEventListener('drop', e => { if (e.dataTransfer?.files.length) { e.preventDefault(); void take(e.dataTransfer.files[0]); } });
  void album.all().then(list => { digicam.pictures = [...digicam.pictures, ...list]; digicam.touch(); glass.ask(); }, () => {});
  addEventListener('almagest:engine', e => {
    const { state, text, act, label, progress } = (e as CustomEvent<EngineNews>).detail;
    if (progress) { if (digicam.hear(progress)) glass.ask(); return; }
    if (state === 'stopped') digicam.opened();
    // While it starts or recovers there may be nothing to do but wait; a button is there when only a click can help.
    digicam.fault = act || state === 'stopped' ? { text: faultWords(text), ...(act ? { retry: act, label } : {}) } : null;
    if (state === 'starting') digicam.starting = 'Starting';
    if (state === 'recovering' && digicam.engine) digicam.tell('Starting again', 'amber', 4000);
    digicam.touch(); glass.ask();
  });
  // An error is told once in short; the whole of it stays in the console.
  onNote(n => { if (n.kind === 'error') { digicam.tell(n.text.slice(0, 90), 'amber', 6000); glass.ask(); } });
  if (opens) digicam.begin(seenBefore(script));
  glass.draw();
  return window.__interface = { digicam, glass, album, files };
}
