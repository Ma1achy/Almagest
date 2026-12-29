# Controls

One table says what a hand can ask for: `src/ui/controls/actions.ts`. `defaults.ts` says what asks for it at first, `profile.ts` keeps a visitor's changes, `hands.ts` turns events into steps of 1/120 s with the names of actions in them, `browser.ts` and `pads.ts` listen. The rest of the code knows the names and never a key.

A context says where the hand is: `orbit`, `fly`, `foot`, `menu` (a list or Measure is open). Moving and turning also work in a list, so a list never stops a flight. Two actions may share a key only where they never meet; `tests/unit/controls` holds that.

Arrows, Enter and Esc, and on a pad the cross, South, East and Start, always work the interface. L1 held is the second layer of a pad; with the left stick it turns the wheel.

A new action: one line in `actions.ts`, one in `defaults.ts`, one in `Digicam.act`.

`pilot.ts` moves the view by those steps, never by the frame: a slow frame takes several of them, a quarter of a second's worth at most. What lies between two steps is only drawn and then taken back (`Glass.settle`). So a flight is the same on every screen, and `track.ts` can fly it again from what was asked for in each step; whatever else moved the view or the clock leaves a mark in it. The merger of two galaxies does not run along in a flight that is flown again. Trips and the scene's clock go by the frame (`Engine.pass`).

## The engine's own menu

Nothing for developers is in the settings or in Find. F3 shows and hides the numbers over the scene; the semicolon does the same, since many Macs keep F3 for the system. Held with a letter: H the menu, G the graph, P the time of each part, B the benchmark, V views and switches, C copies a report, R records a minute into a file. All of them can be changed under Controls. Without a keyboard: seven quick presses on the version in Settings, About.

The numbers come from one place, `app/measure/frame-numbers.ts`; `app/instruments.ts` puts them into words and `ui/overlay.ts` draws them on a small canvas of its own, about three times a second, so that the interface is not drawn again for them. Hidden, nothing is counted and no pass is timed. The report names the machine, the build and what went wrong, never an address or a path.

`?benchmark=short` (with `benchScenes`, `benchOptics` and `benchCanvases`) still starts a benchmark from the address, without the question.
