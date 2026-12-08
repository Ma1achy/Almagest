# 0121. Arms leave the bar square

Status: Proposed

## Context

v21 starts each arm at the bar's end on a log spiral of constant pitch, so it leaves 60–78° off the bar (90° minus a 12–30° pitch). Many barred spirals show arms that leave the bar's ends nearly square to it and wind on only farther out.

## Decision

With `barEnds` and a bar, the arm's pitch grows linearly in ln R from a quarter of itself at the bar's end to all of it 0.5 of ln R out. The phase integral has a closed form (∫cot p du = ln sin p / slope), so both engines and the CPU curves evaluate it exactly: `armPhase` in `stipple.ts` and `stipple.wgsl` (a new flag bit `barArms`, 2048) and `armPhaseCpu` for ribbons, lanes and clumps. All arms share the same function, so `armsAuto`'s opposite arms stay opposite. An arm now leaves within about 7–10° of square.

## Not done

The spur streams (`base + log(R/R0)/tan`) in the sampler keep their own pitch.
