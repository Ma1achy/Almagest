use super::{Fault, Line};
use Fault::{InvalidRecord, UnknownDesign};

fn finite(value: &str) -> Result<f32, Fault> {
    let x = value.parse::<f32>().map_err(|_| InvalidRecord)?;
    if !x.is_finite() {
        return Err(InvalidRecord);
    }
    Ok(x)
}

pub fn options(line: &str) -> Result<(), Fault> {
    for word in line.split_whitespace() {
        let (key, value) = word.split_once('=').ok_or(InvalidRecord)?;
        if value.is_empty() {
            return Err(InvalidRecord);
        }
        match key {
            "world" | "group" | "animal" | "life" | "with" | "part" | "is" => (),
            "film" => {
                let (seconds, hz) = value.split_once(',').ok_or(InvalidRecord)?;
                if finite(seconds)? <= 0.0 || finite(hz)? <= 0.0 {
                    return Err(InvalidRecord);
                }
            }
            "fine" | "cell" | "g" | "gap" => {
                if finite(value)? <= 0.0 {
                    return Err(InvalidRecord);
                }
            }
            _ => {
                finite(value)?;
            }
        }
    }
    Ok(())
}

pub fn cast(text: &str) -> Result<(), Fault> {
    let (head, rows) = text.split_once('\n').ok_or(InvalidRecord)?;
    options(head)?;
    for raw in rows.lines() {
        let line = raw.split_once('#').map_or(raw, |(s, _)| s);
        let mut words = line.split_whitespace();
        let Some(kind) = words.next() else { continue };
        if line.starts_with([' ', '\t']) || kind == "use" {
            return Err(InvalidRecord);
        }
        if matches!(kind, "bend" | "sway") {
            words.next().ok_or(InvalidRecord)?;
            words.next().ok_or(InvalidRecord)?;
            for word in words {
                finite(word)?;
            }
            continue;
        }
        for word in words {
            let Some((key, value)) = word.split_once('=') else { continue };
            let minimum = match key {
                "aim" => {
                    if !value.contains(',') {
                        return Err(InvalidRecord);
                    }
                    continue;
                }
                "at" | "wind" | "egg" => 2,
                "tone" if kind == "animal" => 1,
                "tone" | "off" | "shift" => 3,
                "move" | "go" | "fine" | "seed" | "eggs" | "size" | "yaw" | "budget" => 1,
                _ => continue,
            };
            let mut count = 0;
            for component in value.split(',') {
                let x = finite(component)?;
                if matches!(key, "fine" | "size") && x <= 0.0 {
                    return Err(InvalidRecord);
                }
                count += 1;
            }
            if count < minimum {
                return Err(InvalidRecord);
            }
        }
    }
    Ok(())
}

pub fn fur(line: &Line) -> Result<(), Fault> {
    let kind = line.text("kind").ok_or(InvalidRecord)?;
    let coat = line.text("coat").unwrap_or(kind);
    body::text(&format!("{kind}.body")).ok_or(UnknownDesign)?;
    body::text(&format!("{coat}.coat")).ok_or(UnknownDesign)?;
    if let Some(pose) = line.text("pose").filter(|p| *p != "rest") {
        body::text(&format!("{pose}.pose")).ok_or(UnknownDesign)?;
    }
    Ok(())
}

pub fn shape(text: &str) -> Result<(), Fault> {
    let mut bones = std::collections::BTreeSet::new();
    let mut parent = false;
    for raw in text.lines() {
        let line = raw.split_once('#').map_or(raw, |(s, _)| s);
        let mut words = line.split_whitespace();
        let Some(kind) = words.next() else { continue };
        if line.starts_with([' ', '\t']) {
            if !parent {
                return Err(InvalidRecord);
            }
            continue;
        }
        parent = true;
        if kind == "use" {
            return Err(UnknownDesign);
        }
        if !matches!(kind, "bone" | "chain") {
            continue;
        }
        let name = words.next().ok_or(InvalidRecord)?;
        let mut length = None;
        let mut count = 1;
        for word in words {
            if let Some((key, value)) = word.split_once('=') {
                match key {
                    "len" => length = Some(finite(value)?),
                    "n" => count = value.parse::<usize>().map_err(|_| InvalidRecord)?,
                    "from" | "front" | "dir" | "splay" | "range" | "r" => {
                        for part in value.split(',') {
                            finite(part)?;
                        }
                    }
                    _ => (),
                }
            } else if word != "-" && !bones.contains(word) {
                return Err(InvalidRecord);
            }
        }
        if length.is_none() || count == 0 {
            return Err(InvalidRecord);
        }
        if count == 1 {
            bones.insert(name.to_owned());
        } else {
            for i in 1..=count {
                bones.insert(format!("{name}{i}"));
            }
        }
    }
    if bones.is_empty() {
        return Err(InvalidRecord);
    }
    Ok(())
}
