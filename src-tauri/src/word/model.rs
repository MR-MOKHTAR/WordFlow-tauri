//! The document as the editor sees it.
//!
//! The editor speaks ProseMirror JSON. These types are the same tree in Rust,
//! shared by the Word reader, the Word writer and the PDF maker. A `source` is
//! the number of the XML element that a piece came from.

use serde_json::{Map, Value, json};

/// First and last element of the source, which are the same for most pieces.
pub type Span = (u32, u32);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    Left,
    Center,
    Right,
    Justify,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Block {
    Para(Para),
    List(List),
    Table(Table),
    /// Something the editor shows but cannot edit, such as a table of contents.
    Opaque(Opaque),
    Rule,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Para {
    /// `0` for body text, otherwise the heading level.
    pub heading: u8,
    /// `None` means aligned to the start of the line.
    pub align: Option<Align>,
    pub rtl: Option<bool>,
    pub source: Option<u32>,
    /// The number Word prints before a numbered heading.
    pub label: Option<String>,
    /// CSS for indents, only for display.
    pub look: Option<String>,
    pub inlines: Vec<Inline>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct List {
    pub ordered: bool,
    pub start: u32,
    /// Word's name for the number format, such as `arabicAlpha`.
    pub format: Option<String>,
    /// Word's `numId`.
    pub num: Option<u32>,
    pub items: Vec<Vec<Block>>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Table {
    pub source: Option<u32>,
    pub rtl: Option<bool>,
    pub rows: Vec<Row>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Row {
    pub source: Option<u32>,
    pub cells: Vec<Cell>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Cell {
    /// `Some(0)` marks a cell that only fills a gap in an uneven Word table.
    pub source: Option<u32>,
    pub header: bool,
    pub colspan: u32,
    pub rowspan: u32,
    /// Column widths in pixels, one per spanned column.
    pub widths: Vec<u32>,
    pub fill: Option<String>,
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Opaque {
    pub source: Option<Span>,
    pub kind: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Inline {
    Text(String, Marks),
    Break,
    PageBreak,
    Opaque(Opaque),
    Image(Image),
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Image {
    pub source: Option<Span>,
    /// `<document key>/<part name>` or `media/<file>`.
    pub media: String,
    pub width: u32,
    pub height: u32,
    pub alt: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vert {
    Sub,
    Super,
}

/// What a run looks like. Sizes are in half points, as in Word.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Look {
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub strike: bool,
    pub vert: Option<Vert>,
    pub color: Option<String>,
    pub highlight: Option<String>,
    pub font: Option<String>,
    pub size: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Marks {
    /// Only what differs from the paragraph's own look.
    pub look: Look,
    pub link: Option<String>,
    /// The `w:rPr` that the text had in the Word file.
    pub run: Option<u32>,
    /// Elements around the run, outermost first, such as a tracked insertion.
    pub wraps: Vec<u32>,
}

impl Para {
    pub fn text(&self) -> String {
        self.inlines
            .iter()
            .map(|inline| match inline {
                Inline::Text(text, _) => text.as_str(),
                Inline::Break | Inline::PageBreak => "\n",
                Inline::Opaque(o) => o.label.as_str(),
                Inline::Image(_) => "",
            })
            .collect()
    }

    /// Joins neighbouring text with the same marks, which the editor does too.
    pub fn normalize(&mut self) {
        let mut out: Vec<Inline> = Vec::with_capacity(self.inlines.len());
        for inline in self.inlines.drain(..) {
            match (out.last_mut(), inline) {
                (_, Inline::Text(text, _)) if text.is_empty() => {}
                (Some(Inline::Text(before, a)), Inline::Text(text, b)) if *a == b => before.push_str(&text),
                (_, inline) => out.push(inline),
            }
        }
        self.inlines = out;
    }

    /// Whether the editor changed anything that is stored in the Word file.
    pub fn same_as(&self, other: &Para) -> bool {
        self.heading == other.heading
            && self.align == other.align
            && self.rtl == other.rtl
            && self.inlines.len() == other.inlines.len()
            && self.inlines.iter().zip(&other.inlines).all(|(a, b)| match (a, b) {
                (Inline::Opaque(a), Inline::Opaque(b)) => a.source.is_some() && a.source == b.source,
                (a, b) => a == b,
            })
    }
}

/// Calls `f` for every paragraph, in lists and tables too.
pub fn visit_paras(blocks: &[Block], f: &mut impl FnMut(&Para)) {
    for block in blocks {
        match block {
            Block::Para(para) => f(para),
            Block::List(list) => list.items.iter().for_each(|item| visit_paras(item, f)),
            Block::Table(table) => {
                table.rows.iter().flat_map(|row| &row.cells).for_each(|cell| visit_paras(&cell.blocks, f));
            }
            _ => {}
        }
    }
}

/// Whether two block lists would be stored the same way in a Word file.
pub fn same_blocks(a: &[Block], b: &[Block]) -> bool {
    a.len() == b.len()
        && a.iter().zip(b).all(|(a, b)| match (a, b) {
            (Block::Para(a), Block::Para(b)) => a.source == b.source && a.same_as(b),
            (Block::List(a), Block::List(b)) => {
                a.ordered == b.ordered
                    && a.num == b.num
                    && a.items.len() == b.items.len()
                    && a.items.iter().zip(&b.items).all(|(a, b)| same_blocks(a, b))
            }
            (Block::Table(a), Block::Table(b)) => a.same_as(b),
            (Block::Opaque(a), Block::Opaque(b)) => a.source.is_some() && a.source == b.source,
            (Block::Rule, Block::Rule) => true,
            _ => false,
        })
}

impl Table {
    pub fn same_as(&self, other: &Table) -> bool {
        self.source == other.source
            && self.rtl == other.rtl
            && self.rows.len() == other.rows.len()
            && self.rows.iter().zip(&other.rows).all(|(a, b)| {
                a.source == b.source
                    && a.cells.len() == b.cells.len()
                    && a.cells.iter().zip(&b.cells).all(|(a, b)| a.same_as(b))
            })
    }
}

impl Cell {
    fn same_as(&self, other: &Cell) -> bool {
        self.source == other.source
            && self.header == other.header
            && self.colspan == other.colspan
            && self.rowspan == other.rowspan
            && self.widths == other.widths
            && self.fill == other.fill
            // A filler cell has no source paragraph to compare with.
            && (self.is_gap() && other.is_gap() || same_blocks(&self.blocks, &other.blocks))
    }

    /// An empty cell that only evens out the rows of a Word table.
    pub fn is_gap(&self) -> bool {
        self.source == Some(0) && self.blocks.iter().all(|b| matches!(b, Block::Para(para) if para.inlines.is_empty()))
    }
}

/// Converts between these types and the editor's JSON for one Word file. A
/// reference to a different file, left by copying between notes, is dropped.
pub struct Codec<'a> {
    pub key: &'a str,
}

impl Codec<'_> {
    pub fn doc_to_json(&self, blocks: &[Block]) -> Value {
        json!({ "type": "doc", "content": self.blocks_to_json(blocks) })
    }

    fn blocks_to_json(&self, blocks: &[Block]) -> Vec<Value> {
        let blocks: Vec<Value> = blocks.iter().map(|b| self.block_to_json(b)).collect();
        if blocks.is_empty() {
            return vec![json!({ "type": "paragraph" })];
        }
        blocks
    }

    fn block_to_json(&self, block: &Block) -> Value {
        match block {
            Block::Para(para) => {
                let mut attrs = Map::new();
                if para.heading > 0 {
                    attrs.insert("level".into(), para.heading.into());
                }
                put(&mut attrs, "textAlign", para.align.map(align_name));
                put(&mut attrs, "dir", para.rtl.map(dir_name));
                put(&mut attrs, "source", para.source.map(|id| self.reference(id)));
                put(&mut attrs, "label", para.label.clone());
                put(&mut attrs, "look", para.look.clone());
                let content: Vec<Value> = para.inlines.iter().map(|i| self.inline_to_json(i)).collect();
                node(if para.heading > 0 { "heading" } else { "paragraph" }, attrs, content)
            }
            Block::List(list) => {
                let mut attrs = Map::new();
                if list.ordered {
                    attrs.insert("start".into(), list.start.into());
                    let html_type = match list.format.as_deref() {
                        Some("lowerLetter") => Some("a"),
                        Some("upperLetter") => Some("A"),
                        Some("lowerRoman") => Some("i"),
                        Some("upperRoman") => Some("I"),
                        _ => None,
                    };
                    put(&mut attrs, "type", html_type);
                    put(&mut attrs, "format", list.format.clone());
                }
                put(&mut attrs, "source", list.num.map(|id| self.reference(id)));
                let items =
                    list.items.iter().map(|item| node("listItem", Map::new(), self.blocks_to_json(item))).collect();
                node(if list.ordered { "orderedList" } else { "bulletList" }, attrs, items)
            }
            Block::Table(table) => {
                let mut attrs = Map::new();
                put(&mut attrs, "source", table.source.map(|id| self.reference(id)));
                put(&mut attrs, "dir", table.rtl.map(dir_name));
                let rows = table.rows.iter().map(|row| self.row_to_json(row)).collect();
                node("table", attrs, rows)
            }
            Block::Opaque(opaque) => node("wordBlock", self.opaque_attrs(opaque), vec![]),
            Block::Rule => node("horizontalRule", Map::new(), vec![]),
        }
    }

    fn row_to_json(&self, row: &Row) -> Value {
        let mut attrs = Map::new();
        put(&mut attrs, "source", row.source.map(|id| self.reference(id)));
        let cells = row
            .cells
            .iter()
            .map(|cell| {
                let mut attrs = Map::new();
                attrs.insert("colspan".into(), cell.colspan.into());
                attrs.insert("rowspan".into(), cell.rowspan.into());
                if !cell.widths.is_empty() {
                    attrs.insert("colwidth".into(), json!(cell.widths));
                }
                put(&mut attrs, "source", cell.source.map(|id| self.reference(id)));
                put(&mut attrs, "fill", cell.fill.clone());
                let kind = if cell.header { "tableHeader" } else { "tableCell" };
                node(kind, attrs, self.blocks_to_json(&cell.blocks))
            })
            .collect();
        node("tableRow", attrs, cells)
    }

    fn inline_to_json(&self, inline: &Inline) -> Value {
        match inline {
            Inline::Text(text, marks) => {
                let mut value = json!({ "type": "text", "text": text });
                let marks = self.marks_to_json(marks);
                if !marks.is_empty() {
                    value["marks"] = marks.into();
                }
                value
            }
            Inline::Break => json!({ "type": "hardBreak" }),
            Inline::PageBreak => json!({ "type": "pageBreak" }),
            Inline::Opaque(opaque) => node("wordInline", self.opaque_attrs(opaque), vec![]),
            Inline::Image(image) => {
                let mut attrs = Map::new();
                put(&mut attrs, "source", image.source.map(|span| self.span(span)));
                attrs.insert("media".into(), image.media.clone().into());
                attrs.insert("width".into(), image.width.into());
                attrs.insert("height".into(), image.height.into());
                put(&mut attrs, "alt", Some(image.alt.clone()).filter(|alt| !alt.is_empty()));
                node("image", attrs, vec![])
            }
        }
    }

    fn opaque_attrs(&self, opaque: &Opaque) -> Map<String, Value> {
        let mut attrs = Map::new();
        put(&mut attrs, "source", opaque.source.map(|span| self.span(span)));
        attrs.insert("kind".into(), opaque.kind.clone().into());
        attrs.insert("label".into(), opaque.label.clone().into());
        attrs
    }

    fn marks_to_json(&self, marks: &Marks) -> Vec<Value> {
        let look = &marks.look;
        let mut out = Vec::new();
        let simple = [
            (look.bold, "bold"),
            (look.italic, "italic"),
            (look.underline, "underline"),
            (look.strike, "strike"),
            (look.vert == Some(Vert::Sub), "subscript"),
            (look.vert == Some(Vert::Super), "superscript"),
        ];
        out.extend(simple.iter().filter(|(on, _)| *on).map(|(_, name)| json!({ "type": name })));
        if look.color.is_some() || look.font.is_some() || look.size.is_some() {
            let mut attrs = Map::new();
            put(&mut attrs, "color", look.color.clone());
            put(&mut attrs, "fontFamily", look.font.clone());
            put(&mut attrs, "fontSize", look.size.map(|half| format!("{}pt", half as f32 / 2.0)));
            out.push(json!({ "type": "textStyle", "attrs": attrs }));
        }
        if let Some(color) = &look.highlight {
            out.push(json!({ "type": "highlight", "attrs": { "color": color } }));
        }
        if let Some(href) = &marks.link {
            out.push(json!({ "type": "link", "attrs": { "href": href } }));
        }
        if let Some(run) = marks.run {
            out.push(json!({ "type": "wordRun", "attrs": { "source": self.reference(run) } }));
        }
        if !marks.wraps.is_empty() {
            let ids: Vec<String> = marks.wraps.iter().map(u32::to_string).collect();
            let source = format!("{}:{}", self.key, ids.join("/"));
            out.push(json!({ "type": "wordWrap", "attrs": { "source": source } }));
        }
        out
    }

    fn reference(&self, id: u32) -> String {
        format!("{}:{id}", self.key)
    }

    fn span(&self, (first, last): Span) -> String {
        if first == last { self.reference(first) } else { format!("{}:{first}-{last}", self.key) }
    }

    pub fn doc_from_json(&self, doc: &Value) -> Vec<Block> {
        self.blocks_from_json(doc)
    }

    fn blocks_from_json(&self, parent: &Value) -> Vec<Block> {
        children(parent).iter().filter_map(|n| self.block_from_json(n)).collect()
    }

    fn block_from_json(&self, value: &Value) -> Option<Block> {
        let attrs = &value["attrs"];
        match value["type"].as_str()? {
            kind @ ("paragraph" | "heading") => {
                let rtl = dir_from(attrs);
                let align = align_from(attrs["textAlign"].as_str(), rtl);
                let mut para = Para {
                    heading: if kind == "heading" { attrs["level"].as_u64().unwrap_or(1).clamp(1, 9) as u8 } else { 0 },
                    align,
                    rtl,
                    source: self.id_from(&attrs["source"]),
                    label: None,
                    look: None,
                    inlines: children(value).iter().filter_map(|n| self.inline_from_json(n)).collect(),
                };
                para.normalize();
                Some(Block::Para(para))
            }
            kind @ ("bulletList" | "orderedList") => Some(Block::List(List {
                ordered: kind == "orderedList",
                start: attrs["start"].as_u64().unwrap_or(1) as u32,
                format: string(&attrs["format"]).or_else(|| {
                    let name = match attrs["type"].as_str()? {
                        "a" => "lowerLetter",
                        "A" => "upperLetter",
                        "i" => "lowerRoman",
                        "I" => "upperRoman",
                        _ => return None,
                    };
                    Some(name.to_string())
                }),
                num: self.id_from(&attrs["source"]),
                items: children(value).iter().map(|item| self.blocks_from_json(item)).collect(),
            })),
            "table" => Some(Block::Table(Table {
                source: self.id_from(&attrs["source"]),
                rtl: dir_from(attrs),
                rows: children(value).iter().map(|row| self.row_from_json(row)).collect(),
            })),
            "wordBlock" => Some(Block::Opaque(self.opaque_from(attrs))),
            "horizontalRule" => Some(Block::Rule),
            // An image that stands on its own, as in documents of other editors.
            "image" => {
                Some(Block::Para(Para { inlines: vec![Inline::Image(self.image_from(attrs))], ..Default::default() }))
            }
            _ => None,
        }
    }

    fn row_from_json(&self, row: &Value) -> Row {
        let cells = children(row).iter().map(|cell| {
            let attrs = &cell["attrs"];
            Cell {
                source: self.id_from(&attrs["source"]),
                header: cell["type"] == "tableHeader",
                colspan: attrs["colspan"].as_u64().unwrap_or(1).max(1) as u32,
                rowspan: attrs["rowspan"].as_u64().unwrap_or(1).max(1) as u32,
                widths: attrs["colwidth"]
                    .as_array()
                    .map(|w| w.iter().map(|n| n.as_f64().unwrap_or(0.0).round() as u32).collect())
                    .unwrap_or_default(),
                fill: attrs["fill"].as_str().and_then(css_color),
                blocks: self.blocks_from_json(cell),
            }
        });
        Row { source: self.id_from(&row["attrs"]["source"]), cells: cells.collect() }
    }

    fn inline_from_json(&self, value: &Value) -> Option<Inline> {
        let attrs = &value["attrs"];
        Some(match value["type"].as_str()? {
            "text" => Inline::Text(string(&value["text"])?, self.marks_from_json(value)),
            "hardBreak" => Inline::Break,
            "pageBreak" => Inline::PageBreak,
            "wordInline" => Inline::Opaque(self.opaque_from(attrs)),
            "image" => Inline::Image(self.image_from(attrs)),
            _ => return None,
        })
    }

    fn opaque_from(&self, attrs: &Value) -> Opaque {
        Opaque {
            source: self.span_from(&attrs["source"]),
            kind: string(&attrs["kind"]).unwrap_or_default(),
            label: string(&attrs["label"]).unwrap_or_default(),
        }
    }

    fn image_from(&self, attrs: &Value) -> Image {
        let size = |name: &str| attrs[name].as_f64().unwrap_or(0.0).round() as u32;
        Image {
            source: self.span_from(&attrs["source"]),
            media: string(&attrs["media"]).unwrap_or_default(),
            width: size("width"),
            height: size("height"),
            alt: string(&attrs["alt"]).unwrap_or_default(),
        }
    }

    fn marks_from_json(&self, value: &Value) -> Marks {
        let mut out = Marks::default();
        for mark in value["marks"].as_array().into_iter().flatten() {
            let attrs = &mark["attrs"];
            match mark["type"].as_str().unwrap_or_default() {
                "bold" => out.look.bold = true,
                "italic" => out.look.italic = true,
                "underline" => out.look.underline = true,
                "strike" => out.look.strike = true,
                "subscript" => out.look.vert = Some(Vert::Sub),
                "superscript" => out.look.vert = Some(Vert::Super),
                "textStyle" => {
                    out.look.color = attrs["color"].as_str().and_then(css_color);
                    out.look.font = attrs["fontFamily"].as_str().and_then(css_font);
                    out.look.size = attrs["fontSize"].as_str().and_then(css_size);
                }
                "highlight" => {
                    let color = attrs["color"].as_str().and_then(css_color);
                    out.look.highlight = Some(color.unwrap_or_else(|| "#ffff00".into()));
                }
                "link" => out.link = string(&attrs["href"]),
                "wordRun" => out.run = self.id_from(&attrs["source"]),
                "wordWrap" => {
                    let ids = self.own(&attrs["source"]).unwrap_or_default();
                    out.wraps = ids.split('/').filter_map(|id| id.parse().ok()).collect();
                }
                _ => {}
            }
        }
        out
    }

    /// The part after the key, if the reference belongs to this document.
    fn own<'v>(&self, value: &'v Value) -> Option<&'v str> {
        let (key, rest) = value.as_str()?.split_once(':')?;
        (key == self.key).then_some(rest)
    }

    fn id_from(&self, value: &Value) -> Option<u32> {
        self.own(value)?.parse().ok()
    }

    fn span_from(&self, value: &Value) -> Option<Span> {
        let own = self.own(value)?;
        let (first, last) = own.split_once('-').unwrap_or((own, own));
        Some((first.parse().ok()?, last.parse().ok()?))
    }
}

fn node(kind: &str, attrs: Map<String, Value>, content: Vec<Value>) -> Value {
    let mut value = json!({ "type": kind });
    if !attrs.is_empty() {
        value["attrs"] = attrs.into();
    }
    if !content.is_empty() {
        value["content"] = content.into();
    }
    value
}

fn put(attrs: &mut Map<String, Value>, name: &str, value: Option<impl Into<Value>>) {
    if let Some(value) = value {
        attrs.insert(name.into(), value.into());
    }
}

fn children(value: &Value) -> &[Value] {
    value["content"].as_array().map_or(&[], Vec::as_slice)
}

fn string(value: &Value) -> Option<String> {
    value.as_str().map(str::to_string)
}

fn dir_name(rtl: bool) -> &'static str {
    if rtl { "rtl" } else { "ltr" }
}

fn dir_from(attrs: &Value) -> Option<bool> {
    match attrs["dir"].as_str()? {
        "rtl" => Some(true),
        "ltr" => Some(false),
        _ => None,
    }
}

fn align_name(align: Align) -> &'static str {
    match align {
        Align::Left => "left",
        Align::Center => "center",
        Align::Right => "right",
        Align::Justify => "justify",
    }
}

/// Aligning to the side where the text starts anyway counts as no alignment.
fn align_from(name: Option<&str>, rtl: Option<bool>) -> Option<Align> {
    let align = match name? {
        "left" => Align::Left,
        "right" => Align::Right,
        "center" => Align::Center,
        "justify" => Align::Justify,
        _ => return None,
    };
    match (align, rtl) {
        (Align::Left, Some(false)) | (Align::Right, Some(true)) => None,
        _ => Some(align),
    }
}

/// Reads `#rgb`, `#rrggbb` and `rgb(r, g, b)` as lower-case `#rrggbb`.
pub fn css_color(text: &str) -> Option<String> {
    let text = text.trim().to_ascii_lowercase();
    if let Some(hex) = text.strip_prefix('#') {
        let hex = match hex.len() {
            3 => hex.chars().flat_map(|c| [c, c]).collect(),
            6 | 8 => hex[..6].to_string(),
            _ => return None,
        };
        return hex.chars().all(|c| c.is_ascii_hexdigit()).then(|| format!("#{hex}"));
    }
    let inner = text.strip_prefix("rgb")?.trim_start_matches('a').strip_prefix('(')?;
    let mut parts = inner.trim_end_matches(')').split([',', ' ', '/']).filter(|p| !p.is_empty());
    let mut channel = || parts.next()?.parse::<f32>().ok().map(|n| n.round().clamp(0.0, 255.0) as u8);
    Some(format!("#{:02x}{:02x}{:02x}", channel()?, channel()?, channel()?))
}

/// The first family of a CSS font list.
fn css_font(text: &str) -> Option<String> {
    let family = text.split(',').next()?.trim().trim_matches(['"', '\'']);
    (!family.is_empty()).then(|| family.to_string())
}

fn css_size(text: &str) -> Option<u32> {
    let text = text.trim();
    let number: f32 = text.trim_end_matches(|c: char| c.is_ascii_alphabetic()).parse().ok()?;
    let points = if text.ends_with("px") { number * 0.75 } else { number };
    (points > 0.0).then_some((points * 2.0).round() as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_round_trip_keeps_everything() {
        let marks = Marks {
            look: Look {
                bold: true,
                vert: Some(Vert::Super),
                color: Some("#c00000".into()),
                font: Some("B Nazanin".into()),
                size: Some(27),
                highlight: Some("#ffff00".into()),
                ..Default::default()
            },
            link: Some("https://example.com".into()),
            run: Some(7),
            wraps: vec![3, 5],
        };
        let para = Block::Para(Para {
            heading: 2,
            align: Some(Align::Center),
            rtl: Some(true),
            source: Some(4),
            inlines: vec![
                Inline::Text("سلام".into(), marks),
                Inline::Break,
                Inline::Opaque(Opaque { source: Some((8, 12)), kind: "field".into(), label: "۱".into() }),
            ],
            ..Default::default()
        });
        let list = Block::List(List {
            ordered: true,
            start: 3,
            format: Some("arabicAlpha".into()),
            num: Some(2),
            items: vec![vec![para.clone()]],
        });
        let codec = Codec { key: "abc" };
        let json = codec.doc_to_json(&[para.clone(), list.clone()]);
        assert_eq!(codec.doc_from_json(&json), vec![para, list]);
    }

    #[test]
    fn references_to_another_file_are_dropped() {
        let para = Block::Para(Para { source: Some(4), ..Default::default() });
        let json = Codec { key: "abc" }.doc_to_json(&[para]);
        let Block::Para(read) = &Codec { key: "xyz" }.doc_from_json(&json)[0] else {
            panic!("a paragraph stays a paragraph")
        };
        assert_eq!(read.source, None);
    }

    #[test]
    fn reads_css_values() {
        assert_eq!(css_color("rgb(192, 0, 0)").as_deref(), Some("#c00000"));
        assert_eq!(css_color("#FA0").as_deref(), Some("#ffaa00"));
        assert_eq!(css_color("inherit"), None);
        assert_eq!(css_size("13.5pt"), Some(27));
        assert_eq!(css_size("16px"), Some(24));
        assert_eq!(css_font("\"B Nazanin\", serif").as_deref(), Some("B Nazanin"));
    }
}
