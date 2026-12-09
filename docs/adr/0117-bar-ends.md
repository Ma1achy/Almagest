# 0117. Bar ends

Status: Proposed

## Context

ADR 0109 gave the bar a real length and put the arms at its end. A real bar also has bright ansae (knots) at its ends, an inner ring that lies at the bar's end (1.0–1.3 of its semi-major axis, Buta & Combes 1996), and two straight dust lanes along its leading edge, slightly off the axis, where the gas is shocked as it overtakes the bar. v21 has none of these: its ring is wherever `ringR` says and its lanes follow the arms only.

## Decision

A flag `barEnds` ("Bar ends: ansae, ring and dust lanes", 0 in the core, 1 on the page):

- ansae: 22% of the bar's stars are redrawn as a tight knot at each end (|x| = 0.96 of the bar, σ = 0.05 and 0.06 of it), in the CPU sampler and `stipple.wgsl` (`FLAG_BAR_ENDS` = 1024). The extra draws sit inside the flag path, so flag 0 is v21's stream;
- ring: `ringROf` puts it at 1.2 of the bar's length when the galaxy has a bar and a ring (1.1 since ADR 0129, which also applies it with `barAuto`) (the ring's stars, knots, ribbon, lane and drawing all read it);
- dust lanes: two point-symmetric hatched lanes along the bar, off its axis by 0.05–0.12 of its length on the leading side, on their own draw indices (`DustIndex.barLane`).

The arms already start at the bar's end (ADR 0109) at angle 0 and π, so they spring from the ansae; nothing changes there.

## Not done

The arms leaving the bar ends at about 90° to it, as many real ones do, instead of tangentially.
