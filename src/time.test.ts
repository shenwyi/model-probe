import { describe, expect, it } from "vitest";
import { formatWaitingDuration } from "./time";

describe("formatWaitingDuration", () => {
  it.each([
    [20_000, "20秒"],
    [59_999, "59秒"],
    [60_000, "1分00秒"],
    [125_000, "2分05秒"],
  ])("formats %i milliseconds as %s", (milliseconds, expected) => {
    expect(formatWaitingDuration(milliseconds)).toBe(expected);
  });
});
