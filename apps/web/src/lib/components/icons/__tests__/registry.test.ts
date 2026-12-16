import { describe, expect, it } from "bun:test";
import { CUSTOM_ICON_REGISTRY, type CustomIconName } from "../registry";

const ALLOWED_SVG_TAGS = new Set([
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "ellipse"
]);

describe("CUSTOM_ICON_REGISTRY", () => {
  it("harus memiliki definisi ikon rupiah-sign dan circle-rupiah-sign yang valid", () => {
    expect(CUSTOM_ICON_REGISTRY["rupiah-sign"].length).toBeGreaterThan(0);
    expect(CUSTOM_ICON_REGISTRY["circle-rupiah-sign"].length).toBeGreaterThan(0);
  });

  it("semua entri ikon harus hanya memakai tag SVG yang diizinkan dan memiliki atribut valid", () => {
    const iconNames = Object.keys(CUSTOM_ICON_REGISTRY) as CustomIconName[];
    expect(iconNames.length).toBeGreaterThanOrEqual(2);

    for (const name of iconNames) {
      const nodes = CUSTOM_ICON_REGISTRY[name];
      expect(Array.isArray(nodes)).toBe(true);
      expect(nodes.length).toBeGreaterThan(0);

      for (const [tag, attrs] of nodes) {
        expect(ALLOWED_SVG_TAGS.has(tag)).toBe(true);
        expect(Object.keys(attrs).length).toBeGreaterThan(0);
      }
    }
  });
});
