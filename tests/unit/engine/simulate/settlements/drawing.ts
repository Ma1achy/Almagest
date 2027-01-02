import type { TownPlan } from '../../../../../src/makers/built/settlements/town';
import type { LocalPoint2 } from '../../../../../src/makers/built/settlements/units';

export function drawing(town: TownPlan): string {
  const east: number[] = [], north: number[] = [];
  const line = (points: readonly LocalPoint2[]) => points.map(([x, y]) => {
    east.push(x);
    north.push(-y);
    return `${x},${-y}`;
  }).join(' ');
  const streets = town.streets.map(s => `<polyline fill="none" stroke="#343839" stroke-width="${s.widthM}" points="${line(s.points)}"/>`);
  const squares = town.squares.map(s => `<polygon fill="#ded7bd" points="${line(s.ring)}"/>`);
  const wall = town.wall && town.wall.intactAtQuery
    ? [`<polygon fill="none" stroke="#5d584f" stroke-width="4" points="${line(town.wall.ring)}"><title>town wall</title></polygon>`]
    : [];
  const plots = town.plots.flatMap(p => {
    const fill = p.use.startsWith('work-') ? '#ac4928' : p.use.startsWith('sacred') ? '#56595e' : '#737675';
    const extra = (p.building.secondaryFootprints ?? []).map(ring =>
      `<polygon fill="${fill}" points="${line(ring)}"><title>${p.use}</title></polygon>`);
    return [`<polygon fill="${fill}" points="${line(p.building.footprint)}"><title>${p.use}</title></polygon>`, ...extra];
  });
  const works = town.works.map(w => `<circle fill="#12627f" cx="${w.at[0]}" cy="${-w.at[1]}" r="5"><title>${w.kind}</title></circle>`);
  const margin = 20;
  const bounds = [Math.min(...east) - margin, Math.min(...north) - margin, Math.max(...east) - Math.min(...east) + 2 * margin,
    Math.max(...north) - Math.min(...north) + 2 * margin].join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds}" width="1200" height="1200">
<title>${town.address.replaceAll('>', '&gt;')} at ${town.queryMoment} ticks. East and north in metres.</title>
<rect x="${Math.min(...east) - margin}" y="${Math.min(...north) - margin}" width="100%" height="100%" fill="#faf8ee"/>
${[...wall, ...squares, ...streets, ...plots, ...works].join('\n')}
</svg>`;
}
