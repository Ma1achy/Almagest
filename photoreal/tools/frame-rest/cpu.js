// What the CPU does in a moving frame: Chrome's profile of 300 frames (cpu.py reads it), each frame waited for so nothing overlaps.
const pose = i => poseAt('move', i), rows = []
await settle(pose(0)); for (let i = 0; i < 20; i++) { frame(pose(i)); await idle() } check()
await window.ccProfile(1)
for (let i = 20; i < 320; i++) { const t = performance.now(), x = frame(pose(i)), c = performance.now(); await idle(); rows.push({ cpu: c - t, stages: x?.cpuStages, start: d.pages?.back?.done === 0 }) }
await window.ccProfile(0, args.view + '-' + args.tag); check()
return { view: args.view, rows }
