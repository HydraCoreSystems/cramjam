import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ opts: undefined as any, asset: { uri: "file:///x", name: "", mimeType: "" }, bytes: new Uint8Array() as Uint8Array }));
vi.mock("expo-document-picker", () => ({ getDocumentAsync: async (o: any) => { state.opts = o; return ({ canceled: false, assets: [state.asset] }); } }));
vi.mock("expo-image-picker", () => ({}));
vi.mock("expo-text-extractor", () => ({ extractTextFromImage: async () => [], isSupported: false }));
vi.mock("expo-file-system", () => ({
  File: class { async bytes() { return state.bytes; } async text() { return "plain text"; } },
}));

import { extractDocxText } from "../core/docx";
import { fromFile, FILE_PICKER_TYPES } from "./intake";

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
async function makeDocx(body: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "<Types/>");
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="${WORD}"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: "uint8array" });
}

describe("extractDocxText", () => {
  it("returns clean paragraph text", async () => {
    const bytes = await makeDocx(
      `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>BIO 101 Syllabus</w:t></w:r></w:p>` +
      `<w:p><w:r><w:t xml:space="preserve">Midterm &amp; Final: </w:t></w:r><w:r><w:t>Oct 5 &lt;exam&gt; &#8211; &#x41;</w:t></w:r></w:p>` +
      `<w:p><w:r><w:t>Week 1</w:t><w:tab/><w:t>Cells</w:t><w:br/><w:t>Week 2</w:t></w:r></w:p>`,
    );
    expect(await extractDocxText(bytes)).toBe("BIO 101 Syllabus\nMidterm & Final: Oct 5 <exam> – A\nWeek 1\tCells\nWeek 2");
  });

  it("rejects corrupt and non-Word files", async () => {
    await expect(extractDocxText(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();
    const zip = new JSZip(); zip.file("hello.txt", "hi");
    await expect(extractDocxText(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow();
  });
});

describe("fromFile Word handling", () => {
  it("lists both Word mime types in the picker type list (iOS dims files otherwise)", async () => {
    state.asset.name = "a.txt";
    await fromFile();
    expect(state.opts.type).toContain("application/msword");
    expect(state.opts.type).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  });

  it("routes by docx mime type even when the name has no .docx ending", async () => {
    state.asset.name = "syllabus";
    state.asset.mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    state.bytes = await makeDocx(`<w:p><w:r><w:t>Exam 1 on Oct 5</w:t></w:r></w:p>`);
    expect(await fromFile()).toEqual({ ok: true, text: "Exam 1 on Oct 5", label: "syllabus" });
  });

  it("rejects legacy msword mime with the reader message", async () => {
    state.asset.name = "syllabus";
    state.asset.mimeType = "application/msword";
    const r = await fromFile();
    expect(r.ok === false && r.message).toContain("needs a reader");
  });

  beforeEach(() => { state.asset = { uri: "file:///x", name: "", mimeType: "" }; });

  it("lists both Word mime types in the picker type list", () => {
    expect(FILE_PICKER_TYPES).toContain("application/msword");
    expect(FILE_PICKER_TYPES).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  });

  it("routes a Word file by mime type when the name has no .docx ending", async () => {
    state.asset.name = "syllabus";
    state.asset.mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    state.bytes = await makeDocx(`<w:p><w:r><w:t>Exam 1 on Oct 5</w:t></w:r></w:p>`);
    expect(await fromFile()).toEqual({ ok: true, text: "Exam 1 on Oct 5", label: "syllabus" });
  });

  it("accepts syllabus.docx and returns its text", async () => {
    state.asset.name = "syllabus.docx";
    state.bytes = await makeDocx(`<w:p><w:r><w:t>Exam 1 on Oct 5</w:t></w:r></w:p>`);
    expect(await fromFile()).toEqual({ ok: true, text: "Exam 1 on Oct 5", label: "syllabus.docx" });
  });

  it("reports a corrupt .docx as a failure, not a crash", async () => {
    state.asset.name = "bad.docx";
    state.bytes = new Uint8Array([9, 9, 9]);
    const r = await fromFile();
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toContain("bad.docx");
  });

  it.each(["syllabus.doc", "deck.pptx", "a.key", "a.pages", "a.rtf"])("still rejects %s with the reader message", async name => {
    state.asset.name = name;
    const r = await fromFile();
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toContain("needs a reader CramJam doesn't have yet");
  });
});
