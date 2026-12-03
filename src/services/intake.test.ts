import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  asset: { uri: "file:///x", name: "", mimeType: "" },
  bytes: new Uint8Array() as Uint8Array,
  lastDocumentPickerOptions: undefined as { type?: string[] } | undefined,
}));
vi.mock("expo-document-picker", () => ({
  getDocumentAsync: async (options: { type?: string[] }) => {
    state.lastDocumentPickerOptions = options;
    return { canceled: false, assets: [state.asset] };
  },
}));
vi.mock("expo-image-picker", () => ({}));
vi.mock("expo-text-extractor", () => ({ extractTextFromImage: async () => [], isSupported: false }));
vi.mock("expo-file-system", () => ({
  File: class { async bytes() { return state.bytes; } async text() { return "plain text"; } },
}));

import { extractDocxText } from "../core/docx";
import { fromFile } from "./intake";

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
  beforeEach(() => { state.asset = { uri: "file:///x", name: "", mimeType: "" }; });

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

  // Regression: "application/*" alone resolves to nothing in expo-document-picker's
  // iOS code, which grayed out Word files (.docx and .doc) in the picker -- these two
  // explicit mime types are what makes them selectable there.
  it("asks the picker for both Word mime types, not just application/*", async () => {
    state.asset.name = "syllabus.docx";
    state.bytes = await makeDocx(`<w:p><w:r><w:t>Exam 1</w:t></w:r></w:p>`);
    await fromFile();
    expect(state.lastDocumentPickerOptions?.type).toContain("application/msword");
    expect(state.lastDocumentPickerOptions?.type).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  });

  it("routes a .docx by mime type alone, when the picked file's name doesn't end in .docx", async () => {
    state.asset.name = "Crystal's Syllabus"; // e.g. a share-sheet/iCloud pick with no extension
    state.asset.mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    state.bytes = await makeDocx(`<w:p><w:r><w:t>Exam 1 on Oct 5</w:t></w:r></w:p>`);
    expect(await fromFile()).toEqual({ ok: true, text: "Exam 1 on Oct 5", label: "Crystal's Syllabus" });
  });

  it("routes a legacy .doc by mime type alone to the reader message, not the plain-text fallback", async () => {
    state.asset.name = "Old Syllabus"; // no .doc extension to key off of
    state.asset.mimeType = "application/msword";
    const r = await fromFile();
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toContain("needs a reader CramJam doesn't have yet");
  });
});
