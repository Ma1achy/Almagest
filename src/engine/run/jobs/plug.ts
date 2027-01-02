import type { ToolPlug as Plug } from '../../../session/plug/cards';
import type { Waiting } from '../../../session/inquiry/aside';

export default {
  id: 'work-queue', name: 'Work queue', ticket: '281',
  async doctor() {
    const { checkPlantedPops } = await import('../../../session/web/ways');
    const { existingWork } = await import('./index');
    const planted = checkPlantedPops();
    if (!planted.passed) {
      const missed = planted.checks.filter(c => !c.caught).map(c => c.name).join(', ');
      return { of: 'unseen making', state: 'fails', says: `Pop detector missed planted faults: ${missed}`, next: 'pops planted' };
    }
    const latePxS = existingWork()?.status().ahead.latePxS ?? 0;
    return latePxS > 5
      ? { of: 'unseen making', state: 'late', says: `Planted pop checks pass; ${latePxS.toFixed(1)} px-s late on this visit.`, next: 'ahead' }
      : { of: 'unseen making', state: 'healthy', says: `Planted pop checks pass; ${latePxS.toFixed(1)} px-s late.` };
  },
  world: { under: ['ground', 'galaxies'], open: () => import('../../../session/worlds/readiness').then(m => m.readyWorld()) },
  views: [{
    id: 'ready', label: 'Ready, coarse, missing', sentence: 'Mark each ground page and open galaxy by what of it is made.',
    scale: ['Green, made', 'Amber, a coarser level stands', 'Red, nothing made yet'], flat: true,
  }],
  verbs: [
    {
      name: 'ahead', example: 'ahead', words: '',
      help: 'Read by maker what was made, kept from another visit, used again and made in vain, with ms, bytes by level and lateness in pixel-seconds, and how much of the picture is ready, coarse or missing.',
      answer: async ask => {
        const { liveIn, inquired } = await import('../../../session/agent-tools/answer');
        const live = liveIn(ask);
        if (!live.ok) return live;
        const result = await inquired<Waiting>(live.value, { of: 'late' });
        if (!result.ok) return result;
        const ahead = result.value?.queue?.ahead;
        const { standing } = result.value ?? {};
        return ahead ? { ok: true, value: { ...ahead, landings: result.value?.landings, grounds: result.value?.grounds, ...standing && { standing } } }
          : { ok: false, error: { kind: 'part-not-in-yet', what: 'work queue for this picture' } };
      },
    },
    {
      name: 'arrival', example: 'arrival start', words: '[start|stands]', inputs: 'action?', actions: { start: [0, 0], stands: [0, 0] },
      help: 'Read when each kind of piece was first asked, begun, done and drawn since the last start, with counts, worker ms, ms waited, ms whose piece was never drawn, and in `again` what was made more than once with the ms thrown away. Use stands to read only what stands in the picture, which costs the picture little. Use start, then go PLACE --arrive, then arrival. Pieces of ground and of things say when they are drawn, others leave seen at 0.',
      answer: async ask => {
        const { liveIn, inquired } = await import('../../../session/agent-tools/answer');
        const live = liveIn(ask);
        if (!live.ok) return live;
        const brief = ask.args[0] === 'stands', result = await inquired<Waiting>(live.value, { of: 'late', ...brief && { brief }, ...ask.args[0] === 'start' && { restart: true } });
        if (!result.ok || brief) return result;
        const { arrival, standing, grounds, late, longPieces, waits = [], marks = {}, startedMs = performance.timeOrigin } = result.value ?? {}, [{ existingWork }, { tellWaits, watchWaits }, { madeAgain }, { workerFaults }] = await Promise.all([import('./index'), import('../../../core/tape/waits'), import('../../../core/tape/dear'), import('../../../core/workers/spawn')]);
        const { timedOn } = await import('../../../core/runtime/build');
        const own = existingWork(), dear = [...arrival?.dear ?? [], ...(own?.arrival().dear ?? []).map(work => ({ ...work, by: 'page, ' + work.by }))];
        if (ask.args[0] === 'start') { own?.restartTimeline(); watchWaits(); }
        return arrival ? { ok: true, value: { page: timedOn(), workerMarks: Object.fromEntries(Object.entries(marks).map(([what, ms]) => [what, Math.round(ms + startedMs - performance.timeOrigin)])), ...arrival, dear, again: madeAgain(dear), waits: [...tellWaits().map(wait => ({ ...wait, by: 'page' })), ...waits.map(wait => ({ ...wait, by: 'frame' }))], standing, grounds, late, longPieces, told: [...workerFaults], units: { sinceMs: 'ms', workMs: 'ms', waitedMs: 'ms' } } }
          : { ok: false, error: { kind: 'part-not-in-yet', what: 'work queue for this picture' } };
      },
    },
    {
      name: 'timeline', example: 'timeline start', words: '[start]', inputs: 'action?', actions: { start: [0, 0] },
      help: 'What arrived when, by kind, as a table and as bars: dots while it waited, lines while it was made. Who waited beside whose work, and the longest chain of pieces to the last one. Use timeline start, then go PLACE --arrive, then timeline.',
      answer: async ask => (await import('../../../session/inquiry/survey/timeline')).timelineAsked(ask),
    },
    {
      name: 'stalls', example: 'stalls start', words: '[start]', inputs: 'action?', actions: { start: [0, 0] },
      help: 'What held a thread: one line for each piece of work over 50 ms on the page and on the frame worker, with when it began and its longest parts, the sums of all kinds of work on both, and each program of the chip that took over 50 ms, with when it was asked for, begun and ready. Use stalls start or timeline start, then go PLACE --arrive, then stalls.',
      answer: async ask => (await import('../../../session/inquiry/survey/stalls')).stallsAsked(ask),
    },
    {
      name: 'pops', calculates: true, liveActions: ['landing'], words: '[way|all|planted|fields|visits|landing]', inputs: 'action?',
      actions: {
        all: [0, 0],
        web: [0, 0],
        'into-galaxy': [0, 0],
        'to-star': [0, 0],
        'orbit-to-ground': [0, 0],
        turn: [0, 0],
        planted: [0, 0],
        fields: [0, 0],
        visits: [0, 0],
        landing: [0, 0],
      },
      example: 'pops planted',
      help: 'Use landing to count ground shifts over one pixel on the live visit. Measure pops, mark travel in pixels, lateness in ms and still-eye drift across standard flight ways, check planted pops, list measured field level strategies, or fly from the web to the ground cold, warm and after a reload.',
      answer: async ask => (await import('../../../session/web/unseen-verb')).popsVerb(ask),
    },
  ],
} satisfies Plug;
