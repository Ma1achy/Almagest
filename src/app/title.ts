import '../style.css';
import { Digicam } from '../ui/camera/digicam';
import { downloadBlob } from '../ui/picture/download';
import { Glass } from '../ui/drawing/glass';
import { MenuPage } from '../ui/page/menu';
import { UniversePage } from '../ui/universe/page';
import { heard } from '../core/workers/spawn';
import type { BareWorld } from './world';
import { saysOfSave } from '../names/saving/fault';

export function bareTitle(canvas: HTMLCanvasElement, query: URLSearchParams, store: Storage | undefined, world: BareWorld) {
  const root = document.getElementById('viewport-root')!, pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'application/json,.json'; pick.hidden = true; pick.ariaLabel = 'Open a file';
  root.append(pick);
  const digicam = new Digicam(world, {
    store,
    sound: () => {},
    copyText: async text => { try { await navigator.clipboard.writeText(text); return true; } catch (error) { digicam.console.error(String(error)); return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
  });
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
