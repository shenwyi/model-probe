// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdSlot } from "./AdSlot";

describe("disabled advertising placements", () => {
  it("renders no element or layout placeholder", () => {
    const { container } = render(<AdSlot placement="after-connections" />);
    expect(container.innerHTML).toBe("");
  });
});
