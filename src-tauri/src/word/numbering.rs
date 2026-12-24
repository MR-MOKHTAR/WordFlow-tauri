//! List definitions and the counters that give every item its number.

use std::collections::HashMap;

use super::package::Package;
use super::xml::Element;

#[derive(Debug, Default)]
pub struct Numbering {
    /// Levels by `numId`, with the overrides of that number applied.
    nums: HashMap<u32, Num>,
}

#[derive(Debug)]
struct Num {
    /// Lists that share an abstract definition also share its counters.
    shared: u32,
    levels: HashMap<u8, Level>,
    restarts: HashMap<u8, i32>,
}

#[derive(Debug, Clone)]
pub struct Level {
    pub format: String,
    /// The pattern, such as `%1.%2)`.
    pub text: String,
    pub start: i32,
    pub properties: Option<Element>,
    legal: bool,
    symbol_font: bool,
}

/// Counts through a document. Feed it every numbered paragraph in order.
#[derive(Debug, Default)]
pub struct Counters {
    values: HashMap<u32, [Option<i32>; 9]>,
    started: Vec<(u32, u8)>,
}

/// The digits that go with the language of the text.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Digits {
    #[default]
    Latin,
    Persian,
    Arabic,
}

impl Digits {
    /// Persian and Arabic share most letters; a few give the language away.
    pub fn of<'t>(texts: impl Iterator<Item = &'t str>) -> Digits {
        let (mut persian, mut arabic, mut any) = (0usize, 0usize, false);
        for c in texts.flat_map(str::chars) {
            match c {
                'ی' | 'ک' | 'گ' | 'پ' | 'چ' | 'ژ' => persian += 1,
                'ي' | 'ك' | 'ة' | 'ى' => arabic += 1,
                'ا'..='ه' => any = true,
                _ => {}
            }
        }
        if persian + arabic == 0 && !any {
            Digits::Latin
        } else if arabic > persian {
            Digits::Arabic
        } else {
            Digits::Persian
        }
    }

    pub fn apply(self, text: &str) -> String {
        let zero = match self {
            Digits::Latin => return text.to_string(),
            Digits::Persian => '\u{06F0}',
            Digits::Arabic => '\u{0660}',
        };
        text.chars()
            .map(|c| match c.to_digit(10) {
                Some(digit) => char::from_u32(zero as u32 + digit).unwrap_or(c),
                None => c,
            })
            .collect()
    }
}

impl Numbering {
    pub fn read(package: &Package) -> Numbering {
        let Some(doc) = package.related("numbering").and_then(|name| package.xml(&name)) else {
            return Numbering::default();
        };
        let id = |el: &Element, name: &str| el.attr(name).and_then(|v| v.parse::<u32>().ok());
        let mut abstracts: HashMap<u32, HashMap<u8, Level>> = HashMap::new();
        for el in doc.root.elements().filter(|el| el.name == "w:abstractNum") {
            if let Some(id) = id(el, "w:abstractNumId") {
                abstracts.insert(id, levels(el));
            }
        }
        let mut nums = HashMap::new();
        for el in doc.root.elements().filter(|el| el.name == "w:num") {
            let shared = el.child_val("w:abstractNumId").and_then(|v| v.parse().ok());
            let (Some(num), Some(shared)) = (id(el, "w:numId"), shared) else { continue };
            let mut levels_here = abstracts.get(&shared).cloned().unwrap_or_default();
            let mut restarts = HashMap::new();
            for over in el.elements().filter(|el| el.name == "w:lvlOverride") {
                let Some(level) = over.attr("w:ilvl").and_then(|v| v.parse::<u8>().ok()) else { continue };
                levels_here.extend(levels(over));
                if let Some(start) = over.child_val("w:startOverride").and_then(|v| v.parse().ok()) {
                    restarts.insert(level, start);
                }
            }
            nums.insert(num, Num { shared, levels: levels_here, restarts });
        }
        Numbering { nums }
    }

    pub fn level(&self, num: u32, level: u8) -> Option<&Level> {
        self.nums.get(&num)?.levels.get(&level)
    }

    /// Counts one paragraph and returns its number and the text Word prints.
    pub fn next(&self, counters: &mut Counters, num: u32, level: u8, digits: Digits) -> Option<(i32, String)> {
        let list = self.nums.get(&num)?;
        let own = list.levels.get(&level)?;
        let at = (level as usize).min(8);
        let first_use = !counters.started.contains(&(num, level));
        if first_use {
            counters.started.push((num, level));
        }
        let values = counters.values.entry(list.shared).or_default();
        let value = match (list.restarts.get(&level), values[at]) {
            (Some(start), _) if first_use => *start,
            (_, Some(value)) => value + 1,
            (_, None) => own.start,
        };
        values[at] = Some(value);
        for deeper in &mut values[at + 1..] {
            *deeper = None;
        }
        if own.format == "bullet" {
            return Some((value, bullet(&own.text, own.symbol_font)));
        }

        let mut text = String::new();
        let mut pattern = own.text.chars();
        while let Some(c) = pattern.next() {
            if c != '%' {
                text.push(c);
                continue;
            }
            let Some(place) = pattern.next().and_then(|c| c.to_digit(10)) else { continue };
            let place = (place.max(1) - 1) as u8;
            let Some(shown) = list.levels.get(&place) else { continue };
            let value = values[place as usize].unwrap_or(shown.start);
            let format = if own.legal { "decimal" } else { &shown.format };
            text.push_str(&format_number(value, format, digits));
        }
        Some((value, text))
    }
}

fn levels(parent: &Element) -> HashMap<u8, Level> {
    parent
        .elements()
        .filter(|el| el.name == "w:lvl")
        .filter_map(|el| {
            // Newer files wrap unusual formats in an alternative.
            let format = el
                .child_val("w:numFmt")
                .or_else(|| el.find("mc:Fallback")?.child_val("w:numFmt"))
                .unwrap_or_else(|| "decimal".into());
            let font = el
                .child("w:rPr")
                .and_then(|el| el.child("w:rFonts"))
                .and_then(|el| el.attr("w:ascii").or_else(|| el.attr("w:hAnsi")));
            let level = Level {
                format,
                text: el.child_val("w:lvlText").unwrap_or_default(),
                start: el.child_val("w:start").and_then(|v| v.parse().ok()).unwrap_or(0),
                properties: el.child("w:pPr").cloned(),
                legal: el.child("w:isLgl").is_some(),
                symbol_font: font.is_some_and(|f| f.starts_with("Wingdings") || f == "Symbol"),
            };
            Some((el.attr("w:ilvl")?.parse().ok()?, level))
        })
        .collect()
}

/// Bullets of symbol fonts have private codes that other fonts cannot show.
fn bullet(text: &str, symbol_font: bool) -> String {
    let Some(c) = text.chars().next() else {
        return String::new();
    };
    let plain = match c {
        '\u{F0B7}' | '\u{F06C}' | '\u{00B7}' => "•",
        '\u{F0A7}' | '\u{F06E}' | '\u{00A7}' => "▪",
        '\u{F0D8}' => "➢",
        '\u{F0FC}' => "✓",
        '\u{F076}' => "❖",
        'o' => "◦",
        '\u{F000}'..='\u{F0FF}' => "•",
        _ if symbol_font => "•",
        _ => return text.to_string(),
    };
    plain.to_string()
}

pub fn format_number(value: i32, format: &str, digits: Digits) -> String {
    let index = (value.max(1) - 1) as usize;
    match format {
        "none" => String::new(),
        "lowerLetter" => letters(index, &('a'..='z').collect::<Vec<_>>()),
        "upperLetter" => letters(index, &('A'..='Z').collect::<Vec<_>>()),
        "lowerRoman" => roman(value).to_lowercase(),
        "upperRoman" => roman(value),
        "arabicAlpha" => letters(index, &"أبتثجحخدذرزسشصضطظعغفقكلمنهوي".chars().collect::<Vec<_>>()),
        "arabicAbjad" => letters(index, &"أبجدهوزحطيكلمنسعفصقرشتثخذضظغ".chars().collect::<Vec<_>>()),
        "decimalZero" => digits.apply(&format!("{value:02}")),
        "hindiNumbers" => Digits::Arabic.apply(&value.to_string()),
        _ => digits.apply(&value.to_string()),
    }
}

/// a, b, … z, aa, bb, … as Word counts.
fn letters(index: usize, alphabet: &[char]) -> String {
    alphabet[index % alphabet.len()].to_string().repeat(index / alphabet.len() + 1)
}

fn roman(value: i32) -> String {
    const PARTS: [(i32, &str); 13] = [
        (1000, "M"),
        (900, "CM"),
        (500, "D"),
        (400, "CD"),
        (100, "C"),
        (90, "XC"),
        (50, "L"),
        (40, "XL"),
        (10, "X"),
        (9, "IX"),
        (5, "V"),
        (4, "IV"),
        (1, "I"),
    ];
    let mut rest = value;
    let mut out = String::new();
    for (size, text) in PARTS {
        while rest >= size {
            out.push_str(text);
            rest -= size;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_numbers() {
        assert_eq!(format_number(14, "decimal", Digits::Persian), "۱۴");
        assert_eq!(format_number(3, "arabicAbjad", Digits::Persian), "ج");
        assert_eq!(format_number(28, "lowerLetter", Digits::Latin), "bb");
        assert_eq!(format_number(1994, "upperRoman", Digits::Latin), "MCMXCIV");
    }
}
