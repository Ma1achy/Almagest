import { elementMaps } from './element-maps';
import { byElementShare } from './element-order';
import type { FieldHost } from '../../../src/search/field/site';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FieldPage } from '../../../src/search/field/page';
import { fieldTable } from '../../../src/search/fields';

const escape = (x: unknown) => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const number = (x: string | number) => typeof x === 'number' ? Number(x.toPrecision(4)) : escape(x);
function colour(rgba: ArrayLike<number>, i = 0) {
  return 'rgb(' + [rgba[i], rgba[i + 1], rgba[i + 2]].join(',') + ')';
}
function map(page: FieldPage, edge: boolean) {
  const { values, positions, rgba, key, side } = page;
  if (!key.length) return '';
  if (values.length === 1) return '<span><i style="background:' + colour(rgba) + '"></i>' +
    number(page.labels[values[0]!] ?? values[0]!) + '</span>';
  const legend = key.map(k => '<span><i style="background:' + colour(k.rgba) + '"></i>' + number(k.value) + '</span>').join(' ');
  const w = 156, size = side ? w / side : 0;
  const coords = Array.from(values, (_, i) => [positions[3 * i]!, positions[3 * i + (edge ? 2 : 1)]!] as const);
  const span = Math.max(...coords.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
  const point = (x: number) => w / 2 + (span ? x * (w / 2 - 2) / span : 0);
  const line = page.geometry === 'line';
  const items = line ? '<polyline fill="none" stroke-width="2" stroke="' + colour(rgba) + '" points="' +
    coords.map(([x, y]) => point(x) + ',' + point(-y)).join(' ') + '"/>' : coords.map(([x, y], i) => {
    if (!rgba[4 * i + 3]) return '';
    const value = page.labels[values[i]!] ?? values[i]!;
    const title = '<title>' + escape((page.ids[i] ?? '') + ' ' + value + ' ' + page.unit) + '</title>';
    const paint = ' fill="' + colour(rgba, 4 * i) + '">' + title;
    if (!side) return '<circle cx="' + point(x) + '" cy="' + point(-y) + '" r="2"' + paint + '</circle>';
    return '<rect x="' + i % side * size + '" y="' + (side - 1 - Math.floor(i / side)) * size +
      '" width="' + size + '" height="' + size + '"' + paint + '</rect>';
  }).join('');
  const svg = '<svg width="' + w + '" height="' + w + '">' + items + '</svg>';
  return '<div>' + svg + '<div class="key">' + legend + '</div></div>';
}

export function writeFieldSheet(pages: Map<string, FieldPage[]>, host: FieldHost) {
  const face = pages.get('galaxy.ironOxygen')![0]!;
  const { maps, html: detail } = elementMaps(host, face);
  const data = byElementShare(fieldTable.map(row => {
    const [first, edge] = pages.get(row.id)!;
    const views = edge ? [first!, edge] : [first!];
    return { ...row, map: maps[row.id], answer: first!.pointer, keys: views.map(v => v.key) };
  }));
  const content = data.map(row => {
    const { id, state, scale, family, name, unit, range, colour, finest, cost, reads, source, answer } = row;
    const maps = pages.get(id)!.map((p, i) => map(p, !!i)).join('');
    const value = answer?.value;
    const limits = range === 'sample' ? 'sample range' : range ? range.join(' to ') : '';
    return '<tr id="' + id + '"><td>' + escape(scale) + '<br>' + family + '<td><b>' + escape(name) + '</b><br>' + id +
      '<td>' + state + '<br>' + escape(source) + '<td>' + (value == null ? '' : number(value) + ' ' + escape(unit)) +
      '<br>' + reads.map(k => '<a href="#' + k + '">' + k + '</a>').join(' ') +
      '<td>' + (finest ? escape(finest) + '<br>' + escape(cost) + '<br>' + colour + '<br>' + limits : '') +
      '<td><div class="maps">' + (maps || (state === 'not in yet' ? '' : 'No reading here')) + '</div></tr>';
  }).join('\n');
  const totals = ['used', 'unread', 'not in yet'].map(state => data.filter(r => r.state === state).length + ' ' + state);
  const html = `<!doctype html><meta charset="utf-8"><title>Fields · Seed 1</title>
<style>
section{max-width:1150px;margin:2em 0}.cut{display:flex;align-items:center;gap:16px}
section svg{background:#f5f7fa;shape-rendering:auto;max-width:100%;flex-shrink:0}
section th{position:static}section tr td:first-child{text-transform:capitalize}
body{font:14px system-ui;color:#182331;margin:20px}table{border-collapse:collapse;width:100%}
td,th{padding:10px;vertical-align:top;text-align:left;border-bottom:1px solid #ddd}th{position:sticky;top:0;background:white}
tr:target{background:#fff5ca}tr{scroll-margin-top:50px}.maps{display:flex;gap:12px}.key{width:160px;font:12px monospace}
i{display:inline-block;height:10px;width:10px;margin-right:3px}span{white-space:nowrap}svg{background:#eee;shape-rendering:crispEdges}
</style><h1>Fields · Seed 1</h1><p>${totals.join(' · ')}</p>
<p>Used and unread refer to the scene before these views. A blank value means the selected place has no reading.
Elements in each group run from largest to smallest at the selected point.
Disc maps show the face first, then the edge. One swatch means one value. Grey means no reading.</p>
<p>Hover over a sample for its value. Follow a cause to its row. <a href="fields.json">Full readings and addresses</a></p>
<section><h2>Iron over oxygen · galactic disc</h2>
<p>Mass ratio at tick zero. The centre is the galaxy centre. The map extends to ${number(face.positions[face.positions.length - 3]!)} kpc in each direction.</p>
${map(face, false)}</section>
${detail}
<p><label>Find a field <input type="search" id="find"></label></p>
<table><thead><tr><th>Scale and family<th>Field<th>State and maker<th>Value and causes<th>Detail, cost and colour<th>Samples</tr></thead>
<tbody>${content}</tbody></table>
<script>
const find = document.querySelector('#find')
function filter() {
  for (const row of document.querySelectorAll('tbody tr[id]')) row.hidden = !row.textContent.toLowerCase().includes(find.value.toLowerCase())
}
find.oninput = filter
document.addEventListener('click', e => {if (e.target.closest('a')) {find.value = ''; filter()}})
</script>`;
  mkdirSync('out', { recursive: true });
  writeFileSync('out/fields.html', html);
  writeFileSync('out/fields.json', JSON.stringify(data, null, 2));
  console.log(totals, 'with maps', data.filter(d => d.keys.some(k => k.length)).length);
}
