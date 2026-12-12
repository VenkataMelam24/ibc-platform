import JsBarcode from "jsbarcode";
import { useEffect, useRef } from "react";

import type { LabelDataUnit } from "../../types/inventory";
import { formatBerlinDateOnly } from "../../utils/dateTime";


type UnitBarcodeLabelProps = {
  label: LabelDataUnit;
  printMode?: boolean;
};


export default function UnitBarcodeLabel({
  label,
  printMode = false,
}: UnitBarcodeLabelProps) {
  const barcodeRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!barcodeRef.current) return;
    JsBarcode(barcodeRef.current, label.unit_barcode, {
      format: "CODE128",
      displayValue: false,
      height: printMode ? 55 : 50,
      margin: printMode ? 8 : 10,
      width: printMode ? 2 : 2.1,
      background: "#ffffff",
      lineColor: "#000000",
    });
  }, [label.unit_barcode, printMode]);

  return (
    <div className="unit-label flex h-[30mm] w-[50mm] flex-col overflow-hidden border border-gray-900 bg-white p-[1.2mm] text-gray-950">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[7px] font-black uppercase tracking-[0.12em] text-[#3D0F0F]">
            IBC
          </p>
          <p className="line-clamp-1 text-[7px] font-bold leading-tight">
            {label.item_name}
          </p>
        </div>
        <p className="whitespace-nowrap text-[7px] font-bold text-gray-600">
          {formatDate(label.received_date)}
        </p>
      </div>

      <div className="flex h-[15.5mm] items-center justify-center bg-white py-[0.5mm]">
        <svg className="h-full w-full" ref={barcodeRef} />
      </div>

      <div>
        <p className="text-center font-mono text-[10px] font-black leading-none tracking-normal">
          {label.unit_barcode}
        </p>
        <div className="mt-[0.8mm] grid grid-cols-[1fr_auto] items-end gap-1">
          <div className="min-w-0">
            <p className="line-clamp-1 text-[6.5px] font-semibold text-gray-700">
              {label.pack_description} · {formatDecimal(label.pack_size)} {label.unit}
            </p>
            <p className="truncate text-[5.8px] font-medium text-gray-500">
              {label.po_number ? `PO: ${label.po_number}` : `Product: ${label.product_barcode}`}
            </p>
          </div>
          <p className="text-right text-[5.8px] font-semibold text-gray-600">
            {label.expiry_date ? `EXP ${formatDate(label.expiry_date)}` : "NO EXP"}
          </p>
        </div>
      </div>
    </div>
  );
}


function formatDecimal(value: string) {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return value;
  return parsed.toLocaleString("en-US", {
    maximumFractionDigits: 2,
    minimumFractionDigits: parsed % 1 === 0 ? 0 : 2,
  });
}


function formatDate(value: string) {
  return formatBerlinDateOnly(value) || value;
}
