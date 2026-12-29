// How many texels the shells' reader asks for: its shader counts them and writes the counts where its picture goes. Mean, p95 and most per
// half-resolution pixel, by store and by shell. args: view, opt, legs as film.js, at: frames counted.
{ const make = dev.createShaderModule.bind(dev), fns = ['sh_dust', 'sh_light', 'sh_depth', 'sh_texel']
  dev.createShaderModule = m => { let c = m.code; if (c.includes('fn sh_behind(')) {
    const put = (a, b) => { if (!c.includes(a)) throw Error('no such text: ' + a); c = c.replace(a, b) }
    fns.forEach((f, i) => { const h = c.match(new RegExp(`fn ${f}\\(j: u32,[^{]*\\{`))[0]; put(h, `${h} rd_kind[${i}] += 1.0; rd_shell[j & 7u] += 1.0;`) })
    put('fn sh_kv()', 'var<private> rd_kind: array<f32, 4>;\nvar<private> rd_shell: array<f32, 8>;\nvar<private> rd_group: f32;\nfn sh_kv()')
    put('textureStore(out_a, id.xy, a);', 'textureStore(out_a, id.xy, vec4f(rd_kind[0], rd_kind[1], rd_kind[2], rd_kind[3]));')
    put('textureStore(out_b, id.xy, b);', 'textureStore(out_b, id.xy, vec4f(rd_shell[0], rd_shell[1], rd_shell[2], rd_shell[3]));')
    put('textureStore(out_t, id.xy, seen);', `textureStore(out_t, id.xy, vec4f(rd_shell[4], rd_shell[5], rd_group, 0.0));`)
    const load = 'let w = textureLoad(t_tiles'; if (c.includes(load)) put(load, 'rd_group += 1.0; ' + load) }
    return make({ ...m, code: c }) } }
Object.assign(d.closure, args.opt ?? {}); d.pages?.destroy(); d.pages = null; d.wantPages = ''; await settle(A)
const poses = [], at = args.at ?? [30, 34, 47]; let s = 0, turn = 0
const turned = c => { const m = cam.cameraRotationMatrix(c), t = turn / cam.cameraFocalPx(c), C = Math.cos(t), S = Math.sin(t), R = new Float64Array(9); for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] } c.flyQuat = cam.mat3ToQuat(R); return c }
for (const [n, v, r = 0] of args.legs ?? [[48, 1]]) for (let i = 0; i < n; i++) { const c = poseAt('move', s); poses.push(turn ? turned(c) : c); s += v; turn += r }
await settle(poses[0]); await meter(poses[0]); holding(true); const pg = d.pages; pg.reset(); d.lastMarch = ''
const half = h => { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, f = h & 1023; return s * (e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24) }
async function plane(t, float) { const row = Math.ceil(t.width * (float ? 16 : 8) / 256) * 256, b = dev.createBuffer({ size: row * t.height, usage: 9 }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height, 1]); q.submit([e.finish()]); await b.mapAsync(1)
  const m = b.getMappedRange(), out = [0, 1, 2, 3].map(() => new Float32Array(t.width * t.height)); for (let y = 0; y < t.height; y++) { const r = float ? new Float32Array(m, y * row, 4 * t.width) : new Uint16Array(m, y * row, 4 * t.width); for (let x = 0; x < t.width; x++) for (let k = 0; k < 4; k++) out[k][y * t.width + x] = float ? r[4 * x + k] : half(r[4 * x + k]) } b.destroy(); return out }
const say = a => { const s = Float32Array.from(a).sort(); return [s.reduce((t, x) => t + x, 0) / s.length, s[Math.floor(.95 * s.length)], s.at(-1)].map(x => +x.toFixed(1)) }, rows = []
for (let i = 0; i < poses.length; i++) { o.opticalFrame = null; frame(poses[i]); await idle(); check(); if (!at.includes(i)) continue
  const [a, b, t] = [await plane(pg.shown[0]), await plane(pg.shown[1]), await plane(pg.shown[2], true)], all = a[0].map((x, k) => x + a[1][k] + a[2][k] + a[3][k] + t[2][k])
  const row = { i, first: pg.stats.first, all: say(all), dust: say(a[0]), light: say(a[1]), depth: say(a[2]), texel: say(a[3]), tiles: say(t[2]), shells: [...b, t[0], t[1]].map(say) }; rows.push(row); log(args.view, args.tag ?? '', 'reads', JSON.stringify(row)) }
return { view: args.view, rows }
