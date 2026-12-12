import { formatUnitAmount, unitName } from "../../utils/units";

/** A small table of lines with an editable amount each: used to pack, receive and confirm. */
export function formatAmount(value: string | number, unit: string): string {
  return formatUnitAmount(value, unit);
}

export type AmountLine = {
  id: string;
  name: string;
  unit: string;
  expected: string;
  hint?: string;
};

export default function AmountLines({
  lines,
  values,
  expectedLabel,
  inputLabel,
  onChange,
}: {
  lines: AmountLine[];
  values: Record<string, string>;
  expectedLabel: string;
  inputLabel: string;
  onChange: (id: string, value: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead>
          <tr className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
            <th className="py-2 pr-3">Item</th>
            <th className="py-2 pr-3">{expectedLabel}</th>
            <th className="py-2">{inputLabel}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {lines.map((line) => {
            const value = values[line.id] ?? "";
            const isLess = value !== "" && Number(value) < Number(line.expected);
            return (
              <tr key={line.id}>
                <td className="py-2 pr-3">
                  <span className="font-bold text-gray-900">{line.name}</span>
                  {line.hint ? <span className="block text-xs text-gray-500">{line.hint}</span> : null}
                </td>
                <td className="py-2 pr-3 tabular-nums text-gray-700">{formatAmount(line.expected, line.unit)}</td>
                <td className="py-2">
                  <label className="flex items-center gap-2">
                    <span className="sr-only">
                      {inputLabel} {line.name}
                    </span>
                    <input
                      className={[
                        "w-28 rounded-lg border px-2 py-1.5 font-semibold tabular-nums",
                        isLess ? "border-amber-400 bg-amber-50" : "border-gray-300",
                      ].join(" ")}
                      inputMode="decimal"
                      min="0"
                      step="0.001"
                      type="number"
                      value={value}
                      onChange={(event) => onChange(line.id, event.target.value)}
                    />
                    <span className="text-xs font-semibold text-gray-500">{unitName(line.unit)}</span>
                  </label>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Lines whose typed value differs from the expected amount. */
export function changedLines(lines: AmountLine[], values: Record<string, string>) {
  return lines
    .filter((line) => Number(values[line.id]) !== Number(line.expected))
    .map((line) => ({ id: line.id, value: Number(values[line.id]) }));
}

export function hasInvalid(lines: AmountLine[], values: Record<string, string>): boolean {
  return lines.some((line) => {
    const value = values[line.id] ?? "";
    return value === "" || Number.isNaN(Number(value)) || Number(value) < 0;
  });
}

export function initialValues(lines: AmountLine[]): Record<string, string> {
  return Object.fromEntries(lines.map((line) => [line.id, String(Number(line.expected))]));
}
