use body::{record::Line, Body, Skin};
use std::{cell::RefCell, sync::Arc};

// source: herd in cast/casts.ts has four distinct fitted shapes.
const CAPACITY: usize = 4;

struct Fitted {
    lines: Vec<Line>,
    veins: Option<(u64, u32)>,
    fine: f32,
    skin: Arc<Skin>,
}

thread_local! {
    static SKINS: RefCell<Vec<Fitted>> = const { RefCell::new(Vec::new()) };
}

pub fn fitted(body: &Body, fine: f32, make: impl FnOnce() -> Skin) -> Arc<Skin> {
    let veins = (!body.veins.is_empty()).then_some((body.who.seed, body.who.cond.to_bits()));
    SKINS.with_borrow_mut(|skins| {
        let same = |s: &Fitted| s.fine == fine && s.veins == veins && s.lines == body.lines;
        let fitted = if let Some(i) = skins.iter().position(same) {
            skins.remove(i)
        } else {
            if skins.len() == CAPACITY {
                skins.remove(0);
            }
            Fitted { lines: body.lines.clone(), veins, fine, skin: Arc::new(make()) }
        };
        let skin = Arc::clone(&fitted.skin);
        skins.push(fitted);
        skin
    })
}
