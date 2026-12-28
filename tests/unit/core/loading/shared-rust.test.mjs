import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { mathPlaces } from '../../../../tools/checks/architecture/math.mjs';

const sources = new Map(readdirSync('src', { recursive: true })
  .filter(path => path.endsWith('.rs') && !path.includes('/target/'))
  .map(path => [path, readFileSync('src/' + path, 'utf8')]));

function homes(pattern, files) {
  return [...files].filter(([, text]) => pattern.test(text)).map(([path]) => path);
}

function shared(name, pattern) {
  test(name + ' has one Rust implementation', () => {
    const paths = homes(pattern, sources);
    expect(paths, 'Use a Cargo path dependency on the shared ' + name).toHaveLength(1);
    const planted = new Map(sources).set('copy.rs', sources.get(paths[0]));
    expect(homes(pattern, planted)).toEqual([...paths, 'copy.rs']);
  });
}

shared('water optics', /fn\s+optics\s*\(&self,\s*star_kelvin/);
shared('foam pyramid', /fn\s+read\s*\(&self,\s*x: f32,\s*y: f32,\s*tx: f32\)/);
shared('wave spectrum', /fn\s+swell_b\s*\(/);
shared('wave bands', /fn\s+amplitudes\s*\(&mut self,\s*s: &Shape/);
shared('sea sky', /fn\s+dome4\s*\(/);
shared('air column', /struct\s+AirSpec\s*\{\s*pub radius:/);
shared('sea wind', /struct\s+Winds\s*\{\s*pub lv:/);
shared('rock contact', /struct\s+Bank\s*\{\s*g:\s*f32,\s*cell:/);
shared('glacial valley', /fn\s+talus\s*\(&self,\s*x: f32/);
shared('carbonate beds', /fn\s+carbonate\s*\(seed: u32/);
shared('ground grain', /fn\s+grain\s*\(p: V, big: f32/);
shared('climate noise', /fn\s+fbm\s*\(p: \[f64; 3\], long: f64/);
shared('spacecraft', /fn\s+craft\s*\(m: &mut Mesh, t: &T, r: f64/);
shared('spacecraft modules', /fn\s+module\s*\(m: &mut Mesh, t: &T, o: &Mod/);
shared('spacecraft attachments', /fn\s+wing\s*\(m: &mut Mesh, t: &T, area: f64/);
shared('material spectrum', /pub const KNOTS: \[f64; 8\]/);
shared('material surface', /fn\s+skin(<[^>]+>)?\s*\(mt: &Mat, band: &Band/);
shared('affine vectors', /fn\s+tdir\s*\(&self,\s*p: V\)/);
shared('value noise', /fn\s+h3\s*\(x: i32, y: i32, z: i32\)/);
shared('eight-way tree', /struct\s+Node\s*\{\s*lo:\s*\[\[f32;\s*8\];\s*3\][^}]+kid:/);
shared('scalar exponential', /fn\s+exp\s*\(x: f32\)[^{]*\{\s*let x = x.clamp\(-87/);
shared('deer plan', /fn\s+deer\(b: &Build\)/);
shared('animal gait', /fn\s+toe\(p: &Plan, i: usize\)/);
shared('animal coat', /fn\s+spot\(pl: &Plan, c: &Coat/);
shared('animal face', /fn\s+face\(pl: &Plan, q: V/);
shared('animal seed', /fn\s+four\(seed: f32, k: i32/);
shared('ellipsoid distance', /fn egg\(p: V,[^}]*let k = a.len\(\);/);
shared('flock', /fn new\(r: Rule, n: usize, mid: V/);
shared('tree sway', /fn sway_hz\(d: f64, h: f64/);
shared('wind response', /fn answer\(w: f64, f: f64, z: f64/);
shared('motion interpolation', /fn hermite\(a: V, va: V, b: V/);
shared('gait', /fn gait\(v: f64, h: f64, g: f64/);
shared('foot loading', /fn push\(s: f64, run: f64/);
shared('swimming stroke', /fn line\(x: f64, phase: f64, power: f64/);
shared('wing beat', /fn beat\(&self, a: Air\) -> f64/);
shared('leg timing', /fn sway\(f: &\[Sole\], k: &Gait/);
shared('walk pose', /fn walk\(&self, b: &Body, bn: &Bones/);
shared('route', /fn way\(&self, acts: Vec<Act>, x: f64/);
shared('body growth', /fn grow\(text: &str, find: &dyn Fn\(&str\) -> String, who: Who\)/);
shared('body net', /fn net<F: Fn\(V\) -> f32 \+ Sync>/);
shared('skin binding', /fn bind\(m: &Mesh, f: &Field, nb: usize/);
shared('body record', /fn fit\(lines: &\[Line\], who: &Who\)/);
shared('loft axis', /fn step_of\(s: &\[Sec\]/);
shared('antlers', /fn antler\(&self, b: &Body, rest: &\[Fr\]/);
shared('hooves', /fn hoof\(&self, b: &Body, rest: &\[Fr\]/);
shared('ear mesh', /fn ear\(&self, b: &Body, rest: &\[Fr\]/);
shared('horn mesh', /fn horn\(&self, b: &Body, rest: &\[Fr\]/);

test('Rust noise and transforms use the shared maths', () => {
  const files = new Map([...sources].map(([path, text]) => ['src/' + path, text]));
  expect(mathPlaces(files)).toEqual([]);
  const kit = 'src/core/random/lattice.rs';
  files.set(kit, 'let h = x.wrapping_mul(0x8da6b343) ^ y.wrapping_mul(0xd8163841);');
  expect(mathPlaces(files)).toMatchObject([{ file: kit, what: 'Use src/core/random/lattice.twin.rs' }]);
});
