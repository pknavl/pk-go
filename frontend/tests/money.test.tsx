import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount } from "../src/lib/money";

describe("money", () => {
  it.each([
    ["42", 4200],
    ["42.5", 4250],
    ["19.99", 1999],
    ["1,250.00", 125000]
  ])("reads %s as cents", (text, cents) => {
    expect(parseAmount(text)).toBe(cents);
  });

  it.each(["", "abc", "12,50", "1.234", "-5"])("rejects %j", (text) => {
    expect(parseAmount(text)).toBeUndefined();
  });

  it("always shows two decimal places", () => {
    expect(formatAmount(4200)).toBe("42.00");
    expect(formatAmount(5)).toBe("0.05");
  });
});
