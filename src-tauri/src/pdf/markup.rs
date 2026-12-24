//! Turns a document into Typst code.
//!
//! Everything is written in Typst's code mode, where text is a quoted string.
//! So no character of the user's text can be taken for markup.

use std::collections::{HashMap, HashSet};
use std::fmt::Write;

use typst::foundations::Bytes;
use typst::visualize::{ExchangeFormat, RasterImage, SvgImage};

use super::{Fonts, Options, image_name};
use crate::word::import::{Part, Reader, field_code};
use crate::word::model::*;
use crate::word::numbering::{Counters, Digits, format_number};
use crate::word::styles::{self, Line, ParaLook, color, flag, is_complex, twips};
use crate::word::xml::Element;
use crate::word::{LoadMedia, WordDoc, split_by_direction};

const DEFAULT_SIZE: f32 = styles::DEFAULT_SIZE as f32 / 2.0;
const LIST_INDENT: f32 = 18.0;
/// The space that Word leaves beside the text of a table cell.
const CELL_MARGIN: f32 = 5.4;
/// Persian fonts on Linux have taller lines than the Windows fonts they stand
/// in for. This keeps a document from growing by many pages.
const MISSING_FONT_HEIGHT: f32 = 1.45;

pub fn write(
    doc: &WordDoc,
    blocks: &[Block],
    options: &Options,
    fonts: &Fonts,
    media: LoadMedia,
) -> (String, Vec<Bytes>) {
    let mut maker = Maker {
        doc,
        part: &doc.main,
        index: doc.main.index(),
        fonts,
        media,
        out: String::new(),
        files: Vec::new(),
        images: HashMap::new(),
        counters: Counters::default(),
        counts: HashMap::new(),
        headings: Vec::new(),
        next_heading: 0,
        targets: HashSet::new(),
        notes: Part::read(&doc.package, &doc.package.related("footnotes").unwrap_or_default()).ok(),
        endnotes: Vec::new(),
        table_style: None,
        width: 0.0,
        previous: None,
        nested: false,
    };
    maker.document(blocks, options);
    (maker.out, maker.files)
}

struct Maker<'a> {
    doc: &'a WordDoc,
    /// The part that sources point into: the main text, a header or a note.
    part: &'a Part,
    index: HashMap<u32, &'a Element>,
    fonts: &'a Fonts,
    media: LoadMedia<'a>,
    out: String,
    files: Vec<Bytes>,
    /// Which file a picture became, or `None` if Typst cannot read it.
    images: HashMap<String, Option<usize>>,
    counters: Counters,
    /// Numbers of lists that have no definition in the Word file.
    counts: HashMap<u8, u32>,
    headings: Vec<(u8, String)>,
    next_heading: usize,
    /// Bookmarks that a link in the document leads to.
    targets: HashSet<String>,
    notes: Option<Part>,
    endnotes: Vec<String>,
    table_style: Option<String>,
    /// Width of the text area in points.
    width: f32,
    /// Space after the previous paragraph, and its style.
    previous: Option<(f32, Option<String>)>,
    /// Inside a table or note, where Typst allows no page breaks.
    nested: bool,
}

/// The number or bullet in front of a paragraph.
struct Label {
    text: String,
    start: f32,
    hanging: f32,
}

/// Page settings of one section.
#[derive(Clone, Default)]
struct Section<'a> {
    element: Option<&'a Element>,
    /// Parts by kind: `default`, `first` or `even`.
    headers: HashMap<String, String>,
    footers: HashMap<String, String>,
}

macro_rules! put {
    ($maker:expr, $($arg:tt)*) => {
        // Writing to a string cannot fail.
        let _ = write!($maker.out, $($arg)*);
    };
}

impl<'a> Maker<'a> {
    fn document(&mut self, blocks: &[Block], options: &Options) {
        self.collect(blocks);
        let digits = match self.doc.digits {
            Digits::Persian => "\"۱\"",
            Digits::Arabic => "\"١\"",
            Digits::Latin => "\"1\"",
        };
        put!(self, "#{{\nset document(title: {})\n", quote(&options.title));
        put!(
            self,
            "set text(size: {DEFAULT_SIZE}pt, hyphenate: false, top-edge: \"ascender\", bottom-edge: \"descender\", {})\n",
            self.language(self.doc.digits != Digits::Latin)
        );
        let base = self.doc.styles.look(None, None, self.doc.digits != Digits::Latin);
        put!(self, "set text(font: ({}))\n", self.font_list(base.font.as_deref()));
        put!(self, "set par(spacing: 0pt, leading: 0pt)\nset block(spacing: 0pt)\n");
        put!(self, "show heading: it => it.body\nset footnote(numbering: {digits})\n");
        put!(self, "set footnote.entry(separator: align(start, line(length: 30%, stroke: 0.5pt)), gap: 3pt)\n");
        put!(self, "let digits(n) = numbering({digits}, n)\n");

        let sections = self.sections(blocks);
        let mut inherited = Section::default();
        for (number, (section, blocks)) in sections.into_iter().enumerate() {
            let section = Section {
                element: section.element,
                headers: inherited.headers.into_iter().chain(section.headers).collect(),
                footers: inherited.footers.into_iter().chain(section.footers).collect(),
            };
            let columns = self.page(&section, number, options);
            if columns > 1 {
                put!(self, "columns({columns}, {{\n");
                self.nested = true;
            }
            self.blocks(blocks, 0, None);
            if columns > 1 {
                put!(self, "}})\n");
                self.nested = false;
            }
            inherited = section;
        }
        self.write_endnotes();
        put!(self, "}}\n");
    }

    /// Finds the headings and link targets before anything is written.
    fn collect(&mut self, blocks: &[Block]) {
        for block in blocks {
            match block {
                Block::Para(para) => {
                    if para.heading > 0 && !para.text().trim().is_empty() {
                        self.headings.push((para.heading, String::new()));
                    }
                    for inline in &para.inlines {
                        if let Inline::Text(_, Marks { link: Some(link), .. }) = inline {
                            self.targets.extend(link.strip_prefix('#').map(str::to_string));
                        }
                    }
                }
                Block::List(list) => list.items.iter().for_each(|item| self.collect(item)),
                Block::Table(table) => {
                    table.rows.iter().flat_map(|row| &row.cells).for_each(|cell| self.collect(&cell.blocks));
                }
                _ => {}
            }
        }
        // Heading texts need their numbers, which are counted while writing.
        self.fill_headings(blocks);
    }

    fn fill_headings(&mut self, blocks: &[Block]) {
        let mut counters = Counters::default();
        let mut at = 0;
        self.walk_numbered(blocks, &mut counters, &mut at);
    }

    fn walk_numbered(&mut self, blocks: &[Block], counters: &mut Counters, at: &mut usize) {
        for block in blocks {
            match block {
                Block::Para(para) => {
                    if para.heading == 0 || para.text().trim().is_empty() {
                        continue;
                    }
                    let properties = self.properties(para);
                    let look = self.doc.styles.paragraph(properties.as_ref(), |_, _| None);
                    let digits = if look.rtl { self.doc.digits } else { Digits::Latin };
                    let label = look
                        .num
                        .and_then(|(num, level)| self.doc.numbering.next(counters, num, level, digits))
                        .map(|(_, text)| text + " ")
                        .unwrap_or_default();
                    self.headings[*at].1 = label + &para.text().replace(['\n', '\t'], " ");
                    *at += 1;
                }
                Block::List(list) => list.items.iter().for_each(|item| self.walk_numbered(item, counters, at)),
                Block::Table(table) => {
                    let cells = table.rows.iter().flat_map(|row| &row.cells);
                    cells.for_each(|cell| self.walk_numbered(&cell.blocks, counters, at));
                }
                _ => {}
            }
        }
    }

    /// Splits the blocks where the Word file ends a section.
    fn sections<'b>(&self, blocks: &'b [Block]) -> Vec<(Section<'a>, &'b [Block])> {
        let mut out = Vec::new();
        let mut from = 0;
        for (at, block) in blocks.iter().enumerate() {
            let Block::Para(Para { source: Some(source), .. }) = block else { continue };
            let end = self.index.get(source).and_then(|el| el.child("w:pPr")?.child("w:sectPr"));
            // Only the last piece of a split paragraph ends the section.
            let again = matches!(blocks.get(at + 1), Some(Block::Para(next)) if next.source == Some(*source));
            if let (Some(end), false) = (end, again) {
                out.push((self.section(Some(end)), &blocks[from..=at]));
                from = at + 1;
            }
        }
        out.push((self.section(self.doc.body().child("w:sectPr")), &blocks[from..]));
        out
    }

    fn section(&self, element: Option<&'a Element>) -> Section<'a> {
        let parts = |name: &str| -> HashMap<String, String> {
            let references = element.into_iter().flat_map(Element::elements).filter(|el| el.name == name);
            references
                .filter_map(|el| {
                    let target = self.doc.main.rels.get(&el.attr("r:id")?)?.target.clone();
                    Some((el.attr("w:type").unwrap_or_else(|| "default".into()), target))
                })
                .collect()
        };
        Section { element, headers: parts("w:headerReference"), footers: parts("w:footerReference") }
    }

    /// Writes the page settings. Returns the number of columns to open for a
    /// section that goes on without a new page.
    fn page(&mut self, section: &Section, number: usize, options: &Options) -> u32 {
        let el = section.element;
        let length = |child: &str, name: &str, default: f32| {
            el.and_then(|el| twips(&el.child(child)?.attr(name)?)).unwrap_or(default)
        };
        let (width, height) = (length("w:pgSz", "w:w", 595.3), length("w:pgSz", "w:h", 841.9));
        // Negative margins mean "exactly" in Word.
        let margin = |name: &str| length("w:pgMar", name, 72.0).abs();
        let (top, bottom, left, right) = (margin("w:top"), margin("w:bottom"), margin("w:left"), margin("w:right"));
        let columns: u32 = el.and_then(|el| el.child("w:cols")?.attr("w:num")?.parse().ok()).unwrap_or(1).clamp(1, 6);
        let text_width = (width - left - right).max(36.0);
        self.width = text_width / columns as f32;
        let continuous = el.and_then(|el| el.child_val("w:type")).as_deref() == Some("continuous");
        if number > 0 && continuous {
            return columns;
        }

        self.previous = None;
        put!(self, "set page(width: {width}pt, height: {height}pt, columns: {columns}, ");
        put!(self, "margin: (top: {top}pt, bottom: {bottom}pt, left: {left}pt, right: {right}pt), ");
        put!(self, "header-ascent: 0pt, footer-descent: 0pt, header: ");
        let first_differs = el.and_then(|el| flag(el, "w:titlePg")).unwrap_or(false);
        let distance = length("w:pgMar", "w:header", 35.4);
        self.margin_text(&section.headers, first_differs, number, |content| {
            format!("block(width: 100%, height: 100%, inset: (top: {distance}pt), align(top, {content}))")
        });
        put!(self, ", footer: ");
        let distance = length("w:pgMar", "w:footer", 35.4);
        if options.page_numbers && section.footers.is_empty() {
            put!(self, "block(width: 100%, height: 100%, inset: (bottom: {distance}pt), align(bottom + center, ");
            put!(self, "context text(size: 10pt, digits(counter(page).get().first()))))");
        } else {
            self.margin_text(&section.footers, first_differs, number, |content| {
                format!("block(width: 100%, height: 100%, inset: (bottom: {distance}pt), align(bottom, {content}))")
            });
        }
        put!(self, ")\n[#metadata(none)<section{number}>]\n");
        let start = el.and_then(|el| el.child("w:pgNumType")?.attr("w:start")?.parse::<u32>().ok());
        if let Some(start) = start {
            put!(self, "counter(page).update({start})\n");
        }
        1
    }

    fn margin_text(
        &mut self,
        parts: &HashMap<String, String>,
        first_differs: bool,
        section: usize,
        place: impl Fn(&str) -> String,
    ) {
        let mut text = |kind: &str| match parts.get(kind).and_then(|name| self.other_part(name)) {
            Some(content) => place(&content),
            None => "none".to_string(),
        };
        let default = text("default");
        if !first_differs {
            put!(self, "{default}");
            return;
        }
        let first = text("first");
        put!(self, "context if here().page() == locate(<section{section}>).page() {{ {first} }} else {{ {default} }}");
    }

    /// Writes a header or footer and returns its code.
    fn other_part(&mut self, name: &str) -> Option<String> {
        let part = Part::read(&self.doc.package, name).ok()?;
        let blocks = Reader::new(self.doc, &part).read(&part.document.root).blocks;
        let mut maker = self.inner(&part);
        maker.blocks(&blocks, 0, None);
        let (code, files, images) = (maker.out, maker.files, maker.images);
        self.files = files;
        self.images = images;
        Some(format!("{{\n{code}}}"))
    }

    /// A maker for another part that keeps adding to the same pictures.
    fn inner<'p>(&mut self, part: &'p Part) -> Maker<'p>
    where
        'a: 'p,
    {
        Maker {
            doc: self.doc,
            part,
            index: part.index(),
            fonts: self.fonts,
            media: self.media,
            out: String::new(),
            files: std::mem::take(&mut self.files),
            images: std::mem::take(&mut self.images),
            counters: Counters::default(),
            counts: HashMap::new(),
            headings: Vec::new(),
            next_heading: 0,
            targets: HashSet::new(),
            notes: None,
            endnotes: Vec::new(),
            table_style: None,
            width: self.width,
            previous: None,
            nested: true,
        }
    }

    fn language(&self, rtl: bool) -> String {
        let name = match self.doc.digits {
            _ if !rtl => "en",
            Digits::Arabic => "ar",
            _ => "fa",
        };
        format!("lang: \"{name}\", dir: {}", if rtl { "rtl" } else { "ltr" })
    }

    /// The `w:pPr` that a paragraph will have in the Word file, near enough.
    fn properties(&self, para: &Para) -> Option<Element> {
        let source = para.source.and_then(|id| self.index.get(&id)).and_then(|el| el.child("w:pPr"));
        let style = source.and_then(|el| el.child_val("w:pStyle"));
        let level = self.doc.styles.heading_level(style.as_deref()).min(6);
        if level == para.heading {
            return source.cloned();
        }
        let mut out = source.cloned().unwrap_or(Element::new("w:pPr"));
        out.remove_children("w:pStyle");
        if let Some(id) = self.doc.styles.id_by_name("paragraph", &format!("heading {}", para.heading)) {
            out = out.with_child(Element::new("w:pStyle").with_attr("w:val", id));
        }
        Some(out)
    }

    fn blocks(&mut self, blocks: &[Block], depth: u8, first_label: Option<(&List, u32)>) {
        for (at, block) in blocks.iter().enumerate() {
            match block {
                Block::Para(para) => {
                    let list = first_label.filter(|_| at == 0);
                    self.paragraph(para, depth, list);
                }
                Block::List(list) => {
                    let depth = if first_label.is_some() { depth + 1 } else { depth };
                    self.counts.insert(depth, list.start);
                    for item in &list.items {
                        let number = self.counts.get(&depth).copied().unwrap_or(1);
                        self.blocks(item, depth, Some((list, number)));
                        self.counts.insert(depth, number + 1);
                    }
                }
                Block::Table(table) => self.table(table),
                Block::Opaque(opaque) if opaque.kind == "toc" && !self.headings.is_empty() => self.contents(opaque),
                Block::Opaque(opaque) => {
                    for line in opaque.label.lines() {
                        let text = Inline::Text(line.to_string(), Marks::default());
                        self.paragraph(&Para { inlines: vec![text], ..Default::default() }, 0, None);
                    }
                }
                Block::Rule => {
                    put!(self, "block(above: 6pt, below: 6pt, line(length: 100%, stroke: 0.5pt))\n");
                    self.previous = Some((6.0, None));
                }
            }
        }
    }

    fn paragraph(&mut self, para: &Para, depth: u8, list: Option<(&List, u32)>) {
        let doc = self.doc;
        let properties = self.properties(para);
        let mut look = doc.styles.paragraph_in(self.table_style.as_deref(), properties.as_ref(), |num, level| {
            doc.numbering.level(num, level)?.properties.clone()
        });
        if let Some(rtl) = para.rtl {
            look.rtl = rtl;
        }
        let align = match para.align {
            Some(Align::Left) if !look.rtl => None,
            Some(Align::Right) if look.rtl => None,
            align => align,
        };
        let digits = if look.rtl { doc.digits } else { Digits::Latin };
        let label = self.label(&mut look, para, depth, list, digits);
        let style = properties.as_ref().and_then(|el| el.child_val("w:pStyle"));

        let pieces: Vec<&[Inline]> = para.inlines.split(|inline| *inline == Inline::PageBreak).collect();
        let breaks = pieces.len() > 1;
        for (at, piece) in pieces.iter().enumerate() {
            if at > 0 || look.page_break_before {
                if !self.nested {
                    put!(self, "pagebreak(weak: {})\n", at == 0);
                }
                self.previous = None;
            }
            // Around a page break, only text needs a line of its own.
            if piece.is_empty() && breaks {
                continue;
            }
            self.lines(para, piece, &look, align, style.as_deref(), label.as_ref().filter(|_| at == 0));
        }
    }

    fn label(
        &mut self,
        look: &mut ParaLook,
        para: &Para,
        depth: u8,
        list: Option<(&List, u32)>,
        digits: Digits,
    ) -> Option<Label> {
        let numbering = &self.doc.numbering;
        let known = look.num.filter(|(num, _)| match list {
            Some((list, _)) => list.num == Some(*num),
            // A number without a list belongs to a heading.
            None => para.heading > 0,
        });
        if let Some((num, level)) = known {
            let (_, text) = numbering.next(&mut self.counters, num, level, digits)?;
            return Some(Label { text, start: look.start + look.first, hanging: -look.first });
        }
        let (list, number) = list?;
        look.start = LIST_INDENT * 2.0 * (depth as f32 + 1.0);
        look.first = -LIST_INDENT;
        let text = if list.ordered {
            let format = list.format.as_deref().unwrap_or("decimal");
            format!("{}.", format_number(number as i32, format, digits))
        } else {
            ["•", "◦", "▪"][depth as usize % 3].to_string()
        };
        Some(Label { text, start: look.start + look.first, hanging: LIST_INDENT })
    }

    fn lines(
        &mut self,
        para: &Para,
        inlines: &[Inline],
        look: &ParaLook,
        align: Option<Align>,
        style: Option<&str>,
        label: Option<&Label>,
    ) {
        let (drawn, wanted) = self.line_height(inlines, style, look.rtl);
        let line = match look.line {
            Line::Factor(factor) => factor * wanted,
            Line::AtLeast(points) => points.max(wanted),
            Line::Exactly(points) => points,
        };
        let leading = line - drawn;
        let same_style = |previous: &Option<(f32, Option<String>)>| {
            look.contextual && previous.as_ref().is_some_and(|(_, before)| before.as_deref() == style)
        };
        let above = if same_style(&self.previous) {
            0.0
        } else {
            look.before + self.previous.as_ref().map_or(0.0, |(after, _)| *after)
        };
        let starts = self.previous.is_none();
        self.previous = Some((look.after, style.map(str::to_string)));

        let mut start = look.start;
        let mut first = look.first;
        let mut hanging = 0.0;
        if let Some(label) = label {
            (start, first, hanging) = (label.start, 0.0, label.hanging.max(0.0));
        } else if first < 0.0 {
            (start, first, hanging) = (start + first, 0.0, -first);
        }
        let (left, right) = if look.rtl { (look.end, start) } else { (start, look.end) };
        // Word drops the space above the first paragraph of a page, not of a cell.
        if starts && self.nested && above > 0.0 {
            put!(self, "v({above}pt)\n");
        }
        put!(self, "block(width: 100%, above: {above}pt, ");
        if look.keep_next || para.heading > 0 {
            put!(self, "sticky: true, ");
        }
        // Typst puts the leading between lines only, Word above the first one too.
        put!(self, "inset: (left: {}pt, right: {}pt, top: {}pt), ", left.max(0.0), right.max(0.0), leading.max(0.0));
        if let Some(fill) = &look.fill {
            put!(self, "fill: rgb({}), ", quote(fill));
        }
        if look.borders != (false, false) {
            let stroke = |on: bool| if on { "0.5pt" } else { "none" };
            put!(self, "stroke: (top: {}, bottom: {}), ", stroke(look.borders.0), stroke(look.borders.1));
        }
        if inlines.is_empty() && label.is_none() {
            put!(self, "height: {line}pt)\n");
            return;
        }
        put!(self, "{{\nset text({})\n", self.language(look.rtl));
        let float = self.floating(inlines);
        if let Some(name) = match float.map_or(align, |(align, _)| Some(align)) {
            Some(Align::Left) => Some("left"),
            Some(Align::Right) => Some("right"),
            Some(Align::Center) => Some("center"),
            _ => None,
        } {
            put!(self, "set align({name})\n");
        }
        self.bookmarks(para);
        let heading = para.heading > 0 && self.next_heading < self.headings.len() && !para.text().trim().is_empty();
        if heading {
            put!(self, "[#heading(level: {}, {{\n", para.heading);
        }
        put!(
            self,
            "par(leading: {leading}pt, justify: {}, first-line-indent: (amount: {first}pt, all: true), \
             hanging-indent: {hanging}pt, {{\n",
            align == Some(Align::Justify)
        );
        if let Some(label) = label {
            let marks = inlines.iter().find_map(|inline| match inline {
                Inline::Text(_, marks) => Some(marks.clone()),
                _ => None,
            });
            let marks = Marks { link: None, ..marks.unwrap_or_default() };
            put!(self, "context {{ let label = {{\n");
            self.text(&label.text, &marks, style, look.rtl);
            put!(self, "}}\nbox(width: calc.max({hanging}pt, measure(label).width + 4pt), label) }}\n");
        }
        if let Some((_, offset)) = float {
            put!(self, "box(inset: (left: {offset}pt), {{\n");
        }
        for inline in inlines {
            self.inline(inline, style, look.rtl);
        }
        if float.is_some() {
            put!(self, "}})\n");
        }
        put!(self, "}})\n");
        if heading {
            put!(self, "}})<heading{}>]\n", self.next_heading);
            self.next_heading += 1;
        }
        put!(self, "}})\n");
    }

    /// The height of one line of this text at single spacing: as the font at
    /// hand draws it, and as the font that the document asks for would.
    fn line_height(&self, inlines: &[Inline], style: Option<&str>, rtl: bool) -> (f32, f32) {
        let height = |marks: &Marks, complex: bool| {
            let look = self.look(marks, style, complex);
            let shown = self.shown_font(look.font.as_deref());
            let (drawn, natural) = (self.fonts.drawn_height(&shown), self.fonts.line_height(&shown));
            let known = look.font.is_some_and(|name| self.fonts.has(&name));
            let wanted = if known { natural } else { natural.min(MISSING_FONT_HEIGHT) };
            let size = size_of(look.size);
            (size * drawn, size * wanted)
        };
        let texts = inlines.iter().filter_map(|inline| match inline {
            Inline::Text(text, marks) => Some(height(marks, is_complex(None, text))),
            _ => None,
        });
        let larger = |a: (f32, f32), b: (f32, f32)| (a.0.max(b.0), a.1.max(b.1));
        texts.reduce(larger).unwrap_or_else(|| height(&Marks::default(), rtl))
    }

    /// Where a picture stands that floats in a paragraph without text: the
    /// side and the distance from it. Next to text it stays in the line.
    fn floating(&self, inlines: &[Inline]) -> Option<(Align, f32)> {
        let [Inline::Image(image)] = inlines else { return None };
        let anchor = self.index.get(&image.source?.0)?.child("wp:anchor")?;
        let place = anchor.child("wp:positionH")?;
        if !matches!(place.attr("relativeFrom").as_deref(), Some("column" | "margin")) {
            return None;
        }
        match place.child("wp:align").map(Element::text).as_deref() {
            Some("center") => return Some((Align::Center, 0.0)),
            Some("right") => return Some((Align::Right, 0.0)),
            Some("left") => return Some((Align::Left, 0.0)),
            _ => {}
        }
        let offset = place.child("wp:posOffset")?.text().trim().parse::<f32>().ok()? / 12700.0;
        let room = self.width - image.width as f32 * 0.75;
        Some((Align::Left, offset.min(room).max(0.0)))
    }

    fn look(&self, marks: &Marks, style: Option<&str>, complex: bool) -> Look {
        let base =
            self.doc.run_source(marks).and_then(|id| self.index.get(&id).copied()).filter(|el| el.name == "w:rPr");
        self.doc.styles.edited(marks, base, style, complex)
    }

    /// The family that text in this font will really use.
    fn shown_font(&self, font: Option<&str>) -> String {
        let name = font.unwrap_or_default();
        if self.fonts.has(name) {
            return name.to_string();
        }
        self.fonts.families(name).first().map(|name| name.to_string()).unwrap_or_default()
    }

    /// The font and its stand-ins as the items of a Typst array.
    fn font_list(&self, font: Option<&str>) -> String {
        let name = font.unwrap_or_default();
        let own = Some(name).filter(|name| self.fonts.has(name));
        let families = own.into_iter().chain(self.fonts.families(name));
        families.map(|name| quote(&name.to_lowercase()) + ", ").collect()
    }

    fn bookmarks(&mut self, para: &Para) {
        let Some(source) = para.source.and_then(|id| self.index.get(&id).copied()) else { return };
        let mut names = Vec::new();
        source.walk(&mut |el| {
            if el.name == "w:bookmarkStart" {
                names.extend(el.attr("w:name"));
            }
        });
        for name in names {
            // Removing it makes sure that no label is written twice.
            if self.targets.remove(&name) {
                put!(self, "[#metadata(none)#label({})]\n", quote(&format!("bookmark {name}")));
            }
        }
    }

    fn inline(&mut self, inline: &Inline, style: Option<&str>, rtl: bool) {
        match inline {
            Inline::Text(text, marks) => match marks.link.as_deref() {
                Some(link) => {
                    let plain = marks.run.is_none() && marks.look.color.is_none();
                    let mut marks = marks.clone();
                    if plain {
                        marks.look.color = Some("#0563c1".into());
                        marks.look.underline = true;
                    }
                    match link.strip_prefix('#') {
                        // Typst refuses a link to a label that is not there.
                        Some(name) => {
                            let label = quote(&format!("bookmark {name}"));
                            put!(self, "context {{ let label = label({label}); let body = {{\n");
                            self.text(text, &marks, style, rtl);
                            put!(self, "}}\nif query(label).len() == 1 {{ link(label, body) }} else {{ body }} }}\n");
                        }
                        None => {
                            put!(self, "link({}, {{\n", quote(link));
                            self.text(text, &marks, style, rtl);
                            put!(self, "}})\n");
                        }
                    }
                }
                None => self.text(text, marks, style, rtl),
            },
            Inline::Break => {
                put!(self, "linebreak()\n");
            }
            // Handled by the paragraph, or impossible where it stands.
            Inline::PageBreak => {}
            Inline::Image(image) => self.image(image),
            Inline::Opaque(opaque) => self.opaque(opaque, style, rtl),
        }
    }

    fn text(&mut self, text: &str, marks: &Marks, style: Option<&str>, rtl: bool) {
        for (part, direction) in split_by_direction(text, rtl) {
            let look = self.look(marks, style, direction.unwrap_or(rtl));
            let shown = self.shown_font(look.font.as_deref());
            let bold_missing = look.bold && self.fonts.lacks_bold(&shown);

            let mut close = 0;
            let wrappers = [
                (look.vert == Some(Vert::Super), "super(typographic: false, ".to_string()),
                (look.vert == Some(Vert::Sub), "sub(typographic: false, ".to_string()),
                (look.underline, "underline(".to_string()),
                (look.strike, "strike(".to_string()),
                (
                    look.highlight.is_some(),
                    format!("highlight(fill: rgb({}), ", quote(look.highlight.as_deref().unwrap_or_default())),
                ),
            ];
            for (_, open) in wrappers.iter().filter(|(on, _)| *on) {
                self.out.push_str(open);
                close += 1;
            }
            let list = self.font_list(look.font.as_deref());
            put!(self, "text(font: ({list}), size: {}pt", size_of(look.size));
            if look.bold {
                put!(self, ", weight: \"bold\"");
            }
            if look.italic {
                put!(self, ", style: \"italic\"");
            }
            let color = look.color.as_deref().map(|color| format!("rgb({})", quote(color)));
            if let Some(color) = &color {
                put!(self, ", fill: {color}");
            }
            if bold_missing {
                put!(self, ", stroke: 0.025em + {}", color.as_deref().unwrap_or("black"));
            }
            put!(self, ", {{");
            for (at, piece) in part.split('\t').enumerate() {
                if at > 0 {
                    // Headers use tabs to spread text over the line.
                    put!(self, " h({});", if self.in_margin() { "1fr" } else { "2em" });
                }
                if !piece.is_empty() {
                    put!(self, " {};", quote(piece));
                }
            }
            put!(self, " }})");
            self.out.extend(std::iter::repeat_n(')', close));
            self.out.push('\n');
        }
    }

    fn in_margin(&self) -> bool {
        matches!(self.part.document.root.name.as_str(), "w:hdr" | "w:ftr")
    }

    fn opaque(&mut self, opaque: &Opaque, style: Option<&str>, rtl: bool) {
        let source = opaque.source.and_then(|(first, _)| self.index.get(&first).copied());
        match opaque.kind.as_str() {
            "comment" | "deleted" | "break" => {}
            "footnote" => {
                let id = source.and_then(|el| el.attr("w:id"));
                if let Some(code) = id.and_then(|id| self.note(&id)) {
                    put!(self, "footnote({code})\n");
                }
            }
            "endnote" => {
                let marks =
                    Marks { look: Look { vert: Some(Vert::Super), ..Default::default() }, ..Default::default() };
                self.text(&opaque.label, &marks, style, rtl);
                let id = source.and_then(|el| el.attr("w:id")).unwrap_or_default();
                self.endnotes.push(id);
            }
            "field" => {
                let code = self.field(opaque);
                let marks = self.field_marks(opaque);
                let number = match code.split_whitespace().next().unwrap_or_default() {
                    "PAGE" => "counter(page).get()",
                    "NUMPAGES" | "SECTIONPAGES" => "counter(page).final()",
                    _ => return self.text(&opaque.label, &marks, style, rtl),
                };
                let look = self.look(&marks, style, rtl);
                let fonts = self.font_list(look.font.as_deref());
                let size = size_of(look.size);
                put!(self, "context text(font: ({fonts}), size: {size}pt, digits({number}.first()))\n");
            }
            _ => {
                for (at, line) in opaque.label.lines().enumerate() {
                    if at > 0 {
                        put!(self, "linebreak()\n");
                    }
                    self.text(line, &Marks::default(), style, rtl);
                }
            }
        }
    }

    /// The runs of a field, from its first to its last element.
    fn field_runs(&self, opaque: &Opaque) -> Vec<&'a Element> {
        let Some((first, last)) = opaque.source else { return Vec::new() };
        let mut ids: Vec<u32> = self.index.keys().copied().filter(|id| (first..=last).contains(id)).collect();
        ids.sort_unstable();
        ids.iter().map(|id| self.index[id]).filter(|el| el.name == "w:r" || el.name == "w:fldSimple").collect()
    }

    fn field(&self, opaque: &Opaque) -> String {
        self.field_runs(opaque).into_iter().map(field_code).collect::<String>().trim().to_string()
    }

    fn field_marks(&self, opaque: &Opaque) -> Marks {
        let runs = self.field_runs(opaque);
        let shown = runs.iter().find(|el| el.child("w:t").is_some());
        let run = shown.and_then(|el| el.child("w:rPr")).map(|el| el.id);
        let mut marks = Marks { run, ..Default::default() };
        if let Some(id) = run {
            marks.look =
                self.doc.styles.marks(self.index.get(&id).copied(), None, self.doc.digits != Digits::Latin, false).look;
        }
        marks
    }

    /// The code of a footnote's text.
    fn note(&mut self, id: &str) -> Option<String> {
        let part = self.notes.take()?;
        let note = part.document.root.elements().find(|el| el.attr("w:id").as_deref() == Some(id));
        let code = note.map(|note| {
            let blocks = Reader::new(self.doc, &part).read(note).blocks;
            let mut maker = self.inner(&part);
            maker.flowing(&blocks);
            let (code, files, images) = (maker.out, maker.files, maker.images);
            self.files = files;
            self.images = images;
            format!("{{\n{code}}}")
        });
        self.notes = Some(part);
        code
    }

    /// Paragraphs that follow the note's number on the same line.
    fn flowing(&mut self, blocks: &[Block]) {
        for (at, block) in blocks.iter().enumerate() {
            let Block::Para(para) = block else { continue };
            if at > 0 {
                put!(self, "linebreak()\n");
            }
            let style = self.properties(para).and_then(|el| el.child_val("w:pStyle"));
            for inline in &para.inlines {
                self.inline(inline, style.as_deref(), para.rtl.unwrap_or(false));
            }
        }
    }

    fn write_endnotes(&mut self) {
        let ids = std::mem::take(&mut self.endnotes);
        if ids.is_empty() {
            return;
        }
        let name = self.doc.package.related("endnotes").unwrap_or_default();
        let footnotes = std::mem::replace(&mut self.notes, Part::read(&self.doc.package, &name).ok());
        put!(self, "block(above: 24pt, line(length: 30%, stroke: 0.5pt))\n");
        for (at, id) in ids.iter().enumerate() {
            if let Some(code) = self.note(id) {
                let label = format_number(at as i32 + 1, "lowerRoman", Digits::Latin);
                put!(self, "block(above: 4pt, {{ super({}); h(3pt); {code} }})\n", quote(&label));
            }
        }
        self.notes = footnotes;
    }

    /// A fresh table of contents: the pages in the Word file may differ.
    fn contents(&mut self, opaque: &Opaque) {
        let code = self.field(opaque);
        let depth: u8 = code
            .split("\\o")
            .nth(1)
            .and_then(|rest| rest.split('"').nth(1)?.rsplit('-').next()?.trim().parse().ok())
            .unwrap_or(3);
        let rtl = self.doc.digits != Digits::Latin;
        for (at, (level, text)) in self.headings.clone().into_iter().enumerate() {
            if level > depth {
                continue;
            }
            let indent = LIST_INDENT * (level - 1) as f32;
            let (left, right) = if rtl { (0.0, indent) } else { (indent, 0.0) };
            put!(self, "block(width: 100%, above: 6pt, inset: (left: {left}pt, right: {right}pt), ");
            put!(self, "link(<heading{at}>, {{\n");
            self.text(&text, &Marks::default(), None, rtl);
            put!(self, "box(width: 1fr, inset: (x: 4pt), repeat(gap: 2pt)[.])\n");
            put!(self, "context digits(counter(page).at(<heading{at}>).first())\n}}))\n");
        }
        self.previous = Some((12.0, None));
    }

    fn image(&mut self, image: &Image) {
        let Some(file) = self.load(&image.media) else {
            if !image.alt.is_empty() {
                self.text(&image.alt, &Marks::default(), None, self.doc.digits != Digits::Latin);
            }
            return;
        };
        let (width, height) = (image.width as f32 * 0.75, image.height as f32 * 0.75);
        let name = quote(&image_name(file));
        if width <= 0.0 || height <= 0.0 {
            put!(self, "box(image({name}))\n");
            return;
        }
        let scale = (self.width / width).min(1.0);
        put!(self, "box(image({name}, width: {}pt, height: {}pt", width * scale, height * scale);
        put!(self, ", fit: \"stretch\", alt: {}))\n", quote(&image.alt));
    }

    /// Loads a picture once, and checks that Typst can read it: a single bad
    /// one would otherwise leave the user without any PDF.
    fn load(&mut self, media: &str) -> Option<usize> {
        if let Some(known) = self.images.get(media) {
            return *known;
        }
        let own = media.strip_prefix(&format!("{}/", self.doc.key));
        let bytes = own.and_then(|part| self.doc.package.part(part)).or_else(|| (self.media)(media));
        let file = bytes.map(Bytes::new).filter(readable).map(|bytes| {
            self.files.push(bytes);
            self.files.len() - 1
        });
        self.images.insert(media.to_string(), file);
        file
    }

    fn table(&mut self, table: &Table) {
        let source = table.source.and_then(|id| self.index.get(&id).copied());
        let properties = source.and_then(|el| el.child("w:tblPr"));
        let style = properties.and_then(|el| el.child_val("w:tblStyle"));
        let mut layers: Vec<&Element> = properties.into_iter().collect();
        layers.extend(self.doc.styles.table_properties(style.as_deref()));
        let borders = layers.iter().find_map(|el| el.child("w:tblBorders"));
        let is_new = source.is_none();
        let line = |names: &[&str]| -> String {
            match borders {
                Some(borders) => names.iter().find_map(|name| borders.child(name)).map_or("none".into(), stroke),
                None if is_new => "0.5pt".into(),
                None => "none".into(),
            }
        };
        let (top, bottom) = (line(&["w:top"]), line(&["w:bottom"]));
        let (start, end) = (line(&["w:start", "w:left"]), line(&["w:end", "w:right"]));
        let (between_rows, between_columns) = (line(&["w:insideH"]), line(&["w:insideV"]));

        let rtl = table.rtl.unwrap_or(self.doc.digits != Digits::Latin);
        let widths = column_widths(table);
        let columns = widths.len().max(1);
        let margins =
            margins(layers.iter().find_map(|el| el.child("w:tblCellMar")), [0.0, 0.0, CELL_MARGIN, CELL_MARGIN]);
        let known: f32 = widths.iter().flatten().sum();
        let missing = widths.iter().filter(|width| width.is_none()).count();
        let share = if missing > 0 { ((self.width - known) / missing as f32).max(24.0) } else { 0.0 };
        let widths: Vec<f32> = widths.into_iter().map(|width| width.unwrap_or(share)).collect();
        let total: f32 = widths.iter().sum();
        let scale = if total > self.width { self.width / total } else { 1.0 };

        let above = self.previous.take().map_or(0.0, |(after, _)| after);
        let align = match properties.and_then(|el| el.child_val("w:jc")).as_deref() {
            Some("center") => "center",
            Some("right" | "end") => "end",
            _ => "start",
        };
        put!(self, "block(width: 100%, above: {above}pt, {{\nset text({})\n", self.language(rtl));
        let list: String = widths.iter().map(|width| format!("{}pt, ", width * scale)).collect();
        put!(self, "align({align}, table(columns: ({list}), inset: 0pt, stroke: none, align: start + top,\n");

        let header_rows = table
            .rows
            .iter()
            .take_while(|row| {
                let source = row.source.and_then(|id| self.index.get(&id).copied());
                let repeats = source.and_then(|el| flag(el.child("w:trPr")?, "w:tblHeader")).unwrap_or(false);
                let new = row.source.is_none() && !row.cells.is_empty() && row.cells.iter().all(|cell| cell.header);
                (repeats || new) && row.cells.iter().all(|cell| cell.rowspan == 1)
            })
            .count();
        let outer = (self.width, self.nested, self.table_style.take());
        self.nested = true;
        self.table_style = style;
        let mut covered: HashSet<(usize, usize)> = HashSet::new();
        for (r, row) in table.rows.iter().enumerate() {
            if r == 0 && header_rows > 0 && header_rows < table.rows.len() {
                put!(self, "table.header(\n");
            }
            let mut column = 0;
            for cell in &row.cells {
                while covered.contains(&(r, column)) {
                    column += 1;
                }
                let (spans, reaches) = (cell.colspan as usize, cell.rowspan as usize);
                for y in r..r + reaches {
                    covered.extend((column..column + spans).map(|x| (y, x)));
                }
                put!(self, "table.cell(x: {column}, y: {r}, colspan: {spans}, rowspan: {reaches}, ");
                if !cell.is_gap() {
                    let sides = [
                        if r == 0 { &top } else { &between_rows },
                        if r + reaches >= table.rows.len() { &bottom } else { &between_rows },
                        if column == 0 { &start } else { &between_columns },
                        if column + spans >= columns { &end } else { &between_columns },
                    ];
                    self.width = widths.iter().skip(column).take(spans).sum::<f32>() * scale;
                    self.cell(cell, sides.map(String::as_str), margins, rtl);
                } else {
                    put!(self, "none),\n");
                }
                column += spans;
            }
            if r + 1 == header_rows && header_rows < table.rows.len() {
                put!(self, "),\n");
            }
        }
        (self.width, self.nested, self.table_style) = outer;
        put!(self, "))\n}})\n");
        self.previous = Some((0.0, None));
    }

    fn cell(&mut self, cell: &Cell, [top, bottom, start, end]: [&str; 4], around: [f32; 4], rtl: bool) {
        let source = cell.source.and_then(|id| self.index.get(&id).copied());
        let properties = source.and_then(|el| el.child("w:tcPr"));
        let [above, below, before, after] = margins(properties.and_then(|el| el.child("w:tcMar")), around);
        self.width -= before + after;
        let own = properties.and_then(|el| el.child("w:tcBorders"));
        let side = |names: &[&str], default: &str| {
            let own = own.and_then(|el| names.iter().find_map(|name| el.child(name)));
            own.map_or(default.to_string(), stroke)
        };
        let (start, end) = (side(&["w:start", "w:left"], start), side(&["w:end", "w:right"], end));
        let (left, right) = if rtl { (end, start) } else { (start, end) };
        let (x, y) = if rtl { (after, before) } else { (before, after) };
        put!(self, "inset: (top: {above}pt, bottom: {below}pt, left: {x}pt, right: {y}pt), ");
        put!(
            self,
            "stroke: (top: {}, bottom: {}, left: {left}, right: {right}), ",
            side(&["w:top"], top),
            side(&["w:bottom"], bottom)
        );
        if let Some(fill) = &cell.fill {
            put!(self, "fill: rgb({}), ", quote(fill));
        }
        match properties.and_then(|el| el.child_val("w:vAlign")).as_deref() {
            Some("center") => {
                put!(self, "align: start + horizon, ");
            }
            Some("bottom") => {
                put!(self, "align: start + bottom, ");
            }
            _ => {}
        }
        put!(self, "{{\n");
        let outer = self.previous.take();
        let mut blocks = cell.blocks.clone();
        if cell.header {
            crate::word::bold(&mut blocks);
        }
        self.blocks(&blocks, 0, None);
        if let Some((after, _)) = std::mem::replace(&mut self.previous, outer) {
            put!(self, "v({after}pt)\n");
        }
        put!(self, "}}),\n");
    }
}

fn readable(bytes: &Bytes) -> bool {
    match ExchangeFormat::detect(bytes) {
        Some(format) => RasterImage::plain(bytes.clone(), format).is_ok(),
        None => SvgImage::new(bytes.clone()).is_ok(),
    }
}

/// Column widths in points, where a cell of one column states them.
fn column_widths(table: &Table) -> Vec<Option<f32>> {
    let mut out: Vec<Option<f32>> = Vec::new();
    let mut covered: HashSet<(usize, usize)> = HashSet::new();
    for (r, row) in table.rows.iter().enumerate() {
        let mut column = 0;
        for cell in &row.cells {
            while covered.contains(&(r, column)) {
                column += 1;
            }
            let spans = cell.colspan as usize;
            for y in r..r + cell.rowspan as usize {
                covered.extend((column..column + spans).map(|x| (y, x)));
            }
            if out.len() < column + spans {
                out.resize(column + spans, None);
            }
            for (offset, width) in cell.widths.iter().enumerate().take(spans).filter(|(_, width)| **width > 0) {
                out[column + offset].get_or_insert(*width as f32 * 0.75);
            }
            column += spans;
        }
    }
    out
}

/// The space above, below, before and after the text of a cell, in points.
fn margins(el: Option<&Element>, default: [f32; 4]) -> [f32; 4] {
    let sides: [&[&str]; 4] = [&["w:top"], &["w:bottom"], &["w:start", "w:left"], &["w:end", "w:right"]];
    let mut out = default;
    for (space, names) in out.iter_mut().zip(sides) {
        let own = el.and_then(|el| names.iter().find_map(|name| el.child(name)));
        if let Some(twips) = own.and_then(|el| el.attr("w:w")?.parse::<f32>().ok()) {
            *space = twips.max(0.0) / 20.0;
        }
    }
    out
}

/// A border element as a Typst stroke. Word measures lines in eighths of a point.
fn stroke(el: &Element) -> String {
    let kind = el.attr("w:val").unwrap_or_default();
    if kind == "nil" || kind == "none" {
        return "none".into();
    }
    let width = el.attr("w:sz").and_then(|v| v.parse::<f32>().ok()).unwrap_or(4.0) / 8.0;
    match el.attr("w:color").and_then(|c| color(&c)) {
        Some(color) => format!("{width}pt + rgb({})", quote(&color)),
        None => format!("{width}pt"),
    }
}

fn size_of(half_points: Option<u32>) -> f32 {
    half_points.map_or(DEFAULT_SIZE, |half| half as f32 / 2.0)
}

/// Text as a Typst string.
fn quote(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            '\n' => out.push_str("\\n"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
