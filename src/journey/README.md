# Journeys: the shared record

`record.ts` is the one journey record for every way of moving, `conic.ts` one conic at any moment, `system.ts` the worlds as this
module needs them. Everything is a pure function of time: forwards, backwards, and from a saved scene.

For the other ways of moving (constant push, warp, the catalogue, the ship):

- Add a piece with its own `kind` and the fields of `Piece`, and call `mover(kind, fn)` once. `thrust` and `warp` are reserved.
- Pieces join in time, place and speed. `seams(j, sys)` measures the jumps; keep them under 1 m and 1 mm/s inside a system.
- `pace` turns watch time u into journey time t; `gaze` holds the camera. Both are plain lists of numbers blended by cubic B-splines,
  so they have no corners and need no memory. A free look sits on top and hands back (`ride.ts`).
- `worlds: 'held'` stops the worlds' clock while you travel.
- A world's own places come from `System`; axes are right-handed, and the engine turns once, in the frame.
