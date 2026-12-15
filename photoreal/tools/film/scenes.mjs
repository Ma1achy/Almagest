// Night (and backlit daylight) source scenes for the halation bench.
// Every surface is (luminance in cd/m², emission or illuminant spectrum).
// Spectra are energy per nm on a 1 nm grid, 360-900 nm, built from:
//   * atomic lines: NIST Atomic Spectra Database (Na I, Hg I, Ne I strong
//     lines; relative intensities are lamp-typical, NIST's are only a guide)
//   * high-pressure sodium: self-reversed D line (dip at 589 nm, wings at
//     ~569 and ~600-615 nm) as in CIE 15:2018 HP1 and lamp catalogues
//   * phosphor LEDs: InGaN pump (450 nm, 20 nm FWHM) + YAG/nitride phosphor
//     band whose centre and share set the CCT (3000/4000/5000 K)
//   * signal LEDs: AlInGaP 625 nm (red), 590 nm (amber), InGaN 505 nm (green)
//   * triphosphor fluorescent: Hg lines + Eu 611, Tb 544/488, BAM 450
//   * Planck for tungsten, halogen and (reddened) sunlight for the moon.
// Luminances are typical values: HPS/LED luminaire 5e4, LPS 7.5e4, red
// neon 1e3, low beam below cut-off 2e6 (UN R112), brake 1.5e4 and tail
// 1.5e3 (ECE R7), signal 8e3 (EN 12368), lit window 30, full moon 2.5e3 cd/m².
export const nm = Array.from({length: 541}, (_, i) => 360+i);
const gauss = (c, fw) => nm.map(l => Math.exp(-4*Math.LN2*((l-c)/fw)**2));
const line = (c) => nm.map(l => Math.max(0, 1-Math.abs(l-c)));   // energy-conserving 1 nm bin split
const mix = (...terms) => nm.map((_, i) => terms.reduce((s, [w, v]) => s+w*v[i], 0));
export const planck = K => nm.map(l => 1e15/(l**5*Math.expm1(14387769/(K*l))));
const led = (centre, width, pump) => mix([pump, gauss(450, 20)], [1, gauss(centre, width)]);
const ne = [[585.2, 2], [588.2, .5], [594.5, .5], [597.6, .5], [603.0, 1], [607.4, 1], [609.6, 1], [614.3, 1], [616.4, .5],
  [621.7, .5], [626.6, 1], [630.5, .1], [633.4, 1], [638.3, 1], [640.2, 2], [650.7, 1.5], [653.3, .1], [659.9, 1],
  [667.8, .5], [671.7, .7], [692.9, 1], [703.2, .85]];
const hg = [[404.7, .35], [435.8, 1], [546.1, 1.2], [577.0, .25], [579.1, .3]];
const lines = (list) => mix(...list.map(([c, w]) => [w, line(c)]));
const hpsDip = nm.map(l => 1-.9*Math.exp(-(((l-589)/3.5)**2)));

export const spectra = {
  tungsten: planck(2700),
  halogen: planck(3200),
  sodium_lps: mix([1, line(589.0)], [.5, line(589.6)], [.012, line(568.8)], [.004, line(498.3)], [.006, line(616.1)], [.05, line(819.5)]),
  sodium_hps: mix([.55, gauss(569, 14)], [1, gauss(598, 22)], [.45, gauss(616, 14)], [.12, gauss(640, 30)],
    [.06, line(498.3)], [.05, line(466.5)], [.04, line(435.8)], [.3, gauss(819, 6)]).map((v, i) => v*hpsDip[i]),
  led_3000: led(600, 125, .16), led_4000: led(580, 120, .3), led_5000: led(565, 115, .45),
  mercury: mix([1, lines(hg)], [.08, gauss(620, 40)]),
  metal_halide: mix([.6, planck(4200)], [.25, lines(hg)], [.15, line(589.3)], [.08, line(535.0)], [.06, line(671)]),
  fluorescent: mix([.45, gauss(450, 50)], [.15, gauss(488, 6)], [1, gauss(544, 5)], [1.15, gauss(611, 4)],
    [.2, gauss(587, 6)], [.15, gauss(631, 5)], [.6, lines(hg)]),
  neon_red: lines(ne),
  neon_blue: mix([1, lines(hg)], [1.2, gauss(452, 45)]),
  neon_pink: mix([1, lines(ne)], [.8, gauss(452, 45)], [.3, lines(hg)]),
  led_red: gauss(625, 18), led_tail: gauss(632, 18), led_amber: gauss(590, 14), led_green: gauss(505, 30),
  tail_filament: planck(2800).map((v, i) => v/(1+Math.exp((600-nm[i])/5))),
  moon: planck(5772).map((v, i) => v*(.45+.55*(nm[i]-360)/540)),
  daylight: planck(5500),
  sky: planck(5500).map((v, i) => v*(550/nm[i])**4),
  sky_night: planck(4000).map((v, i) => v*(550/nm[i])**2),
};

// CIE 1931 y-bar (Wyman, Sloan & Shirley 2013 analytic fit).
const piece = (x, m, a, b) => Math.exp(-.5*((x-m)/(x < m ? a : b))**2);
export const vbar = nm.map(l => .821*piece(l, 568.8, 46.9, 40.5)+.286*piece(l, 530.9, 16.3, 31.1));
// Scale to luminance 1 (arbitrary photometric unit).
const normalise = () => { for (const [k, s] of Object.entries(spectra)) {
  const Y = s.reduce((a, v, i) => a+v*vbar[i], 0);
  spectra[k] = s.map(v => v/Y);
} };
normalise();
// Measured spectra (bench --spd): {name: values on nm}, NaN outside the
// measured range is treated as zero. Replaces the parametric spectrum.
export function useMeasured(table) {
  for (const [k, v] of Object.entries(table)) spectra[k] = v.map(x => Number.isFinite(x) ? Math.max(0, x) : 0);
  normalise();
}

// Shapes in film µm about the tile centre. Coverage by 4x4 supersampling.
const inEllipse = (x, y, [cx, cy, rx, ry]) => ((x-cx)/rx)**2+((y-cy)/ry)**2 <= 1;
const inRect = (x, y, [x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const inSeg = (x, y, [ax, ay, bx, by, hw]) => {
  const dx = bx-ax, dy = by-ay, t = Math.max(0, Math.min(1, ((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(x-ax-t*dx, y-ay-t*dy) <= hw;
};
const test = {ellipse: inEllipse, rect: inRect, seg: inSeg};

// A scene: background spectrum/luminance (with vertical gradient) and an
// ordered list of opaque items. `s` scales object size (distance), `L` the
// source luminance (cd/m²).
const lamp = (spd, L) => ({spd, L});
// Effective radiance offsets for the 800T bench only. Match the area of
// the central clipped component (any channel >= 245) to the median scan
// diameter, refining the -6..+6 EV sweep in 0.1 stop steps. These include
// unknown camera exposure. Keep the physical lamp library unchanged.
// Scale 1: green 342 µm, red 182, HPS 249, tungsten 199, pink neon 223.
// Scale .5: fluorescent 246, white points 132, tail 211. Window .25: 142.
// The fixed lunar disc cannot match the lone 135 µm crop by radiance.
const sourceStops800T = {
  traffic_green: 1.1, traffic_red: -3, sodium_hps: -3.5, bulb_tungsten: .1,
  fluorescent: -2.7, led_street_cool: -4.6, led_street_warm: -4.4,
  neon_other: 2.2, window_warm: .7, tail_light: -.4,
};

export function scenes(s = 1, stock, ev = 0) {
  const pole = (x, top) => ({shape: 'rect', p: [x-20*s, top, x+20*s, 1e9], spd: 'sodium_hps', L: .4});
  const streetLamp = (spd, L, rx, ry, name) => ({name, type: name, bg: {spd: 'sky_night', L: .05, ground: {spd: spd, L: 1.5}},
    items: [pole(-700*s, -60*s), {shape: 'rect', p: [-700*s, -110*s, 0, -60*s], spd: spd, L: .4},
      {shape: 'ellipse', p: [0, -40*s, rx*1.3*s, ry*1.6*s], spd: spd, L: .6},
      {shape: 'ellipse', p: [0, 0, rx*s, ry*s], ...lamp(spd, L)}]});
  const signal = (spd, L, name) => ({name, type: name, bg: {spd: 'sky_night', L: .05, ground: {spd: 'sodium_hps', L: 1.5}},
    items: [{shape: 'rect', p: [-30*s, 260*s, 30*s, 1e9], spd: 'sodium_hps', L: .4},
      {shape: 'rect', p: [-110*s, -110*s, 110*s, 660*s], spd: 'sodium_hps', L: .15},
      {shape: 'ellipse', p: [0, 0, 80*s, 80*s], ...lamp(spd, L)},
      {shape: 'ellipse', p: [0, 260*s, 80*s, 80*s], spd: spd, L: L*.002},
      {shape: 'ellipse', p: [0, 520*s, 80*s, 80*s], spd: spd, L: L*.002}]});
  const letters = (spd, L, name) => {
    // Script-like neon: strokes 2 tube diameters apart, 8 mm glass tubes.
    const hw = 16*s, segs = [[-600, -200, -600, 200], [-600, -200, -350, 0], [-350, 0, -600, 200], [-200, 200, -200, -200],
      [-200, -200, 50, 200], [50, 200, 50, -200], [250, -200, 250, 200], [250, -200, 450, -200], [250, 0, 400, 0], [250, 200, 450, 200]];
    return {name, type: name, bg: {spd: 'tungsten', L: .6, ground: {spd: 'tungsten', L: 1}},
      items: [{shape: 'rect', p: [-800*s, -400*s, 650*s, 400*s], spd: spd, L: L*6e-4},
        ...segs.map(([a, b, c, d]) => ({shape: 'seg', p: [a*s, b*s, c*s, d*s, hw], ...lamp(spd, L)}))]};
  };
  const car = (spd, L, rgb, name, rear) => ({name, type: name, bg: {spd: 'sky_night', L: .05, ground: {spd: 'sodium_hps', L: 1.5}},
    items: [{shape: 'rect', p: [-900*s, -250*s, 900*s, 350*s], spd: 'sodium_hps', L: 1.2},
      {shape: 'rect', p: [-700*s, -550*s, 700*s, -250*s], spd: 'sodium_hps', L: .5},
      ...[-1, 1].flatMap(side => rear
        ? [{shape: 'rect', p: [side*620*s-120*s, -150*s, side*620*s+120*s, 10*s], ...lamp(spd, L)}]
        : [{shape: 'ellipse', p: [side*600*s, 0, 130*s, 90*s], spd: spd, L: L*.01},
          {shape: 'ellipse', p: [side*600*s, 0, 40*s, 40*s], ...lamp(spd, L)}])]});
  const window_ = (spd, L, name) => ({name, type: name, bg: {spd: 'sky_night', L: .05, ground: {spd: 'tungsten', L: .8}},
    items: [{shape: 'rect', p: [-1e9, -1e9, 1e9, 1e9], spd: 'tungsten', L: .8},
      {shape: 'rect', p: [-300*s, -450*s, 300*s, 450*s], ...lamp(spd, L)},
      {shape: 'rect', p: [-12*s, -450*s, 12*s, 450*s], spd: 'tungsten', L: .8},
      {shape: 'rect', p: [-300*s, -10*s, 300*s, 10*s], spd: 'tungsten', L: .3}]});
  const night = [
    streetLamp('sodium_hps', 5e4, 160, 60, 'sodium_hps'),
    streetLamp('sodium_lps', 7.5e4, 220, 50, 'sodium_lps'),
    streetLamp('led_3000', 5e4, 170, 45, 'led_street_warm'),
    streetLamp('led_4000', 5e4, 170, 45, 'led_street_cool'),
    streetLamp('mercury', 1.5e5, 150, 110, 'mercury_mh'),
    streetLamp('metal_halide', 1e6, 120, 80, 'metal_halide'),
    {...streetLamp('fluorescent', 1.2e4, 600, 40, 'fluorescent')},
    letters('neon_red', 1e3, 'neon_red'),
    {name: 'neon_other', type: 'neon_other', bg: {spd: 'tungsten', L: .3}, items: [{shape: 'ellipse', p: [0, 0, 40*s, 40*s], spd: 'neon_pink', L: 1e4}]},
    letters('neon_blue', 1e3, 'neon_blue'),
    car('halogen', 2e6, null, 'headlight'),
    car('led_5000', 2e6, null, 'headlight_led'),
    car('led_tail', 1.5e4, null, 'tail_light', true),
    car('tail_filament', 1.5e3, null, 'tail_light_filament', true),
    signal('led_red', 8e3, 'traffic_red'),
    signal('led_amber', 8e3, 'traffic_amber'),
    signal('led_green', 8e3, 'traffic_green'),
    window_('tungsten', 30, 'window_warm'),
    window_('led_4000', 30, 'window_cool'),
    {name: 'moon', type: 'moon', bg: {spd: 'sky_night', L: .08}, items: [{shape: 'ellipse', p: [0, 0, 218, 218], spd: 'moon', L: 2.5e3}]},
    {name: 'bulb_tungsten', type: 'bulb_tungsten', bg: {spd: 'tungsten', L: .5},
      items: [{shape: 'seg', p: [-1e9, -300*s, 1e9, -300*s, 6*s], spd: 'tungsten', L: .1},
        {shape: 'ellipse', p: [0, 0, 45*s, 60*s], spd: 'tungsten', L: 3e4}]},
  ];
  // Vary only emitting surfaces. The background and unlit signals
  // must not brighten with the source or they clip into the same disc.
  for (const scene of night) {
    const offset = stock === 'cinestill' ? sourceStops800T[scene.name] ?? 0 : 0;
    const peak = Math.max(...scene.items.map(item => item.L));
    for (const item of scene.items) if (item.L === peak) item.L *= 2**(ev+offset);
    scene.sourceEV = ev+offset;
  }
  return night;
}

// Daylight: sky behind dark branches and leaves, and a specular sun glint.
export function dayScenes(s = 1) {
  const branches = [[-2000, 900, 2000, -300, 40], [-400, 2000, 300, -2000, 30], [0, 0, 1500, 1200, 18], [-900, -800, 200, 300, 14]];
  const leaves = Array.from({length: 40}, (_, i) => [((i*977)%3000-1500)*s, ((i*613)%2400-1200)*s, (60+(i*37)%90)*s, (30+(i*53)%60)*s]);
  return [
    {name: 'sky_edge', type: 'sky_edge', day: true, bg: {spd: 'sky', L: 2e4},
      // Tree mass (lower half, ragged crown) against the sky, with branches.
      items: [{shape: 'rect', p: [-1e9, 300, 1e9, 1e9], spd: 'daylight', L: 150},
        ...Array.from({length: 12}, (_, i) => ({shape: 'ellipse', p: [-3600+i*650, 300, 420, 260+(i*137)%200], spd: 'daylight', L: 150})),
        ...branches.map(([a, b, c, d, w]) => ({shape: 'seg', p: [a*s, b*s, c*s, d*s, w*s], spd: 'daylight', L: 150})),
        ...leaves.map(p => ({shape: 'ellipse', p, spd: 'daylight', L: 300}))]},
    {name: 'sun', type: 'sun', day: true, bg: {spd: 'daylight', L: 300},
      items: [{shape: 'ellipse', p: [0, 0, 60*s, 60*s], spd: 'daylight', L: 5e6}]},
  ];
}

// Paint a scene into layer exposures. integrate(spd) -> [r,g,b] layer
// exposure per unit luminance; k converts cd/m² to scene units.
export function paint(scene, W, H, pitch, integrate, k) {
  const cache = {};
  const unit = (spd) => cache[spd] ??= integrate(spectra[spd]);
  const out = new Float32Array(W*H*4);
  const sub = 4;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const acc = [0, 0, 0];
    for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
      const x = (px+(i+.5)/sub-W/2)*pitch, y = (py+(j+.5)/sub-H/2)*pitch;
      let spd = scene.bg.spd, L = scene.bg.L*(1+y/(H*pitch));
      if (scene.bg.ground && y > 700) { spd = scene.bg.ground.spd; L = scene.bg.ground.L; }
      for (const it of scene.items) if (test[it.shape](x, y, it.p)) { spd = it.spd; L = it.L; }
      const u = unit(spd);
      for (let c = 0; c < 3; c++) acc[c] += L*u[c];
    }
    for (let c = 0; c < 3; c++) out[4*(py*W+px)+c] = k*acc[c]/(sub*sub);
  }
  return out;
}
