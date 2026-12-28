import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRANSACTIONS_QUERY,
  buildTransactionsQuery,
  parseTransactionsQuery,
  parseTxStatus,
  parseTxType,
} from "../transactionsQuery";

describe("parseTransactionsQuery", () => {
  it("uses defaults for empty and invalid values", () => {
    expect(parseTransactionsQuery(new URLSearchParams())).toEqual(
      DEFAULT_TRANSACTIONS_QUERY,
    );
    expect(
      parseTransactionsQuery(
        new URLSearchParams("type=bogus&status=unknown&sort=hash&dir=sideways&page=-2"),
      ),
    ).toEqual(DEFAULT_TRANSACTIONS_QUERY);
  });

  describe("buildTransactionsQuery", () => {
    it("maps UI sorting and filters to encoded backend query params", () => {
      const params = buildTransactionsQuery({
        type: "release",
        sort: "amount",
        dir: "asc",
        vaultId: "vault/id",
        dateFrom: "2026-01-01T00:00:00+01:00",
      }, { limit: 50, cursor: "cursor+/=" });

      expect(params.get("type")).toBe("release");
      expect(params.get("sortBy")).toBe("amount");
      expect(params.get("sortOrder")).toBe("asc");
      expect(params.get("vault_id")).toBe("vault/id");
      expect(params.get("date_from")).toBe("2026-01-01T00:00:00+01:00");
      expect(params.get("limit")).toBe("50");
      expect(params.get("cursor")).toBe("cursor+/=");
      expect(params.toString()).toContain("cursor=cursor%2B%2F%3D");
    });

    it("omits unfiltered values and maps timestamp sort to the backend column", () => {
      const params = buildTransactionsQuery({
        type: "all",
        sort: "timestamp",
        dir: "desc",
      });

      expect(params.get("type")).toBeNull();
      expect(params.get("sortBy")).toBe("stellar_timestamp");
      expect(params.get("sortOrder")).toBe("desc");
    });
  });

  it("parses supported filters, sort options, and page", () => {
    expect(
      parseTransactionsQuery(
        new URLSearchParams("type=release&status=pending&sort=amount&dir=asc&page=3"),
      ),
    ).toEqual({
      type: "release",
      status: "pending",
      sort: "amount",
      dir: "asc",
      page: 3,
    });
  });
});

describe("parseTxType and parseTxStatus", () => {
  it("returns valid types and falls back to all for invalid or missing values", () => {
    expect(parseTxType("release")).toBe("release");
    expect(parseTxType("redirect")).toBe("redirect");
    expect(parseTxType("all")).toBe("all");
    expect(parseTxType("bogus")).toBe("all");
    expect(parseTxType(null)).toBe("all");
  });

  it("returns valid statuses and falls back to all for invalid or missing values", () => {
    expect(parseTxStatus("confirmed")).toBe("confirmed");
    expect(parseTxStatus("pending")).toBe("pending");
    expect(parseTxStatus("failed")).toBe("failed");
    expect(parseTxStatus("all")).toBe("all");
    expect(parseTxStatus("bogus")).toBe("all");
    expect(parseTxStatus(null)).toBe("all");
  });
});
