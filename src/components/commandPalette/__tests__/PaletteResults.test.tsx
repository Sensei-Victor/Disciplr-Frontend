import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PaletteItem, RankedPaletteItem } from "../../../utils/commandPalette";
import PaletteResults from "../PaletteResults";

function makeRanked(
  item: Partial<PaletteItem> & Pick<PaletteItem, "id" | "label">,
  overrides: Partial<RankedPaletteItem> = {},
): RankedPaletteItem {
  return {
    item: {
      description: "Description",
      group: "Navigation",
      kind: "action",
      ...item,
    },
    score: 100,
    ...overrides,
  };
}

const vaultsItem = makeRanked(
  { id: "vaults", label: "Vaults", description: "Open all vaults", group: "Navigation" },
  { labelRanges: [[0, 2]], descRanges: [[0, 4]] },
);

const createItem = makeRanked({
  id: "create",
  label: "Create Vault",
  description: "Start a new vault",
  group: "Actions",
});

function renderResults(overrides: Partial<Parameters<typeof PaletteResults>[0]> = {}) {
  const onActiveIndexChange = vi.fn();
  const onSelect = vi.fn();
  const props = {
    results: [vaultsItem, createItem],
    query: "",
    activeIndex: 0,
    isLoading: false,
    onActiveIndexChange,
    onSelect,
    ...overrides,
  };
  const view = render(<PaletteResults {...props} />);
  return { onActiveIndexChange, onSelect, ...view };
}

describe("PaletteResults", () => {
  it("renders item groups and options", () => {
    renderResults();

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent(/Vaults/);
    expect(options[0]).toHaveTextContent(/Navigation/);
    expect(options[1]).toHaveTextContent(/Create Vault/);
    expect(options[1]).toHaveTextContent(/Actions/);
    expect(
      screen.getByRole("listbox", { name: /command palette results/i }),
    ).toBeInTheDocument();
  });

  it("marks only the active option with aria-selected=true", () => {
    renderResults({ activeIndex: 1 });

    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveAttribute("aria-selected", "false");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
  });

  it("calls onActiveIndexChange on mouse hover", () => {
    const { onActiveIndexChange } = renderResults();

    const options = screen.getAllByRole("option");
    fireEvent.mouseEnter(options[1]);

    expect(onActiveIndexChange).toHaveBeenCalledWith(1);
  });

  it("calls onSelect with the clicked item", () => {
    const { onSelect } = renderResults();

    const options = screen.getAllByRole("option");
    fireEvent.click(options[1]);

    expect(onSelect).toHaveBeenCalledWith(createItem.item);
  });

  it("highlights matched range [[0,2]] on Vaults as Va", () => {
    renderResults({ results: [vaultsItem] });

    const option = screen.getByRole("option");
    const marks = option.querySelectorAll("mark");
    expect(marks).toHaveLength(2);
    expect(marks[0]).toHaveTextContent("Va");
    expect(marks[0].textContent).toBe("Va");
    expect(marks[1]).toHaveTextContent("Open");
    expect(option.querySelector("span")?.textContent).toBe("Vaults");
  });

  it("handles overlapping and out-of-bounds ranges without throwing", () => {
    const overlapping = makeRanked(
      { id: "overlap", label: "Vaults", description: "Open" },
      { labelRanges: [[0, 2], [1, 3], [50, 60]] },
    );
    const outOfBounds = makeRanked(
      { id: "oob", label: "Vaults", description: "Open" },
      { labelRanges: [[0, 100], [-5, 2]] },
    );

    expect(() => renderResults({ results: [overlapping, outOfBounds] })).not.toThrow();

    const options = screen.getAllByRole("option");
    expect(options[0].querySelector("span")?.textContent).toBe("Vaults");
    expect(options[0].querySelector("mark")?.textContent).toBe("Vau");
    expect(options[1].querySelector("span")?.textContent).toBe("Vaults");
    expect(options[1].querySelector("mark")?.textContent).toBe("Vaults");
  });

  it("shows a status message and no options while loading", () => {
    renderResults({ results: [], isLoading: true });

    expect(screen.getByRole("status")).toHaveTextContent(/loading vaults/i);
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("shows an empty status message and no options when there are no results", () => {
    renderResults({ results: [], isLoading: false });

    expect(screen.getByRole("status")).toHaveTextContent(
      /no matching vaults or actions/i,
    );
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });
});
