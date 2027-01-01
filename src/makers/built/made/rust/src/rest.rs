use std::cell::{Cell, RefCell};
use std::any::Any;
use std::collections::HashMap;
use std::rc::Rc;

type Things = Vec<Rc<dyn Any>>;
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
    static THINGS: RefCell<Things> = const { RefCell::new(Vec::new()) };
    static NTH_THING: Cell<usize> = const { Cell::new(0) };
    static OTHER_THINGS: RefCell<HashMap<String, Things>> = RefCell::new(HashMap::new());
    static OTHERS: RefCell<HashMap<String, Vec<Part>>> = RefCell::new(HashMap::new());
}

pub fn in_vain() -> bool {
    WAITS.get() || SHORT.get()
}
pub fn piece<T>(line: &str, points: usize, make: impl FnOnce() -> T) -> Option<T> {
    KEPT.set(OTHERS.with_borrow_mut(|others| others.remove(line)).unwrap_or_default());
    THINGS.set(OTHER_THINGS.with_borrow_mut(|others| others.remove(line)).unwrap_or_default());
    NTH_THING.set(0);
    let short = KEPT.with_borrow(|kept| kept.last().is_some_and(|part| part.count - part.known.len() > points));
    SHORT.set(short);
    LEFT.set(points);
    NTH.set(0);
    WAITS.set(false);
    let made = make();
    LEFT.set(usize::MAX);
    SHORT.set(false);
    let kept = KEPT.take();
    let things = THINGS.take();
    if WAITS.replace(false) {
        OTHERS.with_borrow_mut(|others| others.insert(line.to_string(), kept));
        OTHER_THINGS.with_borrow_mut(|others| others.insert(line.to_string(), things));
        return None;
    }
    Some(made)
}
pub fn thing<T: 'static, E>(make: impl FnOnce() -> Result<T, E>) -> Result<Option<Rc<T>>, E> {
    if LEFT.get() == usize::MAX {
        return make().map(|made| Some(Rc::new(made)));
    }
    let nth = NTH_THING.replace(NTH_THING.get() + 1);
    let known = THINGS.with_borrow(|things| things.get(nth).cloned());
    if let Some(known) = known.and_then(|known| known.downcast::<T>().ok()) {
        return Ok(Some(known));
    }
    if WAITS.get() || LEFT.get() == 0 {
        WAITS.set(true);
        return Ok(None);
    }
    let made = Rc::new(make()?);
    THINGS.with_borrow_mut(|things| things.push(made.clone()));
    LEFT.set(0);
    Ok(Some(made))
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

#[test]
fn a_rest_falls_between_things_and_none_is_made_twice() {
    let made = Cell::new(0);
    let all = || -> Vec<Option<Rc<usize>>> {
        (0..3)
            .map(|n| {
                thing(|| -> Result<usize, ()> {
                    made.set(made.get() + 1);
                    Ok(n)
                })
                .expect("a number cannot fail")
            })
            .collect()
    };
    assert!(piece("three things", 10, all).is_none());
    assert!(piece("three things", 10, all).is_none());
    let whole = piece("three things", 10, all).expect("the third rest is the last");
    assert_eq!(whole.iter().map(|x| **x.as_ref().expect("all stand")).collect::<Vec<_>>(), [0, 1, 2]);
    assert_eq!(made.get(), 3)
}
