import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Text } from "../components/Text";
import { ConfirmationModal } from "../components/ConfirmationModal";
import { useToast } from "../components/useToast";
import { useOptionalWallet } from "../context/WalletContext";
import {
  apiInviteOrgMember,
  apiListOrgMembers,
  apiRemoveOrgMember,
  apiUpdateOrgMemberRole,
  type OrgMember,
  type OrgRole,
} from "../services/orgApi";
import { useT, type MessageKey } from "../i18n";

const ROLE_LABEL_KEYS: Record<OrgRole, MessageKey> = {
  owner: "orgMembers.role.owner",
  admin: "orgMembers.role.admin",
  member: "orgMembers.role.member",
};

const INVITE_ROLES: Array<Exclude<OrgRole, "owner">> = ["member", "admin"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type LoadStatus = "loading" | "ready" | "error";

function memberDisplayName(member: OrgMember): string {
  return member.name || member.email || member.userId;
}

function isSameUser(member: OrgMember, address: string | null): boolean {
  if (!address) return false;
  if (member.walletAddress && member.walletAddress === address) return true;
  return member.userId === address;
}

/**
 * Organization member management page (`/orgs/:orgId/members`).
 *
 * - Owners and admins can change roles, remove members and invite by email.
 * - Other members see the list read-only; controls are not rendered at all.
 * - Role changes and removals update optimistically, roll back on failure and
 *   surface a toast.
 * - The current user cannot remove themselves, and the last owner cannot be
 *   demoted or removed (client mirror of the backend 400s).
 */
export default function OrgMembers() {
  const t = useT();
  const { orgId } = useParams<{ orgId: string }>();
  const wallet = useOptionalWallet();
  const walletAddress = wallet?.address?.trim() || null;
  const { push } = useToast();

  const trimmedOrgId = orgId?.trim() ?? "";

  const [members, setMembers] = useState<OrgMember[]>([]);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);

  const [removeTarget, setRemoveTarget] = useState<OrgMember | null>(null);
  const [removing, setRemoving] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<OrgRole, "owner">>("member");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!trimmedOrgId) {
      setMembers([]);
      setStatus("ready");
      setError(null);
      return;
    }

    const controller = new AbortController();
    const requestId = ++requestIdRef.current;
    setStatus("loading");
    setError(null);

    apiListOrgMembers(trimmedOrgId, controller.signal)
      .then((list) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setMembers(list);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : String(err));
      });

    return () => controller.abort();
  }, [trimmedOrgId, reloadKey]);

  const currentMember = useMemo(
    () => members.find((m) => isSameUser(m, walletAddress)) ?? null,
    [members, walletAddress],
  );
  const isAdmin =
    currentMember?.role === "owner" || currentMember?.role === "admin";
  const ownerCount = useMemo(
    () => members.filter((m) => m.role === "owner").length,
    [members],
  );

  const isLastOwner = useCallback(
    (member: OrgMember) => member.role === "owner" && ownerCount <= 1,
    [ownerCount],
  );

  const handleRoleChange = useCallback(
    async (member: OrgMember, nextRole: OrgRole) => {
      if (!trimmedOrgId || !isAdmin) return;
      if (member.role === nextRole) return;
      if (member.role === "owner" && nextRole !== "owner" && isLastOwner(member)) {
        push({ message: t("orgMembers.lastOwnerDemotionBlocked"), variant: "error" });
        return;
      }

      const previousRole = member.role;
      setMembers((list) =>
        list.map((m) => (m.userId === member.userId ? { ...m, role: nextRole } : m)),
      );

      try {
        await apiUpdateOrgMemberRole(trimmedOrgId, member.userId, nextRole);
      } catch {
        setMembers((list) =>
          list.map((m) =>
            m.userId === member.userId ? { ...m, role: previousRole } : m,
          ),
        );
        push({ message: t("orgMembers.roleUpdateFailed"), variant: "error" });
      }
    },
    [trimmedOrgId, isAdmin, isLastOwner, push, t],
  );

  const requestRemove = useCallback(
    (member: OrgMember) => {
      if (!trimmedOrgId || !isAdmin) return;
      if (isSameUser(member, walletAddress)) {
        push({ message: t("orgMembers.cannotRemoveSelf"), variant: "error" });
        return;
      }
      if (isLastOwner(member)) {
        push({ message: t("orgMembers.lastOwnerRemoveBlocked"), variant: "error" });
        return;
      }
      setRemoveTarget(member);
    },
    [trimmedOrgId, isAdmin, walletAddress, isLastOwner, push, t],
  );

  const handleRemoveConfirm = useCallback(async () => {
    if (!removeTarget || !trimmedOrgId) return;
    const target = removeTarget;
    const snapshot = members;
    setRemoving(true);
    setMembers((list) => list.filter((m) => m.userId !== target.userId));

    try {
      await apiRemoveOrgMember(trimmedOrgId, target.userId);
      push({ message: t("orgMembers.removed", { name: memberDisplayName(target) }), variant: "success" });
      setRemoveTarget(null);
    } catch {
      setMembers(snapshot);
      push({ message: t("orgMembers.removeFailed"), variant: "error" });
      setRemoveTarget(null);
    } finally {
      setRemoving(false);
    }
  }, [removeTarget, trimmedOrgId, members, push, t]);

  const handleInviteSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!trimmedOrgId || !isAdmin) return;

      const email = inviteEmail.trim();
      if (!EMAIL_PATTERN.test(email)) {
        setInviteError(t("orgMembers.invite.invalidEmail"));
        return;
      }

      setInviteError(null);
      setInviting(true);
      try {
        await apiInviteOrgMember(trimmedOrgId, { email, role: inviteRole });
        push({ message: t("orgMembers.invite.sent", { email }), variant: "success" });
        setInviteEmail("");
      } catch {
        push({ message: t("orgMembers.invite.failed"), variant: "error" });
      } finally {
        setInviting(false);
      }
    },
    [trimmedOrgId, isAdmin, inviteEmail, inviteRole, push, t],
  );

  if (!trimmedOrgId) {
    return (
      <div style={{ maxWidth: 1000, margin: "0 auto", padding: "var(--spacing-4)" }}>
        <Text role="title" as="h1">{t("orgMembers.title")}</Text>
        <div role="status" style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--muted)" }}>
          <p style={{ margin: "0 0 8px" }}>{t("orgMembers.empty.message")}</p>
          <Link to="/docs" style={{ color: "var(--accent)" }}>
            {t("orgMembers.empty.docsLink")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "var(--spacing-4)" }}>
      <div style={{ marginBottom: 20 }}>
        <Text role="title" as="h1">{t("orgMembers.title")}</Text>
        <Text role="body" as="p" style={{ color: "var(--muted)", margin: "4px 0 0" }}>
          {t("orgMembers.subtitle")}
        </Text>
        <Text role="caption" as="p" style={{ color: "var(--muted)", margin: "4px 0 0" }}>
          {t("orgMembers.orgLabel", { orgId: trimmedOrgId })}
        </Text>
      </div>

      {status === "error" && (
        <div
          role="alert"
          style={{
            padding: "2rem 1rem",
            textAlign: "center",
            background: "var(--danger-transparent, #fff5f5)",
            border: "1px solid var(--danger, #e53e3e)",
            borderRadius: "var(--radius)",
            color: "var(--danger, #e53e3e)",
            margin: "16px 0",
          }}
        >
          <p style={{ margin: "0 0 12px" }}>{error ?? t("orgMembers.loadError")}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            style={{
              padding: "6px 16px",
              borderRadius: "var(--radius)",
              background: "var(--accent)",
              color: "var(--accent-fg)",
              border: "none",
              cursor: "pointer",
              font: "inherit",
            }}
          >
            {t("orgMembers.retry")}
          </button>
        </div>
      )}

      {status === "loading" && (
        <p aria-live="polite" style={{ color: "var(--muted)", margin: "24px 0" }}>
          {t("orgMembers.loading")}
        </p>
      )}

      {status === "ready" && members.length === 0 && (
        <div role="status" style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--muted)" }}>
          <p style={{ margin: "0 0 8px" }}>{t("orgMembers.empty.message")}</p>
          <Link to="/docs" style={{ color: "var(--accent)" }}>
            {t("orgMembers.empty.docsLink")}
          </Link>
        </div>
      )}

      {status === "ready" && members.length > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <caption className="sr-only">{t("orgMembers.tableCaption")}</caption>
              <thead>
                <tr>
                  <th scope="col" style={{ textAlign: "left", padding: "8px 12px" }}>
                    {t("orgMembers.column.member")}
                  </th>
                  <th scope="col" style={{ textAlign: "left", padding: "8px 12px" }}>
                    {t("orgMembers.column.role")}
                  </th>
                  {isAdmin && (
                    <th scope="col" style={{ textAlign: "left", padding: "8px 12px" }}>
                      {t("orgMembers.column.actions")}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {members.map((member) => {
                  const name = memberDisplayName(member);
                  const isSelf = isSameUser(member, walletAddress);
                  const lastOwner = isLastOwner(member);
                  const canRemove = isAdmin && !isSelf && !lastOwner;
                  return (
                    <tr key={member.userId} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={{ padding: "10px 12px" }}>
                        <div style={{ fontWeight: 600 }}>
                          {name}
                          {isSelf ? ` (${t("orgMembers.you")})` : ""}
                        </div>
                        {member.email && member.email !== name && (
                          <div style={{ color: "var(--muted)", fontSize: 13 }}>{member.email}</div>
                        )}
                        {member.walletAddress && (
                          <div style={{ color: "var(--muted)", fontSize: 12, fontFamily: "monospace" }}>
                            {member.walletAddress}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        {isAdmin ? (
                          <select
                            aria-label={t("orgMembers.roleSelectLabel", { name })}
                            value={member.role}
                            disabled={lastOwner}
                            title={
                              lastOwner ? t("orgMembers.lastOwnerDemotionBlocked") : undefined
                            }
                            onChange={(e) =>
                              void handleRoleChange(member, e.target.value as OrgRole)
                            }
                            style={{
                              padding: "6px 10px",
                              borderRadius: "var(--radius)",
                              border: "1px solid var(--border)",
                              background: "var(--surface)",
                              color: "var(--text)",
                              font: "inherit",
                            }}
                          >
                            {(["owner", "admin", "member"] as const).map((role) => (
                              <option key={role} value={role}>
                                {t(ROLE_LABEL_KEYS[role])}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span>{t(ROLE_LABEL_KEYS[member.role])}</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td style={{ padding: "10px 12px" }}>
                          {canRemove && (
                            <button
                              type="button"
                              onClick={() => requestRemove(member)}
                              style={{
                                padding: "6px 12px",
                                borderRadius: "var(--radius)",
                                border: "1px solid var(--danger)",
                                background: "transparent",
                                color: "var(--danger)",
                                cursor: "pointer",
                                font: "inherit",
                              }}
                            >
                              {t("orgMembers.removeButton")}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {isAdmin && (
            <form
              onSubmit={(e) => void handleInviteSubmit(e)}
              noValidate
              aria-label={t("orgMembers.invite.title")}
              style={{
                marginTop: 28,
                padding: 16,
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                background: "var(--surface)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                maxWidth: 520,
              }}
            >
              <h2 style={{ fontSize: "1.1rem", margin: 0 }}>{t("orgMembers.invite.title")}</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label htmlFor="org-invite-email">{t("orgMembers.invite.emailLabel")}</label>
                <input
                  id="org-invite-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => {
                    setInviteEmail(e.target.value);
                    if (inviteError) setInviteError(null);
                  }}
                  placeholder={t("orgMembers.invite.emailPlaceholder")}
                  aria-invalid={inviteError ? true : undefined}
                  aria-describedby={inviteError ? "org-invite-error" : undefined}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: "var(--bg)",
                    color: "var(--text)",
                    font: "inherit",
                  }}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label htmlFor="org-invite-role">{t("orgMembers.invite.roleLabel")}</label>
                <select
                  id="org-invite-role"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as Exclude<OrgRole, "owner">)
                  }
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: "var(--bg)",
                    color: "var(--text)",
                    font: "inherit",
                  }}
                >
                  {INVITE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {t(ROLE_LABEL_KEYS[role])}
                    </option>
                  ))}
                </select>
              </div>
              {inviteError && (
                <p id="org-invite-error" role="alert" style={{ color: "var(--danger)", margin: 0 }}>
                  {inviteError}
                </p>
              )}
              <div>
                <button
                  type="submit"
                  disabled={inviting}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "var(--radius)",
                    background: "var(--accent)",
                    color: "var(--accent-fg)",
                    border: "none",
                    cursor: inviting ? "not-allowed" : "pointer",
                    font: "inherit",
                    opacity: inviting ? 0.6 : 1,
                  }}
                >
                  {inviting ? t("common.submitting") : t("orgMembers.invite.submit")}
                </button>
              </div>
            </form>
          )}
        </>
      )}

      <ConfirmationModal
        isOpen={removeTarget !== null}
        onClose={() => {
          if (!removing) setRemoveTarget(null);
        }}
        onConfirm={() => void handleRemoveConfirm()}
        isSubmitting={removing}
        simpleConfirm={
          removeTarget
            ? {
                title: t("orgMembers.removeConfirmTitle"),
                message: t("orgMembers.removeConfirmMessage", {
                  name: memberDisplayName(removeTarget),
                }),
                confirmLabel: t("orgMembers.removeConfirmLabel"),
              }
            : undefined
        }
      />
    </div>
  );
}
