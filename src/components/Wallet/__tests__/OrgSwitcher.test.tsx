import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OrgSwitcher } from "../OrgSwitcher";
import {
  getSelectedOrgKey,
  readSelectedOrg,
  writeSelectedOrg,
  clearSelectedOrg,
  isValidOrgId,
} from "../../../utils/orgSelection";

describe("orgSelection storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("scopes the selected org per wallet and rejects invalid values", () => {
    expect(readSelectedOrg("GWALLET_A")).toBeNull();
    expect(writeSelectedOrg("GWALLET_A", "org-123")).toBe(true);
    expect(readSelectedOrg("GWALLET_A")).toBe("org-123");
    expect(readSelectedOrg("GWALLET_B")).toBeNull();
    expect(writeSelectedOrg("GWALLET_A", "bad id!")).toBe(false);
    expect(writeSelectedOrg("", "org-123")).toBe(false);
    expect(isValidOrgId("org_1.test")).toBe(true);
    expect(isValidOrgId("")).toBe(false);

    clearSelectedOrg("GWALLET_A");
    expect(readSelectedOrg("GWALLET_A")).toBeNull();
  });

  it("discards a corrupted stored value on read", () => {
    const key = getSelectedOrgKey("GWALLET_A")!;
    window.localStorage.setItem(key, "bad id!");
    expect(readSelectedOrg("GWALLET_A")).toBeNull();
    expect(window.localStorage.getItem(key)).toBeNull();
  });
});

describe("OrgSwitcher", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  function renderSwitcher(address = "GWALLET_A") {
    return render(
      <MemoryRouter>
        <OrgSwitcher address={address} />
      </MemoryRouter>,
    );
  }

  it("saves an org id once and shows links to the org pages", () => {
    renderSwitcher();
    expect(screen.getByText("No organization selected.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Organization ID"), {
      target: { value: "org-9" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByTestId("selected-org")).toHaveTextContent("org-9");
    expect(screen.getByRole("link", { name: "Organization vaults" })).toHaveAttribute(
      "href",
      "/orgs/org-9/vaults",
    );
    expect(screen.getByRole("link", { name: "Organization members" })).toHaveAttribute(
      "href",
      "/orgs/org-9/members",
    );
    expect(readSelectedOrg("GWALLET_A")).toBe("org-9");
  });

  it("shows an inline error for an invalid org id", () => {
    renderSwitcher();
    fireEvent.change(screen.getByLabelText("Organization ID"), {
      target: { value: "bad id!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid organization id/i);
    expect(screen.queryByTestId("selected-org")).not.toBeInTheDocument();
  });
});
