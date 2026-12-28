import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import SuccessChart from "../SuccessChart";

describe("SuccessChart", () => {
  it("renders an empty state when there are no settled vaults", () => {
    render(<SuccessChart data={[]} />);
    expect(screen.getByText("No settled vaults")).toBeInTheDocument();
  });

  it("exposes accessible labels for settled and empty months", () => {
    render(
      <SuccessChart
        data={[
          { month: "Mar 2026", rate: 67, total: 3 },
          { month: "Apr 2026", rate: null, total: 0 },
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: "Mar 2026: 67% success, 3 settled vaults" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Apr 2026: No settled vaults" })).toBeInTheDocument();
  });
});
