import { describe, expect, it } from "vitest";
import { containsMentionAll, sniffCardFile, validateCardUpload } from "../src/cards.service";

describe("@all parsing", () => {
  it.each([
    ["@all hello", true],
    ["hello @ALL!", true],
    ["(@all)", true],
    ["email@all.com", false],
    ["mail me@all", false],
    ["@all2", false],
    ["@ally", false],
    ["no mention", false],
  ])("%s -> %s", (text, expected) => {
    expect(containsMentionAll(text as string)).toBe(expected);
  });
});

describe("card upload validation", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(16)]);

  it("accepts a real png", () => {
    expect(validateCardUpload({ name: "shot.png", declaredMime: "image/png", buffer: png }).kind).toBe("image");
  });

  it("rejects a renamed executable by magic bytes", () => {
    expect(() => validateCardUpload({ name: "notes.txt", declaredMime: "text/plain", buffer: elf })).toThrow();
  });

  it("rejects video extensions", () => {
    expect(() => validateCardUpload({ name: "clip.mp4", declaredMime: "video/mp4", buffer: png })).toThrow();
  });

  it("sniffs zip/pdf signatures", () => {
    expect(sniffCardFile(Buffer.from("PK\x03\x04rest"))?.ext).toBe("zip");
    expect(sniffCardFile(Buffer.from("%PDF-1.7 rest"))?.ext).toBe("pdf");
    expect(sniffCardFile(elf)).toBeNull();
  });
});
