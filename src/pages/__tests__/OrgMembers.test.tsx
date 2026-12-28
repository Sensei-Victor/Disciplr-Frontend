import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import OrgMembers from "../OrgMembers";
import type { OrgMember } from "../../services/orgApi";

const pushMock = vi.hoisted(() => vi.fn());
const walletState = vi.hoisted(() => ({ address: "GADMIN" as string | null }));

vi.mock("../../components/useToast", () => ({
  useToast: () => ({ push: pushMock, dismiss: vi.fn(), clear: vi.fn() }),
}));

vi.mock("../../context/WalletContext", () => ({
  useOptionalWallet: () => ({ address: walletState.address }),
}));

vi.mock("../../services/orgApi", () => ({
  apiListOrgMembers: vi.fn(),
  apiUpdateOrgMemberRole: vi.fn(),
  apiRemoveOrgMember: vi.fn(),
  apiInviteOrgMember: vi.fn(),
}));

import {
  apiInviteOrgMember,
  apiListOrgMembers,
  apiRemoveOrgMember,
  apiUpdateOrgMemberRole,
} from "../../services/orgApi";

const mockedList = vi.mocked(apiListOrgMembers);
const mockedUpdateRole = vi.mocked(apiUpdateOrgMemberRole);
const mockedRemove = vi.mocked(apiRemoveOrgMember);
const mockedInvite = vi.mocked(apiInviteOrgMember);

const OWNER: OrgMember = {
  userId: "u-owner",
  name: "Owner User",
  email: "owner@disciplr.test",
  role: "owner",
  walletAddress: "GOWNER",
};

const ADMIN: OrgMember = {
  userId: "u-admin",
  name: "Admin User",
  email: "admin@disciplr.test",
  role: "admin",
  walletAddress: "GADMIN",
};

const MEMBER: OrgMember = {
  userId: "u-member",
  name: "Member User",
  email: "member@disciplr.test",
  role: "member",
  walletAddress: "GMEMBER",
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/orgs/org-1/members"]}>
      <Routes>
        <Route path="/orgs/:orgId/members" element={<OrgMembers />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("OrgMembers page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    walletState.address = "GADMIN";
    mockedList.mockResolvedValue([OWNER, ADMIN, MEMBER]);
    mockedUpdateRole.mockResolvedValue({ ...MEMBER, role: "admin" });
    mockedRemove.mockResolvedValue(undefined);
    mockedInvite.mockResolvedValue(undefined);
  });

  it("rolls back a role change and shows a toast on a 500", async () => {
    let rejectRequest!: (err: Error) => void;
    mockedUpdateRole.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectRequest = reject;
      }),
    );
    const user = userEvent.setup();
    renderPage();

    const select = await screen.findByLabelText("Role for Member User");
    expect(select).toHaveValue("member");

    await user.selectOptions(select, "admin");

    // Optimistic update first.
    expect(select).toHaveValue("admin");

    await waitFor(() =>
      expect(mockedUpdateRole).toHaveBeenCalledWith("org-1", "u-member", "admin"),
    );
    rejectRequest(new Error("HTTP 500"));

    await waitFor(() => expect(select).toHaveValue("member"));
    expect(pushMock).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error" }),
    );
  });

  it("hides all management controls for non-admin members", async () => {
    walletState.address = "GMEMBER";
    renderPage();

    expect(await screen.findByText(/Member User/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
  });

  it("blocks demoting the last owner", async () => {
    walletState.address = "GOWNER";
    renderPage();

    const ownerSelect = await screen.findByLabelText("Role for Owner User");
    expect(ownerSelect).toBeDisabled();

    fireEvent.change(ownerSelect, { target: { value: "member" } });

    expect(ownerSelect).toHaveValue("owner");
    expect(mockedUpdateRole).not.toHaveBeenCalled();
  });

  it("never shows a remove control for the current user or the last owner", async () => {
    renderPage();

    expect(await screen.findByText(/Admin User/)).toBeInTheDocument();
    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    // Only the non-self, non-owner member row is removable.
    expect(removeButtons).toHaveLength(1);

    const ownerRow = screen.getByText("Owner User").closest("tr")!;
    expect(within(ownerRow).queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    const selfRow = screen.getByText(/Admin User/).closest("tr")!;
    expect(within(selfRow).queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("removes a member optimistically after confirmation", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText(/Member User/);
    await user.click(screen.getByRole("button", { name: "Remove" }));

    const dialog = await screen.findByRole("dialog", { name: "Remove member" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(screen.queryByText(/Member User/)).not.toBeInTheDocument(),
    );
    expect(mockedRemove).toHaveBeenCalledWith("org-1", "u-member");
  });

  it("restores the member and toasts when removal fails", async () => {
    mockedRemove.mockRejectedValueOnce(new Error("HTTP 500"));
    const user = userEvent.setup();
    renderPage();

    await screen.findByText(/Member User/);
    await user.click(screen.getByRole("button", { name: "Remove" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove member" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText(/Member User/)).toBeInTheDocument();
    expect(pushMock).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error" }),
    );
  });

  it("validates and submits the invite form", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText(/Member User/);
    const emailInput = screen.getByLabelText("Email");

    await user.type(emailInput, "not-an-email");
    await user.click(screen.getByRole("button", { name: "Send invite" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid email/i);
    expect(mockedInvite).not.toHaveBeenCalled();

    await user.clear(emailInput);
    await user.type(emailInput, "new@disciplr.test");
    await user.click(screen.getByRole("button", { name: "Send invite" }));

    await waitFor(() =>
      expect(mockedInvite).toHaveBeenCalledWith("org-1", {
        email: "new@disciplr.test",
        role: "member",
      }),
    );
    expect(pushMock).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success" }),
    );
  });

  it("shows an empty state with a docs link when the user belongs to no org", async () => {
    mockedList.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText(/do not belong to any organization/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /organization docs/i })).toHaveAttribute(
      "href",
      "/docs",
    );
  });
});
