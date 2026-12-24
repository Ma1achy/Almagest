"""Would separate pages for each galaxy pay in the triple view? Upper bound from the parts measured in the renderer.
Each galaxy's page would live 1/age frames: the smaller of its turn and zoom allowances (closure.ts closureAge)."""
import json, math, sys
F = json.load(open(sys.argv[1] + '/raw/frametime-triple-move.json')); pas, frame = F['summary']['pages']['gpu']['med'], F['summary']['pages']['ms']['med']
READ = 3.0  # ms, measured on face (parts-face.json)
speed = .5; turn, zoom = 0.0883 * speed, math.log(1 + .16 / 60) * speed
cos = [math.cos(math.radians(32))] * 3  # the three discs are parallel and equally distant
life = lambda c: min(64, 1 / max(turn / (8 * min(1, max(.25, 2 * c))), zoom / .15))
one, each = min(map(life, cos)), [life(c) for c in cos]
print('shared page life', one, 'own lives', each, 'saving on this view', 1 - sum(one / x for x in each) / 3)
# Unequal discs: the shared page lives as long as the most inclined allows, the others as long as the cap. Two of three relax.
for c in (math.cos(math.radians(75)), 0):
    s = life(c); k = (s / s + 2 * s / life(1)) / 3
    b = pas - READ; print(f'one member at {math.degrees(math.acos(c)):.0f} deg: build work x{k:.2f}; frame -{100 * b * (1 - k) / frame:.0f}% before the extra reads (+{2 * READ:.0f} ms) and joins between overlapping galaxies')
