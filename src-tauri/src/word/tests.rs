//! Opens `tests/fixtures/sample.docx`, edits it as the editor would and checks
//! the saved file.

use serde_json::{Value, json};

use super::package::Package;
use super::xml::{Document, Element, Node};
use super::*;

const SAMPLE: &[u8] = include_bytes!("../../tests/fixtures/sample.docx");
const PNG: &[u8] = include_bytes!("../../icons/32x32.png");

fn sample() -> WordDoc {
    WordDoc::read("k1", SAMPLE.to_vec()).unwrap()
}

fn save(doc: &WordDoc, content: &Value) -> Package {
    let bytes = from_editor(doc, content, true, &|_| Some(PNG.to_vec())).unwrap();
    Package::read(bytes).unwrap()
}

fn main_part(package: &Package) -> Element {
    Document::parse(&package.part(&package.main).unwrap()).unwrap().root
}

fn paragraphs(root: &Element) -> Vec<Element> {
    let mut out = Vec::new();
    root.walk(&mut |el| {
        if el.name == "w:p" {
            out.push(el.clone());
        }
    });
    out
}

/// The top-level block that contains this text.
fn block<'v>(content: &'v mut Value, text: &str) -> &'v mut Value {
    let blocks = content["content"].as_array_mut().unwrap();
    blocks.iter_mut().find(|block| block.to_string().contains(text)).expect("the sample has this text")
}

fn paragraph_with(root: &Element, text: &str) -> Element {
    let all = paragraphs(root);
    all.into_iter().find(|p| p.to_xml().contains(text)).expect("the saved file has this text")
}

fn replace_text(value: &mut Value, from: &str, to: &str) {
    match value {
        Value::Object(map) => {
            if let Some(Value::String(text)) = map.get_mut("text") {
                *text = text.replace(from, to);
            }
            map.values_mut().for_each(|v| replace_text(v, from, to));
        }
        Value::Array(items) => items.iter_mut().for_each(|v| replace_text(v, from, to)),
        _ => {}
    }
}

#[test]
fn saving_without_edits_changes_nothing() {
    let doc = sample();
    let saved = save(&doc, &to_editor(&doc));
    let names =
        ["word/document.xml", "word/styles.xml", "word/numbering.xml", "word/footnotes.xml", "[Content_Types].xml"];
    for name in names {
        let (before, after) = (doc.package.part(name).unwrap(), saved.part(name).unwrap());
        assert!(before == after, "{name} changed");
    }
}

#[test]
fn shows_the_structure_of_the_file() {
    let content = to_editor(&sample());
    let kinds: Vec<&str> = content["content"].as_array().unwrap().iter().map(|b| b["type"].as_str().unwrap()).collect();
    assert_eq!(&kinds[..4], ["paragraph", "wordBlock", "heading", "paragraph"]);
    assert_eq!(kinds.iter().filter(|kind| **kind == "table").count(), 1);

    let mut content = content;
    assert_eq!(block(&mut content, "پیشینه")["attrs"]["label"], "۱-۱-");
    let list = block(&mut content, "گام نخست");
    assert_eq!(list["type"], "orderedList");
    assert_eq!(list["content"].as_array().unwrap().len(), 2);
    let inner = &list["content"][0]["content"][1];
    assert_eq!(inner["attrs"]["format"], "arabicAbjad");
    let rows = &block(&mut content, "گروه یک")["content"];
    assert_eq!(rows[0]["content"][1]["attrs"]["colspan"], 2);
    assert_eq!(rows[1]["content"][0]["attrs"]["rowspan"], 2);
    assert_eq!(rows[2]["content"].as_array().unwrap().len(), 2);
}

#[test]
fn an_edit_touches_only_its_own_paragraph() {
    let doc = sample();
    let mut content = to_editor(&doc);
    replace_text(block(&mut content, "باز و بسته"), "باز و بسته کردن", "خواندن و نوشتن");
    let saved = main_part(&save(&doc, &content));

    let before = paragraphs(&doc.main.document.root);
    let after = paragraphs(&saved);
    assert_eq!(before.len(), after.len());
    let changed: Vec<&Element> = before.iter().zip(&after).filter(|(a, b)| a != b).map(|(_, b)| b).collect();
    assert_eq!(changed.len(), 1);
    let xml = changed[0].to_xml();
    assert!(xml.contains("خواندن و نوشتن فایل ورد"));
    // The footnote, the link and the bold word are still there.
    assert!(xml.contains("<w:footnoteReference w:id=\"2\"/>"));
    assert!(xml.contains("<w:hyperlink r:id="));
    assert!(xml.contains("<w:b/><w:bCs/><w:rtl/></w:rPr><w:t>آزمایش</w:t>"), "{xml}");
}

#[test]
fn bookmarks_and_comments_survive_an_edit() {
    let doc = sample();
    let mut content = to_editor(&doc);
    replace_text(&mut content, "پیشینه", "پیشینه‌ی پژوهش");
    replace_text(&mut content, "یادداشت داشته باشد", "یادداشت بگیرد");
    let saved = main_part(&save(&doc, &content));

    let heading = paragraph_with(&saved, "پیشینه‌ی پژوهش").to_xml();
    let positions = ["<w:bookmarkStart", "پیشینه‌ی پژوهش", "<w:bookmarkEnd"].map(|part| heading.find(part).unwrap());
    assert!(positions.is_sorted(), "{heading}");
    let commented = paragraph_with(&saved, "یادداشت بگیرد").to_xml();
    let positions =
        ["<w:commentRangeStart", "یادداشت بگیرد", "<w:commentRangeEnd", "<w:commentReference", "<w:ins ", "<w:del "]
            .map(|part| commented.find(part).unwrap());
    assert!(positions.is_sorted(), "{commented}");
}

#[test]
fn text_typed_after_a_link_is_plain() {
    let doc = sample();
    let mut content = to_editor(&doc);
    let paragraph = block(&mut content, "وبگاه نمونه");
    let link = paragraph["content"].as_array().unwrap().last().unwrap().clone();
    let marks = link["marks"].as_array().unwrap();
    assert!(marks.iter().all(|mark| mark["type"] != "underline" && mark["type"] != "textStyle"), "{link}");

    // The editor continues with all marks of the link, except the link.
    let mut typed = link.clone();
    typed["text"] = "ادامه".into();
    typed["marks"].as_array_mut().unwrap().retain(|mark| mark["type"] != "link");
    paragraph["content"].as_array_mut().unwrap().push(typed);

    let saved = paragraph_with(&main_part(&save(&doc, &content)), "ادامه").to_xml();
    let (before, after) = saved.split_once("</w:hyperlink>").unwrap();
    assert!(before.contains(r#"<w:color w:val="0563C1"/><w:u w:val="single"/>"#), "{before}");
    assert!(after.contains("ادامه") && !after.contains("<w:u "), "{after}");
}

#[test]
fn formatting_changes_reach_the_run() {
    let doc = sample();
    let mut content = to_editor(&doc);
    let para = block(&mut content, "سطر دوم");
    para["attrs"]["textAlign"] = json!("left");
    let text = &mut para["content"][0];
    let marks = text["marks"].as_array_mut().unwrap();
    marks.push(json!({ "type": "bold" }));
    marks.push(json!({ "type": "highlight", "attrs": { "color": "#ffff00" } }));
    marks.push(json!({ "type": "textStyle", "attrs": { "color": "rgb(198, 40, 40)", "fontSize": "18pt" } }));
    let xml = paragraph_with(&main_part(&save(&doc, &content)), "سطر دوم").to_xml();
    assert!(
        xml.contains(
            "<w:b/><w:bCs/><w:color w:val=\"C62828\"/><w:sz w:val=\"36\"/><w:szCs w:val=\"36\"/>\
         <w:highlight w:val=\"yellow\"/><w:rtl/>"
        ),
        "{xml}"
    );
    // The left side is the end of a right-to-left line.
    assert!(xml.contains("<w:jc w:val=\"right\"/>"), "{xml}");
}

#[test]
fn splitting_a_section_end_keeps_one_section() {
    let doc = sample();
    let mut content = to_editor(&doc);
    let blocks = content["content"].as_array_mut().unwrap();
    let at = blocks.iter().position(|b| b.to_string().contains("پایان بخش عمودی")).unwrap();
    let mut second = blocks[at].clone();
    replace_text(&mut blocks[at], "پایان بخش عمودی", "پایان بخش");
    replace_text(&mut second, "پایان بخش عمودی", "عمودی");
    blocks.insert(at + 1, second);
    let saved = main_part(&save(&doc, &content));
    assert!(!paragraph_with(&saved, ">پایان بخش<").to_xml().contains("w:sectPr"));
    assert!(paragraph_with(&saved, ">عمودی<").to_xml().contains("w:sectPr"));
}

#[test]
fn a_new_list_gets_its_own_numbering() {
    let doc = sample();
    let mut content = to_editor(&doc);
    let item = |text: &str| {
        json!({ "type": "listItem", "content": [
            { "type": "paragraph", "content": [{ "type": "text", "text": text }] }
        ]})
    };
    let list = json!({ "type": "orderedList", "attrs": { "start": 4 }, "content": [item("تازه یک"), item("تازه دو")] });
    content["content"].as_array_mut().unwrap().push(list);
    let saved = save(&doc, &content);
    let read = WordDoc::read("k2", saved.write().unwrap()).unwrap();
    let mut content = to_editor(&read);
    let list = block(&mut content, "تازه یک");
    assert_eq!(list["type"], "orderedList");
    assert_eq!(list["attrs"]["start"], 4);
    assert_eq!(list["content"].as_array().unwrap().len(), 2);
}

#[test]
fn table_edits_keep_merged_cells() {
    let doc = sample();
    let mut content = to_editor(&doc);
    let table = block(&mut content, "گروه یک");
    replace_text(table, "زهرا", "مریم");
    // A new row, as the editor adds it below the last one.
    let cell = json!({ "type": "tableCell", "content": [{ "type": "paragraph" }] });
    table["content"].as_array_mut().unwrap().push(json!({ "type": "tableRow", "content": [cell, cell, cell] }));
    let saved = main_part(&save(&doc, &content));
    let table = saved.find("w:tbl").unwrap();
    let rows: Vec<&Element> = table.elements().filter(|el| el.name == "w:tr").collect();
    let cells = |row: &Element| row.elements().filter(|el| el.name == "w:tc").count();
    assert_eq!(rows.iter().map(|row| cells(row)).collect::<Vec<_>>(), [2, 3, 3, 3]);
    assert_eq!(rows[0].to_xml(), doc.main.document.root.find("w:tr").unwrap().to_xml());
    assert!(rows[2].to_xml().contains("<w:vMerge/>"));
    assert!(rows[2].to_xml().contains("مریم"));
}

#[test]
fn neighbouring_tables_stay_as_they_were() {
    let doc = sample();
    let mut package = doc.package.clone();
    let mut root = doc.main.document.root.clone();
    let body = root.child_mut("w:body").unwrap();
    let table = body.children.iter().position(|node| matches!(node, Node::Element(el) if el.name == "w:tbl")).unwrap();
    let copy = body.children[table].clone();
    body.children.insert(table + 1, copy);
    package.set_part(&doc.package.main, doc.main.document.with_root(root).to_bytes());

    let doc = WordDoc::read("k1", package.write().unwrap()).unwrap();
    let mut content = to_editor(&doc);
    assert_eq!(main_part(&save(&doc, &content)).to_xml(), doc.main.document.root.to_xml());

    // Tables that only the editor put together would become one in Word.
    let blocks = content["content"].as_array_mut().unwrap();
    let table = blocks.iter().position(|block| block["type"] == "table").unwrap();
    let copy = blocks[table].clone();
    blocks.insert(table + 2, copy);
    let saved = main_part(&save(&doc, &content));
    let names: Vec<&str> = saved.child("w:body").unwrap().elements().map(|el| el.name.as_str()).collect();
    assert!(!names.windows(3).any(|three| three == ["w:tbl"; 3]));
}

#[test]
fn a_note_becomes_a_new_word_file() {
    let look = template::Look { font: "Vazirmatn", size: 26, rtl: true, language: "fa-IR" };
    let empty = WordDoc::read("new", template::package(&look).unwrap()).unwrap();
    let content = json!({ "type": "doc", "content": [
        { "type": "heading", "attrs": { "level": 1 }, "content": [{ "type": "text", "text": "عنوان" }] },
        { "type": "paragraph", "attrs": { "source": "other:12" }, "content": [
            { "type": "text", "text": "متن " },
            { "type": "text", "text": "Word", "marks": [{ "type": "italic" }] },
            { "type": "text", "text": "پیوند", "marks": [{ "type": "link", "attrs": { "href": "https://a.test/" } }] },
            { "type": "image", "attrs": { "media": "media/x.png", "width": 32, "height": 32 } },
        ] },
        { "type": "horizontalRule" },
    ]});
    let saved = save(&empty, &content);
    assert_eq!(saved.part("word/media/wordflow1.png").unwrap(), PNG);
    let read = WordDoc::read("k2", saved.write().unwrap()).unwrap();
    let content = to_editor(&read);
    assert_eq!(content["content"][0]["type"], "heading");
    let text = content["content"][1].to_string();
    for part in ["\"italic\"", "https://a.test/", "k2/word/media/wordflow1.png", "\"dir\":\"rtl\""] {
        assert!(text.contains(part), "{part} is missing in {text}");
    }
}

#[test]
fn other_files_are_refused() {
    assert!(WordDoc::read("k", b"plain text".to_vec()).is_err());
    let odt = package::build(&[("content.xml", "<a/>".into())]).unwrap();
    assert!(WordDoc::read("k", odt).is_err());
}

#[test]
fn annotations_follow_their_references_after_editing_and_reopening() {
    fn check(doc: &WordDoc) {
        let mut editor = to_editor(doc);
        let annotations = doc.annotations();
        for (kind, expected) in [("footnote", "متن پاورقی برای آزمایش."), ("comment", "یادداشت")] {
            let paragraph = block(&mut editor, kind);
            let reference = paragraph["content"].as_array().unwrap().iter()
                .find(|node| node["attrs"]["kind"] == kind).unwrap();
            let source = reference["attrs"]["source"].as_str().unwrap();
            assert_eq!(annotations[source], expected);
        }
    }
    let doc = sample();
    check(&doc);
    let mut editor = to_editor(&doc);
    replace_text(&mut editor, "باز و بسته کردن", "مطالعهٔ");
    let bytes = from_editor(&doc, &editor, true, &|_| None).unwrap();
    let reopened = WordDoc::read("k2", bytes).unwrap();
    assert!(to_editor(&reopened).to_string().contains("مطالعهٔ"));
    check(&reopened);
    for name in ["word/footnotes.xml", "word/comments.xml"] {
        assert_eq!(doc.package.part(name), reopened.package.part(name));
    }
}

#[test]
fn endnotes_use_the_relationship_target_and_keep_paragraphs() {
    let mut doc = sample();
    let rel = doc.main.rels.values_mut().find(|r| r.kind == "footnotes").unwrap();
    rel.kind = "endnotes".into();
    rel.target = "word/extra/end.xml".into();
    doc.package.set_part(&rel.target, br#"<w:endnotes><w:endnote w:id="2">
        <w:p><w:r><w:t>First</w:t></w:r></w:p><w:p><w:r><w:t>Second</w:t></w:r></w:p>
    </w:endnote></w:endnotes>"#.to_vec());
    let xml = doc.main.document.root.to_xml().replace("w:footnoteReference", "w:endnoteReference");
    doc.main.document = Document::parse(xml.as_bytes()).unwrap();
    assert!(doc.annotations().values().any(|text| text == "First\nSecond"));
}

#[test]
fn persian_transcript_and_english_paragraph_reopen_with_their_own_direction() {
    let look = template::Look { font: "Vazirmatn", size: 24, rtl: true, language: "fa-IR" };
    let doc = WordDoc::read("new", template::package(&look).unwrap()).unwrap();
    let text = "می‌خواهم درس را مرور کنم.";
    let editor = json!({"type":"doc", "content":[
        {"type":"paragraph", "attrs":{"dir":"rtl"}, "content":[
            {"type":"text", "text":text, "marks":[{"type":"textStyle","attrs":{"fontSize":"16pt"}}]}
        ]},
        {"type":"paragraph", "attrs":{"dir":"ltr"}, "content":[{"type":"text","text":"Lecture 4"}]}
    ]});
    let bytes = from_editor(&doc, &editor, true, &|_| None).unwrap();
    let reopened = WordDoc::read("k2", bytes).unwrap();
    let mut content = to_editor(&reopened);
    let persian = block(&mut content, text);
    assert_eq!(persian["attrs"]["dir"], "rtl");
    assert!(persian.to_string().contains("16pt"));
    assert_eq!(block(&mut content, "Lecture 4")["attrs"]["dir"], "ltr");
}
