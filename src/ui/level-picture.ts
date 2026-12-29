import { keyZoom } from '../engine/camera/observe/key';
import type { LevelMark, Point, Stroke } from '../engine/level';
import { behind } from '../engine/level-depth';
import type { CataloguePicture } from '../session/catalogue-view';
import { GALAXY_FORMS } from '../universe/listing';
import type { LevelFrame } from '../session/level-views';
import type { FlatScene } from '../engine/flat-scene';
import { FlatPen } from './flat-pen';
import { BLACK, DIM, GREY, WHITE, fit, ink, measure, type Box } from './screen';

const palette = ['#75baff', '#51e1cd', '#abec77', '#ffe080', '#ff956b', '#e889d8', '#af99ff',
  '#66d7ff', '#82eeaa', '#d2f379', '#ffbc70', '#ff8196', '#d89af7'].map(c => ink(c));
const galaxyInks = ['#63748e', '#80cbff', '#ffc965', '#83f3ac'].map(c => ink(c));
const levelInk = (level: number) => palette[level % palette.length]!;
const subdued = (colour: number, share: number) => {
  const channel = (n: number) => Math.round(((BLACK >> n) & 255) * (1-share) + ((colour >> n) & 255) * share) << n;
  return (0xff000000 | channel(16) | channel(8) | channel(0)) >>> 0;
};
const short = (x: number) => x >= 1e9 ? (x/1e9).toFixed(1)+'G' : x >= 1e6 ? (x/1e6).toFixed(1)+'M' : x >= 1e4 ? (x/1e3).toFixed(1)+'k' : String(x);
const px = (x: number | null) => x == null ? '-' : x >= 100 ? short(Math.round(x)) : x.toFixed(2);

export function covered(m: Point & { depthM: number }, covers: LevelMark[], box?: Box) {
  return covers.some(c => {
    if (c.depthM === m.depthM) return false;
    const x = box ? Math.max(box.x, Math.min(c.x, box.x + box.w)) : m.x;
    const y = box ? Math.max(box.y, Math.min(c.y, box.y + box.h)) : m.y;
    if (c.inFront) return c.inFront(x, y, m.depthM);
    if (c.depthM > m.depthM) return false;
    return (c.x-x)**2 + (c.y-y)**2 <= c.radiusPx**2;
  });
}

export function levelRows(marks: readonly LevelMark[]) {
  const rows = new Map<string, { level: number; levels: number; form: string; why: string; count: number; errorPx: number | null; allowedPx?: number; steps?: number; work: number; bytes: number | null }>();
  for (const { answer: a } of marks) {
    const key = [a.level, a.levels, a.why, a.form, a.allowedPx].join();
    let r = rows.get(key);
    if (!r) {
      r = { level: a.level, levels: a.levels, form: a.form ?? '', why: a.why, count: 0, errorPx: null, allowedPx: a.allowedPx, steps: a.steps, work: 0, bytes: null };
      rows.set(key, r);
    }
    r.count++;
    if (a.errorPx != null) r.errorPx = Math.max(r.errorPx ?? 0, a.errorPx);
    r.work += a.samples ?? a.corners ?? 0;
    if (a.bytes != null) r.bytes = (r.bytes ?? 0) + a.bytes;
  }
  return [...rows.values()].sort((a,b) => a.level - b.level);
}

function table(d: FlatPen, headings: string[], rows: { colour: number; values: string[] }[]) {
  const widths = headings.map((h,i) => 7 + Math.max(measure(h), ...rows.map(r => measure(r.values[i]!))));
  const w = widths.reduce((n,x) => n+x, 14), x = Math.max(4, d.w-w-4), h = 15+11*rows.length;
  const box = { x, y: 4, w, h };
  d.rect(x, 4, w, h, BLACK);
  function row(values: string[], y: number, colour: number) {
    let at = x + 9;
    values.forEach((v,i) => { at += widths[i]!; d.textEnd(v, at - 3, y, colour); });
  }
  row(headings, 7, DIM);
  rows.forEach((r,i) => {
    d.rect(x+4, 18+i*11, 6, 6, r.colour);
    row(r.values, 18+i*11, GREY);
  });
  return box;
}

function skyKey(d: FlatPen, c: CataloguePicture, marks: LevelMark[]) {
  const info = table(d, ['L','Cells','Haloes','Galaxies','Bytes','Asked','Made','Late'], c.levels.map(r => ({
    colour: levelInk(r.level), values: [r.level,r.cells,r.haloes,r.galaxies,r.bytes,r.asked,r.made,r.late].map(short) })));
  const w = 176, y = info.x > w + 8 ? 4 : info.y + info.h;
  const stars = [0,0,0];
  for (const { answer: a } of marks) if (a.form === 'list' || a.form === 'field' || a.form === 'disc') stars[a.level]!++;
  const h = stars.some(Boolean) ? 116 : 72;
  d.rect(4,y,w,h,BLACK);
  d.text('Catalogue', 8,y+3,WHITE);
  d.text(`${px(c.reachMpc)} Mpc   r ${c.magnitude.toFixed(1)} mag`,8,y+15,GREY);
  GALAXY_FORMS.forEach((name,i) => {
    d.rect(8,y+28+10*i,6,6,galaxyInks[i]!);
    d.text(['Even light','Point','Profile','Full with stars'][i]!,19,y+28+10*i,GREY);
    d.textEnd(short(c.counts[name]),w-2,y+28+10*i,WHITE);
  });
  if (h > 72) {
    d.text('Stars',8,y+73,WHITE);
    stars.forEach((count,i) => {
      d.rect(8,y+85+10*i,6,6,levelInk(i));
      d.text(['List','Field','Disc'][i]!,19,y+85+10*i,GREY);
      d.textEnd(short(count),w-2,y+85+10*i,WHITE);
    });
  }
  return [info, { x:4, y, w, h }];
}

/** `widthPx`: of the picture it lies on, which may have another size than the one that was read. */
export function paintLevels(out: FlatScene, frame: LevelFrame, widthPx = frame.width) {
  const { name, catalogue: sky } = frame;
  const zoom = keyZoom(frame.height), d = new FlatPen(out, Math.ceil(frame.width / zoom), Math.ceil(frame.height / zoom), zoom * widthPx / frame.width);
  d.ground(BLACK);
  const draw = (lines: Stroke[], colour: number) => {
    for (const [a,b] of lines) d.line(a.x/zoom, a.y/zoom, b.x/zoom, b.y/zoom, colour);
  };
  const notes: { at: Point & { depthM: number }; text: string; colour: number }[] = [];
  if (sky && name === 'universe') {
    for (const p of sky.field) d.dot(p.x/zoom, p.y/zoom, subdued(palette[1]!, p.density / (2+p.density)));
    for (const active of [false,true]) for (const { cell, lines, label } of sky.cells) {
      if (cell.asked !== active || !lines.length) continue;
      const colour = levelInk(cell.level);
      draw(lines, subdued(colour, active ? .52 : .15));
      if (label) notes.push({ at: label, text: `${cell.haloes}h ${cell.galaxies}g`, colour: active ? colour : DIM });
    }
    for (const ring of sky.rings) {
      draw(ring.lines, ink('#374b59'));
      const at = ring.lines[0]?.[0];
      if (at) notes.unshift({ at: { x: 8*zoom, y: at.y, depthM: ring.depthM }, text: `${short(ring.distanceLy)} ly   ${short(Math.round(ring.agoYears))} yr ago`, colour: GREY });
    }
    draw(sky.links, ink('#708395'));
  }
  const covers = [...frame.covers, ...(sky?.galaxies ?? (frame.depth ? [] : frame.marks.filter(m => m.lines && m.radiusPx && m.solid !== false)))];
  const hidden = (m: Point & { depthM: number; frontM?: number }, box?: Box) => {
    const at = m.frontM ?? m.depthM;
    if (frame.depth && (box ? behind(frame.depth, at, box.x, box.y, box.w, box.h) : behind(frame.depth, at, m.x, m.y))) return true;
    return covered(m, covers, box);
  };
  const labels: { m: LevelMark; colour: number }[] = [];
  const colourOf = (m: LevelMark) => sky && m.answer.form && GALAXY_FORMS.some(f => f === m.answer.form)
    ? galaxyInks[m.answer.level]! : levelInk(m.answer.level);
  for (const m of frame.marks) {
    const x = m.x/zoom, y = m.y/zoom, colour = colourOf(m);
    if (m.lines) draw(m.lines, colour);
    else {
      if (covered(m, frame.covers)) continue;
      const galaxy = sky && GALAXY_FORMS.some(f => f === m.answer.form);
      const radius = Math.max(m.home ? 4 : galaxy ? 1.4 : 1, m.radiusPx/zoom);
      const nearest = Math.hypot(Math.max(0,-x,x-d.w), Math.max(0,-y,y-d.h));
      const farthest = Math.hypot(Math.max(x,d.w-x), Math.max(y,d.h-y));
      if (radius > 1 && radius >= nearest && radius <= farthest) d.ring(x,y,radius,colour);
      if (m.home) {
        d.line(x-5,y,x+5,y,WHITE);
        d.line(x,y-5,x,y+5,WHITE);
      }
      d.dot(x,y,colour);
    }
    if (m.label) labels.push({ m, colour });
  }
  const taken: Box[] = [];
  if (sky && name === 'universe') taken.push(...skyKey(d, sky, frame.marks));
  else {
    const rows = levelRows(frame.marks);
    const work = frame.marks.some(m => m.answer.corners) ? 'Corners' : 'Samples';
    const steps = rows.some(r => r.steps);
    taken.push(table(d, ['Level','Form','Count','Why','Error px','Limit',work,...steps ? ['Max steps'] : [],'Bytes'], rows.map(r => ({
      colour: sky ? galaxyInks[r.level]! : levelInk(r.level),
      values: [`${r.level}/${r.levels}`, r.form, short(r.count), r.why, px(r.errorPx), px(r.allowedPx ?? null), short(r.work), ...steps ? [r.steps == null ? '-' : short(r.steps)] : [], r.bytes == null ? '-' : short(r.bytes)] }))));
    const m = frame.march;
    const title = m ? `March   ${short(m.rays)} rays   ${short(m.steps)} steps   ${short(m.samples)} samples   ${m.walkCut + m.stepCut} cuts`
      : name.replaceAll('-', ' ') + (rows.length ? '' : '   None in view');
    const box = { x: 4, y: d.h-17, w: measure(title)+8, h:13 };
    d.rect(box.x,box.y,box.w,box.h,BLACK); d.text(title,8,box.y+3,WHITE); taken.push(box);
  }
  const clear = (b: Box) => b.x >= 0 && b.y >= 0 && b.x+b.w <= d.w && b.y+b.h <= d.h &&
    !taken.some(a => b.x < a.x+a.w && b.x+b.w > a.x && b.y < a.y+a.h && b.y+b.h > a.y);
  const put = (b: Box, text: string, colour: number) => {
    taken.push(b);
    d.rect(b.x,b.y,b.w,b.h,BLACK); d.text(fit(text,b.w-4),b.x+2,b.y+1,colour);
  };
  labels.sort((a,b) => Number(!!b.m.home) - Number(!!a.m.home) || a.m.depthM - b.m.depthM);
  for (const { m, colour } of labels) {
    if (hidden(m)) continue;
    const x = m.x/zoom, y = m.y/zoom, w = measure(m.label!)+4, gap = Math.max(5, Math.min(m.radiusPx/zoom, 22)+3);
    for (const dy of [0,-10,10]) {
      const b = { x: x+gap+w < d.w ? x+gap : x-gap-w, y:y-4+dy, w, h:9 };
      if (!clear(b) || hidden(m,{x:b.x*zoom,y:b.y*zoom,w:w*zoom,h:b.h*zoom})) continue;
      put(b,m.label!,colour); break;
    }
  }
  for (const note of notes) {
    const b = { x:note.at.x/zoom, y:note.at.y/zoom-4, w:measure(note.text)+4, h:9 };
    if (!clear(b) || hidden(note.at) || hidden(note.at, { x:b.x*zoom, y:b.y*zoom, w:b.w*zoom, h:b.h*zoom })) continue;
    put(b,note.text,note.colour);
  }
}
