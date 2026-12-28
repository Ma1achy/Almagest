import { elements, totalMass, type Element, type Inventory } from '../../../src/universe/elements';
import { layers } from '../../../src/universe/systems/air/layers';
import { AU } from '../../../src/universe/systems/record';
import { discAt } from '../../../src/universe/systems/orbits/birth-disc';
import { condensates, freezeK } from '../../../src/universe/systems/orbits/condensation';
import { lineKey } from '../../../src/universe/systems/discs/fronts';
import type { FieldHost } from '../../../src/search/field/site';
import type { FieldPage } from '../../../src/search/field/page';

const n = (x: number) => Number(x.toPrecision(3));
const paint = (e: Element) => 'hsl(' + elements.indexOf(e) * 137.508 % 360 + ',55%,43%)';
const rect = (x: number, y: number, width: number, height: number, fill: string, tip: string) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"><title>${tip}</title></rect>`;
const label = (x: number, y: number, text: string) => `<text x="${x}" y="${y}" text-anchor="middle">${text}</text>`;

function shares(part: Inventory) {
  const total = totalMass(part);
  return elements.filter(e => part[e] > 0).sort((a, b) => part[b] - part[a]).map(e =>
    '<span><i style="background:' + paint(e) + '"></i>' + e + ' ' + n(100 * part[e] / total) + '%</span>').join(' ');
}

function cut(inside: Record<string, Inventory>) {
  let rings = '', table = '';
  for (const [i, layer] of layers.entries()) {
    const part = inside[layer]!, total = totalMass(part);
    if (!total) continue;
    const radius = 14 + i * 27, circumference = 2 * Math.PI * radius;
    let at = 0;
    const parts = elements.filter(e => part[e] > 0).sort((a, b) => part[b] - part[a]);
    for (const e of parts) {
      const length = circumference * part[e] / total;
      rings += `<circle cx="144" cy="144" r="${radius}" stroke="${paint(e)}" stroke-width="25" fill="none"
       stroke-dasharray="${length} ${circumference}" stroke-dashoffset="${-at}">
       <title>${layer} · ${e} · ${n(100 * part[e] / total)}% of layer</title></circle>`;
      at += length;
    }
    table += '<tr><td>' + layer + '<td>' + n(100 * total) + '%<td>' + shares(part);
  }
  return `<div class="cut"><svg viewBox="0 0 288 288" width="288" height="288">${rings}</svg>
    <table><thead><tr><th>Layer<th>Of planet<th>Of layer</tr></thead><tbody>${table}</tbody></table></div>`;
}

export function elementMaps(host: FieldHost, face: FieldPage) {
  const system = host.system()!, body = host.body()!, id = host.orbitHost()!, disc = system.discs![id]!;
  const planets = system.bodies.filter(b => b.kind === 'planet' && b.about === id && b.mix)
    .map(b => ({ id: b.id, formedAu: b.mix!.formedAu, orbitAu: b.orbit!.a / AU }));
  const names = { rock: 'rock', sulphide: 'FeS', soot: 'soot', water: 'water', ammonia: 'NH₃',
    co2: 'CO₂', methane: 'CH₄', co: 'CO', nitrogen: 'N₂' };
  const fronts = Object.fromEntries(condensates.map(key => [names[key], disc[lineKey(key)]]));
  const lo = Math.log(disc.rockLineAu / 2), hi = Math.log(Math.max(...planets.map(p => p.formedAu), disc.coLineAu) * 2);
  const pos = (au: number) => 50 + 720 * (Math.log(au) - lo) / (hi - lo);
  const rings = Array.from({ length: 180 }, (_, i) => {
    const radiusAu = Math.exp(lo + (i + .5) * (hi - lo) / 180);
    const ring = discAt(disc, radiusAu);
    return { radiusAu, ...ring };
  });
  const solid = rings.map(r => totalMass(r.solid)), peak = Math.max(...solid);
  let profile = rings.map((r, i) => {
    const height = 55 * solid[i]! / peak;
    return rect(50 + i * 4, 99 - height, 4, height, '#086858',
      n(r.radiusAu) + ' AU · ' + n(r.temperatureK) + ' K · ' + n(100 * solid[i]!) + '% solid');
  }).join('');
  const legend = condensates.map((key, i) => {
    const au = disc[lineKey(key)], name = names[key] + ' · ' + n(au) + ' AU · ' + freezeK[key] + ' K';
    profile += label(pos(au), 21, String(i + 1)) + rect(pos(au), 30, 1, 72, '#152d4d', name);
    return '<span><a href="#system.' + key + 'Line">' + (i + 1) + ' ' + name + '</a></span>';
  }).join(' &nbsp; ');
  profile += planets.map((p, i) => {
    const x = pos(p.formedAu), y = 122 + i * 22;
    return `<path d="M${x} 99V${y}" stroke="#9eacc1" stroke-dasharray="2 3"/>
      <circle cx="${x}" cy="${y}" r="5" fill="#b14d2c"><title>Orbit now · ${n(p.orbitAu)} AU</title></circle>`
      + label(x, y + 16, p.id + ' · ' + n(p.formedAu));
  }).join('');
  const discMap = { host: id, frontsAu: fronts, planets, rings };
  const inside = body.mix!.layers;
  const ratio = { side: face.side, positionsKpc: [...face.positions], massRatio: [...face.values] };
  const maps: Record<string, unknown> = { 'galaxy.ironOxygen': ratio, 'system.discHeat': discMap, 'planet.core': inside };
  const html = `<section><h2>Where the planets formed · ${id}</h2>
    <p>Distance in AU on a log scale. Green shows the solid mass share, up to ${n(100 * peak)}%. Hover over a planet for its orbit today.</p>
    <svg viewBox="0 0 820 ${136 + 22 * planets.length}" width="820">${profile}</svg>
    <p>${legend}</p>
    <h2>Inside ${body.id} · mass by element</h2>
    <p><b>Whole planet</b> · ${shares(body.mix!.elements)}</p>
    <p>Read from the core out. Each ring has the same width so thin layers stay visible. Arc length gives the share within a layer.</p>
    ${cut(inside)}</section>`;
  return { maps, html, ratio, discMap, inside };
}
