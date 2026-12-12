import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  PackagePlus,
  Printer,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState, useCallback } from "react";
import { VendorPurchaseOrdersPanel, VendorPODetailDrawer } from "./WarehouseProcurementCart";
import { Link, useLocation } from "react-router-dom";

import UnitBarcodeLabel from "../../components/inventory/UnitBarcodeLabel";
import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { formatBerlinDateOnly, formatBerlinDateTime, getBerlinToday } from "../../utils/dateTime";
import {
  generateInventoryUnits,
  getWarehouseVendorPurchaseOrder,
  getWarehouseVendorPurchaseOrders,
  getInventoryLabelData,
  getWarehouseMadeProducts,
  markInventoryBatchLabelsPrinted,
} from "../../services/inventoryService";
import type {
  GenerateInventoryUnitsResponse,
  LabelDataResponse,
  LabelDataUnit,
  WarehouseMadeProduct,
  WarehouseVendorPO,
  WarehouseVendorPOListResponse,
  WarehouseVendorPOStatus,
} from "../../types/inventory";


type ReceiveStep = 1 | 2 | 3;
type ReceiveDeliverySection = "po" | "warehouse-made";
type ReceivePOBucket = "pending" | "history";


export default function ReceiveDeliveryPage() {
  const location = useLocation();
  const inventoryBasePath = location.pathname.startsWith("/admin")
    ? "/admin/inventory"
    : "/super-admin/inventory";
  const [activeSection, setActiveSection] = useState<ReceiveDeliverySection>("po");
  const [step, setStep] = useState<ReceiveStep>(1);

  const [items, setItems] = useState<WarehouseMadeProduct[]>([]);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [selectedItem, setSelectedItem] = useState<WarehouseMadeProduct | null>(null);
  const [isLoadingItems, setIsLoadingItems] = useState(true);
  const [itemError, setItemError] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [receivedDate, setReceivedDate] = useState(todayDate());
  const [expiryDate, setExpiryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [generateError, setGenerateError] = useState("");
  const [success, setSuccess] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingLabels, setIsLoadingLabels] = useState(false);
  const [isMarkingPrinted, setIsMarkingPrinted] = useState(false);
  const [generated, setGenerated] = useState<GenerateInventoryUnitsResponse | null>(null);
  const [labelData, setLabelData] = useState<LabelDataResponse | null>(null);
  const [printFrom, setPrintFrom] = useState("1");
  const [printTo, setPrintTo] = useState("1");
  const [labelsToPrint, setLabelsToPrint] = useState<LabelDataUnit[]>([]);

  async function loadItems() {
    setIsLoadingItems(true);
    setItemError("");
    try {
      const response = await getWarehouseMadeProducts({ search });
      setItems(response.items);
    } catch (caughtError) {
      setItemError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load inventory items.",
      );
    } finally {
      setIsLoadingItems(false);
    }
  }

  useEffect(() => {
    if (activeSection === "warehouse-made") {
      void loadItems();
    }
  }, [activeSection, search]);


  useEffect(() => {
    const labelCount = labelData?.labels.length ?? generated?.generated_units.length ?? 1;
    setPrintFrom("1");
    setPrintTo(String(Math.max(1, labelCount)));
  }, [generated?.batch.id, labelData?.batch_id]);

  const quantityNumber = Number(quantity);
  const lastSequence = selectedItem?.last_sequence_number ?? null;
  const rangePreview = useMemo(() => {
    if (!selectedItem?.product_barcode || !isValidQuantity(quantityNumber) || lastSequence === null) {
      return null;
    }
    const start = lastSequence + 1;
    const end = lastSequence + quantityNumber;
    return {
      start,
      end,
      startBarcode: formatUnitBarcode(selectedItem.product_barcode, start),
      endBarcode: formatUnitBarcode(selectedItem.product_barcode, end),
    };
  }, [selectedItem, quantityNumber, lastSequence]);
  const expiryWarning = expiryDate && daysBetween(todayDate(), expiryDate) <= 30;
  const expiryInvalid = expiryDate ? expiryDate < todayDate() : false;
  const canGenerate =
    selectedItem &&
    isValidQuantity(quantityNumber) &&
    Boolean(receivedDate) &&
    !expiryInvalid;
  const labels = labelData?.labels ?? generatedUnitsAsLabels(generated);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchDraft);
  }

  async function handleGenerate() {
    if (!selectedItem || !canGenerate) return;
    setIsGenerating(true);
    setGenerateError("");
    setSuccess("");
    try {
      const response = await generateInventoryUnits({
        item_id: selectedItem.inventory_item_id,
        quantity: quantityNumber,
        received_date: receivedDate,
        expiry_date: expiryDate || undefined,
        notes: notes.trim() || undefined,
      });
      setGenerated(response);
      setStep(3);
      setSuccess(`${response.generated_units.length} unit barcodes generated successfully.`);
      setIsLoadingLabels(true);
      try {
        setLabelData(await getInventoryLabelData(response.batch.id));
      } finally {
        setIsLoadingLabels(false);
      }
    } catch (caughtError) {
      setGenerateError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to generate unit barcodes.",
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function confirmLabelsPrinted() {
    if (!generated) return;
    setIsMarkingPrinted(true);
    setGenerateError("");
    try {
      const batch = await markInventoryBatchLabelsPrinted(generated.batch.id);
      setGenerated((current) => (current ? { ...current, batch } : current));
      setSuccess("Labels marked as printed. Units are now available in warehouse inventory.");
    } catch (caughtError) {
      setGenerateError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to mark labels as printed.",
      );
    } finally {
      setIsMarkingPrinted(false);
    }
  }

  function printLabels(nextLabels: LabelDataUnit[]) {
    if (nextLabels.length === 0) return;
    setLabelsToPrint(nextLabels);
    window.setTimeout(() => window.print(), 180);
  }

  function printRange() {
    const from = Number(printFrom);
    const to = Number(printTo);
    if (!Number.isInteger(from) || !Number.isInteger(to)) return;
    if (from < 1 || to < from || to > labels.length) return;
    printLabels(labels.slice(from - 1, to));
  }

  function resetFlow() {
    setStep(1);
    setSelectedItem(null);
    setQuantity("1");
    setReceivedDate(todayDate());
    setExpiryDate("");
    setNotes("");
    setGenerated(null);
    setLabelData(null);
    setSuccess("");
    setGenerateError("");
    void loadItems();
  }

  function handleSectionChange(section: ReceiveDeliverySection) {
    setActiveSection(section);
    setSuccess("");
    setGenerateError("");
  }

  return (
    <SuperAdminLayout title="Receive Delivery">
      <style>{`
        .print-label-area { display: none; }
        @media print {
          @page {
            size: 50mm 30mm;
            margin: 0;
          }
          html,
          body,
          #root {
            width: 50mm !important;
            min-width: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          main,
          main > div,
          main > div > section,
          main > div > section > div {
            display: block !important;
            width: 50mm !important;
            min-width: 0 !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
          }
          main > div > aside,
          main > div > section > header {
            display: none !important;
          }
          .receive-delivery-screen {
            display: none !important;
          }
          .print-label-area {
            display: block !important;
            position: static !important;
            left: 0;
            top: 0;
            width: 50mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            background: #fff;
          }
          .print-label-area .unit-label {
            width: 50mm !important;
            height: 30mm !important;
            margin: 0 auto !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          .print-label-area .unit-label:not(:last-child) {
            break-after: page !important;
            page-break-after: always !important;
          }
          .print-label-area .unit-label:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
          }
        }
      `}</style>
      <div className="receive-delivery-screen space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
              Warehouse
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
              Receive Delivery
            </h1>
            <p className="mt-2 max-w-3xl text-sm font-medium text-gray-600">
              Receive vendor PO deliveries or add warehouse-made stock.
            </p>
          </div>
          <Link
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold text-gray-700 transition hover:border-[#E8B96A]/70 hover:text-[#3D0F0F]"
            to={inventoryBasePath}
          >
            <ArrowLeft size={17} />
            Back to Inventory
          </Link>
        </div>

        <SegmentedReceiveTabs
          activeSection={activeSection}
          onChange={handleSectionChange}
        />

        {activeSection === "warehouse-made" ? <StepIndicator currentStep={step} /> : null}

        {activeSection === "warehouse-made" && success ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
            {success}
          </div>
        ) : null}
        {activeSection === "warehouse-made" && generateError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {generateError}
          </div>
        ) : null}
        {activeSection === "po" ? <ReceiveByPOSection /> : null}

        {activeSection === "warehouse-made" && step === 1 ? (
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-xl font-extrabold text-gray-950">Select Item</h2>
                <p className="mt-1 text-sm font-medium text-gray-500">
                  Choose a branch inventory product that is produced inside the warehouse.
                </p>
              </div>
              <form className="flex w-full gap-2 lg:max-w-md" onSubmit={applySearch}>
                <label className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-semibold text-gray-900 outline-none placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                    placeholder="Search product by name, pack, or barcode..."
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                  />
                </label>
                <button
                  className="h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
                  type="submit"
                >
                  Search
                </button>
              </form>
            </div>

            {itemError ? (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                {itemError}
              </div>
            ) : null}

            <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {isLoadingItems ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <div className="h-40 animate-pulse rounded-2xl bg-gray-100" key={index} />
                ))
              ) : items.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-8 text-center">
                  <PackagePlus className="mx-auto text-[#C0392B]" size={36} />
                  <p className="mt-3 text-sm font-bold text-gray-900">
                    No warehouse-made products found
                  </p>
                </div>
              ) : (
                items.map((item) => (
                  <button
                    className={[
                      "rounded-2xl border p-4 text-left transition",
                      selectedItem?.inventory_item_id === item.inventory_item_id
                        ? "border-[#C0392B] bg-[#C0392B]/5 shadow-sm ring-2 ring-[#C0392B]/10"
                        : "border-gray-200 bg-white hover:border-[#E8B96A]/70 hover:bg-[#E8B96A]/5",
                    ].join(" ")}
                    key={item.inventory_item_id}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-extrabold text-gray-950">
                          {item.item_name}
                        </h3>
                        <p className="mt-1 text-sm font-medium text-gray-500">
                          {item.pack_type}
                        </p>
                      </div>
                      {selectedItem?.inventory_item_id === item.inventory_item_id ? (
                        <CheckCircle2 className="shrink-0 text-[#C0392B]" size={20} />
                      ) : null}
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <InfoLine label="Pack" value={`${formatDecimal(item.quantity_per_pack)} ${item.unit}`} />
                      <InfoLine label="Made type" value={item.pack_type} />
                      <InfoLine label="Product barcode" value={item.product_barcode} mono />
                      <InfoLine
                        label="Last sequence"
                        value={item.last_sequence_number === null || item.last_sequence_number === undefined
                          ? "Not returned"
                          : String(item.last_sequence_number)}
                      />
                    </div>
                  </button>
                ))
              )}
            </div>

            {selectedItem ? (
              <div className="mt-5 rounded-2xl border border-[#E8B96A]/30 bg-[#E8B96A]/10 p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C0392B]">
                      Selected Item
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-[#3D0F0F]">
                      {selectedItem.item_name} · {selectedItem.pack_type}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#3D0F0F]/70">
                      Product barcode:{" "}
                      <span className="font-mono">{selectedItem.product_barcode}</span>
                      {selectedItem.last_sequence_number !== null &&
                      selectedItem.last_sequence_number !== undefined
                        ? ` · Next unit barcode starts from ${formatUnitBarcode(
                            selectedItem.product_barcode,
                            selectedItem.last_sequence_number + 1,
                          )}`
                        : ""}
                    </p>
                  </div>
                  <button
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-bold text-white transition hover:bg-[#A93226]"
                    type="button"
                    onClick={() => setStep(2)}
                  >
                    Next
                    <ChevronRight size={17} />
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {activeSection === "warehouse-made" && step === 2 && selectedItem ? (
          <section className="grid gap-6 xl:grid-cols-[1fr_360px]">
            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-gray-950">Production Details</h2>
                  <p className="mt-1 text-sm font-medium text-gray-500">
                    {selectedItem.item_name} · {selectedItem.pack_type} ·{" "}
                    <span className="font-mono">{selectedItem.product_barcode}</span>
                  </p>
                </div>
                <button
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
                  type="button"
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft size={16} />
                  Back
                </button>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-bold text-gray-700">Quantity Produced</span>
                  <input
                    className="mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-lg font-extrabold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                    min={1}
                    max={500}
                    type="number"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                  />
                  <p className="mt-1 text-xs font-semibold text-gray-500">
                    One unit label will be generated per physical item. Max 500.
                  </p>
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-gray-700">Production Date</span>
                  <input
                    className="mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                    type="date"
                    value={receivedDate}
                    onChange={(event) => setReceivedDate(event.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-gray-700">Expiry Date</span>
                  <input
                    className={[
                      "mt-2 h-12 w-full rounded-xl border bg-white px-4 text-sm font-bold text-gray-950 outline-none focus:ring-2",
                      expiryInvalid
                        ? "border-red-300 focus:border-red-400 focus:ring-red-100"
                        : "border-gray-200 focus:border-[#E8B96A]/70 focus:ring-[#E8B96A]/25",
                    ].join(" ")}
                    type="date"
                    value={expiryDate}
                    onChange={(event) => setExpiryDate(event.target.value)}
                  />
                  {expiryInvalid ? (
                    <p className="mt-1 text-xs font-bold text-red-600">
                      Expiry date cannot be in the past.
                    </p>
                  ) : expiryWarning ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                      <AlertTriangle size={13} />
                      Expiry date is within 30 days.
                    </p>
                  ) : null}
                </label>
                <label className="block md:col-span-2">
                  <span className="text-sm font-bold text-gray-700">Notes</span>
                  <textarea
                    className="mt-2 min-h-28 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-950 outline-none placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                    placeholder="Optional production notes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                </label>
              </div>

              <div className="mt-5 flex flex-col gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:justify-end">
                <button
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
                  type="button"
                  onClick={() => setStep(1)}
                >
                  Back
                </button>
                <button
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-bold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-white"
                  disabled={!canGenerate || isGenerating}
                  type="button"
                  onClick={handleGenerate}
                >
                  {isGenerating ? <RefreshCw className="animate-spin" size={17} /> : <PackagePlus size={17} />}
                  {isGenerating
                    ? `Generating ${quantityNumber || 0} unit barcodes...`
                    : "Generate Barcodes"}
                </button>
              </div>
            </div>

            <aside className="space-y-4">
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#E8B96A]">
                  Barcode Preview
                </p>
                {rangePreview ? (
                  <div className="mt-3 rounded-xl bg-gray-50 p-4">
                    <p className="text-sm font-semibold text-gray-500">
                      Barcodes will be generated:
                    </p>
                    <p className="mt-2 break-all font-mono text-lg font-black text-[#3D0F0F]">
                      {rangePreview.startBarcode}
                    </p>
                    <p className="text-sm font-bold text-gray-400">to</p>
                    <p className="break-all font-mono text-lg font-black text-[#3D0F0F]">
                      {rangePreview.endBarcode}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl bg-gray-50 p-4 text-sm font-bold text-gray-600">
                    Barcode range will be generated by the system.
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-[#E8B96A]/30 bg-[#E8B96A]/10 p-5">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C0392B]">
                  Batch Summary
                </p>
                <h3 className="mt-2 text-xl font-extrabold text-[#3D0F0F]">
                  {quantityNumber || 0} units of {selectedItem.item_name}
                </h3>
                <dl className="mt-4 space-y-2 text-sm font-semibold text-[#3D0F0F]/75">
                  <SummaryLine label="Produced" value={formatDate(receivedDate)} />
                  <SummaryLine label="Expiry" value={expiryDate ? formatDate(expiryDate) : "No expiry"} />
                  <SummaryLine label="Product barcode" value={selectedItem.product_barcode} mono />
                </dl>
              </div>
            </aside>
          </section>
        ) : null}

        {activeSection === "warehouse-made" && step === 3 && generated ? (
          <section className="space-y-6">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 text-emerald-600" size={22} />
                <div>
                  <h2 className="text-xl font-extrabold text-emerald-900">
                    Unit barcodes generated successfully
                  </h2>
                  <p className="mt-1 text-sm font-semibold text-emerald-700">
                    Print one label for each physical unit, attach it, then confirm labels printed before warehouse stock counts.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
              <div className="space-y-6">
                <BatchSummaryCard batch={generated.batch} />

                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <h2 className="text-xl font-extrabold text-gray-950">Print Labels</h2>
                      <p className="mt-1 text-sm font-medium text-gray-500">
                        {isLoadingLabels
                          ? "Loading print-ready label data..."
                          : `${labels.length} labels ready for printing.`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-white"
                        disabled={labels.length === 0}
                        type="button"
                        onClick={() => printLabels(labels)}
                      >
                        <Printer size={16} />
                        Print All Labels
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                      <label className="block">
                        <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-gray-500">
                          From
                        </span>
                        <input
                          className="mt-1 h-10 w-24 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                          min={1}
                          max={labels.length}
                          type="number"
                          value={printFrom}
                          onChange={(event) => setPrintFrom(event.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-gray-500">
                          To
                        </span>
                        <input
                          className="mt-1 h-10 w-24 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                          min={1}
                          max={labels.length}
                          type="number"
                          value={printTo}
                          onChange={(event) => setPrintTo(event.target.value)}
                        />
                      </label>
                      <button
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border SKIP transition hover:bg-[#C0392B]/5 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-400"
                        disabled={labels.length === 0}
                        type="button"
                        onClick={printRange}
                      >
                        <Printer size={16} />
                        Print Range
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {labels.slice(0, 6).map((label) => (
                      <div className="rounded-2xl border border-gray-200 bg-white p-3" key={label.unit_barcode}>
                        <UnitBarcodeLabel label={label} />
                      </div>
                    ))}
                  </div>
                  {labels.length > 6 ? (
                    <p className="mt-3 text-sm font-semibold text-gray-500">
                      Showing first 6 labels. Print controls include all {labels.length} labels.
                    </p>
                  ) : null}
                </div>
              </div>

              <aside className="space-y-4">
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#E8B96A]">
                    Label Status
                  </p>
                  <div className="mt-4 flex items-center gap-3">
                    {generated.batch.labels_printed ? (
                      <CheckCircle2 className="text-emerald-600" size={24} />
                    ) : (
                      <XCircle className="text-amber-600" size={24} />
                    )}
                    <div>
                      <p className="text-sm font-extrabold text-gray-950">
                        {generated.batch.labels_printed ? "Printed" : "Pending confirmation"}
                      </p>
                      <p className="text-xs font-semibold text-gray-500">
                        {generated.batch.labels_printed_at
                          ? formatDateTime(generated.batch.labels_printed_at)
                          : "Units remain pending and cannot be counted until labels are confirmed."}
                      </p>
                    </div>
                  </div>
                  <button
                    className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-white"
                    disabled={generated.batch.labels_printed || isMarkingPrinted}
                    type="button"
                    onClick={confirmLabelsPrinted}
                  >
                    {isMarkingPrinted ? (
                      <RefreshCw className="animate-spin" size={17} />
                    ) : (
                      <ClipboardCheck size={17} />
                    )}
                    I have printed and attached all labels
                  </button>
                </div>

                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h3 className="text-base font-extrabold text-gray-950">Next Actions</h3>
                  <div className="mt-4 space-y-2">
                    <Link
                      className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
                      to={inventoryBasePath}
                    >
                      Back to Inventory
                    </Link>
                    <button
                      className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-[#E8B96A]/50 bg-[#E8B96A]/10 px-4 text-sm font-bold text-[#3D0F0F] transition hover:bg-[#E8B96A]/20"
                      type="button"
                      onClick={resetFlow}
                    >
                      Record Another Production Batch
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          </section>
        ) : null}

      </div>
      <div className="print-label-area" aria-hidden="true">
        {labelsToPrint.map((label) => (
          <UnitBarcodeLabel label={label} key={label.unit_barcode} printMode />
        ))}
      </div>
    </SuperAdminLayout>
  );
}


function StepIndicator({ currentStep }: { currentStep: ReceiveStep }) {
  const steps = [
    { id: 1, label: "Select Item" },
    { id: 2, label: "Production Details" },
    { id: 3, label: "Print Labels" },
  ] as const;
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
      <div className="grid gap-2 md:grid-cols-3">
        {steps.map((step) => {
          const active = currentStep === step.id;
          const complete = currentStep > step.id;
          return (
            <div
              className={[
                "flex items-center gap-3 rounded-xl px-4 py-3",
                active
                  ? "bg-[#C0392B] text-white"
                  : complete
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-gray-50 text-gray-500",
              ].join(" ")}
              key={step.id}
            >
              <span
                className={[
                  "inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-black",
                  active
                    ? "bg-white text-[#C0392B]"
                    : complete
                      ? "bg-emerald-600 text-white"
                      : "bg-white text-gray-500",
                ].join(" ")}
              >
                {complete ? <CheckCircle2 size={16} /> : step.id}
              </span>
              <span className="text-sm font-extrabold">{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}


function SegmentedReceiveTabs({
  activeSection,
  onChange,
}: {
  activeSection: ReceiveDeliverySection;
  onChange: (section: ReceiveDeliverySection) => void;
}) {
  const tabs: Array<{ id: ReceiveDeliverySection; label: string }> = [
    { id: "po", label: "Receive by PO" },
    { id: "warehouse-made", label: "Warehouse Made" },
  ];
  return (
    <div className="inline-flex rounded-2xl border border-gray-200 bg-white p-1 shadow-sm">
      {tabs.map((tab) => (
        <button
          className={[
            "rounded-xl px-4 py-2 text-sm font-extrabold transition",
            activeSection === tab.id
              ? "bg-[#C0392B] text-white shadow-sm"
              : "text-gray-600 hover:bg-gray-50 hover:text-gray-950",
          ].join(" ")}
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}


function ReceivePOBucketTabs({
  activeBucket,
  currentCount,
  onChange,
}: {
  activeBucket: ReceivePOBucket;
  currentCount: number;
  onChange: (bucket: ReceivePOBucket) => void;
}) {
  const tabs: Array<{ id: ReceivePOBucket; label: string }> = [
    { id: "pending", label: "On-Going" },
    { id: "history", label: "History" },
  ];
  return (
    <div className="inline-flex rounded-2xl border border-gray-200 bg-white p-1 shadow-sm">
      {tabs.map((tab) => (
        <button
          className={[
            "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-extrabold transition",
            activeBucket === tab.id
              ? "bg-[#C0392B] text-white shadow-sm"
              : "text-gray-600 hover:bg-gray-50 hover:text-gray-950",
          ].join(" ")}
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {activeBucket === tab.id ? (
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{currentCount}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}


function BatchSummaryCard({ batch }: { batch: GenerateInventoryUnitsResponse["batch"] }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#E8B96A]">
            Batch Created
          </p>
          <h2 className="mt-2 text-2xl font-extrabold text-gray-950">
            {batch.batch_number}
          </h2>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            {batch.item_name} · {batch.pack_description}
          </p>
        </div>
        <span className="rounded-full bg-[#C0392B]/10 px-3 py-1 text-xs font-extrabold text-[#C0392B]">
          {batch.quantity_received} labels
        </span>
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryTile label="Barcode Range" value={`${batch.unit_barcode_start} → ${batch.unit_barcode_end}`} mono />
        <SummaryTile label="Production Date" value={formatDate(batch.received_date)} />
        <SummaryTile label="Expiry Date" value={batch.expiry_date ? formatDate(batch.expiry_date) : "No expiry"} />
        <SummaryTile label="Recorded By" value={batch.received_by_name} />
      </dl>
    </div>
  );
}


function InfoLine({
  label,
  mono = false,
  value,
}: {
  label: string;
  mono?: boolean;
  value: string;
}) {
  return (
    <div>
      <p className="text-xs font-bold text-gray-400">{label}</p>
      <p className={["mt-1 text-sm font-extrabold text-gray-900", mono ? "font-mono" : ""].join(" ")}>
        {value}
      </p>
    </div>
  );
}


function SummaryLine({
  label,
  mono = false,
  value,
}: {
  label: string;
  mono?: boolean;
  value: string;
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className={["text-right font-extrabold", mono ? "font-mono" : ""].join(" ")}>
        {value}
      </dd>
    </div>
  );
}


function SummaryTile({
  label,
  mono = false,
  value,
}: {
  label: string;
  mono?: boolean;
  value: string;
}) {
  return (
    <div className="rounded-xl bg-gray-50 p-4">
      <dt className="text-xs font-extrabold uppercase tracking-[0.12em] text-gray-400">
        {label}
      </dt>
      <dd className={["mt-2 break-words text-sm font-extrabold text-gray-950", mono ? "font-mono" : ""].join(" ")}>
        {value}
      </dd>
    </div>
  );
}


function generatedUnitsAsLabels(
  response: GenerateInventoryUnitsResponse | null,
): LabelDataUnit[] {
  if (!response) return [];
  return response.generated_units.map((unit) => ({
    unit_barcode: unit.unit_barcode,
    product_barcode: unit.product_barcode,
    item_name: unit.item_name,
    pack_description: unit.pack_description,
    pack_size: unit.pack_size,
    unit: unit.unit,
    received_date: response.batch.received_date,
    expiry_date: response.batch.expiry_date,
    batch_number: response.batch.batch_number,
  }));
}


function isValidQuantity(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 500;
}


function formatUnitBarcode(productBarcode: string, sequence: number) {
  return `${productBarcode}-${String(sequence).padStart(4, "0")}`;
}


function todayDate() {
  return getBerlinToday();
}


function daysBetween(start: string, end: string) {
  const startDate = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T00:00:00`);
  return Math.ceil((endDate.getTime() - startDate.getTime()) / 86_400_000);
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


function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatBerlinDateTime(value);
}

function ReceiveByPOSection() {
  const [poList, setPoList] = useState<WarehouseVendorPOListResponse | null>(null);
  const [poSearch, setPoSearch] = useState("");
  const [poStatus, setPoStatus] = useState<WarehouseVendorPOStatus | "">("");
  const [poPage, setPoPage] = useState(1);
  const [poBucket, setPoBucket] = useState<ReceivePOBucket>("pending");
  const [poLoading, setPoLoading] = useState(false);
  const [selectedPo, setSelectedPo] = useState<WarehouseVendorPO | null>(null);
  const [viewingPoId, setViewingPoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPurchaseOrders = useCallback(async () => {
    setPoLoading(true);
    setError(null);
    try {
      const result = await getWarehouseVendorPurchaseOrders({
        search: poSearch,
        status: poStatus || undefined,
        bucket: poBucket,
        page: poPage,
        limit: 20,
      });
      setPoList(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load vendor purchase orders.");
    } finally {
      setPoLoading(false);
    }
  }, [poBucket, poPage, poSearch, poStatus]);

  function handleBucketChange(bucket: ReceivePOBucket) {
    setPoBucket(bucket);
    setPoPage(1);
    setPoStatus("");
  }

  async function viewPurchaseOrder(po: WarehouseVendorPO) {
    setViewingPoId(po.id);
    setError(null);
    try {
      setSelectedPo(await getWarehouseVendorPurchaseOrder(po.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load purchase order details.");
    } finally {
      setViewingPoId(null);
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadPurchaseOrders();
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [loadPurchaseOrders]);

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      )}
      <ReceivePOBucketTabs
        activeBucket={poBucket}
        currentCount={poList?.total ?? 0}
        onChange={handleBucketChange}
      />
      <VendorPurchaseOrdersPanel
        actionId={viewingPoId ? `view-po-${viewingPoId}` : null}
        onRefresh={loadPurchaseOrders}
        onView={viewPurchaseOrder}
        poList={poList}
        poLoading={poLoading}
        poPage={poPage}
        poSearch={poSearch}
        poStatus={poStatus}
        setPoPage={setPoPage}
        setPoSearch={setPoSearch}
        setPoStatus={setPoStatus}
      />
      {selectedPo ? (
        <VendorPODetailDrawer
          po={selectedPo}
          onClose={() => setSelectedPo(null)}
          onRefreshPO={() => void loadPurchaseOrders()}
        />
      ) : null}
    </div>
  );
}
