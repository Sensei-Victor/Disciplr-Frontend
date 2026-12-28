import { Text } from "./Text";
import type { MonthlySuccess } from "../utils/dashboardDerive";

export interface SuccessChartProps {
  data: MonthlySuccess[];
}

export default function SuccessChart({ data }: SuccessChartProps) {
  if (!data.some((datum) => datum.total > 0)) {
    return (
      <Text role="caption" as="p" style={{ color: "var(--muted)", margin: 0 }}>
        No settled vaults
      </Text>
    );
  }
  return (
    <div
      style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 64 }}
    >
      {data.map((d) => (
        <div
          key={d.month}
          aria-label={d.total === 0 ? `${d.month}: No settled vaults` : `${d.month}: ${d.rate}% success, ${d.total} settled vaults`}
          role="img"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 4,
          }}
        >
          <div
            style={{
              width: "100%",
              height: `${(d.rate ?? 0) * 0.64}px`,
              background: "var(--accent-transparent)",
              border: "1px solid var(--accent)",
              borderRadius: 3,
              position: "relative",
            }}
          >
            <div
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                height: `${d.rate ?? 0}%`,
                background: "var(--accent)",
                borderRadius: 2,
                opacity: 0.7,
              }}
            />
          </div>
          <Text
            role="caption"
            as="span"
            style={{ color: "var(--muted)", fontSize: 10 }}
          >
            {d.month}
          </Text>
        </div>
      ))}
    </div>
  );
}
