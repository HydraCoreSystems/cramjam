import { beforeEach, describe, expect, it, vi } from "vitest";
import { shareDeckFile } from "./share";

const holder = vi.hoisted(() => ({
  created: [] as { dir: string; name: string; uri: string; body: string; deleted: boolean }[],
  shared: [] as { uri: string; options: Record<string, unknown> }[],
}));

vi.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  File: class {
    uri: string;
    exists = false;
    constructor(dir: unknown, name: string) {
      this.uri = `${String(dir)}/${name}`;
      holder.created.push({ dir: String(dir), name, uri: this.uri, body: "", deleted: false });
    }
    delete() { holder.created[holder.created.length - 1].deleted = true; }
    create() {}
    write(body: string) { holder.created[holder.created.length - 1].body = body; }
  },
}));
vi.mock("expo-sharing", () => ({
  isAvailableAsync: async () => true,
  shareAsync: async (uri: string, options: Record<string, unknown>) => { holder.shared.push({ uri, options }); },
}));
vi.mock("expo-print", () => ({ printAsync: async () => {} }));
vi.mock("react-native-view-shot", () => ({ captureRef: async () => "file:///cache/result.png" }));

beforeEach(() => {
  holder.created.length = 0;
  holder.shared.length = 0;
});

describe("shared file names", () => {
  it("shares a deck with a .finaleit file name and no old app name, keeping the same bytes and share options", async () => {
    const json = '{"format":"cramjam-deck","version":1}';
    expect(await shareDeckFile("BIO 201: Cells & Genes", json)).toBe(true);
    expect(holder.created).toHaveLength(1);
    const [file] = holder.created;
    expect(file.name).toBe("BIO-201-Cells-Genes.finaleit");
    expect(file.name.endsWith(".finaleit")).toBe(true);
    expect(file.name).not.toMatch(/cramjam/i);
    expect(file.name.replace(/finaleit/gi, "")).not.toMatch(/finale/i);
    expect(file.dir).toBe("file:///cache");
    expect(file.body).toBe(json);
    expect(holder.shared).toEqual([{
      uri: "file:///cache/BIO-201-Cells-Genes.finaleit",
      options: { mimeType: "application/json", dialogTitle: "Share this deck", UTI: "public.json" },
    }]);
  });
});
