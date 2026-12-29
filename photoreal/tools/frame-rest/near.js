// Pages for an eye close to a galaxy: sideways moves at several distances, frames from pages and frames marched live, each against the settled still.
const P = d.pages, out = { view: args.view, rows: [] }, f = P.frame, tilt = (args.tilt ?? 35) * Math.PI / 180
let way = 'sideways'; const poseN = (D, n) => { const c = structuredClone(st.camera); Object.assign(c, { mode: 'fly', width: W, height: H, fovYDeg: args.fov ?? 40, nearClip: args.near ?? .3 * D, flyVel: [0, 0, 0], flyBankRad: 0 }); for (const k of ['focalLength_mm', 'sensorShortMm', 'orbitDistance', 'framingCrop']) delete c[k]
  const back = [Math.cos(tilt), 0, Math.sin(tilt)], right = [0, 1, 0], up = [-Math.sin(tilt), 0, Math.cos(tilt)]; c.flyQuat = cam.mat3ToQuat(Float64Array.from([...right, ...up, ...back]))
  const s = D * (args.speed ?? .003) * n, along = way === 'inwards' ? s : 0, side = way === 'inwards' ? 0 : s; c.flyPos = back.map((x, i) => x * (D + D * (args.speed ?? .003) * 60 * +(way === 'inwards') - along) + right[i] * side); return c } // both end at D or beside it
{ const c = poseN(6, 0), m = cam.cameraRotationMatrix(c), g = cam.cameraFrame(c); log('axes', [...m].map(x => +x.toFixed(3)), 'axial', g.axial, 'shift', g.shift) }
P.options.approach = .6
for (way of args.ways ?? ['sideways', 'inwards']) for (const D of args.at ?? [10, 4, 2.5, 2]) { const last = 60, row = { way, D }
  await settle(poseN(D, last)); await production(poseN(D, last), 16); await meter(poseN(D, last)); const truth = await still(poseN(D, last)); check(); await png(`near${args.tag ?? ''}-${way}-${D}-still`, truth)
  for (const live of [1, 0]) { if (live) P.frame = () => false; else delete P.frame; P.reset(); await settle(poseN(D, 0), true); const s0 = { ...P.stats }
    for (let i = 1; i <= last; i++) { d.lastMarch = live ? '' : d.lastMarch; frame(poseN(D, i)); if (i === last) ctx.drawImage(canvas, 0, 0); await idle() } check()
    const x = ctx.getImageData(0, 0, W, H).data, c = compare(truth, x), g = low(truth, x); row[live ? 'live' : 'pages'] = { p99: c.p99, over2: +(100 * c.over2).toFixed(2), bias: +c.bias.toFixed(3), 'patches over 1, %': g.over1, worst: g.worst.map(v => +v.toFixed(1)), at: g.where }
    { const y = new Uint8ClampedArray(x.length); for (let i = 0; i < x.length; i++) y[i] = i % 4 === 3 ? 255 : 128 + 30 * (x[i] - truth[i]); await png(`near${args.tag ?? ''}-${way}-${D}-${live ? 'live' : 'pages'}-x30`, y) }
    if (!live) row.stats = { pages: P.stats.pages - s0.pages, fills: P.stats.fills - s0.fills, whole: P.stats.whole - s0.whole, frames: P.stats.frames - s0.frames }
    await png(`near${args.tag ?? ''}-${way}-${D}-${live ? 'live' : 'pages'}`, x) }
  out.rows.push(row); log('near', row) }
return out
