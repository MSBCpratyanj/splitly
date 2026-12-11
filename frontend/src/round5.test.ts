import { describe, expect, it } from "vitest";
import { categoryLabel, CATEGORY_TREE, parentOf } from "./categories";
import { niceMax } from "./components/Charts";

describe("niceMax (clean chart axis tops)", () => {
  it("rounds up to 1, 2, 2.5 or 5 x 10^n", () => {
    expect([0, 7, 13, 210, 2400, 4800, 51000].map(niceMax)).toEqual([1, 10, 20, 250, 2500, 5000, 100000]);
  });
});

describe("categories mirror the backend tree", () => {
  it("labels parents and children", () => {
    expect(categoryLabel("food/groceries")).toBe("Groceries");
    expect(categoryLabel("food")).toBe("Food & drink");
    expect(categoryLabel("nonsense")).toBe("Other");
    expect(parentOf("home/rent")).toBe("home");
  });
  it("has the same parents as core/categories.py", () => {
    expect(Object.keys(CATEGORY_TREE)).toEqual(["general", "food", "transport", "travel", "home", "utilities", "entertainment", "shopping", "health", "other"]);
  });
});

describe("UPI link", () => {
  it("builds a standard upi://pay link with the amount and an encoded note", async () => {
    const { upiLink } = await import("./components/UpiPay");
    expect(upiLink("asha.k@okhdfc", "Asha K", "666.666", "Splitly: Goa trip")).toBe(
      "upi://pay?pa=asha.k%40okhdfc&pn=Asha%20K&am=666.67&cu=INR&tn=Splitly%3A%20Goa%20trip",
    );
  });
});
