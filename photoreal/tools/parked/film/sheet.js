// The app's own settled frame of a view, and the light it was made from (i, r, g), of the same moment. args: view.
await settle(A); await production(A, 16); await meter(A); const x = await grab(A), name = `app-${args.view}-${size}`
await png(name, x)
const e = await v.renderSceneLinearB64({ stage: 'scene', bandIds: ['sdss.i', 'sdss.r', 'sdss.g'] }); check()
await window.ccSave(name + '.f32', e.b64); log(name, e.shape, paced?.stats); return { shape: e.shape, view: args.view, exposure: v.getState().lastTelemetry?.exposure ?? null }
