use std::cell::{Cell, RefCell};
use std::collections::HashMap;

struct Part {
    count: usize,
    known: Vec<f64>,
}

thread_local! {
    static LEFT: Cell<usize> = const { Cell::new(usize::MAX) };
    static NTH: Cell<usize> = const { Cell::new(0) };
    static WAITS: Cell<bool> = const { Cell::new(false) };
    static SHORT: Cell<bool> = const { Cell::new(false) };
    static KEPT: RefCell<Vec<Part>> = const { RefCell::new(Vec::new()) };
    static OTHERS: RefCell<HashMap<String, Vec<Part>>> = RefCell::new(HashMap::new());
}

pub fn in_vain() -> bool {
    WAITS.get() || SHORT.get()
}
pub fn piece<T>(line: &str, points: usize, make: impl FnOnce() -> T) -> Option<T> {
    KEPT.set(OTHERS.with_borrow_mut(|others| others.remove(line)).unwrap_or_default());
    let short = KEPT.with_borrow(|kept| kept.last().is_some_and(|part| part.count - part.known.len() > points));
    SHORT.set(short);
    LEFT.set(points);
    NTH.set(0);
    WAITS.set(false);
    let made = make();
    LEFT.set(usize::MAX);
    SHORT.set(false);
    let kept = KEPT.take();
    if WAITS.replace(false) {
        OTHERS.with_borrow_mut(|others| others.insert(line.to_string(), kept));
        return None;
    }
    Some(made)
}
pub fn heights(count: usize, at: impl Fn(usize) -> f64) -> Option<Vec<f64>> {
    let left = LEFT.get();
    if left == usize::MAX {
        return Some((0..count).map(at).collect());
    }
    if WAITS.get() {
        return None;
    }
    let nth = NTH.replace(NTH.get() + 1);
    KEPT.with_borrow_mut(|kept| {
        if kept.len() == nth {
            kept.push(Part { count, known: Vec::with_capacity(count) })
        }
        let Part { known, .. } = &mut kept[nth];
        let more = left.min(count - known.len());
        known.extend((known.len()..known.len() + more).map(at));
        LEFT.set(left - more);
        if known.len() == count {
            Some(known.clone())
        } else {
            WAITS.set(true);
            None
        }
    })
}
