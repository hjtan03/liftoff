import { formatNumber } from "../game/numbers";
import type { Factor } from "../questions/schema";

/** A factor as the debrief and the numbers hint both show it: its label, value and unit. */
export function FactorValue({ factor }: { factor: Factor }) {
  return (
    <span>
      {factor.label}:{" "}
      <span className="num">
        {formatNumber(factor.value, 3)} {factor.unit}
      </span>
    </span>
  );
}
