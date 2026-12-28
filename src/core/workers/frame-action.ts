export function frameAction() {
  let frame: number | undefined;
  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  };
  function at(dueMs: number, act: (nowMs: number) => void) {
    cancel();
    const check = (nowMs: number) => {
      if (nowMs < dueMs) frame = requestAnimationFrame(check);
      else { frame = undefined; act(nowMs); }
    };
    frame = requestAnimationFrame(check);
  }
  return { at, cancel, get pending() { return frame !== undefined; } };
}
