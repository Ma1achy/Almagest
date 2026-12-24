/** Puts the interface on the page, before there is an engine. */
import { Digicam } from '../ui/digicam';
import { Hands } from '../ui/hands';
import { Player } from '../ui/sounds';
import { Album, readPlace } from '../ui/album';
import { downloadBlob } from '../ui/capture';
import { onStatus } from '../status-banner';

export interface Interface { digicam: Digicam; hands: Hands; album: Album }

/** Plain words for the ways a start or a picture can fail. The full message stays in the console. */
export function faultWords(text: string): string {
  if (/No graphics adapter|requestAdapter|WebGPU is unavailable|navigator\.gpu/i.test(text)) return 'This browser has no WebGPU. Safari 26, Chrome or Edge can show this.';
  if (/timed out/i.test(text)) return 'The graphics chip did not answer.';
  if (/memory/i.test(text)) return 'Out of graphics memory.';
  return text.replace(/^(Graphics unavailable|Renderer failed to start)[.:]\s*/, '').slice(0, 220);
}

export function startInterface(): Interface {
  const root = document.getElementById('viewport-root')!, scene = document.getElementById('galaxy-canvas') as HTMLCanvasElement, album = new Album(), player = new Player();
  let store: Storage | undefined;
  try { store = localStorage; } catch { /* not allowed here */ }
  const pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'image/png'; pick.hidden = true; pick.ariaLabel = 'Open a picture'; root.append(pick);
  const digicam: Digicam = new Digicam({
    store,
    sound: id => player.play(id, digicam.settings.sound, digicam.settings.volume),
    copy: async hash => { window.history.replaceState(null, '', hash); try { await navigator.clipboard.writeText(location.href); return true; } catch { return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
    keepPicture: p => album.keep(p),
    dropPicture: id => void album.drop(id),
    exportScene: () => false,
    lockPointer: () => { if (document.pointerLockElement) document.exitPointerLock(); else void scene.requestPointerLock?.(); },
  });
  const hands = new Hands(root, scene, digicam);
  const take = async (file: File | undefined) => {
    if (!file) return;
    const place = await readPlace(file);
    if (place && digicam.engine) digicam.openPicture(place); else digicam.tell(place ? 'Not ready yet' : 'No place in this picture', 'amber');
    hands.ask();
  };
  pick.onchange = () => { void take(pick.files?.[0]); pick.value = ''; };
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); if (digicam.told?.text !== 'Drop it here') { digicam.wake(); digicam.tell('Drop it here', 'green'); hands.ask(); } } });
  addEventListener('drop', e => { if (e.dataTransfer?.files.length) { e.preventDefault(); void take(e.dataTransfer.files[0]); } });
  void album.all().then(list => { digicam.pictures = [...digicam.pictures, ...list]; digicam.touch(); hands.ask(); }, () => {});
  let heard = 0;
  onStatus(s => {
    const g = s.graphics;
    digicam.starting = g && !g.retry ? /reconnect|again|reloading/i.test(g.text) ? 'Starting again' : digicam.starting : digicam.starting;
    digicam.fault = g?.retry ? { text: faultWords(g.text), retry: g.retry } : null;
    if (g && !g.retry && digicam.engine) digicam.tell('Starting again', 'amber', 4000);
    // A later note is told once; an error stays in the console.
    for (const n of s.notes.slice(heard)) if (n.kind === 'error') digicam.tell(n.text.slice(0, 90), 'amber', 6000);
    heard = s.notes.length;
    digicam.touch(); hands.ask();
  });
  hands.draw();
  return { digicam, hands, album };
}
