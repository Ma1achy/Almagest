import type { Digicam } from './digicam';
import type { ActionId } from './controls/actions';
import { ICONS, type Icon } from './dots';
import type { Frame } from './form';
import { lampOf, type Laid } from './paint';
import { BLACK, WHITE, type Dots } from './screen';

export function tools(d: Dots, m: Digicam, f: Frame, laid: Laid, lit: boolean, opened: boolean) {
  const e = m.engine!, { cx, cy } = f, z = laid.zones;
  const out: [ActionId, Icon, string, boolean][] = [['map', 'map', 'Map', e.mapped], ['measure', 'measure', 'Measure', !!m.measure], ['find', 'find', 'Find', m.page?.id === 'find'], ['places', 'places', 'Places', m.page?.id === 'places']];
  const x = cx - 58;
  if (lit || e.mapped || m.measure) out.slice(0, opened ? 1 : 2).forEach(([id, icon, name, on], i) => {
    const y = cy - 48 + i * 24;
    if (on) { d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], x - 7, y - 7, BLACK); } else d.icon(icon, x - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: x - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  });
  if (!opened || m.beginning) for (const [i, [id, icon, name, on]] of out.slice(2).entries()) {
    const y = cy - 48 + i * 24, X = x - 24;
    if (on) { d.rect(X - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], X - 7, y - 7, BLACK); } else d.icon(icon, X - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: X - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  }
}
export function thumbTools(d: Dots, m: Digicam, f: Frame, laid: Laid, lit: boolean, opened: boolean) {
  const e = m.engine!, { cy, finger: F } = f, z = laid.zones, h = F >> 1;
  const near = f.side === 'right', tools: [ActionId, Icon, string, boolean][] = [['find', 'find', 'Find', false], ['places', 'places', 'Places', false], ['map', 'map', 'Map', e.mapped], ['shutter', 'camera', 'Take picture', false], ['measure', 'measure', 'Measure', !!m.measure]];
  if (lit || e.mapped || m.measure) for (const [i, [id, icon, name, on]] of tools.entries()) {
    if (opened && !on) continue;
    const col = i % 3, x = near ? f.inset.l + 6 + h + col * F : f.W - f.inset.r - 6 - h - col * F, y = cy + (i < 3 ? -h : h + 1) + 14;
    if (id === 'shutter') { d.ring(x, y, 8, WHITE); for (let r = 0; r < 5; r += .5) d.ring(x, y, r, WHITE); } else lampOf(d, icon, x, y, on);
    z.push({ id: 'tool-' + id, label: name, x: x - h, y: y - h, w: F, h: F, on, act: () => m.act(id) });
  }
}
