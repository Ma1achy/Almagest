use super::{
    grow::*,
    math::{hash2, unit},
    record::J,
    scenes::*,
    table,
};
fn say(seed: u64, name: &str) -> f64 {
    unit(hash2(seed, name.bytes().fold(7u64, |a, b| hash2(a, b as u64))))
}
fn text_of(j: &J) -> String {
    match j {
        J::S(s) => s.clone(),
        J::N(x) => format!("{x}"),
        J::B(b) => format!("{}", *b as u8),
        _ => String::new(),
    }
}
pub const LOOSE: [(&str, f64, f64); 13] = [
    ("need.load", 0.45, 2.4),
    ("need.crew", 0.6, 1.9),
    ("craft.thin", 0.72, 1.4),
    ("craft.lift", 0.93, 1.12),
    ("craft.unit", 0.45, 2.0),
    ("craft.span", 0.7, 1.35),
    ("need.days", 0.5, 2.0),
    ("need.speed", 0.75, 1.10),
    ("craft.wing", 0.75, 1.4),
    ("need.gravity", 0.6, 1.3),
    ("craft.spin", 0.8, 1.25),
    ("craft.size", 0.5, 1.8),
    ("craft.mouth", 0.8, 1.3),
];
pub fn kin(id: &str, seed: u64) -> (J, super::record::Rec) {
    let (j, _) = load(id, &[]);
    let mut more = vec![("seed".to_string(), format!("{}", seed + 1000))];
    for (k, a, b) in LOOSE {
        let base = match k {
            "craft.thin" => j.n(k, 11.0),
            "craft.lift" => j.n(k, 1.3),
            _ => j.n(k, f64::NAN),
        };
        if base.is_nan() {
            continue;
        }
        let u = say(seed, k);
        let f = super::det::exp(super::det::ln(a) * (1.0 - u) + super::det::ln(b) * u);
        let x = if k == "need.crew" { (base * f).round().max(1.0) } else { base * f };
        more.push((k.into(), format!("{x}")))
    }
    let native = ["bolt", "weld"].contains(&j.s("craft.join", "bolt").as_str());
    if native {
        let sk = ["white", "black", "steel", "grey", "white", "foam"];
        for (k, p) in [("look.tank", 0.45), ("look.skirt", 0.45), ("look.nose", 0.3)] {
            if say(seed ^ 5, k) < p {
                let q = if k == "look.skirt" { ["ribs", "ribg", "ribk", "steel", "black", "white"] } else { sk };
                more.push((k.into(), q[(say(seed ^ 9, k) * 6.0) as usize].into()))
            }
        }
    }
    if j.get("craft.side").is_some() && say(seed, "sides") < 0.5 {
        let s = [2.0, 3.0, 4.0, 4.0, 6.0][(say(seed ^ 3, "sides") * 5.0) as usize];
        if j.s("need.back", "") != "wings" || s == 2.0 || s == 4.0 {
            more.push(("craft.side".into(), format!("{s}")))
        }
    }
    let kind = j.s("kind", "");
    if kind == "lander" {
        let s = [3.0, 4.0, 4.0, 5.0, 6.0, 8.0][(say(seed, "count") * 6.0) as usize];
        more.push(("craft.sym".into(), format!("{s}")));
        more.push((
            "need.load".into(),
            format!("{}", j.n("need.load", 300.0).max(300.0) * super::det::exp(3.2 * say(seed, "goods"))),
        ))
    }
    if kind == "rover" {
        more.push(("need.stone".into(), format!("{}", j.n("need.stone", 0.35) * (0.6 + 1.3 * say(seed, "stone")))));
        if j.get("need.crew").is_none() || say(seed, "wheels") < 0.4 {
            more.push(("craft.wheels".into(), [4.0, 6.0, 8.0][(say(seed ^ 2, "wheels") * 3.0) as usize].to_string()))
        }
    }
    if kind == "rocket"
        && j.get("craft.side").is_none()
        && j.s("need.back", "") == ""
        && j.s("need.to", "") != "high"
        && say(seed, "beside") < 0.4
    {
        more.push(("craft.side".into(), [2.0, 4.0, 4.0, 6.0][(say(seed ^ 2, "beside") * 4.0) as usize].to_string()));
        more.push(("craft.core".into(), "0.2".into()))
    }
    load(id, &more)
}
pub fn cross(a: &str, b: &str, seed: u64) -> (J, super::record::Rec) {
    let (x, _) = load(a, &[]);
    let (y, _) = load(b, &[]);
    let mut more = vec![("seed".to_string(), format!("{}", seed + 2000))];
    for part in ["craft", "look"] {
        if let Some(J::O(m)) = y.get(part) {
            for (k, v) in m {
                if matches!(v, J::L(_) | J::O(_) | J::Nil)
                    || ["drive", "bend", "level", "piece", "size", "girth", "cabin_r"].contains(&k.as_str())
                {
                    continue;
                }
                let path = format!("{part}.{k}");
                if say(seed, &path) < 0.55 || k == "join" || part == "look" {
                    let t = match (x.get(&path), v) {
                        (Some(J::N(p)), J::N(q)) if !["sym", "side", "pipes", "whole", "fins"].contains(&k.as_str()) => {
                            let u = say(seed ^ 1, &path);
                            format!("{}", p * (1.0 - u) + q * u)
                        }
                        _ => text_of(v),
                    };
                    more.push((path, t))
                }
            }
        }
    }
    load(a, &more)
}
pub fn lend(to: &str, from: &str, what: &str) -> Vec<(String, String)> {
    let _ = to;
    let (y, _) = load(from, &[]);
    let keys: &[&str] = match what {
        "skin" => &["craft.join", "look.tank", "look.skirt", "look.nose", "look.frame", "look.band", "look.roll"],
        "boosters" => &["craft.side", "craft.core"],
        "return" => &["need.back", "state.legs", "state.flights"],
        "pipes" => &["craft.pipes"],
        "count" => &["craft.sym"],
        "cabin" => &["craft.lean", "craft.cabin_r", "craft.cabin"],
        "wings" => &["craft.wing", "craft.slim"],
        "home" => &["craft.soft", "craft.spin", "need.gravity"],
        _ => &[],
    };
    keys.iter().filter_map(|k| y.get(k).map(|v| (k.to_string(), text_of(v)))).collect()
}
pub fn fresh(seed: u64) -> (String, Craft) {
    let ids: Vec<(String, usize)> = table::ids();
    let k = (say(seed, "from") * ids.len() as f64) as usize;
    let (a, step) = &ids[k];
    let (ja, _) = load(a, &[]);
    let kind = ja.s("kind", "");
    let drive = ja.s("craft.drive", "");
    let mates: Vec<&String> = ids
        .iter()
        .filter(|(b, s)| {
            let (jb, _) = load(b, &[]);
            b != a && jb.s("kind", "") == kind && jb.s("craft.drive", "") == drive && (*s as i64 - *step as i64).abs() <= 1
        })
        .map(|x| &x.0)
        .collect();
    let (j, r) = if seed % 3 == 0 && !mates.is_empty() {
        cross(a, mates[(say(seed, "mate") * mates.len() as f64) as usize], seed)
    } else {
        kin(a, seed)
    };
    (a.clone(), grown(&j, &r).expect("the test mix must fit"))
}
