import { useEffect, useState } from "react";

import StockLogView from "../../components/stock/StockLogView";
import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { getAppSettings, type StockMode } from "../../services/appSettingsService";

export default function WarehouseStockLogPage() {
  const [stockMode, setStockMode] = useState<StockMode | null>(null);

  useEffect(() => {
    getAppSettings()
      .then((settings) => setStockMode(settings.stock_mode ?? "BARCODE"))
      .catch(() => setStockMode("BARCODE"));
  }, []);

  return (
    <SuperAdminLayout title="Stock Log">
      <StockLogView
        isReady={stockMode !== null}
        locationName="Head office warehouse"
        locationType="WAREHOUSE"
        stockMode={stockMode ?? "BARCODE"}
      />
    </SuperAdminLayout>
  );
}
