//! Writes the editor's document back into the Word file it came from.
//!
//! The file as it was opened is the starting point. A paragraph or table that
//! still equals what the reader made of it is copied from there unchanged. Only
//! what the user edited is written anew, on top of its old properties.

use std::collections::{HashMap, HashSet};

use super::import::{Place, Reader, WordDoc};
use super::model::*;
use super::package::Package;
use super::styles::{Styles, flag, highlight_name, installed_name, is_complex, is_rtl_char};
use super::xml::{Document, Element, Node};

#[rustfmt::skip]
const PARAGRAPH_ORDER: &[&str] = &[
    "w:pStyle", "w:keepNext", "w:keepLines", "w:pageBreakBefore", "w:framePr", "w:widowControl", "w:numPr",
    "w:suppressLineNumbers", "w:pBdr", "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap",
    "w:overflowPunct", "w:topLinePunct", "w:autoSpaceDE", "w:autoSpaceDN", "w:bidi", "w:adjustRightInd",
    "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing", "w:mirrorIndents", "w:suppressOverlap", "w:jc",
    "w:textDirection", "w:textAlignment", "w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr",
    "w:sectPr", "w:pPrChange",
];
#[rustfmt::skip]
const RUN_ORDER: &[&str] = &[
    "w:rStyle", "w:rFonts", "w:b", "w:bCs", "w:i", "w:iCs", "w:caps", "w:smallCaps", "w:strike", "w:dstrike",
    "w:outline", "w:shadow", "w:emboss", "w:imprint", "w:noProof", "w:snapToGrid", "w:vanish", "w:webHidden",
    "w:color", "w:spacing", "w:w", "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u", "w:effect",
    "w:bdr", "w:shd", "w:fitText", "w:vertAlign", "w:rtl", "w:cs", "w:em", "w:lang", "w:eastAsianLayout",
    "w:specVanish", "w:oMath", "w:rPrChange",
];
#[rustfmt::skip]
const CELL_ORDER: &[&str] = &[
    "w:cnfStyle", "w:tcW", "w:gridSpan", "w:hMerge", "w:vMerge", "w:tcBorders", "w:shd", "w:noWrap", "w:tcMar",
    "w:textDirection", "w:tcFitText", "w:vAlign", "w:hideMark",
];
#[rustfmt::skip]
const TABLE_ORDER: &[&str] = &[
    "w:tblStyle", "w:tblpPr", "w:tblOverlap", "w:bidiVisual", "w:tblStyleRowBandSize", "w:tblStyleColBandSize",
    "w:tblW", "w:jc", "w:tblCellSpacing", "w:tblInd", "w:tblBorders", "w:shd", "w:tblLayout", "w:tblCellMar",
    "w:tblLook",
];
/// Pairs of elements that mark a range and mean nothing alone.
#[rustfmt::skip]
const RANGES: &[(&str, &str)] = &[
    ("w:bookmarkStart", "w:bookmarkEnd"),
    ("w:commentRangeStart", "w:commentRangeEnd"),
    ("w:permStart", "w:permEnd"),
    ("w:moveFromRangeStart", "w:moveFromRangeEnd"),
    ("w:moveToRangeStart", "w:moveToRangeEnd"),
];
/// The text width of an A4 page with Word's usual margins, in twips.
const TEXT_WIDTH: u32 = 9026;
const TWIPS_PER_PIXEL: u32 = 15;
const EMU_PER_PIXEL: u64 = 9525;
const LIST_INDENT: u32 = 360;

/// Loads a picture by the name that the editor stores for it.
pub type LoadMedia<'a> = &'a dyn Fn(&str) -> Option<Vec<u8>>;

/// Writes `blocks` into `doc`. `rtl` is the direction of new paragraphs that
/// have none of their own.
pub fn save(doc: &WordDoc, blocks: &[Block], rtl: bool, media: LoadMedia) -> Result<Vec<u8>, String> {
    let mut writer = Writer::new(doc, blocks, rtl, media);
    let body = doc.body();
    let mut children = writer.container(body, blocks);
    if matches!(children.last(), Some(Node::Element(el)) if el.name == "w:tbl") {
        children.push(Node::Element(Element::new("w:p")));
    }
    children.extend(body.child("w:sectPr").cloned().map(Node::Element));

    let mut root = doc.main.document.root.clone();
    if let Some(body) = root.child_mut("w:body") {
        body.children = children;
    }
    drop_half_ranges(&mut root);
    for (prefix, uri) in [
        ("xmlns:r", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"),
        ("xmlns:wp", "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"),
    ] {
        if root.attr(prefix).is_none() {
            root.set_attr(prefix, uri);
        }
    }

    let mut package = writer.package;
    if let Some((name, document)) = writer.numbering {
        package.set_part(&name, document.to_bytes());
    }
    let main = package.main.clone();
    package.set_part(&main, doc.main.document.with_root(root).to_bytes());
    package.write()
}

struct Writer<'a> {
    doc: &'a WordDoc,
    package: Package,
    index: HashMap<u32, &'a Element>,
    parents: HashMap<u32, &'a Element>,
    /// The paragraphs and tables as the reader made them.
    paras: HashMap<u32, Para>,
    tables: HashMap<u32, Table>,
    places: HashMap<u32, Place>,
    /// How often each source is used in the new document, and was so far.
    uses: HashMap<u32, (usize, usize)>,
    numbering: Option<(String, Document)>,
    bullets: Option<u32>,
    links: HashMap<String, String>,
    pictures: u32,
    rtl: bool,
    media: LoadMedia<'a>,
}

/// An element to put around neighbouring pieces.
#[derive(Clone)]
enum Shell<'a> {
    Source(&'a Element),
    Link(String),
}

type Piece<'a> = (Vec<Shell<'a>>, Vec<Node>);

/// The list level of the paragraph being written.
#[derive(Clone, Copy)]
struct ListLevel {
    place: Place,
    num: u32,
    level: u8,
}

impl PartialEq for Shell<'_> {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Shell::Source(a), Shell::Source(b)) => a.id == b.id,
            (Shell::Link(a), Shell::Link(b)) => a == b,
            _ => false,
        }
    }
}

impl<'a> Writer<'a> {
    fn new(doc: &'a WordDoc, blocks: &[Block], rtl: bool, media: LoadMedia<'a>) -> Self {
        let mut parents = HashMap::new();
        doc.main.document.root.walk(&mut |el| {
            for child in el.elements() {
                parents.insert(child.id, el);
            }
        });
        let imported = doc.import();
        let mut writer = Writer {
            doc,
            package: doc.package.clone(),
            index: doc.main.index(),
            parents,
            paras: HashMap::new(),
            tables: HashMap::new(),
            places: imported.places,
            uses: HashMap::new(),
            numbering: None,
            bullets: None,
            links: HashMap::new(),
            pictures: 0,
            rtl,
            media,
        };
        writer.remember(imported.blocks);
        writer.count_uses(blocks);
        writer
    }

    fn remember(&mut self, blocks: Vec<Block>) {
        for block in blocks {
            match block {
                Block::Para(para) => {
                    if let Some(id) = para.source {
                        self.paras.insert(id, para);
                    }
                }
                Block::List(list) => list.items.into_iter().for_each(|item| self.remember(item)),
                Block::Table(table) => {
                    for cell in table.rows.iter().flat_map(|row| &row.cells) {
                        self.remember(cell.blocks.clone());
                    }
                    if let Some(id) = table.source {
                        self.tables.insert(id, table);
                    }
                }
                _ => {}
            }
        }
    }

    fn count_uses(&mut self, blocks: &[Block]) {
        for block in blocks {
            let id = match block {
                Block::Para(para) => para.source,
                Block::Table(table) => table.source,
                _ => None,
            };
            if let Some(id) = id {
                self.uses.entry(id).or_default().1 += 1;
            }
            match block {
                Block::List(list) => list.items.iter().for_each(|item| self.count_uses(item)),
                Block::Table(table) => {
                    table.rows.iter().flat_map(|row| &row.cells).for_each(|cell| self.count_uses(&cell.blocks));
                }
                _ => {}
            }
        }
    }

    /// Notes that a source is written once more: is it the first, the last?
    fn use_source(&mut self, id: u32) -> (bool, bool) {
        let (seen, total) = self.uses.entry(id).or_insert((0, 1));
        *seen += 1;
        (*seen == 1, *seen >= *total)
    }

    /// Writes the blocks of the body or of a table cell. Wrappers and marks
    /// that stood between the old blocks go back around and between them.
    fn container(&mut self, source: &'a Element, blocks: &[Block]) -> Vec<Node> {
        let mut around = Surroundings::default();
        around.collect(source, &[]);
        let mut pieces: Vec<(Option<u32>, Vec<Node>)> = Vec::new();
        self.blocks(blocks, None, &mut pieces);

        let mut wrapped: Vec<Piece<'a>> = Vec::new();
        let chains: Vec<Option<Vec<Shell<'a>>>> =
            pieces.iter().map(|(id, _)| around.shells.get(&(*id)?).cloned()).collect();
        for (at, (id, nodes)) in pieces.into_iter().enumerate() {
            let chain = chains[at].clone().unwrap_or_else(|| {
                // A new block belongs to the wrapper that both neighbours share.
                let before = chains[..at].iter().rev().flatten().next();
                let after = chains[at + 1..].iter().flatten().next();
                before.filter(|chain| Some(*chain) == after).cloned().unwrap_or_default()
            });
            let marks = id.and_then(|id| around.before.remove(&id)).unwrap_or_default();
            wrapped.push((chain, marks.into_iter().cloned().map(Node::Element).chain(nodes).collect()));
        }
        wrapped.push((Vec::new(), around.after.into_iter().cloned().map(Node::Element).collect()));
        self.assemble(wrapped, None)
    }

    fn assemble(&mut self, pieces: Vec<Piece<'a>>, paragraph: Option<&Element>) -> Vec<Node> {
        let mut out = Vec::new();
        let mut pieces = pieces.into_iter().peekable();
        while let Some((mut chain, nodes)) = pieces.next() {
            if chain.is_empty() {
                out.extend(nodes);
                continue;
            }
            let shell = chain.remove(0);
            let mut inner = vec![(chain, nodes)];
            while let Some((mut chain, nodes)) = pieces.next_if(|(chain, _)| chain.first() == Some(&shell)) {
                chain.remove(0);
                inner.push((chain, nodes));
            }
            let nodes = self.assemble(inner, paragraph);
            out.push(Node::Element(self.wrap(&shell, nodes, paragraph)));
        }
        out
    }

    fn wrap(&mut self, shell: &Shell, nodes: Vec<Node>, paragraph: Option<&Element>) -> Element {
        match shell {
            Shell::Source(source) => {
                let mut el = Element::new(&source.name);
                el.attrs = source.attrs.clone();
                if source.name == "w:sdt" {
                    el.children = source.children.clone();
                    if let Some(content) = el.child_mut("w:sdtContent") {
                        content.children = nodes;
                    }
                } else {
                    el.children = nodes;
                }
                el
            }
            Shell::Link(href) => {
                let mut el = Element::new("w:hyperlink");
                if let Some(old) = paragraph.and_then(|p| self.old_link(p, href)) {
                    el.attrs = old.attrs.clone();
                } else if let Some(anchor) = href.strip_prefix('#') {
                    el.set_attr("w:anchor", anchor);
                } else {
                    el.set_attr("r:id", &self.link(href));
                }
                el.children = nodes;
                el
            }
        }
    }

    fn old_link<'b>(&self, paragraph: &'b Element, href: &str) -> Option<&'b Element> {
        let mut found = None;
        paragraph.walk(&mut |el| {
            if el.name == "w:hyperlink" && found.is_none() {
                let target = el.attr("r:id").and_then(|id| Some(self.doc.main.rels.get(&id)?.target.clone()));
                let anchor = el.attr("w:anchor").map(|a| format!("#{a}")).unwrap_or_default();
                if target.unwrap_or_default() + &anchor == href {
                    found = Some(el);
                }
            }
        });
        found
    }

    fn link(&mut self, href: &str) -> String {
        if let Some(id) = self.links.get(href) {
            return id.clone();
        }
        let id = self.package.add_relationship("hyperlink", href, true);
        self.links.insert(href.to_string(), id.clone());
        id
    }

    /// Whether `second` came right after `first` in the opened file.
    fn touch(&self, first: Option<u32>, second: Option<u32>) -> bool {
        let (Some(first), Some(second)) = (first, second) else { return false };
        self.parents.get(&first).is_some_and(|parent| {
            let ids: Vec<u32> = parent.elements().map(|el| el.id).collect();
            ids.windows(2).any(|pair| pair == [first, second])
        })
    }

    fn blocks(&mut self, blocks: &[Block], list: Option<ListLevel>, out: &mut Vec<(Option<u32>, Vec<Node>)>) {
        for (at, block) in blocks.iter().enumerate() {
            // Only the first paragraph of a list item carries the number.
            let level = list.filter(|_| at == 0);
            match block {
                Block::Para(para) => {
                    let mut el = self.paragraph(para, level);
                    if let (Some(list), None) = (list, level) {
                        indent_under(&mut el, list.level);
                    }
                    out.push((para.source, vec![Node::Element(el)]));
                }
                Block::List(inner) => {
                    let depth = list.map_or(0, |list| list.place.depth + 1);
                    self.list(inner, depth, out);
                }
                Block::Table(table) => {
                    let after_table = out.last().is_some_and(|(before, nodes)| {
                        matches!(nodes.last(), Some(Node::Element(el)) if el.name == "w:tbl")
                            && !self.touch(*before, table.source)
                    });
                    let el = self.table(table);
                    // Word joins two tables that have nothing between them.
                    if after_table {
                        out.push((None, vec![Node::Element(Element::new("w:p"))]));
                    }
                    out.push((table.source, vec![Node::Element(el)]));
                }
                Block::Opaque(opaque) => {
                    let nodes = self.sources(opaque.source);
                    if nodes.is_empty() {
                        for line in opaque.label.lines() {
                            let text = Inline::Text(line.to_string(), Marks::default());
                            let para = Para { inlines: vec![text], ..Default::default() };
                            let el = self.paragraph(&para, None);
                            out.push((None, vec![Node::Element(el)]));
                        }
                    } else {
                        let first = opaque.source.map(|(first, _)| first);
                        out.push((first, nodes.into_iter().cloned().map(Node::Element).collect()));
                    }
                }
                Block::Rule => {
                    let line = Element::new("w:bottom")
                        .with_attr("w:val", "single")
                        .with_attr("w:sz", "6")
                        .with_attr("w:space", "1")
                        .with_attr("w:color", "auto");
                    let properties = Element::new("w:pPr").with_child(Element::new("w:pBdr").with_child(line));
                    out.push((None, vec![Node::Element(Element::new("w:p").with_child(properties))]));
                }
            }
        }
    }

    /// The neighbouring source elements from the first to the last of a span.
    fn sources(&self, span: Option<Span>) -> Vec<&'a Element> {
        let Some((first, last)) = span else { return Vec::new() };
        let Some(parent) = self.parents.get(&first) else { return Vec::new() };
        let inside = |el: &&Element| el.id >= first && el.id <= last;
        let found: Vec<&Element> = parent.elements().filter(inside).collect();
        // A span that leaves its parent does not come from this reader.
        if found.last().is_some_and(|el| el.id == last) { found } else { Vec::new() }
    }

    fn list(&mut self, list: &List, depth: u8, out: &mut Vec<(Option<u32>, Vec<Node>)>) {
        let known = list.num.filter(|num| {
            let level = self.doc.numbering.level(*num, depth).or(self.doc.numbering.level(*num, 0));
            level.is_some_and(|level| (level.format != "bullet") == list.ordered)
        });
        let place = Place { num: known, depth, ordered: list.ordered };
        // Items that stayed in their list know which Word level that list has.
        let level = list.items.iter().find_map(|item| {
            let Block::Para(para) = item.first()? else { return None };
            let source = para.source.filter(|id| self.places.get(id) == Some(&place))?;
            let properties = self.index.get(&source)?.child("w:pPr");
            Some(self.doc.styles.paragraph(properties, |_, _| None).num?.1)
        });
        let num = known.unwrap_or_else(|| self.new_list(list));
        let level = ListLevel { place, num, level: level.unwrap_or(depth).min(8) };
        for item in &list.items {
            self.blocks(item, Some(level), out);
        }
    }

    /// Defines a list in the numbering part and returns its `numId`.
    fn new_list(&mut self, list: &List) -> u32 {
        if !list.ordered
            && let Some(num) = self.bullets
        {
            return num;
        }
        let (_, numbering) = self.numbering.get_or_insert_with(|| {
            let name = self.package.related("numbering").unwrap_or_else(|| {
                self.package.add_part(
                    "numbering.xml",
                    "numbering",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml",
                    super::template::NUMBERING.as_bytes().to_vec(),
                )
            });
            let document = self.package.xml(&name).unwrap_or_else(|| {
                Document::parse(super::template::NUMBERING.as_bytes()).expect("the template is well-formed")
            });
            (name, document)
        });
        let root = &mut numbering.root;
        let next = |element: &str, attr: &str, root: &Element| {
            let used = root.elements().filter(|el| el.name == element);
            used.filter_map(|el| el.attr(attr)?.parse::<u32>().ok()).max().map_or(1, |max| max + 1)
        };
        let shared = next("w:abstractNum", "w:abstractNumId", root);
        let num = next("w:num", "w:numId", root);
        let format = list.format.as_deref().unwrap_or("decimal");
        let definition = list_definition(shared, list.ordered, format, list.start);
        // All definitions have to come before the first number.
        let at = root
            .children
            .iter()
            .position(|node| matches!(node, Node::Element(el) if el.name == "w:num"))
            .unwrap_or(root.children.len());
        root.children.insert(at, Node::Element(definition));
        let at = root
            .children
            .iter()
            .rposition(|node| matches!(node, Node::Element(el) if el.name.starts_with("w:")))
            .map_or(0, |at| at + 1);
        let entry = Element::new("w:num")
            .with_attr("w:numId", &num.to_string())
            .with_child(Element::new("w:abstractNumId").with_attr("w:val", &shared.to_string()));
        root.children.insert(at, Node::Element(entry));
        if !list.ordered {
            self.bullets = Some(num);
        }
        num
    }

    fn paragraph(&mut self, para: &Para, list: Option<ListLevel>) -> Element {
        let source = para.source.and_then(|id| self.index.get(&id).copied()).filter(|el| el.name == "w:p");
        let (first, last) = match source {
            Some(el) => self.use_source(el.id),
            None => (true, true),
        };
        let old = source.and_then(|el| self.paras.get(&el.id)).cloned();
        let old_place = source.and_then(|el| self.places.get(&el.id)).copied();
        let same_place = old_place == list.map(|list| list.place);
        if let (Some(el), Some(old)) = (source, &old)
            && old.same_as(para)
            && same_place
        {
            let mut copy = el.clone();
            if !(first && last) {
                forget_identity(&mut copy, first, last);
            }
            return copy;
        }

        let styles = &self.doc.styles;
        let mut properties = source.and_then(|el| el.child("w:pPr")).cloned().unwrap_or(Element::new("w:pPr"));
        if !last {
            // The section ends after the last piece of a split paragraph.
            properties.remove_children("w:sectPr");
        }
        if para.heading != old.as_ref().map_or(0, |old| old.heading) {
            properties.remove_children("w:pStyle");
            properties.remove_children("w:outlineLvl");
            if para.heading > 0 {
                let id = self.heading_style(para.heading);
                properties.put_ordered(Element::new("w:pStyle").with_attr("w:val", &id), PARAGRAPH_ORDER);
            }
        }
        if !same_place {
            properties.remove_children("w:numPr");
            if old_place.is_some() {
                // The indent belonged to the old list level.
                properties.remove_children("w:ind");
            }
            let number = |num: u32, level: u8| {
                Element::new("w:numPr")
                    .with_child(Element::new("w:ilvl").with_attr("w:val", &level.to_string()))
                    .with_child(Element::new("w:numId").with_attr("w:val", &num.to_string()))
            };
            match list {
                Some(list) => properties.put_ordered(number(list.num, list.level), PARAGRAPH_ORDER),
                None if styles.paragraph(Some(&properties), |_, _| None).num.is_some() => {
                    properties.put_ordered(number(0, 0), PARAGRAPH_ORDER);
                }
                None => {}
            }
        }

        let look = styles.paragraph(Some(&properties), |_, _| None);
        let rtl = para.rtl.unwrap_or(if source.is_some() { look.rtl } else { self.rtl });
        if look.rtl != rtl {
            set_flag(&mut properties, "w:bidi", rtl, PARAGRAPH_ORDER);
        }
        let align = match para.align {
            Some(Align::Right) if rtl => None,
            Some(Align::Left) if !rtl => None,
            align => align,
        };
        let look = styles.paragraph(Some(&properties), |_, _| None);
        if look.visible_align() != align {
            properties.remove_children("w:jc");
            let plain = styles.paragraph(Some(&properties), |_, _| None).visible_align();
            if plain != align {
                let value = match align {
                    None => "left",
                    Some(Align::Center) => "center",
                    Some(Align::Justify) => "both",
                    // In Word this means the end of the line in either direction.
                    Some(Align::Left | Align::Right) => "right",
                };
                properties.put_ordered(Element::new("w:jc").with_attr("w:val", value), PARAGRAPH_ORDER);
            }
        }

        let mut out = Element::new("w:p");
        if let Some(source) = source {
            out.attrs = source.attrs.clone();
        }
        let style = properties.child_val("w:pStyle");
        if !properties.children.is_empty() {
            out.children.push(Node::Element(properties));
        }
        let marks = match (source, &old) {
            (Some(el), Some(old)) if first => self.range_marks(el, old, para),
            _ => Vec::new(),
        };
        let pieces = self.inlines(para, &marks, style.as_deref(), rtl);
        out.children.extend(self.assemble(pieces, source));
        if !(first && last) {
            forget_identity(&mut out, first, last);
        }
        out
    }

    /// Where bookmarks and comment ranges go in the edited text: they keep
    /// their distance to the unchanged text before or after them.
    fn range_marks(&self, source: &'a Element, old: &Para, new: &Para) -> Vec<(usize, &'a Element)> {
        let is_mark = |el: &Element| RANGES.iter().any(|(a, b)| el.name == *a || el.name == *b);
        let marks: Vec<(usize, &Element)> = source.elements().enumerate().filter(|(_, el)| is_mark(el)).collect();
        if marks.is_empty() {
            return Vec::new();
        }
        let (old_units, new_units) = (units(old), units(new));
        let (old_len, new_len) = (old_units.len(), new_units.len());
        let same = |(a, b): &(&Unit, &Unit)| a == b;
        let prefix = old_units.iter().zip(&new_units).take_while(same).count();
        let room = old_len.min(new_len) - prefix;
        let suffix = old_units.iter().rev().zip(new_units.iter().rev()).take(room).take_while(same).count();
        let nodes: Vec<Node> = source.elements().cloned().map(Node::Element).collect();
        marks
            .into_iter()
            .map(|(at, el)| {
                let mut before = Element::new("w:p");
                before.children = nodes[..at].to_vec();
                let mut body = Element::new("w:body");
                body.children.push(Node::Element(before));
                let read = Reader::new(self.doc, &self.doc.main).read(&body).blocks;
                let mut offset = 0;
                visit_paras(&read, &mut |para| offset += units(para).len());
                let before_edit = offset <= prefix;
                let after_edit = offset + suffix >= old_len;
                // At the edge of the edit both hold. Then the new text belongs
                // inside the range, so its end moves along.
                let is_end = RANGES.iter().any(|(_, end)| el.name == *end);
                let moved = if after_edit && (is_end || !before_edit) {
                    new_len - old_len.saturating_sub(offset)
                } else {
                    offset.min(prefix)
                };
                (moved, el)
            })
            .collect()
    }

    fn inlines(&mut self, para: &Para, marks: &[(usize, &Element)], style: Option<&str>, rtl: bool) -> Vec<Piece<'a>> {
        let mut out: Vec<Piece<'a>> = Vec::new();
        let mut waiting = marks.iter().peekable();
        let mut offset = 0;
        for inline in &para.inlines {
            let mut rest = match inline {
                Inline::Text(text, _) => text.as_str(),
                _ => "",
            };
            loop {
                while let Some((_, mark)) = waiting.next_if(|(at, _)| *at <= offset) {
                    out.push((Vec::new(), vec![Node::Element((*mark).clone())]));
                }
                let Inline::Text(_, marks) = inline else {
                    out.push((Vec::new(), self.piece(inline, style, rtl)));
                    offset += 1;
                    break;
                };
                let left = rest.chars().count();
                if left == 0 {
                    break;
                }
                // Stop where the next mark belongs, even inside a word.
                let take = waiting.peek().map_or(left, |(at, _)| left.min(at - offset));
                let split = rest.char_indices().nth(take).map_or(rest.len(), |(at, _)| at);
                let mut chain: Vec<Shell> = marks.link.iter().cloned().map(Shell::Link).collect();
                chain.extend(marks.wraps.iter().filter_map(|id| self.index.get(id).copied()).map(Shell::Source));
                let runs = self.text(&rest[..split], marks, style, rtl);
                out.push((chain, runs.into_iter().map(Node::Element).collect()));
                offset += take;
                rest = &rest[split..];
            }
        }
        out.extend(waiting.map(|(_, mark)| (Vec::new(), vec![Node::Element((*mark).clone())])));
        out
    }

    fn piece(&mut self, inline: &Inline, style: Option<&str>, rtl: bool) -> Vec<Node> {
        let run = |child: Element| vec![Node::Element(Element::new("w:r").with_child(child))];
        match inline {
            Inline::Break => run(Element::new("w:br")),
            Inline::PageBreak => run(Element::new("w:br").with_attr("w:type", "page")),
            Inline::Image(image) => match self.image(image) {
                Some(el) => run(el),
                None => self.text(&image.alt, &Marks::default(), style, rtl).into_iter().map(Node::Element).collect(),
            },
            Inline::Opaque(opaque) => {
                let sources = self.sources(opaque.source);
                let Some(first) = sources.first() else {
                    let runs = self.text(&opaque.label, &Marks::default(), style, rtl);
                    return runs.into_iter().map(Node::Element).collect();
                };
                let nodes = sources.iter().map(|el| Node::Element((*el).clone())).collect();
                match self.parents.get(&first.id).filter(|parent| parent.name == "w:r") {
                    Some(parent) => {
                        let mut run = Element::new("w:r");
                        run.children.extend(parent.child("w:rPr").cloned().map(Node::Element));
                        run.children.extend::<Vec<Node>>(nodes);
                        vec![Node::Element(run)]
                    }
                    None => nodes,
                }
            }
            Inline::Text(..) => Vec::new(),
        }
    }

    fn text(&self, text: &str, marks: &Marks, style: Option<&str>, paragraph_rtl: bool) -> Vec<Element> {
        let styles = &self.doc.styles;
        let base =
            self.doc.run_source(marks).and_then(|id| self.index.get(&id).copied()).filter(|el| el.name == "w:rPr");
        let complex = is_complex(base, text);
        let old = styles.marks(base, style, complex, marks.link.is_some());
        let mut properties = base.cloned().unwrap_or(Element::new("w:rPr"));
        change_look(&mut properties, styles, &old.look, &marks.look, style, complex);
        if marks.link.is_some() && base.is_none() {
            match styles.id_by_name("character", "hyperlink") {
                Some(id) => properties.put_ordered(Element::new("w:rStyle").with_attr("w:val", id), RUN_ORDER),
                None => {
                    properties.put_ordered(Element::new("w:color").with_attr("w:val", "0563C1"), RUN_ORDER);
                    properties.put_ordered(Element::new("w:u").with_attr("w:val", "single"), RUN_ORDER);
                }
            }
        }
        let size = styles.look(Some(&properties), style, complex).size;

        let mut out = Vec::new();
        for (part, rtl) in split_by_direction(text, paragraph_rtl) {
            let mut properties = properties.clone();
            if rtl.is_some_and(|rtl| rtl != flag(&properties, "w:rtl").unwrap_or(false)) {
                let rtl = rtl.unwrap_or(false);
                properties.remove_children("w:rtl");
                if rtl {
                    properties.put_ordered(Element::new("w:rtl"), RUN_ORDER);
                }
                // Word keeps a second size for right-to-left text.
                if let Some(size) = size.filter(|s| styles.look(Some(&properties), style, rtl).size != Some(*s)) {
                    set_size(&mut properties, size);
                }
            }
            let mut run = Element::new("w:r");
            if !properties.children.is_empty() {
                run.children.push(Node::Element(properties));
            }
            run.children.extend(characters(part).into_iter().map(Node::Element));
            out.push(run);
        }
        out
    }

    fn image(&mut self, image: &Image) -> Option<Element> {
        if let Some(source) = self.sources(image.source).first() {
            let mut el = (*source).clone();
            let old = image_size(source);
            if el.name == "w:drawing" && old != Some((image.width, image.height)) && image.width > 0 {
                resize(&mut el, image.width, image.height);
            }
            return Some(el);
        }
        let bytes = (self.media)(&image.media)?;
        let extension = image.media.rsplit('.').next().unwrap_or("png").to_lowercase();
        let rel = self.package.add_image(bytes, &extension);
        self.pictures += 1;
        let (width, height) = (image.width.max(1) as u64 * EMU_PER_PIXEL, image.height.max(1) as u64 * EMU_PER_PIXEL);
        // Far above the numbers that Word hands out itself.
        let id = (500_000 + self.pictures).to_string();
        let mut drawing = Document::parse(super::template::DRAWING.as_bytes()).ok()?.root;
        drawing.walk_mut(&mut |el| {
            el.id = 0;
            match el.name.as_str() {
                "wp:extent" | "a:ext" => {
                    el.set_attr("cx", &width.to_string());
                    el.set_attr("cy", &height.to_string());
                }
                "wp:docPr" | "pic:cNvPr" => {
                    el.set_attr("id", &id);
                    el.set_attr("name", &format!("Picture {id}"));
                    if !image.alt.is_empty() {
                        el.set_attr("descr", &image.alt);
                    }
                }
                "a:blip" => el.set_attr("r:embed", &rel),
                _ => {}
            }
        });
        Some(drawing)
    }

    fn heading_style(&mut self, level: u8) -> String {
        let name = format!("heading {level}");
        if let Some(id) = self.doc.styles.id_by_name("paragraph", &name) {
            return id.to_string();
        }
        // The file never used this level, so its definition is missing.
        let id = format!("Heading{level}");
        if let Some(part) = self.package.related("styles")
            && let Some(mut styles) = self.package.xml(&part)
        {
            let known = styles.root.elements().any(|el| el.attr("w:styleId").as_deref() == Some(&id));
            if !known {
                styles.root.children.push(Node::Element(super::template::heading(level)));
                self.package.set_part(&part, styles.to_bytes());
            }
        }
        id
    }

    fn table(&mut self, table: &Table) -> Element {
        let source = table.source.and_then(|id| self.index.get(&id).copied()).filter(|el| el.name == "w:tbl");
        let (first, last) = source.map_or((true, true), |el| self.use_source(el.id));
        let old = source.and_then(|el| self.tables.get(&el.id)).cloned();
        if let (Some(el), Some(old)) = (source, &old)
            && old.same_as(table)
        {
            let mut copy = el.clone();
            if !(first && last) {
                forget_identity(&mut copy, first, last);
            }
            return copy;
        }

        let layout = layout(table);
        let columns = layout.iter().map(Vec::len).max().unwrap_or(1).max(1);
        let grid = self.grid(table, &layout, columns, source, old.as_ref());

        let mut out = Element::new("w:tbl");
        let mut properties = source.and_then(|el| el.child("w:tblPr")).cloned().unwrap_or_else(table_properties);
        let rtl = table.rtl.unwrap_or(self.rtl);
        if old.as_ref().map_or(!rtl, |old| old.rtl != Some(rtl)) {
            set_flag(&mut properties, "w:bidiVisual", rtl, TABLE_ORDER);
        } else if source.is_none() {
            properties.put_ordered(Element::new("w:bidiVisual"), TABLE_ORDER);
        }
        out.children.push(Node::Element(properties));
        let mut grid_el = Element::new("w:tblGrid");
        for width in &grid {
            let column = Element::new("w:gridCol").with_attr("w:w", &width.to_string());
            grid_el.children.push(Node::Element(column));
        }
        out.children.push(Node::Element(grid_el));

        for (at, (row, slots)) in table.rows.iter().zip(&layout).enumerate() {
            let source_row = row.source.and_then(|id| self.index.get(&id).copied()).filter(|el| el.name == "w:tr");
            let mut tr = Element::new("w:tr");
            let mut row_properties = Element::new("w:trPr");
            if let Some(source) = source_row {
                tr.attrs = source.attrs.clone();
                row_properties = source.child("w:trPr").cloned().unwrap_or(row_properties);
            }
            if row.cells.first().is_some_and(|cell| !cell.is_gap()) {
                row_properties.remove_children("w:gridBefore");
                row_properties.remove_children("w:wBefore");
            }
            if row.cells.last().is_some_and(|cell| !cell.is_gap()) {
                row_properties.remove_children("w:gridAfter");
                row_properties.remove_children("w:wAfter");
            }
            if source_row.is_none() && !row.cells.is_empty() && row.cells.iter().all(|cell| cell.header) {
                row_properties.children.push(Node::Element(Element::new("w:tblHeader")));
            }
            if !row_properties.children.is_empty() {
                tr.children.push(Node::Element(row_properties));
            }

            let mut column = 0;
            while column < slots.len() {
                let Some(slot) = slots[column] else {
                    column += 1;
                    continue;
                };
                let cell = &table.rows[slot.row].cells[slot.cell];
                let span = cell.colspan as usize;
                let width: u32 = grid.iter().skip(column).take(span).sum();
                column += span;
                if cell.is_gap() {
                    continue;
                }
                tr.children.push(Node::Element(self.cell(cell, width, slot.row != at, old.as_ref())));
            }
            out.children.push(Node::Element(tr));
        }
        if !(first && last) {
            forget_identity(&mut out, first, last);
        }
        out
    }

    fn grid(
        &self,
        table: &Table,
        layout: &[Vec<Option<Slot>>],
        columns: usize,
        source: Option<&Element>,
        old: Option<&Table>,
    ) -> Vec<u32> {
        let widths = |table: &Table| -> Vec<Vec<u32>> {
            table.rows.iter().flat_map(|row| &row.cells).map(|cell| cell.widths.clone()).collect()
        };
        if let Some(grid) = source.and_then(|el| el.child("w:tblGrid")) {
            let known: Vec<u32> =
                grid.elements().filter_map(|col| col.attr("w:w")?.parse::<f32>().ok()).map(|w| w as u32).collect();
            if known.len() == columns && old.is_some_and(|old| widths(old) == widths(table)) {
                return known;
            }
        }
        let mut grid: Vec<Option<u32>> = vec![None; columns];
        for slots in layout {
            let mut column = 0;
            while column < slots.len() {
                let Some(slot) = slots[column] else {
                    column += 1;
                    continue;
                };
                let cell = &table.rows[slot.row].cells[slot.cell];
                for (offset, width) in cell.widths.iter().enumerate().filter(|(_, width)| **width > 0) {
                    if let Some(entry) = grid.get_mut(column + offset) {
                        entry.get_or_insert(width * TWIPS_PER_PIXEL);
                    }
                }
                column += cell.colspan as usize;
            }
        }
        let taken: u32 = grid.iter().flatten().sum();
        let open = grid.iter().filter(|w| w.is_none()).count().max(1) as u32;
        let share = (TEXT_WIDTH.saturating_sub(taken) / open).max(600);
        grid.into_iter().map(|width| width.unwrap_or(share)).collect()
    }

    fn cell(&mut self, cell: &Cell, width: u32, continued: bool, table: Option<&Table>) -> Element {
        let source = cell.source.and_then(|id| self.index.get(&id).copied()).filter(|el| el.name == "w:tc");
        let mut properties = source.and_then(|el| el.child("w:tcPr")).cloned().unwrap_or(Element::new("w:tcPr"));
        let old = table
            .into_iter()
            .flat_map(|table| &table.rows)
            .flat_map(|row| &row.cells)
            .find(|old| old.source.is_some() && old.source == cell.source);
        if old.is_none_or(|old| old.widths != cell.widths || old.colspan != cell.colspan) {
            let el = Element::new("w:tcW").with_attr("w:w", &width.to_string()).with_attr("w:type", "dxa");
            properties.put_ordered(el, CELL_ORDER);
        }
        properties.remove_children("w:gridSpan");
        if cell.colspan > 1 {
            let span = Element::new("w:gridSpan").with_attr("w:val", &cell.colspan.to_string());
            properties.put_ordered(span, CELL_ORDER);
        }
        properties.remove_children("w:vMerge");
        if cell.rowspan > 1 {
            let mut merge = Element::new("w:vMerge");
            if !continued {
                merge.set_attr("w:val", "restart");
            }
            properties.put_ordered(merge, CELL_ORDER);
        }
        if old.map_or(cell.fill.is_some(), |old| old.fill != cell.fill) {
            properties.remove_children("w:shd");
            if let Some(fill) = &cell.fill {
                properties.put_ordered(shading(fill), CELL_ORDER);
            }
        }

        let mut out = Element::new("w:tc").with_child(properties);
        if continued {
            out.children.push(Node::Element(Element::new("w:p")));
            return out;
        }
        let mut blocks = cell.blocks.clone();
        if cell.header {
            bold(&mut blocks);
        }
        let empty = Element::new("w:tc");
        let content = match source {
            Some(source) => self.container(source, &blocks),
            None => {
                let mut pieces = Vec::new();
                self.blocks(&blocks, None, &mut pieces);
                pieces.into_iter().flat_map(|(_, nodes)| nodes).collect()
            }
        };
        out.children.extend(content);
        // Word needs a paragraph at the end of every cell.
        let ends_well = matches!(out.children.last(), Some(Node::Element(el)) if el.name == "w:p");
        if !ends_well || out.elements().count() == empty.elements().count() + 1 {
            out.children.push(Node::Element(Element::new("w:p")));
        }
        out
    }
}

/// What stood around and between the blocks of a container.
#[derive(Default)]
struct Surroundings<'a> {
    shells: HashMap<u32, Vec<Shell<'a>>>,
    before: HashMap<u32, Vec<&'a Element>>,
    after: Vec<&'a Element>,
}

impl<'a> Surroundings<'a> {
    fn collect(&mut self, parent: &'a Element, chain: &[Shell<'a>]) {
        for el in parent.elements() {
            let content = match el.name.as_str() {
                "w:sdt" if !super::import::field_code(el).trim_start().starts_with("TOC") => el.child("w:sdtContent"),
                "w:customXml" | "w:ins" | "w:moveTo" => Some(el),
                "w:sectPr" | "w:tcPr" | "w:customXmlPr" => continue,
                "w:p" | "w:tbl" | "w:altChunk" | "w:sdt" => None,
                _ => {
                    self.after.push(el);
                    continue;
                }
            };
            match content {
                Some(content) => {
                    let mut chain = chain.to_vec();
                    chain.push(Shell::Source(el));
                    self.collect(content, &chain);
                }
                None => {
                    self.shells.insert(el.id, chain.to_vec());
                    let marks = std::mem::take(&mut self.after);
                    if !marks.is_empty() {
                        self.before.insert(el.id, marks);
                    }
                }
            }
        }
    }
}

/// A place in the table grid and the cell that covers it.
#[derive(Debug, Clone, Copy)]
struct Slot {
    row: usize,
    cell: usize,
}

/// For every row, the cell that covers each column.
fn layout(table: &Table) -> Vec<Vec<Option<Slot>>> {
    let mut out: Vec<Vec<Option<Slot>>> = vec![Vec::new(); table.rows.len()];
    for (r, row) in table.rows.iter().enumerate() {
        let mut column = 0;
        for (c, cell) in row.cells.iter().enumerate() {
            while out[r].get(column).is_some_and(Option::is_some) {
                column += 1;
            }
            let span = cell.colspan as usize;
            for slots in out.iter_mut().skip(r).take(cell.rowspan as usize) {
                if slots.len() < column + span {
                    slots.resize(column + span, None);
                }
                slots[column..column + span].fill(Some(Slot { row: r, cell: c }));
            }
            column += span;
        }
    }
    out
}

#[derive(PartialEq)]
enum Unit {
    Char(char),
    Piece(Option<Span>),
}

/// A paragraph as a sequence of characters and other pieces.
fn units(para: &Para) -> Vec<Unit> {
    let mut out = Vec::new();
    for inline in &para.inlines {
        match inline {
            Inline::Text(text, _) => out.extend(text.chars().map(Unit::Char)),
            Inline::Break | Inline::PageBreak => out.push(Unit::Char('\n')),
            Inline::Opaque(opaque) => out.push(Unit::Piece(opaque.source)),
            Inline::Image(image) => out.push(Unit::Piece(image.source)),
        }
    }
    out
}

/// Makes the paragraphs of a header cell bold.
pub fn bold(blocks: &mut [Block]) {
    for block in blocks {
        if let Block::Para(para) = block {
            for inline in &mut para.inlines {
                if let Inline::Text(_, marks) = inline {
                    marks.look.bold = true;
                }
            }
        }
    }
}

/// Removes what must be unique from a paragraph that is written twice.
fn forget_identity(el: &mut Element, first: bool, last: bool) {
    el.walk_mut(&mut |el| {
        if !first {
            el.remove_attr("w14:paraId");
            el.remove_attr("w14:textId");
            el.children.retain(
                |node| !matches!(node, Node::Element(el) if RANGES.iter().any(|(a, b)| el.name == *a || el.name == *b)),
            );
        }
        if !last && el.name == "w:pPr" {
            el.remove_children("w:sectPr");
        }
    });
}

/// Removes range ends whose other half was deleted by the user.
fn drop_half_ranges(root: &mut Element) {
    let mut seen: HashSet<(String, String)> = HashSet::new();
    root.walk(&mut |el| {
        if RANGES.iter().any(|(a, b)| el.name == *a || el.name == *b) {
            seen.insert((el.name.clone(), el.attr("w:id").unwrap_or_default()));
        }
    });
    let whole = |el: &Element| {
        let id = el.attr("w:id").unwrap_or_default();
        RANGES.iter().filter(|(a, b)| el.name == *a || el.name == *b).all(|(a, b)| {
            let other = if el.name == *a { b } else { a };
            seen.contains(&(other.to_string(), id.clone()))
        })
    };
    root.walk_mut(&mut |el| {
        el.children.retain(|node| !matches!(node, Node::Element(el) if !whole(el)));
    });
}

fn indent_under(el: &mut Element, level: u8) {
    let start = LIST_INDENT * (level as u32 + 1) * 2;
    let indent = Element::new("w:ind").with_attr("w:left", &start.to_string());
    if el.child("w:pPr").is_none() {
        el.children.insert(0, Node::Element(Element::new("w:pPr")));
    }
    if let Some(properties) = el.child_mut("w:pPr").filter(|el| el.child("w:ind").is_none()) {
        properties.put_ordered(indent, PARAGRAPH_ORDER);
    }
}

fn set_flag(properties: &mut Element, name: &str, on: bool, order: &[&str]) {
    let mut el = Element::new(name);
    if !on {
        el.set_attr("w:val", "0");
    }
    properties.put_ordered(el, order);
}

fn shading(color: &str) -> Element {
    Element::new("w:shd")
        .with_attr("w:val", "clear")
        .with_attr("w:color", "auto")
        .with_attr("w:fill", &color.trim_start_matches('#').to_uppercase())
}

fn set_size(properties: &mut Element, size: u32) {
    for name in ["w:sz", "w:szCs"] {
        properties.put_ordered(Element::new(name).with_attr("w:val", &size.to_string()), RUN_ORDER);
    }
}

/// Applies what the user changed, and nothing else, to a run's properties.
fn change_look(
    properties: &mut Element,
    styles: &Styles,
    old: &Look,
    new: &Look,
    paragraph_style: Option<&str>,
    complex: bool,
) {
    let mut toggle = |names: [&str; 2], old: bool, new: bool, shown: fn(&Look) -> bool| {
        if old == new {
            return;
        }
        names.iter().for_each(|name| properties.remove_children(name));
        if shown(&styles.look(Some(properties), paragraph_style, complex)) != new {
            // Word has no double strike to switch on here, only one to remove.
            for name in names.iter().filter(|name| !(new && **name == "w:dstrike")) {
                set_flag(properties, name, new, RUN_ORDER);
            }
        }
    };
    toggle(["w:b", "w:bCs"], old.bold, new.bold, |look| look.bold);
    toggle(["w:i", "w:iCs"], old.italic, new.italic, |look| look.italic);
    toggle(["w:strike", "w:dstrike"], old.strike, new.strike, |look| look.strike);

    if old.underline != new.underline {
        properties.remove_children("w:u");
        if styles.look(Some(properties), paragraph_style, complex).underline != new.underline {
            let value = if new.underline { "single" } else { "none" };
            properties.put_ordered(Element::new("w:u").with_attr("w:val", value), RUN_ORDER);
        }
    }
    if old.vert != new.vert {
        properties.remove_children("w:vertAlign");
        if styles.look(Some(properties), paragraph_style, complex).vert != new.vert {
            let value = match new.vert {
                Some(Vert::Super) => "superscript",
                Some(Vert::Sub) => "subscript",
                None => "baseline",
            };
            properties.put_ordered(Element::new("w:vertAlign").with_attr("w:val", value), RUN_ORDER);
        }
    }
    if old.color != new.color {
        let value = new.color.as_deref().map_or("auto".into(), |c| c.trim_start_matches('#').to_uppercase());
        properties.put_ordered(Element::new("w:color").with_attr("w:val", &value), RUN_ORDER);
    }
    if old.highlight != new.highlight {
        properties.remove_children("w:highlight");
        properties.remove_children("w:shd");
        if let Some(color) = &new.highlight {
            let el = match highlight_name(color) {
                Some(name) => Element::new("w:highlight").with_attr("w:val", name),
                None => shading(color),
            };
            properties.put_ordered(el, RUN_ORDER);
        }
    }
    if old.font != new.font {
        properties.remove_children("w:rFonts");
        if let Some(font) = &new.font {
            let mut el = Element::new("w:rFonts");
            for name in ["w:ascii", "w:hAnsi", "w:cs"] {
                el.set_attr(name, installed_name(font));
            }
            properties.put_ordered(el, RUN_ORDER);
        }
    }
    if old.size != new.size {
        properties.remove_children("w:sz");
        properties.remove_children("w:szCs");
        if let Some(size) = new.size {
            set_size(properties, size);
        }
    }
}

/// Splits text where the writing direction changes. Word stores the direction
/// with each run. `None` means that the text has no direction of its own.
pub fn split_by_direction(text: &str, paragraph_rtl: bool) -> Vec<(&str, Option<bool>)> {
    #[derive(PartialEq, Clone, Copy)]
    enum Class {
        Strong(bool),
        Digit,
        Neutral,
    }
    let class = |c: char| match c {
        c if is_rtl_char(c) => Class::Strong(true),
        c if c.is_ascii_digit() => Class::Digit,
        // Persian and Arabic digits behave like the text around them.
        c if c.is_numeric() => Class::Neutral,
        c if c.is_alphabetic() => Class::Strong(false),
        _ => Class::Neutral,
    };
    if !text.chars().any(|c| matches!(class(c), Class::Strong(_))) {
        return vec![(text, None)];
    }

    let mut parts: Vec<(usize, bool)> = Vec::new();
    let mut last = paragraph_rtl;
    let mut pending: Option<usize> = None;
    for (at, c) in text.char_indices() {
        let rtl = match class(c) {
            Class::Strong(rtl) => rtl,
            // A number after a Latin word belongs to it, as in "COVID 19".
            Class::Digit => last,
            Class::Neutral => {
                pending.get_or_insert(at);
                continue;
            }
        };
        if let Some(from) = pending.take() {
            parts.push((from, if last == rtl { rtl } else { paragraph_rtl }));
        }
        parts.push((at, rtl));
        last = rtl;
    }
    if let Some(from) = pending {
        parts.push((from, if last == paragraph_rtl { last } else { paragraph_rtl }));
    }
    parts.dedup_by_key(|(_, rtl)| *rtl);
    if let Some(first) = parts.first_mut() {
        first.0 = 0;
    }
    let ends = parts.iter().skip(1).map(|(at, _)| *at).chain([text.len()]);
    parts.iter().zip(ends).map(|((from, rtl), to)| (&text[*from..to], Some(*rtl))).collect()
}

/// Turns text into the elements of a run.
fn characters(text: &str) -> Vec<Element> {
    let mut out: Vec<Element> = Vec::new();
    let mut plain = String::new();
    let flush = |plain: &mut String, out: &mut Vec<Element>| {
        if !plain.is_empty() {
            let mut el = Element::new("w:t");
            if plain.starts_with(char::is_whitespace) || plain.ends_with(char::is_whitespace) || plain.contains("  ") {
                el.set_attr("xml:space", "preserve");
            }
            out.push(el.with_text(plain));
            plain.clear();
        }
    };
    for c in text.chars() {
        let name = match c {
            '\t' => "w:tab",
            '\n' => "w:br",
            '\u{2011}' => "w:noBreakHyphen",
            '\u{00AD}' => "w:softHyphen",
            c => {
                plain.push(c);
                continue;
            }
        };
        flush(&mut plain, &mut out);
        out.push(Element::new(name));
    }
    flush(&mut plain, &mut out);
    out
}

fn image_size(drawing: &Element) -> Option<(u32, u32)> {
    let extent = drawing.find("wp:extent")?;
    let pixels = |name: &str| {
        let emu: f64 = extent.attr(name)?.parse().ok()?;
        Some((emu / EMU_PER_PIXEL as f64).round() as u32)
    };
    Some((pixels("cx")?, pixels("cy")?))
}

fn resize(drawing: &mut Element, width: u32, height: u32) {
    let set = |el: &mut Element| {
        el.set_attr("cx", &(width as u64 * EMU_PER_PIXEL).to_string());
        el.set_attr("cy", &(height as u64 * EMU_PER_PIXEL).to_string());
    };
    if let Some(extent) = drawing.find_mut("wp:extent") {
        set(extent);
    }
    if let Some(ext) = drawing.find_mut("a:xfrm").and_then(|el| el.child_mut("a:ext")) {
        set(ext);
    }
}

fn table_properties() -> Element {
    let mut borders = Element::new("w:tblBorders");
    for side in ["w:top", "w:left", "w:bottom", "w:right", "w:insideH", "w:insideV"] {
        let line = Element::new(side)
            .with_attr("w:val", "single")
            .with_attr("w:sz", "4")
            .with_attr("w:space", "0")
            .with_attr("w:color", "auto");
        borders.children.push(Node::Element(line));
    }
    let width = Element::new("w:tblW").with_attr("w:w", "0").with_attr("w:type", "auto");
    Element::new("w:tblPr").with_child(width).with_child(borders)
}

fn list_definition(id: u32, ordered: bool, format: &str, start: u32) -> Element {
    let val = |name: &str, value: &str| Element::new(name).with_attr("w:val", value);
    let mut out = Element::new("w:abstractNum")
        .with_attr("w:abstractNumId", &id.to_string())
        .with_child(val("w:multiLevelType", "hybridMultilevel"));
    for level in 0..9u32 {
        let start = if level == 0 { start } else { 1 };
        let (format, text) = match (ordered, level % 3) {
            (true, _) => (format, format!("%{}.", level + 1)),
            (false, 0) => ("bullet", "•".into()),
            (false, 1) => ("bullet", "◦".into()),
            (false, _) => ("bullet", "▪".into()),
        };
        let indent = Element::new("w:ind")
            .with_attr("w:left", &(LIST_INDENT * 2 * (level + 1)).to_string())
            .with_attr("w:hanging", &LIST_INDENT.to_string());
        let level = Element::new("w:lvl")
            .with_attr("w:ilvl", &level.to_string())
            .with_child(val("w:start", &start.to_string()))
            .with_child(val("w:numFmt", format))
            .with_child(val("w:lvlText", &text))
            .with_child(val("w:lvlJc", "left"))
            .with_child(Element::new("w:pPr").with_child(indent));
        out.children.push(Node::Element(level));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_mixed_text_by_direction() {
        let parts = split_by_direction("متن (Word 2019) تمام.", true);
        assert_eq!(parts, vec![("متن (", Some(true)), ("Word 2019", Some(false)), (") تمام.", Some(true))]);
        assert_eq!(split_by_direction("۱۲ - 3", true), vec![("۱۲ - 3", None)]);
        assert_eq!(split_by_direction("plain", true), vec![("plain", Some(false))]);
    }

    #[test]
    fn special_characters_become_elements() {
        let names: Vec<String> = characters("a\tb \u{00AD}").into_iter().map(|el| el.to_xml()).collect();
        assert_eq!(names, ["<w:t>a</w:t>", "<w:tab/>", "<w:t xml:space=\"preserve\">b </w:t>", "<w:softHyphen/>"]);
    }
}
