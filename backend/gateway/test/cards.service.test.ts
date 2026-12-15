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
