import { sharedForm, type Stem } from '../../places/place';
import { TREES } from '../../trees/all';
import { canopy, closure } from '../causes/cause';
import { causeFor, companyOf, type Ground, type Step } from '../grown';

interface Company {
  crowd: number;
  trees: { S: Stem['S']; age: number; perHa: number }[];
  perHa: number;
}
const companies = new WeakMap<ReturnType<typeof companyOf>, Company>();

export function canopyOf(step: Step, ground: Ground): Company {
  const recipe = companyOf(step, ground.of.home), had = companies.get(recipe);
  if (had) return had;
  const cause = causeFor(step), weight = recipe.kinds.reduce((a, k) => a + k.share, 0);
  const trees = recipe.kinds.map(k => {
    const S = TREES[k.name]!, grown = canopy(cause, S);
    return { S, age: grown.size, perHa: grown.n * k.share / weight };
  });
  const company = { trees, crowd: closure(cause), perHa: trees.reduce((a, t) => a + t.perHa, 0) };
  companies.set(recipe, company);
  return company;
}

export function* crowns(ground: Ground, box: readonly [number, number, number, number], squareM: number, chance: (n: number, question: number) => number) {
  const { of, face } = ground, [x0, y0, x1, y1] = box;
  const nx = Math.ceil((x1 - x0) / squareM), ny = Math.ceil((y1 - y0) / squareM);
  const dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i, x = x0 + (i + chance(n, 1)) * dx, y = y0 + (j + chance(n, 2)) * dy;
    const h = of.causes.at(face, x, y);
    if (h.bank < 0) continue;
    const open = of.open(h) * (1 - of.claimed(face, x, y, h));
    if (!open) continue;
    let draw = chance(n, 3);
    const part = of.steps(face, x, y, h).find(s => (draw -= s.share) < 0);
    if (!part) continue;
    const company = canopyOf(part.step, ground);
    // source: canopy() counts trunks per hectare, one representative per square at the gathered level.
    const count = company.perHa * dx * dy * of.causes.crowds(face, x, y) * open / 1e4;
    if (chance(n, 0) >= count) continue;
    let pick = chance(n, 4) * company.perHa;
    const tree = company.trees.find(t => (pick -= t.perHa) < 0)!;
    const id = Math.floor(chance(n, 5) * 0x100000000);
    const form = sharedForm({ ...tree, id, crowd: company.crowd, bush: false, T: h.T, wet: h.wet }, 1, {});
    const heightM = ground.base(x, y);
    if (heightM < 0 || ground.deep(x, y) > 0) continue;
    yield { x, y, heightM, species: tree.S.name, form, count: Math.max(1, count), turn: chance(n, 6) * 2 * Math.PI, own: (id >>> 7 & 255) / 255 };
  }
}
