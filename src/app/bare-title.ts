import '../style.css';
import type { BareSession } from '../session/bare/session';
import { Digicam } from '../ui/digicam';
import { downloadBlob } from '../ui/download';
import { Glass } from '../ui/glass';
import { MenuPage } from '../ui/menu-page';
import { UniversePage } from '../ui/universe-page';
import { heard } from '../core/spawn';
import { BareWorld } from './bare-world';
import { savesOf } from '../ui/saves-door';
import { saysOfSave } from '../names/save-fault';

export function bareTitle(session: BareSession, canvas: HTMLCanvasElement, query: URLSearchParams, store: Storage | undefined) {
  const world = new BareWorld(session, query, store, next => { location.assign('?' + next); });
  savesOf.set(session, world);
  const root = document.getElementById('viewport-root')!, pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'application/json,.json'; pick.hidden = true; pick.ariaLabel = 'Open a file';
  root.append(pick);
  const digicam = new Digicam({
    store,
    sound: () => {},
    copy: async () => false,
    copyText: async text => { try { await navigator.clipboard.writeText(text); return true; } catch (error) { digicam.console.error(String(error)); return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
    keepPicture: () => Promise.reject(new Error('Pictures are not in yet')),
    dropPicture: () => {},
    lockPointer: () => {},
  });
  digicam.bare = world;
  world.shelf.hear = fault => { digicam.tell(saysOfSave(fault), 'amber', 8000); };
  digicam.menu = new MenuPage(digicam);
  digicam.universe = new UniversePage(digicam);
  pick.onchange = () => {
    const file = pick.files?.[0];
    if (file) heard(file.text().then(text => { digicam.universe!.take(text); }), 'The file did not open');
    pick.value = '';
  };
  const glass = new Glass(root, canvas, digicam);
  const shows = () => {
    root.style.visibility = digicam.outside ? 'visible' : 'hidden';
    for (const under of document.querySelectorAll<HTMLElement>('body > nav, body > output')) under.style.visibility = digicam.outside ? 'hidden' : 'visible';
  };
  const touched = digicam.onTouch;
  digicam.onTouch = () => { shows(); touched?.(); };
  addEventListener('pagehide', () => digicam.universe!.stamp());
  world.resume(query);
  shows();
  let last = 0;
  return {
    digicam, glass, world,
    open: () => { digicam.menu!.begin(); shows(); glass.ask(); },
    enter: () => { digicam.menu!.out(); shows(); glass.ask(); },
    frame(now: number) {
      world.step(last ? Math.min(.1, (now - last) / 1000) : 0);
      last = now;
      glass.read(now);
    },
  };
}
