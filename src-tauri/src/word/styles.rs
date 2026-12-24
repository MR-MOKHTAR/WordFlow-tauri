//! Styles, theme fonts and the look that results from them.

use std::collections::HashMap;

use super::model::{Align, Look, Marks, Vert};
use super::package::Package;
use super::xml::Element;

/// The size of text in Word when a file names none, in half points.
pub const DEFAULT_SIZE: u32 = 20;

#[derive(Debug, Default)]
pub struct Styles {
    styles: HashMap<String, Style>,
    default_paragraph: Option<String>,
    default_run: Option<Element>,
    default_para: Option<Element>,
    theme: Theme,
}

#[derive(Debug)]
pub struct Style {
    pub id: String,
    /// Lower-case name. Word translates ids but never the built-in names.
    pub name: String,
    pub kind: String,
    pub based_on: Option<String>,
    pub element: Element,
}

#[derive(Debug, Default)]
struct Theme {
    major: ThemeFonts,
    minor: ThemeFonts,
}

#[derive(Debug, Default)]
struct ThemeFonts {
    latin: Option<String>,
    complex: Option<String>,
}

/// The parts of `w:pPr` that matter outside of Word. Lengths are in points.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ParaLook {
    pub align: Option<Align>,
    pub rtl: bool,
    pub start: f32,
    pub end: f32,
    /// Negative for a hanging indent.
    pub first: f32,
    pub before: f32,
    pub after: f32,
    pub line: Line,
    pub contextual: bool,
    pub page_break_before: bool,
    pub keep_next: bool,
    pub fill: Option<String>,
    /// Lines above and below the paragraph.
    pub borders: (bool, bool),
    /// `numId` and level.
    pub num: Option<(u32, u8)>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Line {
    /// Multiple of the font's own line height.
    Factor(f32),
    AtLeast(f32),
    Exactly(f32),
}

impl Default for Line {
    fn default() -> Self {
        Line::Factor(1.0)
    }
}

impl Styles {
    pub fn read(package: &Package) -> Styles {
        let mut out = Styles::default();
        if let Some(doc) = package.related("theme").and_then(|name| package.xml(&name)) {
            out.theme = Theme {
                major: ThemeFonts::read(doc.root.find("a:majorFont")),
                minor: ThemeFonts::read(doc.root.find("a:minorFont")),
            };
        }
        let Some(doc) = package.related("styles").and_then(|name| package.xml(&name)) else {
            return out;
        };
        if let Some(defaults) = doc.root.child("w:docDefaults") {
            out.default_run = defaults.child("w:rPrDefault").and_then(|el| el.child("w:rPr")).cloned();
            out.default_para = defaults.child("w:pPrDefault").and_then(|el| el.child("w:pPr")).cloned();
        }
        for el in doc.root.elements().filter(|el| el.name == "w:style") {
            let Some(id) = el.attr("w:styleId") else { continue };
            let kind = el.attr("w:type").unwrap_or_else(|| "paragraph".into());
            if kind == "paragraph" && is_on(el.attr("w:default").as_deref(), false) {
                out.default_paragraph = Some(id.clone());
            }
            let style = Style {
                id: id.clone(),
                name: el.child_val("w:name").unwrap_or_default().to_lowercase(),
                kind,
                based_on: el.child_val("w:basedOn"),
                element: el.clone(),
            };
            out.styles.insert(id, style);
        }
        out
    }

    pub fn id_by_name(&self, kind: &str, name: &str) -> Option<&str> {
        self.styles.values().find(|style| style.kind == kind && style.name == name).map(|style| style.id.as_str())
    }

    /// A style followed by the ones it is based on.
    fn chain(&self, id: Option<&str>) -> Vec<&Style> {
        let mut out: Vec<&Style> = Vec::new();
        let mut next = id.and_then(|id| self.styles.get(id));
        while let Some(style) = next {
            // A broken file can have a circle here.
            if out.iter().any(|seen| seen.id == style.id) {
                break;
            }
            out.push(style);
            next = style.based_on.as_deref().and_then(|id| self.styles.get(id));
        }
        out
    }

    fn paragraph_chain(&self, id: Option<&str>) -> Vec<&Style> {
        let known = id.filter(|id| self.styles.contains_key(*id));
        self.chain(known.or(self.default_paragraph.as_deref()))
    }

    /// The heading level of a paragraph style, or `0`.
    pub fn heading_level(&self, id: Option<&str>) -> u8 {
        self.paragraph_chain(id)
            .iter()
            .find_map(|style| style.name.strip_prefix("heading ")?.trim().parse().ok())
            .filter(|level| (1..=9).contains(level))
            .unwrap_or(0)
    }

    /// The look of body text, and then of each of the first six heading levels.
    /// `None` for levels that the file has no style for.
    pub fn base_looks(&self, complex: bool) -> Vec<Option<Look>> {
        let heading = |level| {
            let style = self.id_by_name("paragraph", &format!("heading {level}"))?;
            Some(self.look(None, Some(style), complex))
        };
        [Some(self.look(None, None, complex))].into_iter().chain((1..=6).map(heading)).collect()
    }

    /// The table properties of a table style, nearest style first.
    pub fn table_properties(&self, id: Option<&str>) -> Vec<&Element> {
        self.chain(id).iter().filter_map(|style| style.element.child("w:tblPr")).collect()
    }

    /// What a run looks like with all styles applied. `complex` selects the
    /// settings that Word uses for right-to-left scripts.
    pub fn look(&self, properties: Option<&Element>, paragraph_style: Option<&str>, complex: bool) -> Look {
        let run_style = properties.and_then(|el| el.child_val("w:rStyle"));
        let run_layers = |chain: Vec<&Style>| -> Vec<Element> {
            chain.iter().rev().filter_map(|style| style.element.child("w:rPr").cloned()).collect()
        };
        let paragraph = run_layers(self.paragraph_chain(paragraph_style));
        let character = run_layers(self.chain(run_style.as_deref()));

        // Bold and italic in a character style switch the paragraph style's off.
        let toggle = |name: &str| -> bool {
            let last = |layers: &[Element]| layers.iter().rev().find_map(|el| flag(el, name));
            if let Some(direct) = properties.and_then(|el| flag(el, name)) {
                return direct;
            }
            let styled = last(&paragraph).unwrap_or(false) != last(&character).unwrap_or(false);
            styled || self.default_run.as_ref().and_then(|el| flag(el, name)).unwrap_or(false)
        };
        let mut look = Look {
            bold: toggle(if complex { "w:bCs" } else { "w:b" }),
            italic: toggle(if complex { "w:iCs" } else { "w:i" }),
            strike: toggle("w:strike") || toggle("w:dstrike"),
            ..Default::default()
        };

        let layers = self.default_run.iter().chain(&paragraph).chain(&character).chain(properties);
        for layer in layers {
            if let Some(val) = layer.child("w:u").map(|el| el.attr("w:val").unwrap_or_else(|| "single".into())) {
                look.underline = val != "none";
            }
            if let Some(val) = layer.child_val("w:vertAlign") {
                look.vert = match val.as_str() {
                    "superscript" => Some(Vert::Super),
                    "subscript" => Some(Vert::Sub),
                    _ => None,
                };
            }
            if let Some(val) = layer.child_val("w:color") {
                look.color = color(&val).filter(|c| c != "#000000");
            }
            if let Some(val) = layer.child("w:shd").and_then(|el| el.attr("w:fill")) {
                look.highlight = color(&val).filter(|c| c != "#ffffff");
            }
            if let Some(val) = layer.child_val("w:highlight") {
                look.highlight = highlight_color(&val).map(str::to_string);
            }
            if let Some(fonts) = layer.child("w:rFonts")
                && let Some(font) = self.font(fonts, complex)
            {
                look.font = Some(font);
            }
            if let Some(val) = layer.child_val(if complex { "w:szCs" } else { "w:sz" }) {
                look.size = val.parse::<f32>().ok().map(|n| n.round() as u32);
            }
        }
        look
    }

    fn font(&self, fonts: &Element, complex: bool) -> Option<String> {
        let (theme, plain) = if complex { ("w:cstheme", "w:cs") } else { ("w:asciiTheme", "w:ascii") };
        let themed = fonts.attr(theme).and_then(|name| {
            let set = if name.starts_with("major") { &self.theme.major } else { &self.theme.minor };
            if complex { set.complex.clone() } else { set.latin.clone() }
        });
        themed.or_else(|| fonts.attr(plain)).filter(|name| !name.is_empty())
    }

    /// The marks that the editor shows for a run: only what differs from body
    /// text, or from the heading's own style inside a heading. It shows links in
    /// its own way, so their colour and underline are left out.
    pub fn marks(
        &self,
        properties: Option<&Element>,
        paragraph_style: Option<&str>,
        complex: bool,
        link: bool,
    ) -> Marks {
        let reference = if self.heading_level(paragraph_style) > 0 { paragraph_style } else { None };
        let base = self.look(None, reference, complex);
        let own = self.look(properties, paragraph_style, complex);
        let differs = |own: Option<String>, base: Option<String>| if own == base { None } else { own };
        Marks {
            look: Look {
                bold: own.bold && !base.bold,
                italic: own.italic && !base.italic,
                underline: own.underline && !base.underline && !link,
                strike: own.strike && !base.strike,
                vert: own.vert.filter(|vert| Some(*vert) != base.vert),
                color: differs(own.color, base.color).filter(|_| !link),
                highlight: differs(own.highlight, base.highlight),
                font: differs(own.font, base.font),
                size: own.size.filter(|size| Some(*size) != base.size),
            },
            ..Default::default()
        }
    }

    /// What a run looks like after the editor changed its marks.
    pub fn edited(
        &self,
        marks: &Marks,
        properties: Option<&Element>,
        paragraph_style: Option<&str>,
        complex: bool,
    ) -> Look {
        let own = self.look(properties, paragraph_style, complex);
        let old = self.marks(properties, paragraph_style, complex, marks.link.is_some()).look;
        let plain = self.look(None, paragraph_style, complex);
        let new = marks.look.clone();
        let pick = |own: Option<String>, old: Option<String>, new: Option<String>, plain: Option<String>| {
            if old == new { own } else { new.or(plain) }
        };
        Look {
            bold: if old.bold == new.bold { own.bold } else { new.bold },
            italic: if old.italic == new.italic { own.italic } else { new.italic },
            underline: if old.underline == new.underline { own.underline } else { new.underline },
            strike: if old.strike == new.strike { own.strike } else { new.strike },
            vert: if old.vert == new.vert { own.vert } else { new.vert },
            color: pick(own.color, old.color, new.color, plain.color),
            highlight: pick(own.highlight, old.highlight, new.highlight, None),
            font: pick(own.font, old.font, new.font, plain.font),
            size: if old.size == new.size { own.size } else { new.size.or(plain.size) },
        }
    }

    /// Paragraph settings with all styles applied. `numbering` looks up the
    /// indents that a list level adds between the style and the paragraph.
    pub fn paragraph(&self, properties: Option<&Element>, numbering: impl Fn(u32, u8) -> Option<Element>) -> ParaLook {
        self.paragraph_in(None, properties, numbering)
    }

    /// The same inside a table whose style has paragraph settings too.
    pub fn paragraph_in(
        &self,
        table_style: Option<&str>,
        properties: Option<&Element>,
        numbering: impl Fn(u32, u8) -> Option<Element>,
    ) -> ParaLook {
        let style = properties.and_then(|el| el.child_val("w:pStyle"));
        let chain = self.paragraph_chain(style.as_deref());
        let mut out = ParaLook::default();
        let layers = self
            .default_para
            .iter()
            .chain(self.chain(table_style).into_iter().rev().filter_map(|style| style.element.child("w:pPr")))
            .chain(chain.iter().rev().filter_map(|style| style.element.child("w:pPr")))
            .chain(properties);
        let layers: Vec<&Element> = layers.collect();
        for layer in &layers {
            if let Some(num) = layer.child("w:numPr") {
                let id = num.child_val("w:numId").and_then(|v| v.parse().ok());
                let level = num.child_val("w:ilvl").and_then(|v| v.parse().ok());
                let (old_id, old_level) = out.num.unwrap_or((0, 0));
                out.num = Some((id.unwrap_or(old_id), level.unwrap_or(old_level)));
            }
        }
        out.num = out.num.filter(|(id, _)| *id != 0);
        let level = out.num.and_then(|(id, level)| numbering(id, level));
        let direct = properties.is_some() as usize;
        let (styled, own) = layers.split_at(layers.len() - direct);
        for layer in styled.iter().copied().chain(level.as_ref()).chain(own.iter().copied()) {
            apply_paragraph(&mut out, layer);
        }
        out
    }
}

fn apply_paragraph(out: &mut ParaLook, layer: &Element) {
    if let Some(rtl) = flag(layer, "w:bidi") {
        out.rtl = rtl;
    }
    if let Some(val) = layer.child_val("w:jc") {
        out.align = match val.as_str() {
            "center" => Some(Align::Center),
            "both" | "distribute" | "lowKashida" | "mediumKashida" | "highKashida" | "thaiDistribute" => {
                Some(Align::Justify)
            }
            // Word means the start of the line when it says "left". The end is
            // stored here as "right" and turned around below for the reader.
            "right" | "end" => Some(Align::Right),
            _ => None,
        };
    }
    if let Some(ind) = layer.child("w:ind") {
        let get = |names: [&str; 2]| names.iter().find_map(|n| ind.attr(n)).and_then(|v| twips(&v));
        if let Some(v) = get(["w:start", "w:left"]) {
            out.start = v;
        }
        if let Some(v) = get(["w:end", "w:right"]) {
            out.end = v;
        }
        if let Some(v) = ind.attr("w:firstLine").and_then(|v| twips(&v)) {
            out.first = v;
        }
        if let Some(v) = ind.attr("w:hanging").and_then(|v| twips(&v)) {
            out.first = -v;
        }
    }
    if let Some(spacing) = layer.child("w:spacing") {
        let get = |name: &str| spacing.attr(name).and_then(|v| twips(&v));
        if let Some(v) = get("w:before") {
            out.before = v;
        }
        if let Some(v) = get("w:after") {
            out.after = v;
        }
        // "Auto" is what web pages get: about one line of space.
        if is_on(spacing.attr("w:beforeAutospacing").as_deref(), false) {
            out.before = 14.0;
        }
        if is_on(spacing.attr("w:afterAutospacing").as_deref(), false) {
            out.after = 14.0;
        }
        if let Some(v) = get("w:line") {
            out.line = match spacing.attr("w:lineRule").as_deref() {
                Some("exact") => Line::Exactly(v),
                Some("atLeast") => Line::AtLeast(v),
                _ => Line::Factor(v / 12.0),
            };
        }
    }
    if let Some(on) = flag(layer, "w:contextualSpacing") {
        out.contextual = on;
    }
    if let Some(on) = flag(layer, "w:pageBreakBefore") {
        out.page_break_before = on;
    }
    if let Some(on) = flag(layer, "w:keepNext") {
        out.keep_next = on;
    }
    if let Some(val) = layer.child("w:shd").and_then(|el| el.attr("w:fill")) {
        out.fill = color(&val).filter(|c| c != "#ffffff");
    }
    if let Some(borders) = layer.child("w:pBdr") {
        let line = |name: &str| borders.child_val(name).is_some_and(|val| val != "none" && val != "nil");
        out.borders = (line("w:top"), line("w:bottom"));
    }
}

impl ParaLook {
    /// The alignment as seen on the page: Word's "right" is the end of the
    /// line, which in a right-to-left paragraph is on the left.
    pub fn visible_align(&self) -> Option<Align> {
        match self.align {
            Some(Align::Right) if self.rtl => Some(Align::Left),
            other => other,
        }
    }
}

impl ThemeFonts {
    fn read(el: Option<&Element>) -> ThemeFonts {
        let Some(el) = el else {
            return ThemeFonts::default();
        };
        let face = |el: &Element| el.attr("typeface").filter(|name| !name.is_empty());
        let arabic = el.elements().find(|font| font.name == "a:font" && font.attr("script").as_deref() == Some("Arab"));
        ThemeFonts {
            latin: el.child("a:latin").and_then(face),
            complex: el.child("a:cs").and_then(face).or_else(|| arabic.and_then(face)),
        }
    }
}

/// An on/off property: missing, or present with an optional value.
pub fn flag(parent: &Element, name: &str) -> Option<bool> {
    parent.child(name).map(|el| is_on(el.attr("w:val").as_deref(), true))
}

pub fn is_on(value: Option<&str>, missing: bool) -> bool {
    value.map_or(missing, |v| !matches!(v, "0" | "false" | "off"))
}

/// Twentieths of a point, or a length with a unit, in points.
pub fn twips(value: &str) -> Option<f32> {
    if let Ok(number) = value.parse::<f32>() {
        return Some(number / 20.0);
    }
    let (number, unit) = value.split_at(value.len().checked_sub(2)?);
    let factor = match unit {
        "pt" => 1.0,
        "in" => 72.0,
        "cm" => 72.0 / 2.54,
        "mm" => 72.0 / 25.4,
        "pc" => 12.0,
        _ => return None,
    };
    number.parse::<f32>().ok().map(|n| n * factor)
}

pub fn color(value: &str) -> Option<String> {
    let valid = value.len() == 6 && value.chars().all(|c| c.is_ascii_hexdigit());
    valid.then(|| format!("#{}", value.to_lowercase()))
}

const HIGHLIGHTS: [(&str, &str); 15] = [
    ("yellow", "#ffff00"),
    ("green", "#00ff00"),
    ("cyan", "#00ffff"),
    ("magenta", "#ff00ff"),
    ("blue", "#0000ff"),
    ("red", "#ff0000"),
    ("darkBlue", "#000080"),
    ("darkCyan", "#008080"),
    ("darkGreen", "#008000"),
    ("darkMagenta", "#800080"),
    ("darkRed", "#800000"),
    ("darkYellow", "#808000"),
    ("darkGray", "#808080"),
    ("lightGray", "#c0c0c0"),
    ("black", "#000000"),
];

pub fn highlight_color(name: &str) -> Option<&'static str> {
    HIGHLIGHTS.iter().find(|(n, _)| *n == name).map(|(_, c)| *c)
}

/// Word has only these colours for its marker; any other becomes shading.
pub fn highlight_name(color: &str) -> Option<&'static str> {
    HIGHLIGHTS.iter().find(|(_, c)| *c == color).map(|(n, _)| *n)
}

pub fn is_rtl_char(c: char) -> bool {
    matches!(c, '\u{0590}'..='\u{08FF}' | '\u{FB1D}'..='\u{FDFF}' | '\u{FE70}'..='\u{FEFC}')
        // Digits and the marks shared with Latin text have no direction of their own.
        && !matches!(c, '\u{0660}'..='\u{0669}' | '\u{06F0}'..='\u{06F9}')
}

/// Whether Word picks the complex-script settings for this run.
pub fn is_complex(properties: Option<&Element>, text: &str) -> bool {
    properties.is_some_and(|el| flag(el, "w:rtl").unwrap_or(false) || flag(el, "w:cs").unwrap_or(false))
        || text.chars().any(is_rtl_char)
}

/// The name that a font of the app has where it is installed.
pub fn installed_name(font: &str) -> &str {
    match font {
        "Vazir" => "Vazirmatn",
        "Amiri fa" => "Amiri",
        other => other,
    }
}
