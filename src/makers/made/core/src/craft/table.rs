use super::{grow::*, math::*, record::J, scenes::*};
pub fn ids() -> Vec<(String, usize)> {
    let j = J::read(&text(&format!("{}/index.json", home()))).expect("the embedded craft index is JSON");
    let mut o = vec![];
    let mut i = 0;
    while let Some(r) = j.get(&format!("records.{i}")) {
        o.push((r.s("id", ""), r.n("step", 0.0) as usize));
        i += 1
    }
    o
}
pub fn all() -> Vec<(String, usize, Craft)> {
    ids()
        .into_iter()
        .map(|(id, size)| {
            let c = make(&id, &[]);
            (id, size, c)
        })
        .collect()
}
