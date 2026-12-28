#!/bin/bash
# patch.sh DIR: adds the page export to a copy of planet-clouds. DIR is that copy's folder.
set -e; here=$(cd "$(dirname "$0")" && pwd); cd "$1"; grep -q 'pub fn export' src/clouds.rs || cat "$here/export.rs" >> src/clouds.rs
python3 - <<'P'
p='src/views.rs'; s=open(p).read()
if '--export' not in s:
    a="    // lightning in one exposure"
    assert s.count(a)==1
    s=s.replace(a,"""    // --export NAME --gpu half:size[:ahead],...  writes our pages; with --only-export nothing is drawn
    if !arg("--export", "").is_empty() { for (i, p) in arg("--gpu", "").split(',').enumerate() { let q: Vec<f64> = p.split(':').map(|x| x.parse().unwrap()).collect(); let ahead = if q.len() > 2 { q[2] } else { 0.0 } / r; let pc = unit(add(sc_(c, ahead.cos()), fwd, ahead.sin())); sky.export(&format!("{}{i}.page", arg("--export", "")), pc, q[0], q[1] as usize); } if num("--draw", 1.0) == 0.0 { return } }
"""+a)
    # pages are only needed when drawing
    s=s.replace("""for p in arg("--pages", "11000:5000").split(',') {""","""if num("--draw", 1.0) > 0.0 { for p in arg("--pages", "11000:5000").split(',') {""").replace("sky.add_page(pc, q[0], (q[1] * pk) as usize); }","sky.add_page(pc, q[0], (q[1] * pk) as usize); } }")
    open(p,'w').write(s)
P
