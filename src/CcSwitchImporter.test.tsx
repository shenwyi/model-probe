// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CcSwitchImporter } from "./App";
import type { Endpoint, LocalProvider } from "./types";

const providers: LocalProvider[] = [
  {
    ref: "codex-primary",
    name: "Codex Primary",
    baseUrl: "https://codex.example.com/v1",
    protocol: "openai",
    appType: "codex",
    current: true,
  },
  {
    ref: "claude-backup",
    name: "Claude Backup",
    baseUrl: "https://claude.example.com",
    protocol: "anthropic",
    appType: "claude",
    current: false,
  },
  {
    ref: "gemini-added",
    name: "Gemini Added",
    baseUrl: "https://gemini.example.com/v1beta",
    protocol: "gemini",
    appType: "gemini",
    current: false,
  },
];

const existingEndpoint: Endpoint = {
  id: "cc-gemini-added",
  name: "Gemini Added",
  baseUrl: providers[2].baseUrl,
  source: "cc-switch",
  providerRef: providers[2].ref,
  protocol: "gemini",
};

afterEach(cleanup);

describe("CC Switch provider selection", () => {
  it("lets the user select one provider before importing", () => {
    const onImport = vi.fn();
    render(
      <CcSwitchImporter
        providers={providers}
        skipped={0}
        endpoints={[]}
        disabled={false}
        onImport={onImport}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /选择端点/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Codex Primary/ }));
    fireEvent.click(screen.getByRole("button", { name: "加入所选（1）" }));

    expect(onImport).toHaveBeenCalledWith([providers[0]]);
    expect(screen.getByText("已加入 1 个端点")).toBeTruthy();
  });

  it("selects every available provider while excluding existing endpoints", () => {
    const onImport = vi.fn();
    render(
      <CcSwitchImporter
        providers={providers}
        skipped={1}
        endpoints={[existingEndpoint]}
        disabled={false}
        onImport={onImport}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /选择端点/ }));
    fireEvent.click(screen.getByRole("button", { name: "全选" }));

    expect(screen.getByRole("checkbox", { name: /Codex Primary/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Claude Backup/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Gemini Added/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "加入所选（2）" }));
    expect(onImport).toHaveBeenCalledWith([providers[0], providers[1]]);
  });
});
