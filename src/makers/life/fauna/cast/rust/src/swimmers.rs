use super::*;
pub fn sea(ask: &str) -> Response {
    inputs::options(ask)?;
    let words: Vec<String> = ask.split_whitespace().map(String::from).collect();
    let word = |k: &str| words.iter().find_map(|w| w.strip_prefix(k));
    let key: String = words.iter().filter(|w| !w.starts_with("part=")).map(|w| format!("{w} ")).collect();
    thread_local! { static SEA: RefCell<Option<(String, animals::out::Pack)>> = const { RefCell::new(None) }; }
    SEA.with(|s| {
        let mut s = s.borrow_mut();
        if s.as_ref().is_none_or(|s| s.0 != key) {
            *s =
                Some((key, if word("is=") == Some("school") { animals::sea::school(&words) } else { animals::sea::sea(&words) }));
        }
        let k = &s.as_ref().expect("the pack was populated above for this request key").1;
        let mut o = Out(vec![]);
        let Some(i) = word("part=") else {
            o.u(k.geo.len());
            o.u(k.put.len());
            for (_, i, m) in &k.put {
                o.u(*i as usize);
                for x in m.0 {
                    o.f(x);
                }
            }
            return Ok(o.0);
        };
        let index = i.parse::<usize>().map_err(|_| Fault::InvalidIndex)?;
        let g = k.geo.get(index).ok_or(Fault::InvalidIndex)?;
        for _ in 0..13 {
            o.f(0.0);
        }
        o.u(k.mat.len());
        for m in &k.mat {
            for x in [
                m.kind, m.refl.0, m.refl.1, m.refl.2, m.tran.0, m.tran.1, m.tran.2, m.rough, m.f0, 0.0, 8.0, 0.0, m.bump, 0.0,
                m.spot, 0.0,
            ] {
                o.f(x);
            }
        }
        o.u(1);
        o.u(g.p.len());
        o.u(g.f.len());
        for v in g.p.iter().chain(&g.n) {
            o.f(v.0);
            o.f(v.1);
            o.f(v.2);
        }
        for q in &g.uv {
            o.f(q[0]);
            o.f(q[1]);
        }
        for c in &g.col {
            o.0.push(u32::from_le_bytes(*c));
        }
        for t in &g.f {
            o.0.extend(t);
        }
        o.0.extend(&g.m);
        o.u(0);
        Ok(o.0)
    })
}
