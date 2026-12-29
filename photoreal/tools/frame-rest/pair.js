// A settled still, and a frame after 40 in motion, for before and after sheets. Neither depends on how fast the machine is.
const pose0 = poseAt('move', 0), save = async (n, x) => { check(); await png(`${args.step}-${args.view}-${n}-${args.tag}`, x) }
await settle(pose0); await production(pose0, 16); await meter(pose0)
await save('still', await production(pose0, 16)); await settle(pose0, true)
for (let i = 1; i <= 40; i++) { frame(poseAt('move', i)); if (i === 40) ctx.drawImage(canvas, 0, 0); await idle() }
await save('moving', ctx.getImageData(0, 0, W, H).data); return { view: args.view }
