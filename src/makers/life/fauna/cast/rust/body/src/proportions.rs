use super::{matches, mul, Line};

pub(super) fn swell(out: &mut [Line], glob: &str, k: f32) {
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

#[test]
fn a_young_part_grows_with_its_attachments() {
    use crate::{record::{fit, parse}, Who};
    let text = "bone head - len=2\nbone jaw head from=1,2,4 len=1\nmod young head part 2";
    let record = parse(text, &|_| String::new());
    let young = fit(&record, &Who { age: 0.5, ..Who::default() });
    assert_eq!(young[0].num("len"), Some(3.0));
    assert_eq!(young[1].num("len"), Some(1.0));
    assert_eq!(young[1].list("from"), Some(vec![1.0, 3.0, 6.0]));
    assert_eq!(fit(&record, &Who::default()), record[..2]);
}
