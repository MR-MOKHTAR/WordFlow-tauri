//! Reads a Word file into the editor's document.
//!
//! What the editor can edit becomes paragraphs, lists, tables, images and
//! marks. Everything else (fields, equations, shapes, notes) becomes a small
//! piece that shows its text and points at its XML, so that it can be moved or
//! deleted but never damaged.

use std::collections::{HashMap, HashSet};

use super::model::*;
use super::numbering::{Counters, Digits, Numbering};
use super::package::{Package, Relationship};
use super::styles::{Styles, color, flag, is_complex, twips};
use super::xml::{Document, Element};

/// The highest heading level that HTML has.
const MAX_HEADING: u8 = 6;
const EMU_PER_PIXEL: f64 = 9525.0;

pub struct WordDoc {
    /// Names this file in every reference that the editor keeps.
    pub key: String,
    pub package: Package,
    pub main: Part,
    pub styles: Styles,
    pub numbering: Numbering,
    pub digits: Digits,
    /// The first `w:rPr` with the same content, for every one in the document.
    runs: HashMap<u32, u32>,
    /// Those of them that only links have.
    link_runs: HashSet<u32>,
}

/// An XML part that has text in it, with its relationships.
pub struct Part {
    pub document: Document,
    pub rels: HashMap<String, Relationship>,
}

/// Where a list paragraph stands in the editor's nested lists.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Place {
    pub num: Option<u32>,
    pub depth: u8,
    pub ordered: bool,
}

pub struct Imported {
    pub blocks: Vec<Block>,
    pub places: HashMap<u32, Place>,
}

struct Item {
    num: u32,
    level: u8,
    ordered: bool,
    format: String,
    value: i32,
    para: Para,
}

/// What surrounds a run inside its paragraph.
#[derive(Clone, Default)]
struct Around {
    style: Option<String>,
    link: Option<String>,
    wraps: Vec<u32>,
}

impl Part {
    pub fn read(package: &Package, name: &str) -> Result<Part, String> {
        let bytes = package.part(name).ok_or_else(|| format!("{name} is missing"))?;
        let rels = package.relationships(name).into_iter().map(|rel| (rel.id.clone(), rel)).collect();
        Ok(Part { document: Document::parse(&bytes)?, rels })
    }

    pub fn index(&self) -> HashMap<u32, &Element> {
        let mut out = HashMap::new();
        self.document.root.walk(&mut |el| {
            out.insert(el.id, el);
        });
        out
    }
}

impl WordDoc {
    pub fn read(key: &str, bytes: Vec<u8>) -> Result<WordDoc, String> {
        let package = Package::read(bytes)?;
        let main = Part::read(&package, &package.main)?;
        if main.document.root.child("w:body").is_none() {
            return Err("this is not a Word document".into());
        }
        let mut runs = HashMap::new();
        let mut first_by_content: HashMap<String, u32> = HashMap::new();
        let (mut in_links, mut elsewhere) = (HashSet::new(), HashSet::new());
        main.document.root.walk(&mut |parent| {
            for properties in parent.elements().filter(|el| el.name == "w:r").filter_map(|el| el.child("w:rPr")) {
                let first = *first_by_content.entry(properties.to_xml()).or_insert(properties.id);
                runs.insert(properties.id, first);
                let used = if parent.name == "w:hyperlink" { &mut in_links } else { &mut elsewhere };
                used.insert(first);
            }
        });
        Ok(WordDoc {
            key: key.to_string(),
            styles: Styles::read(&package),
            numbering: Numbering::read(&package),
            digits: digits_of(&main.document.root),
            package,
            main,
            runs,
            link_runs: in_links.difference(&elsewhere).copied().collect(),
        })
    }

    /// Look up the original annotation by the same XML node id as the editor.
    /// Keep the text outside the editable HTML, including for previously imported notes.
    pub fn annotations(&self) -> HashMap<String, String> {
        let mut result = HashMap::new();
        for (reference, kind, part) in [
            ("w:footnoteReference", "w:footnote", "footnotes"),
            ("w:endnoteReference", "w:endnote", "endnotes"),
            ("w:commentReference", "w:comment", "comments"),
        ] {
            let Some(rel) = self.main.rels.values().find(|r| r.kind == part && !r.external) else { continue };
            let Some(xml) = self.package.xml(&rel.target) else { continue };
            let mut texts = HashMap::new();
            for entry in xml.root.elements().filter(|e| e.name == kind) {
                if let Some(id) = entry.attr("w:id") {
                    let text = visible_lines(entry).join("\n");
                    if !text.trim().is_empty() {
                        texts.insert(id, text.trim().to_owned());
                    }
                }
            }
            self.body().walk(&mut |node| {
                if node.name == reference
                    && let Some(id) = node.attr("w:id")
                    && let Some(text) = texts.get(&id)
                {
                    result.insert(format!("{}:{}", self.key, node.id), text.clone());
                }
            });
        }
        result
    }

    pub fn body(&self) -> &Element {
        self.main.document.root.child("w:body").expect("checked when the file was read")
    }

    /// The source of the formatting of a text. Words that were typed right after
    /// a link carry its source, but should not look like a link.
    pub fn run_source(&self, marks: &Marks) -> Option<u32> {
        marks.run.filter(|id| marks.link.is_some() || !self.link_runs.contains(id))
    }

    pub fn import(&self) -> Imported {
        Reader::new(self, &self.main).read(self.body())
    }
}

fn digits_of(root: &Element) -> Digits {
    let mut texts = Vec::new();
    root.walk(&mut |el| {
        if el.name == "w:t" {
            texts.push(el.text());
        }
    });
    Digits::of(texts.iter().map(String::as_str))
}

pub struct Reader<'a> {
    doc: &'a WordDoc,
    part: &'a Part,
    counters: Counters,
    places: HashMap<u32, Place>,
    footnotes: i32,
    endnotes: i32,
}

impl<'a> Reader<'a> {
    pub fn new(doc: &'a WordDoc, part: &'a Part) -> Self {
        Reader { doc, part, counters: Counters::default(), places: HashMap::new(), footnotes: 0, endnotes: 0 }
    }

    pub fn read(mut self, parent: &Element) -> Imported {
        let blocks = self.blocks(parent);
        Imported { blocks, places: self.places }
    }

    fn blocks(&mut self, parent: &Element) -> Vec<Block> {
        let mut sources = Vec::new();
        flatten_blocks(parent, &mut sources);
        let mut out = Vec::new();
        let mut items: Vec<Item> = Vec::new();
        let mut at = 0;
        while at < sources.len() {
            let el = sources[at];
            let (block, used) = match self.long_field(&sources[at..]) {
                Some(count) => (self.opaque_blocks(&sources[at..at + count]), count),
                None => match el.name.as_str() {
                    "w:p" => match self.paragraph(el) {
                        (para, Some(info)) => {
                            items.push(Item { para, ..info });
                            at += 1;
                            continue;
                        }
                        (para, None) => (Block::Para(para), 1),
                    },
                    "w:tbl" => (Block::Table(self.table(el)), 1),
                    _ => (self.opaque_blocks(&sources[at..at + 1]), 1),
                },
            };
            self.flush_list(&mut items, &mut out);
            out.push(block);
            at += used;
        }
        self.flush_list(&mut items, &mut out);
        out
    }

    /// The number of blocks that a field starting in the first one spans, if
    /// it does not end there. Tables of contents and bibliographies do this.
    fn long_field(&self, blocks: &[&Element]) -> Option<usize> {
        let mut open = field_balance(blocks[0]);
        if open <= 0 {
            return None;
        }
        for (at, block) in blocks.iter().enumerate().skip(1) {
            open += field_balance(block);
            if open <= 0 {
                return Some(at + 1);
            }
        }
        None
    }

    fn opaque_blocks(&self, blocks: &[&Element]) -> Block {
        let lines: Vec<String> = blocks.iter().flat_map(|el| visible_lines(el)).collect();
        let instruction = blocks.iter().map(|el| field_code(el)).collect::<String>();
        let toc = instruction.trim_start().starts_with("TOC");
        Block::Opaque(Opaque {
            source: Some((blocks[0].id, blocks[blocks.len() - 1].id)),
            kind: if toc { "toc" } else { "block" }.into(),
            label: lines.join("\n"),
        })
    }

    fn flush_list(&mut self, items: &mut Vec<Item>, out: &mut Vec<Block>) {
        if !items.is_empty() {
            let items: Vec<Item> = std::mem::take(items);
            self.nest(items, 0, out);
        }
    }

    /// Word stores a level with every item; the editor nests lists instead.
    fn nest(&mut self, items: Vec<Item>, depth: u8, out: &mut Vec<Block>) {
        let mut items = items.into_iter().peekable();
        let mut last: Option<(u32, i32)> = None;
        while let Some(item) = items.next() {
            let mut deeper = Vec::new();
            while let Some(next) = items.next_if(|next| next.level > item.level) {
                deeper.push(next);
            }
            if let Some(source) = item.para.source {
                self.places.insert(source, Place { num: Some(item.num), depth, ordered: item.ordered });
            }
            let continues =
                last.is_some_and(|(num, value)| num == item.num && (!item.ordered || value + 1 == item.value));
            let same_kind = matches!(
                out.last(),
                Some(Block::List(list)) if list.ordered == item.ordered
                    && list.format.as_deref().is_none_or(|f| f == item.format)
            );
            if !(continues && same_kind) {
                out.push(Block::List(List {
                    ordered: item.ordered,
                    start: item.value.max(0) as u32,
                    format: item.ordered.then(|| item.format.clone()),
                    num: Some(item.num),
                    items: Vec::new(),
                }));
            }
            last = Some((item.num, item.value));
            let mut blocks = vec![Block::Para(item.para)];
            if !deeper.is_empty() {
                self.nest(deeper, depth + 1, &mut blocks);
            }
            if let Some(Block::List(list)) = out.last_mut() {
                list.items.push(blocks);
            }
        }
    }

    /// Reads one paragraph. The second value is set when it is a list item;
    /// its own `para` is empty and gets replaced by the caller.
    fn paragraph(&mut self, el: &Element) -> (Para, Option<Item>) {
        let doc = self.doc;
        let properties = el.child("w:pPr");
        let style = properties.and_then(|el| el.child_val("w:pStyle"));
        let look = doc.styles.paragraph(properties, |num, level| doc.numbering.level(num, level)?.properties.clone());
        let mut para = Para {
            heading: doc.styles.heading_level(style.as_deref()).min(MAX_HEADING),
            align: look.visible_align(),
            rtl: Some(look.rtl),
            source: Some(el.id),
            ..Default::default()
        };
        self.inlines(el, &Around { style, ..Default::default() }, &mut para.inlines);
        para.normalize();

        let mut item = None;
        if let Some((num, level)) = look.num {
            let digits = if look.rtl { doc.digits } else { Digits::Latin };
            let format = doc.numbering.level(num, level).map(|l| l.format.clone()).unwrap_or_default();
            if let Some((value, label)) = doc.numbering.next(&mut self.counters, num, level, digits) {
                if para.heading > 0 {
                    para.label = Some(label).filter(|label| !label.is_empty());
                } else if !label.is_empty() {
                    let ordered = format != "bullet";
                    item = Some(Item { num, level, ordered, format, value, para: Para::default() });
                }
            }
        }
        if item.is_none() && (look.start != 0.0 || look.first != 0.0) {
            para.look = Some(format!("margin-inline-start:{}pt;text-indent:{}pt", look.start.max(0.0), look.first));
        }
        (para, item)
    }

    fn inlines(&mut self, parent: &Element, around: &Around, out: &mut Vec<Inline>) {
        let children: Vec<&Element> = parent.elements().collect();
        let mut at = 0;
        while at < children.len() {
            let el = children[at];
            at += 1;
            let inside = || {
                let mut around = around.clone();
                around.wraps.push(el.id);
                around
            };
            match el.name.as_str() {
                "w:r" if field_balance(el) > 0 => {
                    let mut open = field_balance(el);
                    let mut end = at;
                    while open > 0 && end < children.len() {
                        open += field_balance(children[end]);
                        end += 1;
                    }
                    if open > 0 {
                        // The field ends in another paragraph, or never.
                        end = at;
                    }
                    let runs = &children[at - 1..end];
                    let label = runs.iter().flat_map(|el| visible_lines(el)).collect::<String>();
                    out.push(opaque("field", (el.id, runs[runs.len() - 1].id), label));
                    at = end;
                }
                "w:r" if el.elements().any(|c| matches!(c.name.as_str(), "w:fldChar" | "w:instrText")) => {
                    out.push(opaque("field", (el.id, el.id), String::new()));
                }
                "w:r" => self.run(el, around, out),
                "w:hyperlink" => {
                    let mut around = around.clone();
                    around.link = self.href(el);
                    self.inlines(el, &around, out);
                }
                "w:ins" | "w:moveTo" | "w:smartTag" | "w:customXml" | "w:bdo" | "w:dir" => {
                    self.inlines(el, &inside(), out);
                }
                "w:sdt" => {
                    if let Some(content) = el.child("w:sdtContent") {
                        self.inlines(content, &inside(), out);
                    }
                }
                "w:del" | "w:moveFrom" => {
                    out.push(opaque("deleted", (el.id, el.id), deleted_text(el)));
                }
                "w:fldSimple" => {
                    out.push(opaque("field", (el.id, el.id), visible_lines(el).concat()));
                }
                "m:oMath" | "m:oMathPara" => {
                    out.push(opaque("math", (el.id, el.id), math_text(el)));
                }
                // Marks without content; the writer puts them back by position.
                "w:pPr"
                | "w:proofErr"
                | "w:bookmarkStart"
                | "w:bookmarkEnd"
                | "w:commentRangeStart"
                | "w:commentRangeEnd"
                | "w:permStart"
                | "w:permEnd"
                | "w:moveFromRangeStart"
                | "w:moveFromRangeEnd"
                | "w:moveToRangeStart"
                | "w:moveToRangeEnd" => {}
                _ => out.push(opaque("other", (el.id, el.id), visible_lines(el).concat())),
            }
        }
    }

    fn href(&self, el: &Element) -> Option<String> {
        let target = el.attr("r:id").and_then(|id| Some(self.part.rels.get(&id)?.target.clone()));
        let anchor = el.attr("w:anchor").map(|a| format!("#{a}")).unwrap_or_default();
        Some(target.unwrap_or_default() + &anchor).filter(|href| !href.is_empty())
    }

    fn run(&mut self, el: &Element, around: &Around, out: &mut Vec<Inline>) {
        let properties = el.child("w:rPr");
        let text = el.elements().filter(|c| c.name == "w:t").map(Element::text).collect::<String>();
        let complex = is_complex(properties, &text);
        let marks = Marks {
            link: around.link.clone(),
            run: properties.and_then(|el| self.doc.runs.get(&el.id)).copied(),
            wraps: around.wraps.clone(),
            ..self.doc.styles.marks(properties, around.style.as_deref(), complex, around.link.is_some())
        };
        for child in el.elements() {
            let text = match child.name.as_str() {
                "w:t" => child.text(),
                "w:tab" | "w:ptab" => "\t".into(),
                "w:noBreakHyphen" => "\u{2011}".into(),
                "w:softHyphen" => "\u{00AD}".into(),
                _ => {
                    out.extend(self.run_child(child));
                    continue;
                }
            };
            out.push(Inline::Text(text, marks.clone()));
        }
    }

    fn run_child(&mut self, el: &Element) -> Option<Inline> {
        let here = (el.id, el.id);
        Some(match el.name.as_str() {
            "w:br" => match el.attr("w:type").as_deref() {
                Some("page") => Inline::PageBreak,
                Some("column") => opaque("break", here, String::new()),
                _ => Inline::Break,
            },
            "w:cr" => Inline::Break,
            "w:footnoteReference" => {
                self.footnotes += 1;
                opaque("footnote", here, self.doc.digits.apply(&self.footnotes.to_string()))
            }
            "w:endnoteReference" => {
                self.endnotes += 1;
                opaque("endnote", here, super::numbering::format_number(self.endnotes, "lowerRoman", Digits::Latin))
            }
            "w:commentReference" => opaque("comment", here, String::new()),
            "w:sym" => {
                let code = el.attr("w:char").and_then(|v| u32::from_str_radix(&v, 16).ok()).unwrap_or(0);
                opaque("symbol", here, symbol(code, &el.attr("w:font").unwrap_or_default()))
            }
            "w:drawing" | "w:pict" | "w:object" | "mc:AlternateContent" => match self.picture(el) {
                Some(image) => Inline::Image(image),
                None => {
                    // A shape has a modern and an old version with the same text.
                    let shown = el.child("mc:Choice").unwrap_or(el);
                    opaque("shape", here, visible_lines(shown).join("\n"))
                }
            },
            _ => return None,
        })
    }

    /// Reads a drawing that is just a picture in a format that the editor shows.
    fn picture(&self, el: &Element) -> Option<Image> {
        let source = Some((el.id, el.id));
        if el.name == "w:drawing" {
            let data = el.find("a:graphicData")?;
            if !data.attr("uri")?.ends_with("/picture") {
                return None;
            }
            let extent = el.find("wp:extent")?;
            let pixels = |name: &str| {
                let emu: f64 = extent.attr(name)?.parse().ok()?;
                Some((emu / EMU_PER_PIXEL).round() as u32)
            };
            return Some(Image {
                source,
                media: self.media(&data.find("a:blip")?.attr("r:embed")?)?,
                width: pixels("cx")?,
                height: pixels("cy")?,
                alt: el.find("wp:docPr").and_then(|el| el.attr("descr")).unwrap_or_default(),
            });
        }
        if el.name == "w:pict" {
            let shape = el.child("v:shape")?;
            let style = shape.attr("style")?;
            let points = |name: &str| {
                let value = style.split(';').find_map(|part| {
                    let (key, value) = part.split_once(':')?;
                    (key.trim() == name).then(|| value.trim().to_string())
                })?;
                // Without a unit the number is in pixels.
                twips(&value).filter(|_| value.ends_with(|c: char| c.is_alphabetic()))
            };
            return Some(Image {
                source,
                media: self.media(&shape.child("v:imagedata")?.attr("r:id")?)?,
                width: (points("width")? / 0.75).round() as u32,
                height: (points("height")? / 0.75).round() as u32,
                alt: shape.attr("alt").unwrap_or_default(),
            });
        }
        None
    }

    fn media(&self, rel: &str) -> Option<String> {
        let rel = self.part.rels.get(rel).filter(|rel| !rel.external)?;
        let extension = rel.target.rsplit('.').next()?.to_lowercase();
        ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"]
            .contains(&extension.as_str())
            .then(|| format!("{}/{}", self.doc.key, rel.target))
    }

    fn table(&mut self, el: &Element) -> Table {
        let properties = el.child("w:tblPr");
        let grid: Vec<u32> = el
            .child("w:tblGrid")
            .into_iter()
            .flat_map(|grid| grid.elements().filter(|col| col.name == "w:gridCol"))
            .map(|col| col.attr("w:w").and_then(|w| twips(&w)).map_or(0, |pt| (pt / 0.75).round() as u32))
            .collect();
        let widths = |at: usize, span: u32| -> Vec<u32> {
            let widths: Vec<u32> = grid.iter().skip(at).take(span as usize).copied().collect();
            if widths.len() == span as usize && widths.iter().all(|w| *w > 0) { widths } else { Vec::new() }
        };
        let gap = |at: usize, span: u32| Cell {
            source: Some(0),
            colspan: span,
            rowspan: 1,
            widths: widths(at, span),
            blocks: vec![Block::Para(Para::default())],
            ..Default::default()
        };

        let mut rows: Vec<Row> = Vec::new();
        // For every column, the merged cell that reaches down through it.
        let mut merged: HashMap<usize, (usize, usize)> = HashMap::new();
        let mut row_ends: Vec<usize> = Vec::new();
        let mut row_elements = Vec::new();
        flatten_named(el, "w:tr", &mut row_elements);
        for tr in row_elements {
            let row_properties = tr.child("w:trPr");
            let skip = |name: &str| -> u32 {
                row_properties.and_then(|el| el.child_val(name)).and_then(|v| v.parse().ok()).unwrap_or(0)
            };
            let mut row = Row { source: Some(tr.id), cells: Vec::new() };
            let mut at = 0;
            let before = skip("w:gridBefore");
            if before > 0 {
                row.cells.push(gap(at, before));
                at += before as usize;
            }
            let mut cell_elements = Vec::new();
            flatten_named(tr, "w:tc", &mut cell_elements);
            for tc in cell_elements {
                let cell_properties = tc.child("w:tcPr");
                let span = cell_properties
                    .and_then(|el| el.child_val("w:gridSpan"))
                    .and_then(|v| v.parse::<u32>().ok())
                    .unwrap_or(1)
                    .max(1);
                let merge = cell_properties.and_then(|el| el.child("w:vMerge")).map(|el| el.attr("w:val"));
                let continues = merge.as_ref().is_some_and(|val| val.as_deref() != Some("restart"));
                if let (true, Some(&(r, c))) = (continues, merged.get(&at)) {
                    rows[r].cells[c].rowspan += 1;
                } else {
                    for column in at..at + span as usize {
                        merged.remove(&column);
                    }
                    if merge.is_some() {
                        merged.insert(at, (rows.len(), row.cells.len()));
                    }
                    let fill = cell_properties
                        .and_then(|el| el.child("w:shd"))
                        .and_then(|el| el.attr("w:fill"))
                        .and_then(|fill| color(&fill))
                        .filter(|fill| fill != "#ffffff");
                    row.cells.push(Cell {
                        source: Some(tc.id),
                        header: false,
                        colspan: span,
                        rowspan: 1,
                        widths: widths(at, span),
                        fill,
                        blocks: self.blocks(tc),
                    });
                }
                at += span as usize;
            }
            let after = skip("w:gridAfter");
            if after > 0 {
                row.cells.push(gap(at, after));
                at += after as usize;
            }
            rows.push(row);
            row_ends.push(at);
        }
        let width = row_ends.iter().copied().max().unwrap_or(0);
        for (row, end) in rows.iter_mut().zip(row_ends) {
            if end < width {
                row.cells.push(gap(end, (width - end) as u32));
            }
        }
        let style = properties.and_then(|el| el.child_val("w:tblStyle"));
        let rtl = properties.and_then(|el| flag(el, "w:bidiVisual")).or_else(|| {
            let styled = self.doc.styles.table_properties(style.as_deref());
            styled.iter().find_map(|el| flag(el, "w:bidiVisual"))
        });
        Table { source: Some(el.id), rtl: Some(rtl.unwrap_or(false)), rows }
    }
}

fn opaque(kind: &str, source: Span, label: String) -> Inline {
    Inline::Opaque(Opaque { source: Some(source), kind: kind.into(), label })
}

/// Lists the blocks of a container, looking through content controls.
fn flatten_blocks<'a>(parent: &'a Element, out: &mut Vec<&'a Element>) {
    for el in parent.elements() {
        match el.name.as_str() {
            "w:sdt" if field_code(el).trim_start().starts_with("TOC") => out.push(el),
            "w:sdt" => {
                if let Some(content) = el.child("w:sdtContent") {
                    flatten_blocks(content, out);
                }
            }
            "w:customXml" | "w:ins" | "w:moveTo" => flatten_blocks(el, out),
            "w:p" | "w:tbl" | "w:altChunk" => out.push(el),
            _ => {}
        }
    }
}

/// Lists rows or cells, looking through the wrappers Word allows around them.
pub fn flatten_named<'a>(parent: &'a Element, name: &str, out: &mut Vec<&'a Element>) {
    for el in parent.elements() {
        if el.name == name {
            out.push(el);
        } else if matches!(el.name.as_str(), "w:sdt" | "w:sdtContent" | "w:customXml" | "w:ins") {
            flatten_named(el, name, out);
        }
    }
}

/// Fields opened minus fields closed, not looking into text boxes.
fn field_balance(el: &Element) -> i32 {
    match el.name.as_str() {
        "w:fldChar" => match el.attr("w:fldCharType").as_deref() {
            Some("begin") => 1,
            Some("end") => -1,
            _ => 0,
        },
        "w:drawing" | "w:pict" | "mc:AlternateContent" => 0,
        _ => el.elements().map(field_balance).sum(),
    }
}

/// The instruction of the first field in an element.
pub fn field_code(el: &Element) -> String {
    let mut out = String::new();
    let mut done = false;
    el.walk(&mut |el| match el.name.as_str() {
        "w:instrText" if !done => out.push_str(&el.text()),
        "w:fldSimple" if !done => out.push_str(&el.attr("w:instr").unwrap_or_default()),
        "w:fldChar" if !out.is_empty() => done = true,
        _ => {}
    });
    out
}

/// The text a reader sees, one entry per paragraph.
fn visible_lines(el: &Element) -> Vec<String> {
    let mut lines = vec![String::new()];
    collect_text(el, &mut lines);
    lines.retain(|line| !line.trim().is_empty() || line.contains(' '));
    lines
}

fn collect_text(el: &Element, lines: &mut Vec<String>) {
    let line = lines.last_mut().expect("starts with one line and only grows");
    match el.name.as_str() {
        "w:t" | "m:t" => line.push_str(&el.text()),
        "w:tab" | "w:ptab" => line.push(' '),
        "w:del" | "w:moveFrom" | "mc:Fallback" | "w:instrText" => {}
        "w:p" => {
            if !line.is_empty() {
                lines.push(String::new());
            }
            for child in el.elements() {
                collect_text(child, lines);
            }
            lines.push(String::new());
        }
        // Tab stops are settings, not text.
        "w:pPr" | "w:rPr" => {}
        _ => {
            for child in el.elements() {
                collect_text(child, lines);
            }
        }
    }
}

fn deleted_text(el: &Element) -> String {
    let mut out = String::new();
    el.walk(&mut |el| {
        if el.name == "w:delText" || el.name == "w:t" {
            out.push_str(&el.text());
        }
    });
    out
}

/// An equation written on one line.
fn math_text(el: &Element) -> String {
    let part = |name: &str| el.child(name).map(math_text).unwrap_or_default();
    match el.name.as_str() {
        "m:t" => el.text(),
        "m:f" => format!("({})/({})", part("m:num"), part("m:den")),
        "m:sSup" => format!("{}^{}", part("m:e"), part("m:sup")),
        "m:sSub" => format!("{}_{}", part("m:e"), part("m:sub")),
        "m:sSubSup" => format!("{}_{}^{}", part("m:e"), part("m:sub"), part("m:sup")),
        "m:rad" => format!("√({})", part("m:e")),
        "m:d" => format!("({})", el.elements().filter(|c| c.name == "m:e").map(math_text).collect::<String>()),
        "m:nary" => {
            let sign = el
                .child("m:naryPr")
                .and_then(|el| el.child("m:chr"))
                .and_then(|el| el.attr("m:val"))
                .unwrap_or_else(|| "∫".into());
            format!("{sign}_({})^({}) {}", part("m:sub"), part("m:sup"), part("m:e"))
        }
        _ => el.elements().map(math_text).collect(),
    }
}

/// Characters of symbol fonts have private codes; show the common ones.
fn symbol(code: u32, font: &str) -> String {
    let known = match (font, code & 0xFF) {
        ("Wingdings", 0xFC) => "✓",
        ("Wingdings", 0xFB) => "✗",
        ("Wingdings", 0xA8) => "☐",
        ("Wingdings", 0xFE) => "☑",
        ("Wingdings", 0xE0) => "→",
        ("Wingdings", 0xDF) => "←",
        ("Symbol", 0xB7) => "•",
        ("Symbol", 0xAE) => "→",
        ("Symbol", 0xAC) => "←",
        ("Symbol", 0xB3) => "≥",
        ("Symbol", 0xA3) => "≤",
        ("Symbol", 0xB1) => "±",
        _ => "",
    };
    if !known.is_empty() {
        return known.to_string();
    }
    match char::from_u32(code) {
        Some(c) if !('\u{E000}'..='\u{F8FF}').contains(&c) => c.to_string(),
        _ => "□".to_string(),
    }
}
