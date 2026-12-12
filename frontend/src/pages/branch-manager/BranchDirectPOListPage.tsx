import { Eye, Package, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  listDirectPOs,
  type DirectPOStatus,
  type DirectPOSummary,
} from "../../services/branchDirectProcurementService";

export default function BranchDirectPOListPage() {
  const { isLoadingBranches, selectedBranch, selectedBranchId } = useBranchManager();
  const [pos, setPos] = useState<DirectPOSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadPOs() {
    if (!selectedBranchId) {
      setPos([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const result = await listDirectPOs(selectedBranchId);
      setPos(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load purchase orders.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (!isLoadingBranches) {
      void loadPOs();
    }
  }, [isLoadingBranches, selectedBranchId]);

  if (!selectedBranchId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <Package className="mx-auto text-[#C0392B]" size={38} />
        <p className="mt-3 text-base font-bold text-gray-900">Select a branch</p>
        <p className="mt-1 text-sm text-gray-500">
          Choose an assigned branch to view direct purchase orders.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
            Direct Procurement
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
            Vendor Purchase Orders
          </h1>
          <p className="mt-2 max-w-3xl text-sm font-medium text-gray-600">
            Purchase orders created directly with vendors for this branch.
          </p>
          {selectedBranch ? (
            <p className="mt-1 text-xs font-bold uppercase tracking-wide text-gray-500">
              {selectedBranch.branch_name}
            </p>
          ) : null}
        </div>
        <button
          className="btn btn-secondary"
          disabled={isLoading}
          type="button"
          onClick={loadPOs}
        >
          <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
          Refresh
        </button>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-extrabold text-gray-950">
            All Purchase Orders
          </h2>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            {pos.length} order{pos.length !== 1 ? "s" : ""} total
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[720px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>PO Number</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Total Value</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Actions</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={7}>
                    Loading purchase orders...
                  </td>
                </tr>
              ) : pos.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={7}>
                    <Package className="mx-auto text-gray-400" size={38} />
                    <p className="mt-3 text-sm font-extrabold text-gray-950">
                      No direct purchase orders yet.
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-500">
                      Create purchase orders from the replenishment cart.
                    </p>
                  </td>
                </tr>
              ) : (
                pos.map((po) => (
                  <tr className="hover:bg-gray-50/70" key={po.id}>
                    <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                      {po.po_number}
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                      {po.vendor_name}
                    </td>
                    <td className="px-4 py-4">
                      <POStatusBadge status={po.status} />
                    </td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-950">
                      {po.items_count}
                    </td>
                    <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                      {formatCurrency(po.total_value, po.currency)}
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                      {formatDateTime(po.created_at)}
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        className="btn btn-secondary btn-sm"
                        to={`/branch-manager/direct-po/${po.id}`}
                      >
                        <Eye size={15} />
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


function POStatusBadge({ status }: { status: DirectPOStatus }) {
  const className =
    status === "SENT"
      ? "bg-blue-50 text-blue-700 ring-blue-200"
      : status === "INVOICED"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : status === "RECEIVED"
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : "bg-gray-100 text-gray-600 ring-gray-200";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${className}`}>
      {status}
    </span>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function formatCurrency(value: number | null | undefined, currency = "EUR") {
  const number = Number(value ?? 0);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: currency || "EUR",
  }).format(Number.isNaN(number) ? 0 : number);
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
