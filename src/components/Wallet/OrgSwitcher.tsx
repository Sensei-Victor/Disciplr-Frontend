import { useEffect, useState, type FormEvent } from "react";
import { Link, useInRouterContext } from "react-router-dom";
import { Building2, Check } from "lucide-react";
import { useT } from "../../i18n";
import {
  clearSelectedOrg,
  isValidOrgId,
  readSelectedOrg,
  writeSelectedOrg,
} from "../../utils/orgSelection";

/**
 * Organization entry for the wallet dropdown.
 *
 * The session does not expose organization memberships, so the user enters an
 * org ID once. It is remembered in localStorage, scoped to the connected wallet
 * address (same scoping as Create Vault drafts).
 */
export function OrgSwitcher({ address }: { address: string }) {
  const t = useT();
  const inRouter = useInRouterContext();
  const [selectedOrg, setSelectedOrg] = useState<string | null>(() =>
    readSelectedOrg(address),
  );
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedOrg(readSelectedOrg(address));
    setInput("");
    setError(null);
  }, [address]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!isValidOrgId(trimmed)) {
      setError(t("orgSwitcher.invalidOrgId"));
      return;
    }
    if (!writeSelectedOrg(address, trimmed)) {
      setError(t("orgSwitcher.saveFailed"));
      return;
    }
    setSelectedOrg(trimmed);
    setInput("");
    setError(null);
  };

  const handleClear = () => {
    clearSelectedOrg(address);
    setSelectedOrg(null);
    setInput("");
    setError(null);
  };

  const renderLink = (to: string, label: string) =>
    inRouter ? (
      <Link to={to} className="wallet-org-link">
        {label}
      </Link>
    ) : (
      <a href={to} className="wallet-org-link">
        {label}
      </a>
    );

  return (
    <section
      className="wallet-org-switcher"
      aria-label={t("orgSwitcher.label")}
    >
      <div className="wallet-org-header">
        <Building2 size={14} aria-hidden="true" />
        <span>{t("orgSwitcher.label")}</span>
      </div>

      {selectedOrg ? (
        <>
          <div className="wallet-org-current" data-testid="selected-org">
            <Check size={14} aria-hidden="true" />
            <span>{selectedOrg}</span>
          </div>
          <div className="wallet-org-links">
            {renderLink(
              `/orgs/${encodeURIComponent(selectedOrg)}/vaults`,
              t("orgSwitcher.openVaults"),
            )}
            {renderLink(
              `/orgs/${encodeURIComponent(selectedOrg)}/members`,
              t("orgSwitcher.openMembers"),
            )}
          </div>
          <button
            type="button"
            className="wallet-dropdown-item"
            onClick={handleClear}
          >
            {t("orgSwitcher.clear")}
          </button>
        </>
      ) : (
        <p className="wallet-org-empty">{t("orgSwitcher.none")}</p>
      )}

      <form className="wallet-org-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="org-switcher-input" className="wallet-org-label">
          {t("orgSwitcher.orgIdLabel")}
        </label>
        <div className="wallet-org-input-row">
          <input
            id="org-switcher-input"
            type="text"
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              if (error) setError(null);
            }}
            placeholder={t("orgSwitcher.orgIdPlaceholder")}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "org-switcher-error" : undefined}
          />
          <button type="submit" className="wallet-org-save">
            {t("orgSwitcher.save")}
          </button>
        </div>
        {error && (
          <p id="org-switcher-error" role="alert" className="wallet-dropdown-error">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
