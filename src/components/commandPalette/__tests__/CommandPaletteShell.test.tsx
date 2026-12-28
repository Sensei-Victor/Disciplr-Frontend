import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { UseCommandPaletteResult } from "../../../hooks/useCommandPalette";
import type { RankedPaletteItem } from "../../../utils/commandPalette";
import CommandPaletteShell from "../CommandPaletteShell";

const results: RankedPaletteItem[] = [
  {
    item: {
      id: "vaults",
      label: "Vaults",
      description: "Open all vaults",
      group: "Navigation",
      kind: "action",
    },
    score: 100,
    labelRanges: [[0, 2]],
  },
  {
    item: {
      id: "create",
      label: "Create Vault",
      description: "Start a new vault",
      group: "Actions",
      kind: "action",
    },
    score: 90,
  },
];

function makePalette(
  overrides: Partial<UseCommandPaletteResult> = {},
): UseCommandPaletteResult {
  return {
    isOpen: true,
    open: vi.fn(),
    close: vi.fn(),
    query: "",
    setQuery: vi.fn(),
    results,
    activeIndex: 0,
    setActiveIndex: vi.fn(),
    isLoadingVaults: false,
    runItem: vi.fn(),
    handleKeyDown: vi.fn(),
    ...overrides,
  };
}

describe("CommandPaletteShell", () => {
  it("points the input aria-activedescendant at the active option", () => {
    render(<CommandPaletteShell palette={makePalette({ activeIndex: 1 })} />);

    const input = screen.getByRole("textbox", {
      name: /search vaults and actions/i,
    });
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      "command-palette-option-1",
    );

    const activeOption = document.getElementById("command-palette-option-1");
    expect(activeOption).toBe(screen.getAllByRole("option")[1]);
    expect(activeOption).toHaveAttribute("aria-selected", "true");
  });

  it("omits aria-activedescendant when there are no results", () => {
    render(
      <CommandPaletteShell
        palette={makePalette({ results: [], activeIndex: 0 })}
      />,
    );

    expect(
      screen.getByRole("textbox", { name: /search vaults and actions/i }),
    ).not.toHaveAttribute("aria-activedescendant");
  });

  it("forwards input and dialog events to the palette callbacks", () => {
    const palette = makePalette();
    render(<CommandPaletteShell palette={palette} />);

    const input = screen.getByRole("textbox", {
      name: /search vaults and actions/i,
    });
    fireEvent.change(input, { target: { value: "alp" } });
    expect(palette.setQuery).toHaveBeenCalledWith("alp");

    const dialog = screen.getByRole("dialog", {
      name: /search vaults and actions/i,
    });
    fireEvent.keyDown(dialog, { key: "ArrowDown" });
    expect(palette.handleKeyDown).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", { name: /close command palette/i }),
    );
    expect(palette.close).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole("option")[1]);
    expect(palette.runItem).toHaveBeenCalledWith(results[1].item);
  });

  it("opens from the trigger button and hides the dialog while closed", () => {
    const palette = makePalette({ isOpen: false });
    render(<CommandPaletteShell palette={palette} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /open command palette/i }),
    );
    expect(palette.open).toHaveBeenCalledTimes(1);
  });
});
