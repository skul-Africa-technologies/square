import { describe, expect, it } from "vitest";
import { containsMentionAll, mentionNamesInText, sniffCardFile, validateCardUpload } from "../src/cards.service";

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

describe("card tag names in text", () => {
  it("reads tags from title and text, lower-case", () => {
    expect(mentionNamesInText("Hello @Tunde-Ade\nSee @KEMI please")).toEqual(["tunde-ade", "kemi"]);
  });

  it("removes @all and keeps plain word tags", () => {
    expect(mentionNamesInText("@all welcome @tunde-ade")).toEqual(["tunde-ade"]);
  });

  it("removes repeat tags", () => {
    expect(mentionNamesInText("@tunde-ade and again @TUNDE-ADE")).toEqual(["tunde-ade"]);
  });

  it("reads a tag after a bracket or a quote", () => {
    expect(mentionNamesInText("(@tunde-ade) '@kemi'")).toEqual(["tunde-ade", "kemi"]);
  });

  it.each([
    "no tags here",
    "email@tunde-ade.com",
    "mail me@tunde-ade",
    "@a one-letter tag is not a name",
    "#tunde-ade has no @",
  ])("no tag in %j", (text) => {
    expect(mentionNamesInText(text)).toEqual([]);
  });

  it("keeps the order in the text", () => {
    expect(mentionNamesInText("@kemi then @tunde-ade then @amaka-eze")).toEqual(["kemi", "tunde-ade", "amaka-eze"]);
  });

  it("allows five tags", () => {
    expect(mentionNamesInText("@aa @bb @cc @dd @ee")).toEqual(["aa", "bb", "cc", "dd", "ee"]);
  });

  it("rejects six tags with the same error as chat", () => {
    expect(() => mentionNamesInText("@aa @bb @cc @dd @ee @ff")).toThrow(expect.objectContaining({
      status: 400,
      code: "too_many_mentions",
    }));
  });

  it("does not count a repeat tag as a new tag", () => {
    expect(mentionNamesInText("@aa @bb @cc @dd @ee @aa")).toEqual(["aa", "bb", "cc", "dd", "ee"]);
  });

  it("does not count @all in the five-tag limit", () => {
    expect(mentionNamesInText("@all @aa @bb @cc @dd @ee")).toEqual(["aa", "bb", "cc", "dd", "ee"]);
  });
});

describe("card upload validation", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
  const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(16)]);
  const pdf = Buffer.from("%PDF-1.7\nbody");
  const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(16)]);

  it.each([
    ["shot.png", "image/png", png, "png"],
    ["shot.jpg", "image/jpeg", jpg, "jpg"],
    ["anim.gif", "image/gif", gif, "gif"],
  ])("accepts a real image %s", (name, mime, buffer, ext) => {
    expect(validateCardUpload({ name: name as string, declaredMime: mime as string, buffer: buffer as Buffer }))
      .toMatchObject({ kind: "image", ext });
  });

  it("accepts a real pdf", () => {
    expect(validateCardUpload({ name: "brief.pdf", declaredMime: "application/pdf", buffer: pdf }))
      .toMatchObject({ kind: "file", ext: "pdf", mime: "application/pdf" });
  });

  it("rejects a gif whose content is not a gif", () => {
    expect(() => validateCardUpload({ name: "fake.gif", declaredMime: "image/gif", buffer: png })).toThrow();
  });

  it("rejects a renamed executable by magic bytes", () => {
    expect(() => validateCardUpload({ name: "notes.txt", declaredMime: "text/plain", buffer: elf })).toThrow();
  });

  it("rejects videos with a clear message", () => {
    expect(() => validateCardUpload({ name: "clip.mp4", declaredMime: "video/mp4", buffer: png })).toThrow(
      expect.objectContaining({
        status: 415,
        code: "unsupported_media_type",
        message: "Videos are not allowed in cards",
      }),
    );
  });

  it("sniffs zip/pdf signatures", () => {
    expect(sniffCardFile(Buffer.from("PK\x03\x04rest"))?.ext).toBe("zip");
    expect(sniffCardFile(Buffer.from("%PDF-1.7 rest"))?.ext).toBe("pdf");
    expect(sniffCardFile(elf)).toBeNull();
  });
});
