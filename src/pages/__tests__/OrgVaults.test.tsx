import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import OrgVaults from "../OrgVaults";
import { ORG_VAULTS_PAGE_SIZE } from "../../utils/orgPagination";
import type { Vault } from "../../types/vault";

vi.mock("../../services/orgApi", () => ({
  apiListOrgVaults: vi.fn(),
}));

import { apiListOrgVaults } from "../../services/orgApi";

const mockedList = vi.mocked(apiListOrgVaults);

function makeVault(index: number, status: Vault["status"] = "active"): Vault {
  return {
    id: `vault-${index}`,
    name: `Vault ${index}`,
    status,
    amount: index * 10,
    currency: "USDC",
    createdAt: "2026-01-01T00:00:00.000Z",
    deadline: "2026-12-31T00:00:00.000Z",
    creatorAddress: "GCREATOR",
    verifierAddress: "GVERIFIER",
    successAddress: "GSUCCESS",
    failureAddress: "GFAILURE",
    contractAddress: "GCONTRACT",
    milestones: [
      {
        id: `m-${index}`,
        title: "Milestone",
        description: "Desc",
        criteria: "Crit",
        status: "pending",
      },
    ],
    transactions: [],
  };
}

function renderPage(initialEntry = "/orgs/org-1/vaults") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/orgs/:orgId/vaults" element={<OrgVaults />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("OrgVaults page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows vaults and paginates through pages", async () => {
    const all = Array.from({ length: 20 }, (_, i) => makeVault(i + 1));
    mockedList.mockImplementation(async (_orgId, filter) => {
      const page = filter?.page ?? 1;
      const pageSize = filter?.pageSize ?? ORG_VAULTS_PAGE_SIZE;
      const start = (page - 1) * pageSize;
      return { items: all.slice(start, start + pageSize), total: all.length };
    });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Vault 1")).toBeInTheDocument();
    expect(screen.queryByText("Vault 10")).not.toBeInTheDocument();
    expect(mockedList).toHaveBeenCalledWith(
      "org-1",
      { status: undefined, page: 1, pageSize: ORG_VAULTS_PAGE_SIZE },
      expect.any(AbortSignal),
    );

    await user.click(screen.getByRole("button", { name: /next/i }));

    expect(await screen.findByText("Vault 10")).toBeInTheDocument();
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        "org-1",
        { status: undefined, page: 2, pageSize: ORG_VAULTS_PAGE_SIZE },
        expect.any(AbortSignal),
      ),
    );
  });

  it("applies the status filter and resets to page 1", async () => {
    mockedList.mockResolvedValue({ items: [makeVault(1, "completed")], total: 1 });
    const user = userEvent.setup();
    renderPage("/orgs/org-1/vaults?page=2");

    await screen.findByText("Vault 1");
    await user.click(screen.getByRole("tab", { name: "Completed" }));

    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        "org-1",
        { status: "completed", page: 1, pageSize: ORG_VAULTS_PAGE_SIZE },
        expect.any(AbortSignal),
      ),
    );
  });

  it("shows an empty state with a docs link when there are no vaults", async () => {
    mockedList.mockResolvedValue({ items: [], total: 0 });
    renderPage();

    expect(
      await screen.findByText(/has no vaults yet/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /documentation/i })).toHaveAttribute(
      "href",
      "/docs",
    );
  });
});
