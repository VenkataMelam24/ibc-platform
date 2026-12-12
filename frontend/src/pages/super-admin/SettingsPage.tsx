import { AlertTriangle, CheckCircle, ChevronDown, ChevronUp, Loader2, Lock, Mic, Warehouse } from "lucide-react";
import { useEffect, useState } from "react";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import {
  getAppSettings,
  NEXT_VERSION_LABEL,
  updateStockMode,
  updateWarehouseEnabled,
  type StockMode,
  WarehouseToggleBlockedError,
  type OpenPODetail,
} from "../../services/appSettingsService";
import { useAuth } from "../../services/AuthContext";

export default function SettingsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const [warehouseEnabled, setWarehouseEnabled] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [blockedOpenPos, setBlockedOpenPos] = useState<OpenPODetail[]>([]);
  const [showBlockedList, setShowBlockedList] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [showConfirm, setShowConfirm] = useState<boolean | null>(null);
  const [stockMode, setStockMode] = useState<StockMode>("BARCODE");
  const [warehouseAvailable, setWarehouseAvailable] = useState(true);
  const [barcodeAvailable, setBarcodeAvailable] = useState(true);
  // Warehouse mode is locked for this release: it can only be turned off, never on.
  const warehouseLocked = !warehouseAvailable;

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      try {
        const settings = await getAppSettings();
        setWarehouseEnabled(settings.warehouse_enabled);
        setStockMode(settings.stock_mode ?? "BARCODE");
        setWarehouseAvailable(settings.warehouse_available !== false);
        setBarcodeAvailable(settings.barcode_available !== false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load settings.");
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  async function handleConfirmToggle() {
    if (showConfirm === null) return;
    setShowConfirm(null);
    setIsSaving(true);
    setError("");
    setSuccessMsg("");
    try {
      const updated = await updateWarehouseEnabled(showConfirm);
      setWarehouseEnabled(updated.warehouse_enabled);
      setBlockedOpenPos([]);
      setShowBlockedList(false);
      setSuccessMsg(
        updated.warehouse_enabled
          ? "Warehouse mode is now ON. Inventory flows through the central warehouse."
          : "Warehouse mode is now OFF. Branches can order directly from vendors.",
      );
    } catch (e) {
      if (e instanceof WarehouseToggleBlockedError) {
        setError(e.message);
        setBlockedOpenPos(e.openPos);
        setShowBlockedList(false);
      } else {
        setError(e instanceof Error ? e.message : "Failed to update settings.");
        setBlockedOpenPos([]);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function switchToVoiceStock() {
    setIsSaving(true);
    setError("");
    setSuccessMsg("");
    setBlockedOpenPos([]);
    try {
      const updated = await updateStockMode("QUANTITY");
      setStockMode(updated.stock_mode ?? "QUANTITY");
      setSuccessMsg("Stock is now tracked by quantity with voice (Alexa) and the Stock Log.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to change stock tracking.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SuperAdminLayout title="Settings" subtitle="Configure global platform settings.">
      <div className="mx-auto max-w-2xl space-y-6">
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading settings…
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50">
                <div className="flex items-start gap-2 px-4 py-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <p className="flex-1 text-sm font-semibold text-red-700">{error}</p>
                  {blockedOpenPos.length > 0 && (
                    <button
                      className="ml-2 shrink-0 rounded-md p-0.5 text-red-500 hover:bg-red-100 hover:text-red-700 transition-colors"
                      type="button"
                      onClick={() => setShowBlockedList((v) => !v)}
                      aria-label={showBlockedList ? "Hide blocking orders" : "Show blocking orders"}
                    >
                      {showBlockedList ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                  )}
                </div>
                {showBlockedList && blockedOpenPos.length > 0 && (
                  <div className="border-t border-red-200 px-4 pb-3 pt-2">
                    <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-red-500">
                      Active orders and POs that must be completed
                    </p>
                    <ul className="space-y-1.5">
                      {blockedOpenPos.map((po) => (
                        <li key={`${po.po_number}-${po.branch}`} className="flex items-center justify-between rounded-lg bg-white/60 px-3 py-2">
                          <span className="text-sm font-extrabold text-red-800">{po.po_number}</span>
                          <span className="text-xs font-semibold text-red-500">{po.branch}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {successMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {successMsg}
              </div>
            )}

            {/* Warehouse Mode Card */}
            <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-4">
                <div className="flex items-center gap-2">
                  <Warehouse className="h-5 w-5 text-amber-600" />
                  <h2 className="text-base font-semibold text-gray-900">Warehouse Mode</h2>
                </div>
                {warehouseLocked ? (
                  <p className="mt-1 text-sm text-gray-500">
                    The central warehouse (pack, dispatch, branch orders) is switched off in this
                    release and comes in the next version.
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-gray-500">
                    Controls how inventory flows in the system. This is a global switch that
                    affects all branches. <strong>All active orders and open purchase
                    orders must be completed before toggling.</strong>
                  </p>
                )}
              </div>

              <div className="px-6 py-5">
                <div className="flex items-center justify-between gap-6">
                  <div>
                    <p className="text-sm font-medium text-gray-800">
                      {warehouseEnabled ? "Warehouse ON" : "Warehouse OFF"}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {warehouseEnabled
                        ? "Inventory flows: Warehouse → Pack → Dispatch → Branch"
                        : warehouseLocked
                          ? "Branches order directly from vendors. Warehouse mode comes in the next version."
                          : "Branches order directly from vendors. Warehouse flow is paused."}
                    </p>
                  </div>

                  {warehouseLocked && !warehouseEnabled ? (
                    <NextVersionBadge />
                  ) : isSuperAdmin ? (
                    <button
                      disabled={isSaving}
                      type="button"
                      onClick={() => setShowConfirm(!warehouseEnabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 disabled:opacity-50 ${
                        warehouseEnabled ? "bg-amber-600" : "bg-gray-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                          warehouseEnabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  ) : (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        warehouseEnabled
                          ? "bg-amber-100 text-amber-800"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {warehouseEnabled ? "Enabled" : "Disabled"}
                    </span>
                  )}
                </div>

                {/* Confirmation prompt */}
                {showConfirm !== null && (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
                    <p className="text-sm font-medium text-amber-900">
                      {showConfirm
                        ? "Enable warehouse mode?"
                        : "Disable warehouse mode?"}
                    </p>
                    <p className="mt-1 text-xs text-amber-700">
                      {showConfirm
                        ? "Inventory will flow through the central warehouse. All open branch vendor POs must be closed first."
                        : "Branches will order directly from vendors. Active branch-to-warehouse orders and open warehouse vendor POs must be completed first."}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleConfirmToggle}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                      >
                        {isSaving && <Loader2 className="h-3 w-3 animate-spin" />}
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowConfirm(null)}
                        className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Stock tracking card */}
            <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-100 px-6 py-4">
                <div className="flex items-center gap-2">
                  <Mic className="h-5 w-5 text-amber-600" />
                  <h2 className="text-base font-semibold text-gray-900">Stock Tracking</h2>
                </div>
                <p className="mt-1 text-sm text-gray-500">
                  How stock is counted at every branch.
                </p>
              </div>
              <div className="divide-y divide-gray-100">
                <div className="flex items-center justify-between gap-6 px-6 py-4">
                  <div>
                    <p className="text-sm font-medium text-gray-800">Voice &amp; quantity (Alexa)</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Deliveries, usage and waste are spoken to Alexa or entered in the Stock Log.
                    </p>
                  </div>
                  {stockMode === "QUANTITY" ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      Active
                    </span>
                  ) : isSuperAdmin ? (
                    <button
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                      disabled={isSaving}
                      type="button"
                      onClick={() => void switchToVoiceStock()}
                    >
                      {isSaving && <Loader2 className="h-3 w-3 animate-spin" />}
                      Switch to voice stock
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center justify-between gap-6 px-6 py-4">
                  <div>
                    <p className="text-sm font-medium text-gray-800">Barcode scanning</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {barcodeAvailable
                        ? "Every pack gets a label and is scanned in and out."
                        : "Labels and scans for every pack. Comes in the next version."}
                    </p>
                  </div>
                  {!barcodeAvailable ? (
                    <NextVersionBadge />
                  ) : stockMode === "BARCODE" ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      Active
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </SuperAdminLayout>
  );
}

function NextVersionBadge() {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
      title="Coming in the next version"
    >
      <Lock className="h-3 w-3" />
      {NEXT_VERSION_LABEL}
    </span>
  );
}
