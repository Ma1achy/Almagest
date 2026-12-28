import type { Console, ConsoleActions, Lines } from './console';
import { drawEntryAction, LINE_H } from './console';
import type { Frame, Laid, Zone } from '../drawing/paint';
import { DIM, FAINT, GREEN, GREY, WHITE, measure, type Dots } from '../../engine/render/drawing/screen';

export const cleanText = (text: string): string =>
  text
    .replace(/\b(?:https?|file|blob|data):[^\s)'"]+/g, '<address>')
    .replace(/(?:[A-Z]:\\|\/(?:Users|home)\/)[^\s)'"]+/gi, '<path>');

const pad2 = (n: number) => String(n).padStart(2, '0');
const pad3 = (n: number) => String(n).padStart(3, '0');
export function formatTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '0000-00-00 00:00:00.000 UTC';
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}.${pad3(d.getUTCMilliseconds())} UTC`;
}

export function historyText(c: Console): string {
  const head = [
    `Almagest ${c.meta.version()}`,
    `Graphics: ${cleanText(c.meta.graphics())}`,
  ];
  const lines = c.entries.map(e => {
    const count = e.count > 1 ? ` (×${e.count})` : '';
    return `[${formatTime(e.when)}] [${e.kind.toUpperCase()}] ${cleanText(e.text)}${count}`;
  });
  return [...head, ...lines].join('\n');
}

export function historyFile(ms: number): string {
  const d = new Date(ms);
  const stamp = Number.isNaN(d.getTime())
    ? 'log'
    : `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}-${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}`;
  return `almagest-log-${stamp}.txt`;
}

export function paintHistory(d: Dots, c: Console, f: Frame, laid: Laid, actions: ConsoleActions, { x, maxW, visuals }: Lines): void {
  const inputY = Math.min(f.H - 15, Math.max(36, f.H - 17));
  const ctrlY = inputY - 14;
  const topY = 10;
  const histBottom = ctrlY - 12;
  const fits = Math.max(1, Math.floor((histBottom - topY + LINE_H) / LINE_H));
  c.maxScroll = Math.max(0, visuals.length - fits);
  c.scroll = Math.min(c.scroll, c.maxScroll);

  const end = visuals.length - c.scroll;
  const start = Math.max(0, end - fits);
  const shown = visuals.slice(start, end);
  const firstY = histBottom - (shown.length - 1) * LINE_H;

  for (let i = 0; i < shown.length; i++) {
    const v = shown[i]!, y = firstY + i * LINE_H;
    if (y < topY || y + 9 > f.H) continue;
    const endX = d.text(v.text, x, y, v.colour);
    if (v.last && v.entry.act) drawEntryAction(d, v.entry, x, endX, y, maxW, f, laid);
  }

  if (visuals.length > fits) {
    const trackY = topY, trackH = Math.max(12, histBottom - topY + 8);
    const sx = Math.min(f.W - 4, x + maxW + 4);
    const thumbH = Math.max(8, Math.round(trackH * fits / visuals.length));
    const ratio = c.maxScroll ? 1 - c.scroll / c.maxScroll : 1;
    const thumbY = trackY + Math.round((trackH - thumbH) * ratio);
    d.rect(sx, trackY, 1, trackH, FAINT);
    d.rect(sx - 1, thumbY, 3, thumbH, WHITE);
  }

  const buttons: [string, string, () => void][] = [
    ['console-copy', 'Copy', actions.copy],
    ['console-export', 'Export', actions.exportLog],
    ['console-clear', 'Clear', actions.clear],
    ['console-close', 'Close', actions.close],
  ];
  let bx = x;
  for (const [id, label, act] of buttons) {
    const bw = measure(label);
    if (bx + bw > x + maxW) break;
    d.text(label, bx, ctrlY, GREY);
    const zx = Math.max(0, bx - 2), zy = Math.max(0, ctrlY - 3);
    laid.zones.push({ id, label, x: zx, y: zy, w: Math.min(f.W - zx, bw + 4), h: Math.min(f.H - zy, 13), act });
    bx += bw + 10;
  }
  if (c.scroll > 0) {
    const tag = `+${c.scroll}`;
    if (bx + measure(tag) <= x + maxW) d.text(tag, bx, ctrlY, DIM);
  }

  const prompt = c.input.startsWith('/') ? '' : '> ';
  const promptW = prompt ? measure(prompt) + 2 : 0;
  if (prompt) d.text(prompt, x, inputY, GREEN);
  let shownInput = c.input;
  while (measure(shownInput) > maxW - promptW - 10) shownInput = shownInput.slice(1);
  const caretX = shownInput ? d.text(shownInput, x + promptW, inputY, WHITE) : x + promptW;
  d.rect(caretX + 2, inputY - 1, 4, 9, GREEN);
  d.rect(x, inputY + 10, maxW, 1, WHITE);

  const izx = Math.max(0, x), izy = Math.max(0, inputY - 4);
  laid.zones.push({
    id: 'console-input',
    label: 'Console input',
    x: izx,
    y: izy,
    w: Math.min(f.W - izx, maxW),
    h: Math.min(f.H - izy, 16),
    act: () => {},
    field: { text: c.input, hint: 'Type /help' },
  });

  const areaTop = Math.max(0, shown.length ? Math.min(firstY - 4, ctrlY - 4) : ctrlY - 4);
  const area: Zone = {
    id: 'console-area',
    label: 'Console',
    x: Math.max(0, x - 4),
    y: areaTop,
    w: Math.min(f.W - Math.max(0, x - 4), maxW + 10),
    h: Math.min(f.H - areaTop, inputY + 14 - areaTop),
    act: () => {},
  };
  laid.areas.push({ x: area.x, y: area.y, w: area.w, h: area.h });
  laid.list = { x: area.x, y: topY, w: area.w, h: Math.max(16, inputY - topY) };
  laid.scroll = by => c.scrollBy(-by * 2);
}
