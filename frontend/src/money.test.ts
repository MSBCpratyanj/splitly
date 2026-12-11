import { describe, expect, it } from "vitest";
import { divideByWeight, previewSplit } from "./money";

const cents = (m: Map<number, number>) => Object.fromEntries(m);

describe("divideByWeight (must match core/splits.py)", () => {
  it("keeps every cent and gives the extra to the lowest id on ties", () => {
    expect(cents(divideByWeight(1000, new Map([[1, 1], [2, 1], [3, 1]]))!)).toEqual({ 1: 334, 2: 333, 3: 333 });
  });
  it("returns null when all weights are zero", () => {
    expect(divideByWeight(100, new Map([[1, 0]]))).toBeNull();
  });
});

describe("previewSplit", () => {
  const v = (o: Record<number, string>) => new Map(Object.entries(o).map(([k, x]) => [Number(k), x]));
  it("equal", () => expect(cents(previewSplit("equal", "90", v({ 1: "", 2: "", 3: "" })).owed)).toEqual({ 1: 3000, 2: 3000, 3: 3000 }));
  it("percent must total 100", () => expect(previewSplit("percent", "100", v({ 1: "50", 2: "40" })).error).toMatch(/90/));
  it("shares", () => expect(cents(previewSplit("shares", "90", v({ 1: "2", 2: "1" })).owed)).toEqual({ 1: 6000, 2: 3000 }));
  it("exact flags what's left", () => expect(previewSplit("exact", "50", v({ 1: "20", 2: "20" })).error).toMatch(/10.00 left/));
  it("adjustment", () => expect(cents(previewSplit("adjustment", "100", v({ 1: "10", 2: "0", 3: "0" })).owed)).toEqual({ 1: 4000, 2: 3000, 3: 3000 }));
});

describe("previewItemized (must match compute_itemized)", () => {
  it("shares tax by subtotal", async () => {
    const { previewItemized } = await import("./money");
    const r = previewItemized("550", [{ price: "300", users: [1, 2] }, { price: "200", users: [2] }]);
    expect(Object.fromEntries(r.owed)).toEqual({ 1: 16500, 2: 38500 });
  });
  it("discount and missing people", async () => {
    const { previewItemized } = await import("./money");
    expect(Object.fromEntries(previewItemized("90", [{ price: "50", users: [1] }, { price: "50", users: [2] }]).owed)).toEqual({ 1: 4500, 2: 4500 });
    expect(previewItemized("10", [{ price: "10", users: [] }]).error).toMatch(/who shared/);
  });
});
