use super::{body::Who, m::Rng};
use std::collections::BTreeMap;
#[derive(Clone, Debug, Default)]
pub struct Line {
    pub kind: String,
    pub name: String,
    pub words: Vec<String>,
    pub opt: BTreeMap<String, Vec<String>>,
    pub sub: Vec<Line>,
    pub no: usize,
}
impl Line {
    pub fn num(&self, k: &str) -> Option<f32> {
        self.opt.get(k).and_then(|v| v[0].parse().ok())
    }
    pub fn or(&self, k: &str, d: f32) -> f32 {
        self.num(k).unwrap_or(d)
    }
    pub fn list(&self, k: &str) -> Option<Vec<f32>> {
        self.opt.get(k).map(|v| {
            v.iter().map(|x| x.parse().expect("numeric lists in the compiled deer records contain only numbers")).collect()
        })
    }
    pub fn text(&self, k: &str) -> Option<&str> {
        self.opt.get(k).map(|v| v[0].as_str())
    }
    pub fn pair(&self) -> bool {
        self.name.ends_with('~')
    }
    pub fn base(&self) -> &str {
        self.name.trim_end_matches('~')
    }
}
fn line(s: &str, no: usize) -> Line {
    let mut l = Line { no, ..Default::default() };
    for w in s.split_whitespace() {
        if let Some((k, v)) = w.split_once('=') {
            l.opt.insert(k.into(), v.split(',').map(|x| x.into()).collect());
        } else if l.kind.is_empty() {
            l.kind = w.into();
        } else if l.name.is_empty() {
            l.name = w.into();
        } else {
            l.words.push(w.into());
        }
    }
    l
}
pub fn matches(glob: &str, name: &str) -> bool {
    glob.split(',').any(|g| match (g.strip_prefix('*'), g.strip_suffix('*')) {
        _ if g == "*" => true,
        (Some(a), Some(_)) => name.contains(a.trim_end_matches('*')),
        (Some(a), None) => name.ends_with(a),
        (None, Some(b)) => name.starts_with(b),
        _ => name == g,
    })
}
pub fn parse(text: &str, find: &dyn Fn(&str) -> String) -> Vec<Line> {
    let mut out: Vec<Line> = vec![];
    for (no, raw) in text.lines().enumerate() {
        let s = raw.split_once('#').map_or(raw, |(line, _)| line);
        if s.trim().is_empty() {
            continue;
        }
        if s.starts_with([' ', '\t']) {
            let p = out.last_mut().expect("each indented section in the compiled records follows its parent");
            let mut l = line(&format!("at {}", s.trim()), no + 1);
            l.kind = "at".into();
            p.sub.push(l);
            continue;
        }
        let l = line(s, no + 1);
        if l.kind == "use" {
            let k = l.or("scale", 1.0);
            let skip = l.opt.get("skip").cloned().unwrap_or_default().join(",");
            for mut q in parse(&find(&l.name), find) {
                if !skip.is_empty() && matches(&skip, q.base()) {
                    continue;
                }
                if k != 1.0 {
                    grow(&mut q, k);
                }
                out.push(q);
            }
            continue;
        }
        if !matches!(l.kind.as_str(), "mod" | "vary" | "skin") {
            if let Some(i) = out.iter().position(|o| o.kind == l.kind && o.name == l.name) {
                out[i] = l;
                continue;
            }
        }
        out.push(l);
    }
    for l in &mut out {
        edges(l);
    }
    out
}
fn edges(l: &mut Line) {
    if l.kind != "loft" || l.text("by") != Some("edges") {
        return;
    }
    l.opt.remove("by");
    for s in &mut l.sub {
        let g = |i: usize| {
            s.words.get(i).and_then(|x| x.parse::<f32>().ok()).expect("the compiled edge sections give numeric coordinates")
        };
        let (a, b) = (g(1), g(2));
        assert!(a > b, "line {}: top under bottom", s.no);
        let h = format!("{}", 0.5 * (a - b));
        s.words[1] = h.clone();
        s.words[2] = h;
        s.opt.insert("f".into(), vec![format!("{}", 0.5 * (a + b))]);
    }
}
fn mul(v: &mut String, k: f32) {
    if let Ok(x) = v.parse::<f32>() {
        *v = format!("{}", x * k);
    }
}
fn grow(l: &mut Line, k: f32) {
    for (o, v) in l.opt.iter_mut() {
        if ["w", "t", "r", "k", "amp", "len", "gap", "thick"].contains(&o.as_str()) {
            for x in v {
                mul(x, k);
            }
        }
    }
    if ["muscle", "sheet", "groove", "vein", "strap"].contains(&l.kind.as_str()) {
        let mut at = 0;
        for i in 0..l.words.len() {
            if l.words[i] == ":" {
                at = 0;
                continue;
            }
            if at >= 2 && at <= 4 {
                mul(&mut l.words[i], k);
            }
            at += 1;
        }
    } else if ["knob", "dent", "pad", "eye", "ear", "mark", "ball"].contains(&l.kind.as_str()) {
        for i in 2..l.words.len().min(4) {
            mul(&mut l.words[i], k);
        }
    }
    for s in &mut l.sub {
        for i in 1..s.words.len().min(6) {
            mul(&mut s.words[i], k);
        }
    }
}
fn swell(out: &mut [Line], glob: &str, k: f32) {
    let on = |n: &str| matches(glob, n.trim_end_matches('~'));
    for l in out {
        if l.kind == "bone" || l.kind == "chain" {
            if on(l.base()) {
                for o in ["len", "r", "k"] {
                    for x in l.opt.get_mut(o).into_iter().flatten() {
                        mul(x, k);
                    }
                }
            }
            if l.words.first().is_some_and(|p| on(p)) {
                for x in l.opt.get_mut("from").into_iter().flatten().skip(1) {
                    mul(x, k);
                }
            }
            continue;
        }
        if !l.sub.is_empty() {
            let n = l.sub.iter().filter(|s| on(&s.name)).count();
            if n == l.sub.len() {
                for x in l.opt.get_mut("k").into_iter().flatten() {
                    mul(x, k);
                }
            }
            for s in l.sub.iter_mut().filter(|s| on(&s.name)) {
                for i in 1..s.words.len().min(4) {
                    mul(&mut s.words[i], k);
                }
                for o in ["f", "o"] {
                    for x in s.opt.get_mut(o).into_iter().flatten() {
                        mul(x, k);
                    }
                }
            }
            continue;
        }
        if matches!(l.kind.as_str(), "mod" | "vary" | "skin" | "fat" | "body") {
            continue;
        }
        let (mut at, mut here, mut all) = (0, false, true);
        for w in l.words.iter_mut() {
            if w == ":" {
                at = 0;
                continue;
            }
            if at == 0 {
                here = on(w);
                all &= here;
            } else if here && (at == 2 || at == 3) {
                mul(w, k);
            }
            at += 1;
        }
        if all {
            for o in ["w", "t", "r", "k", "amp", "len", "wide", "high", "lid"] {
                for x in l.opt.get_mut(o).into_iter().flatten() {
                    mul(x, k);
                }
            }
        }
    }
}
pub fn fit(lines: &[Line], who: &Who) -> Vec<Line> {
    let mut out: Vec<Line> = lines.iter().filter(|l| l.kind != "mod" && l.kind != "vary").cloned().collect();
    let vars = who.vars();
    let hit = |out: &mut Vec<Line>, glob: &str, field: &str, f: &dyn Fn(usize) -> f32, add: bool| {
        for (i, l) in out.iter_mut().enumerate() {
            if !matches(glob, l.base()) {
                continue;
            }
            let k = f(i);
            let ap = |x: &mut String| {
                if add {
                    if let Ok(v) = x.parse::<f32>() {
                        *x = format!("{}", v + k);
                    }
                } else {
                    mul(x, k);
                }
            };
            if let Some(v) = l.opt.get_mut(field) {
                for x in v {
                    ap(x);
                }
            }
            for s in &mut l.sub {
                let c: &[usize] = match field {
                    "up" => &[1],
                    "dn" => &[2],
                    "w" => &[3],
                    "girth" => &[1, 2, 3],
                    _ => &[],
                };
                for &c in c {
                    if let Some(x) = s.words.get_mut(c) {
                        ap(x);
                    }
                }
            }
        }
    };
    for m in lines.iter().filter(|l| l.kind == "mod" || l.kind == "vary") {
        let (field, val) = (m.words[1].as_str(), m.words[2].as_str());
        if m.kind == "mod" {
            let x = *vars.get(m.name.as_str()).expect("the deer modifiers use states supplied by Who");
            if x == 0.0 {
                continue;
            }
            let add = val.starts_with('+') || val.starts_with('-');
            let v: f32 = val.trim_start_matches("+").parse().expect("the embedded modifier amounts are numeric");
            if field == "part" {
                swell(&mut out, &m.words[0], 1.0 + x * (v - 1.0));
                continue;
            }
            hit(&mut out, &m.words[0], field, &|_| if add { v * x } else { (1.0 + x * (v - 1.0)).max(0.05) }, add);
        } else {
            let (glob, field, sd): (&str, &str, f32) =
                (&m.name, &m.words[0], m.words[1].parse().expect("the embedded variation spread is numeric"));
            let no = m.no as u64;
            let add = m.words.len() > 2;
            hit(
                &mut out,
                glob,
                field,
                &|_| {
                    let mut r = Rng::new(who.seed, no);
                    let g = (r.u() + r.u() + r.u() + r.u() + r.u() + r.u() - 3.0) * 1.414 * sd;
                    if add {
                        g
                    } else {
                        1.0 + g
                    }
                },
                add,
            );
        }
    }
    out
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn outlines_read_off_a_drawing_become_sections() {
        let l = parse("loft a by=edges\n  head .5 .3 -.1 .2\n", &|_| String::new());
        let s = &l[0].sub[0];
        assert_eq!(s.words[1], s.words[2]);
        assert!(
            (s.words[1].parse::<f32>().expect("the test supplies a numeric width") - 0.2).abs() < 1e-6
                && (s.num("f").expect("the test supplies f") - 0.1).abs() < 1e-6
        );
    }
}
