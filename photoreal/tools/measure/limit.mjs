/** Longest time a stage may keep the graphics chip's browser open, minutes. The guard ends a single piece of work; this ends the whole. */
export const STAGE_MINUTES = { quarter: 5, half: 5, full: 5, 'first-ten': 5, run: 10 };
/** `asked` can only shorten it. */
export const minutesFor = (stage, asked = Infinity) => Math.min(STAGE_MINUTES[stage], asked > 0 ? asked : Infinity);
/**
 * Ends the process when the time is over, whatever it waits for. `close` gets `graceMs` to shut the browser; the exit that follows kills
 * it in any case (Playwright does so as the process ends). Gives back what calls it off.
 */
export function outerLimit(minutes, { close, exit = c => process.exit(c), say = s => console.error(s), code = 86, graceMs = 3000 }) {
  const ends = setTimeout(() => {
    say(`STOP: the stage was still going after ${minutes} minutes`); setTimeout(() => exit(code), graceMs);
    void Promise.resolve().then(close).catch(() => {}).finally(() => exit(code));
  }, minutes * 60000);
  return () => clearTimeout(ends);
}
