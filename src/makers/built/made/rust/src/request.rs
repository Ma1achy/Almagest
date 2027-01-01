use crate::files;
use std::collections::BTreeMap;
#[derive(Debug)]
#[repr(i32)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
    MissingFormation = -5,
}
type Options = BTreeMap<String, String>;
fn number(s: &str) -> Result<(), Fault> {
    if s.parse::<f64>().is_ok_and(f64::is_finite) {
        Ok(())
    } else {
        Err(Fault::InvalidRecord)
    }
}
fn option(maker: &str, k: &str, v: &str) -> Result<(), Fault> {
    if k.is_empty() || v.is_empty() {
        return Err(Fault::InvalidRecord);
    }
    match k {
        "seeds" if maker == "green" => {
            let seeds =
                v.split(',').map(|s| s.parse::<u64>()).collect::<Result<Vec<_>, _>>().map_err(|_| Fault::InvalidRecord)?;
            if seeds.len() != 7 {
                return Err(Fault::InvalidRecord);
            }
        }
        "at" if maker == "green" => {
            for x in v.split(',') {
                number(x)?
            }
        }
        "kin" if maker == "instruments" => {
            v.parse::<u64>().map_err(|_| Fault::InvalidRecord)?;
        }
        "face" | "dress" | "pose" | "hat" if maker == "green" => {}
        "rover" if maker == "craft" => {}
        "id" | "ids" | "who" | "with" | "kind" | "only" | "rec" | "flight" => {}
        _ => number(v)?,
    }
    Ok(())
}
pub fn record(folder: &str, id: &str) -> Result<String, Fault> {
    if id.contains('/') || matches!(id, "index" | "kinds") {
        return Err(Fault::UnknownDesign);
    }
    files::read(format!("{folder}/{id}.json")).map_err(|_| Fault::UnknownDesign)
}
fn craft(name: &str, o: &Options) -> Result<(), Fault> {
    if name == "look" && !o.contains_key("id") {
        return Err(Fault::MissingInput);
    }
    if name == "row" {
        for id in o.get("ids").ok_or(Fault::MissingInput)?.split('+') {
            record("craft", id)?;
        }
    }
    for key in ["id", "with", "rover"] {
        if let Some(id) = o.get(key) {
            let text = record("craft", id)?;
            if key == "id" && matches!(name, "launch" | "part") {
                let r = crate::craft::record::J::read(&text).map_err(|_| Fault::InvalidRecord)?;
                if r.s("kind", "") != "rocket" {
                    return Err(Fault::InvalidRecord);
                }
            }
        }
    }
    Ok(())
}
fn base(name: &str, o: &Options) -> Result<(), Fault> {
    if name == "kin" {
        for k in ["who", "with"] {
            if let Some(who) = o.get(k) {
                record("base", &format!("station-{who}"))?;
            }
        }
    }
    if let Some(id) = o.get("rec") {
        record("base", id)?;
    }
    if name == "row" {
        let table = crate::base::kinds::all();
        let kinds = table.get("kinds").ok_or(Fault::InvalidRecord)?;
        for id in o.get("ids").ok_or(Fault::MissingInput)?.split(',') {
            if !matches!(id, "tower" | "person" | "mountain") && kinds.get(id).is_none() {
                return Err(Fault::UnknownDesign);
            }
        }
    }
    Ok(())
}
fn flight(path: &str) -> Result<(), Fault> {
    if !(path == "green/rocket.txt" || path.starts_with("little/f") && path != "little/faces.txt" && path.ends_with(".txt")) {
        return Err(Fault::UnknownDesign);
    }
    files::read(path).map_err(|_| Fault::UnknownDesign)?;
    Ok(())
}
pub fn read(line: &str) -> Result<(&str, &str, Options), Fault> {
    let mut words = line.split_whitespace();
    let maker = words.next().ok_or(Fault::MissingInput)?;
    let name = words.next().ok_or(Fault::MissingInput)?;
    let mut o = Options::new();
    for word in words {
        let (k, v) = word.split_once('=').ok_or(Fault::InvalidRecord)?;
        if k.starts_with("set.") && matches!(k, "set.kind" | "set.people") {
            return Err(Fault::InvalidRecord);
        }
        option(maker, k, v)?;
        o.insert(k.into(), v.into());
    }
    match maker {
        "craft" => craft(name, &o)?,
        "base" => base(name, &o)?,
        "green" => {
            if let Some(face) = o.get("face") {
                crate::green::face::find(face).ok_or(Fault::UnknownDesign)?;
            }
            if let Some(path) = o.get("flight") {
                flight(path)?;
            }
        }
        "little" if name == "orb" => {
            if let Some(id) = o.get("id") {
                if !crate::little::orb::book().faces.contains_key(id) {
                    return Err(Fault::UnknownDesign);
                }
            }
        }
        "little" if name == "launch" => flight(o.get("flight").ok_or(Fault::MissingInput)?)?,
        "instruments" => {
            if name == "one" && !o.contains_key("id") {
                return Err(Fault::MissingInput);
            }
            for k in ["id", "with"] {
                if let Some(id) = o.get(k) {
                    record("instruments", id)?;
                }
            }
        }
        _ => {}
    }
    Ok((maker, name, o))
}
