// Whether the app draws from the shells by itself, no option set: frames of a flight drawn from them, of those flown. args: view, speed.
holding(true); const was = d.pages && { ...d.pages.stats }; for (let i = 0; i < 24; i++) { o.opticalFrame = null; frame(poseAt('move', i * (args.speed ?? 1))); await idle(); check() }
const now = d.pages?.stats; log(args.view, 'query', location.search || 'none', 'shells', d.pages?.shells?.length ?? 0, 'frames from them', now ? now.frames - was.frames : 0, 'of 24, whole', now ? now.whole - was.whole : '-', 'MB', (d.closureStats?.bytes ?? 0) / 1e6)
return { on: !!d.pages }
