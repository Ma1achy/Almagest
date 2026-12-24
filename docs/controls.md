# Controls

One table says what a hand can ask for: `src/controls/actions.ts`. `defaults.ts` says what asks for it at first, `profile.ts` keeps a visitor's changes, `hands.ts` turns events into steps of 1/120 s with the names of actions in them, `browser.ts` and `pads.ts` listen. The rest of the code knows the names and never a key.

A context says where the hand is: `orbit`, `fly`, `foot`, `menu` (a list or Measure is open). Moving and turning also work in a list, so a list never stops a flight. Two actions may share a key only where they never meet; `tests/unit/controls` holds that.

Arrows, Enter and Esc, and on a pad the cross, South, East and Start, always work the interface. L1 held is the second layer of a pad; with the left stick it turns the wheel.

A new action: one line in `actions.ts`, one in `defaults.ts`, one in `Digicam.act`.
