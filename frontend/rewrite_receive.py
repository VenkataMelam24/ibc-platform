import re

with open("/Volumes/personal work/IBC_version_1/frontend/src/pages/inventory/ReceiveDeliveryPage.tsx", "r") as f:
    content = f.read()

# 1. Imports
content = content.replace(
    'import { FormEvent, useEffect, useMemo, useState } from "react";',
    'import { FormEvent, useEffect, useMemo, useState, useCallback } from "react";\nimport { VendorPurchaseOrdersPanel, VendorPODetailDrawer } from "./WarehouseProcurementCart";'
)
content = content.replace(
    '  WarehouseVendorPO,\n  WarehouseVendorReceivingSessionRead,',
    '  WarehouseVendorPO,\n  WarehouseVendorPOListResponse,\n  WarehouseVendorPOStatus,\n  WarehouseVendorReceivingSessionRead,'
)

# 2. State removal
state_to_remove = """  const [purchaseOrders, setPurchaseOrders] = useState<WarehouseVendorPO[]>([]);
  const [isLoadingPOs, setIsLoadingPOs] = useState(true);
  const [poError, setPoError] = useState("");
  const [selectedPo, setSelectedPo] = useState<WarehouseVendorPO | null>(null);
  const [poActionId, setPoActionId] = useState<string | null>(null);"""
content = content.replace(state_to_remove, "")

# 3. loadPurchaseOrders removal
load_po_pattern = re.compile(r'  async function loadPurchaseOrders\(\) \{.*?  \}\n', re.DOTALL)
content = load_po_pattern.sub('', content)

# 4. useEffect activeSection po
useeffect_po_pattern = re.compile(r'  useEffect\(\(\) => \{\n    if \(activeSection === "po"\) \{\n      void loadPurchaseOrders\(\);\n    \}\n  \}, \[activeSection\]\);\n', re.DOTALL)
content = useeffect_po_pattern.sub('', content)

# 5. openPurchaseOrder
open_po_pattern = re.compile(r'  async function openPurchaseOrder\(po: WarehouseVendorPO\) \{.*?  \}\n', re.DOTALL)
content = open_po_pattern.sub('', content)

# 6. Replace render blocks
render_blocks = """        {activeSection === "po" && poError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {poError}
          </div>
        ) : null}

        {activeSection === "po" ? (
          <ReceiveByPOSection
            isLoading={isLoadingPOs}
            purchaseOrders={purchaseOrders}
            actionId={poActionId}
            onOpenPO={openPurchaseOrder}
            onRefresh={loadPurchaseOrders}
          />
        ) : null}"""
content = content.replace(render_blocks, '        {activeSection === "po" ? <ReceiveByPOSection /> : null}')

# 7. Delete ReceiveByPOSection to BatchSummaryCard
remove_chunk_1_pattern = re.compile(r'function ReceiveByPOSection\(\{.*?function BatchSummaryCard', re.DOTALL)
content = remove_chunk_1_pattern.sub('function BatchSummaryCard', content)

# 8. Delete poReceivedPacks to POStatusBadge end
remove_chunk_2_pattern = re.compile(r'function poReceivedPacks\(po.*?\}\n\n\nfunction POStatusBadge\(.*?\}\n', re.DOTALL)
content = remove_chunk_2_pattern.sub('', content)

# 9. Add new ReceiveByPOSection at the end
new_section = """
function ReceiveByPOSection() {
  const [poList, setPoList] = useState<WarehouseVendorPOListResponse | null>(null);
  const [poSearch, setPoSearch] = useState("");
  const [poStatus, setPoStatus] = useState<WarehouseVendorPOStatus | "">("");
  const [poPage, setPoPage] = useState(1);
  const [poLoading, setPoLoading] = useState(false);
  const [selectedPo, setSelectedPo] = useState<WarehouseVendorPO | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPurchaseOrders = useCallback(async () => {
    setPoLoading(true);
    setError(null);
    try {
      const result = await getWarehouseVendorPurchaseOrders({
        search: poSearch,
        status: poStatus || undefined,
        page: poPage,
        limit: 20,
      });
      setPoList(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load vendor purchase orders.");
    } finally {
      setPoLoading(false);
    }
  }, [poPage, poSearch, poStatus]);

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
      <VendorPurchaseOrdersPanel
        actionId={selectedPo ? `view-po-${selectedPo.id}` : null}
        onRefresh={loadPurchaseOrders}
        onView={async (po) => setSelectedPo(po)}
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
"""

content = content + new_section

with open("/Volumes/personal work/IBC_version_1/frontend/src/pages/inventory/ReceiveDeliveryPage.tsx", "w") as f:
    f.write(content)
