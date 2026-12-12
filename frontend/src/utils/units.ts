// How an inventory item is measured (set when the item is created: kg, litres, tins, ...).

const UNIT_NAMES: Record<string, [singular: string, plural: string]> = {
  KG: ["kg", "kg"],
  G: ["g", "g"],
  L: ["litre", "litres"],
  ML: ["ml", "ml"],
  UNITS: ["unit", "units"],
  PIECES: ["piece", "pieces"],
  TINS: ["tin", "tins"],
  BOXES: ["box", "boxes"],
  BAGS: ["bag", "bags"],
};

/** Units that are counted, not weighed or poured: only whole numbers make sense. */
const WHOLE_UNITS = new Set(["UNITS", "PIECES", "TINS", "BOXES", "BAGS"]);

export function unitName(unit: string, amount?: number): string {
  const names = UNIT_NAMES[unit?.toUpperCase()];
  if (!names) return (unit || "").toLowerCase();
  return amount === 1 ? names[0] : names[1];
}

export function isWholeUnit(unit: string): boolean {
  return WHOLE_UNITS.has(unit?.toUpperCase());
}

export function formatUnitAmount(value: string | number, unit: string, signed = false): string {
  const number = Number(value);
  const text = number.toLocaleString(undefined, { maximumFractionDigits: 3 });
  const sign = signed && number > 0 ? "+" : "";
  return `${sign}${text} ${unitName(unit, Math.abs(number))}`;
}
