import JSZip from "jszip";

export class DocxError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** Pulls the readable text out of a .docx (a zip holding word/document.xml). Throws DocxError if it is not a usable Word file. */
export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  let xml: string | undefined;
  try {
    const zip = await JSZip.loadAsync(bytes);
    xml = await zip.file("word/document.xml")?.async("string");
  } catch {
    throw new DocxError("not a readable .docx file");
  }
  if (xml === undefined) throw new DocxError("no document body in this .docx file");
  const text = decode(
    xml
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:(br|cr)\b[^>]*\/>/g, "\n")
      .replace(/<w:tab\b[^>]*\/>/g, "\t")
      .replace(/<[^>]+>/g, ""),
  );
  return text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
