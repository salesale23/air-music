import { it, expect, describe } from "vitest";
import * as docs from "./helpDocs";

const { helpDocIdForHref: docIdForHref, HELP_DOCS: DOCS } = docs;

const IDS = ["faq", "privacy", "terms", "storage", "i18n"];
const BRAND = "Air";
const PRIVACY_HREF = "./PRIVACY.md";
const STORAGE_HREF = "STORAGE.md#tables";
const EXTERNAL = "https://example.com/page";
const SUITE = "helpDocs";
const T_BUNDLE = "bundles all five docs with non-empty Air-rebranded source";
const T_LINKS = "resolves internal doc links";

describe(SUITE, () => {
  it(T_BUNDLE, () => {
    const ids = DOCS.map((d) => d.id);
    expect(ids).toEqual(IDS);
    for (const doc of DOCS) {
      expect(doc.source.length).toBeGreaterThan(200);
    }
    const faq = DOCS.find((d) => d.id === "faq");
    expect(faq?.source).toContain(BRAND);
  });

  it(T_LINKS, () => {
    expect(docIdForHref(PRIVACY_HREF)).toBe("privacy");
    expect(docIdForHref(STORAGE_HREF)).toBe("storage");
    expect(docIdForHref(EXTERNAL)).toBeUndefined();
  });
});
