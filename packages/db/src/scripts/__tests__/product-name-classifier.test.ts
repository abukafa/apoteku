import { describe, expect, it } from "bun:test";
import { classifyProductPair } from "../lib/product-name-classifier.js";

describe("classifyProductPair", () => {
  it("classifies spelling, spacing, abbreviation, and parens-note differences as IDENTIK", () => {
    expect(classifyProductPair("AMOXSAN TAB 500MG", "AMOXAN TAB 500MG").cls).toBe("IDENTIK");
    expect(classifyProductPair("AQUVIVA 700ML", "AQUA VIVA 700ML").cls).toBe("IDENTIK");
    expect(classifyProductPair("BIOMEGA TAB", "BIOMEGA TAB (METAM+B COMPLEK)").cls).toBe("IDENTIK");
    expect(
      classifyProductPair("ACETYLCYSTEINE KAPSUL 200MG NOVEL", "ACETYLCYSTEINE 200MG NOVELL").cls
    ).toBe("IDENTIK");
    expect(classifyProductPair("EVER E 250 12 CAPS", "EVER E 250 12 CAP").cls).toBe("IDENTIK");
    expect(classifyProductPair("HOTIN COOL GEL 50GR", "HOTIN COOL GEL 50G").cls).toBe("IDENTIK");
  });

  it("classifies different factory, dosage, pack size, dosage form, or variant as MIRIP", () => {
    expect(classifyProductPair("ETORICOXIB 90MG NOVEL", "ETORICOXIB 90MG DEXA").cls).toBe("MIRIP");
    expect(
      classifyProductPair("AMBROXOL SYR 60ML IFI", "AMBROXOL TAB 30MG SEJAHTERA").cls
    ).toBe("MIRIP");
    expect(classifyProductPair("CUSSON TALK 100+30GR (BIRU)", "CUSSON TALK 100GR (BIRU)").cls).toBe(
      "MIRIP"
    );
    expect(classifyProductPair("CUSSON TALK 100GR (BIRU)", "CUSSON TALK 100GR (PINK)").cls).toBe(
      "MIRIP"
    );
    expect(classifyProductPair("BORAGINOL-N OINT 15GR", "BORAGINOL-S OINT 15GR").cls).toBe(
      "MIRIP"
    );
    expect(classifyProductPair("SILDENAFIL 100MG", "SILDENAFIL 50MG").cls).toBe("MIRIP");
    expect(classifyProductPair("MERRIES PANT NB-S11", "MERRIES PANT S11").cls).toBe("MIRIP");
    expect(
      classifyProductPair("BODREX FLU & BATUK PE SYR", "BODREXIN FLU & BATUK PE SYR").cls
    ).toBe("MIRIP");
    expect(
      classifyProductPair("BODREX FLU & BATUK PE SYR", "BODREX FLU BATUK BERDAHAK PE").cls
    ).toBe("MIRIP");
    expect(classifyProductPair("IMUNOS PLUS KAPLET", "IMUNOS KAPLET").cls).toBe("MIRIP");
  });

  it("classifies unrelated items as BEDA_TOTAL", () => {
    expect(
      classifyProductPair(
        "ACETYLCYSTEIN KAPSUL 200MG NULAB",
        "SEA-QUILL OMEGA 3 SALMON '60 (K)"
      ).cls
    ).toBe("BEDA_TOTAL");
    expect(
      classifyProductPair("ACARBOSE 50MG TAB BETA PHARMA", "IMPLORA LIP VELVET ATTRACTIVE").cls
    ).toBe("BEDA_TOTAL");
    expect(classifyProductPair("CARDIO ASPIRIN", "ABABIL PARFUM").cls).toBe("BEDA_TOTAL");
  });
});
