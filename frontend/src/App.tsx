import { Navigate, Route, Routes } from "react-router-dom";

import AcceptInvitePage from "./pages/AcceptInvitePage";
import AttendanceScanPage from "./pages/AttendanceScanPage";
import BranchManagerLayout from "./layouts/BranchManagerLayout";
import BranchManagerAuditReportsPage from "./pages/branch-manager/AuditReportsPage";
import BranchManagerBranchOrderDetailPage from "./pages/branch-manager/BranchOrderDetailPage";
import BranchManagerCoverRequestsPage from "./pages/branch-manager/CoverRequestsPage";
import BranchManagerDashboardPage from "./pages/branch-manager/DashboardPage";
import BranchManagerManualSigninRequestsPage from "./pages/branch-manager/ManualSigninRequestsPage";
import BranchManagerAttendanceQRPage from "./pages/branch-manager/AttendanceQRPage";
import BranchManagerMyAttendancePage from "./pages/branch-manager/MyAttendancePage";
import BranchManagerMyAvailabilityPage from "./pages/branch-manager/MyAvailabilityPage";
import BranchManagerMyStaffPage from "./pages/branch-manager/MyStaffPage";
import BranchManagerOrdersPage from "./pages/branch-manager/OrdersPage";
import BranchManagerReceivingPage from "./pages/branch-manager/BranchReceivingPage";
import BranchManagerRequestsPage from "./pages/branch-manager/RequestsPage";
import BranchManagerRosterPage from "./pages/branch-manager/RosterPage";
import BranchManagerSettingsPage from "./pages/branch-manager/SettingsPage";
import BranchManagerWorkwearPage from "./pages/branch-manager/WorkwearPage";
import BranchManagerStockLogPage from "./pages/branch-manager/StockLogPage";
import BranchManagerAllStaffPage from "./pages/branch-manager/staff/AllStaffPage";
import BranchManagerAvailabilityPage from "./pages/branch-manager/staff/AvailabilityPage";
import BranchManagerTodaysStaffPage from "./pages/branch-manager/staff/TodaysStaffPage";
import BranchManagerInventoryItemsPage from "./pages/branch-manager/inventory/InventoryItemsPage";
import BranchManagerInventoryScanSessionPage from "./pages/branch-manager/inventory/ScanSessionPage";
import BranchDirectPOListPage from "./pages/branch-manager/BranchDirectPOListPage";
import BranchDirectPODetailPage from "./pages/branch-manager/BranchDirectPODetailPage";
import BranchDirectInvoicePage from "./pages/branch-manager/BranchDirectInvoicePage";
import BranchDirectReceivingPage from "./pages/branch-manager/BranchDirectReceivingPage";
import BranchManagerVendorSetupPage from "./pages/branch-manager/VendorSetupPage";
import BranchManagerProductCatalogPage from "./pages/branch-manager/ProductCatalogPage";
import BranchManagerVendorPricingPage from "./pages/branch-manager/VendorPricingPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ConsumptionReversalPage from "./pages/inventory/ConsumptionReversalPage";
import InventoryItemDetailPage from "./pages/inventory/InventoryItemDetailPage";
import InventoryItemsAdminPage from "./pages/inventory/InventoryItemsAdminPage";
import InventoryOrderDetailPage from "./pages/inventory/InventoryOrderDetailPage";
import InventoryOrdersPage from "./pages/inventory/InventoryOrdersPage";
import InventoryPackingPage from "./pages/inventory/InventoryPackingPage";
import ReceiveDeliveryPage from "./pages/inventory/ReceiveDeliveryPage";
import LoginPage from "./pages/LoginPage";
import OAuthConsentPage from "./pages/OAuthConsentPage";
import OperationsManagerLayout from "./layouts/OperationsManagerLayout";
import OperationsManagerAuditPage from "./pages/operations-manager/AuditPage";
import OperationsManagerBranchDetailPage from "./pages/operations-manager/BranchDetailPage";
import OperationsManagerCoverRequestsPage from "./pages/operations-manager/CoverRequestsPage";
import OperationsManagerHireRequestsPage from "./pages/operations-manager/HireRequestsPage";
import OperationsManagerIncidentsPage from "./pages/operations-manager/IncidentsPage";
import OperationsManagerInventoryPage from "./pages/operations-manager/InventoryPage";
import OperationsManagerMyBranchesPage from "./pages/operations-manager/MyBranchesPage";
import OperationsManagerNotificationsPage from "./pages/operations-manager/NotificationsPage";
import OperationsManagerDashboard from "./pages/operations-manager/OperationsManagerDashboard";
import OperationsManagerOverviewPage from "./pages/operations-manager/OverviewPage";
import OperationsManagerRosterPage from "./pages/operations-manager/RosterPage";
import AuditLogsPage from "./pages/shared/AuditLogsPage";
import MyProfilePage from "./pages/shared/MyProfilePage";
import OperationsHistoryPage from "./pages/shared/OperationsHistoryPage";
import StaffLayout from "./layouts/StaffLayout";
import StaffAvailabilityPage from "./pages/staff/AvailabilityPage";
import StaffHomePage from "./pages/staff/StaffHomePage";
import StaffRequestsPage from "./pages/staff/RequestsPage";
import StaffRosterPage from "./pages/staff/RosterPage";
import StaffStockPage from "./pages/staff/StaffStockPage";
import StakeholderAuditReportsPage from "./pages/stakeholder/AuditReportsPage";
import StakeholderDashboard from "./pages/stakeholder/StakeholderDashboard";
import StakeholderLayout from "./layouts/StakeholderLayout";
import SuperAdminBranchAuditsPage from "./pages/super-admin/BranchAuditsPage";
import SuperAdminSettingsPage from "./pages/super-admin/SettingsPage";
import WarehouseStockLogPage from "./pages/super-admin/WarehouseStockLogPage";
import SuperAdminLayout from "./layouts/SuperAdminLayout";
import BranchDetailPage from "./pages/super-admin/BranchDetailPage";
import BranchesPage from "./pages/super-admin/BranchesPage";
import SuperAdminHireRequestsPage from "./pages/super-admin/HireRequestsPage";
import SuperAdminRosterPage from "./pages/super-admin/RosterPage";
import SuperAdminDashboard from "./pages/super-admin/SuperAdminDashboard";
import TodaysOperationsPage from "./pages/super-admin/TodaysOperationsPage";
import UsersPage from "./pages/super-admin/UsersPage";
import ProtectedRoute from "./routes/ProtectedRoute";
import RoleRedirect from "./routes/RoleRedirect";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RoleRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/attendance/scan/:token" element={<AttendanceScanPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/oauth/consent" element={<OAuthConsentPage />} />

      <Route element={<ProtectedRoute role={["SUPER_ADMIN", "IBC_ADMIN"]} />}>
        <Route path="/super-admin" element={<SuperAdminDashboard />} />
        <Route
          path="/super-admin/operations/today"
          element={<TodaysOperationsPage />}
        />
        <Route path="/super-admin/branches" element={<BranchesPage />} />
        <Route
          path="/super-admin/branches/:branchId"
          element={<BranchDetailPage />}
        />
        <Route
          path="/super-admin/hire-requests"
          element={<SuperAdminHireRequestsPage />}
        />
        <Route path="/super-admin/users" element={<UsersPage />} />
        <Route
          path="/super-admin/profile"
          element={
            <SuperAdminLayout title="Profile" subtitle="View and update your profile details.">
              <MyProfilePage />
            </SuperAdminLayout>
          }
        />
        <Route path="/super-admin/settings" element={<SuperAdminSettingsPage />} />
        <Route path="/super-admin/stock-log" element={<WarehouseStockLogPage />} />
        <Route path="/super-admin/audits" element={<SuperAdminBranchAuditsPage />} />
        <Route
          path="/super-admin/audits/:auditId"
          element={<SuperAdminBranchAuditsPage />}
        />
        <Route path="/super-admin/audit-logs" element={<AuditLogsPage />} />
        <Route
          path="/super-admin/operations-history"
          element={
            <SuperAdminLayout
              title="Operations History"
              subtitle="Review historical branch operations."
            >
              <OperationsHistoryPage />
            </SuperAdminLayout>
          }
        />
        <Route
          path="/super-admin/roster"
          element={<SuperAdminRosterPage />}
        />
        <Route
          path="/super-admin/inventory"
          element={<InventoryItemsAdminPage />}
        />
        <Route
          path="/super-admin/inventory/receive"
          element={<ReceiveDeliveryPage />}
        />
        <Route
          path="/super-admin/inventory/orders"
          element={<InventoryOrdersPage />}
        />
        <Route
          path="/super-admin/inventory/orders/:orderId"
          element={<InventoryOrderDetailPage />}
        />
        <Route
          path="/super-admin/inventory/orders/:orderId/packing/:sessionId"
          element={<InventoryPackingPage />}
        />
        <Route
          path="/super-admin/inventory/consumption-reversal"
          element={<ConsumptionReversalPage />}
        />
        <Route
          path="/super-admin/inventory/items"
          element={<Navigate to="/super-admin/inventory" replace />}
        />
        <Route
          path="/super-admin/inventory/items/:itemId"
          element={<InventoryItemDetailPage />}
        />
        <Route
          path="/super-admin/inventory/warehouse"
          element={<Navigate to="/super-admin/inventory" replace />}
        />
        <Route
          path="/super-admin/inventory/branch"
          element={<Navigate to="/super-admin/inventory" replace />}
        />
        <Route
          path="/admin/inventory"
          element={<InventoryItemsAdminPage />}
        />
        <Route
          path="/admin/roster"
          element={<SuperAdminRosterPage />}
        />
        <Route
          path="/admin/inventory/receive"
          element={<ReceiveDeliveryPage />}
        />
        <Route
          path="/admin/inventory/orders"
          element={<InventoryOrdersPage />}
        />
        <Route
          path="/admin/inventory/orders/:orderId"
          element={<InventoryOrderDetailPage />}
        />
        <Route
          path="/admin/inventory/orders/:orderId/packing/:sessionId"
          element={<InventoryPackingPage />}
        />
        <Route
          path="/admin/inventory/consumption-reversal"
          element={<ConsumptionReversalPage />}
        />
        <Route
          path="/admin/inventory/items"
          element={<Navigate to="/admin/inventory" replace />}
        />
        <Route
          path="/admin/inventory/items/:itemId"
          element={<InventoryItemDetailPage />}
        />
        <Route
          path="/admin/inventory/warehouse"
          element={<Navigate to="/admin/inventory" replace />}
        />
        <Route
          path="/admin/inventory/branch"
          element={<Navigate to="/admin/inventory" replace />}
        />
        <Route
          path="/admin/profile"
          element={
            <SuperAdminLayout title="Profile" subtitle="View and update your profile details.">
              <MyProfilePage />
            </SuperAdminLayout>
          }
        />
      </Route>
      <Route element={<ProtectedRoute role="OPERATIONS_MANAGER" />}>
        <Route path="/operations-manager" element={<OperationsManagerLayout />}>
          <Route index element={<OperationsManagerOverviewPage />} />
          <Route path="overview" element={<OperationsManagerOverviewPage />} />
          <Route
            path="branches"
            element={<OperationsManagerMyBranchesPage />}
          />
          <Route
            path="branches/:branchId"
            element={<OperationsManagerBranchDetailPage />}
          />
          <Route path="audit" element={<OperationsManagerAuditPage />} />
          <Route path="incidents" element={<OperationsManagerIncidentsPage />} />
          <Route
            path="hire-requests"
            element={<OperationsManagerHireRequestsPage />}
          />
          <Route
            path="roster"
            element={<OperationsManagerRosterPage />}
          />
          <Route
            path="cover-requests"
            element={<OperationsManagerCoverRequestsPage />}
          />
          <Route
            path="inventory"
            element={<OperationsManagerInventoryPage />}
          />
          <Route
            path="notifications"
            element={<OperationsManagerNotificationsPage />}
          />
          <Route
            path="profile"
            element={<MyProfilePage />}
          />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="operations-history" element={<OperationsHistoryPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute role="BRANCH_MANAGER" />}>
        <Route path="/branch-manager" element={<BranchManagerLayout />}>
          <Route index element={<BranchManagerDashboardPage />} />
          <Route
            path="manual-signin-requests"
            element={<BranchManagerManualSigninRequestsPage />}
          />
          <Route path="my-attendance" element={<BranchManagerMyAttendancePage />} />
          <Route
            path="attendance/qr"
            element={<Navigate to="/branch-manager/settings/qr-attendance" replace />}
          />
          <Route path="staff" element={<BranchManagerMyStaffPage />} />
          <Route
            path="my-availability"
            element={<BranchManagerMyAvailabilityPage />}
          />
          <Route path="staff/all" element={<BranchManagerAllStaffPage />} />
          <Route path="staff/today" element={<BranchManagerTodaysStaffPage />} />
          <Route
            path="staff/availability"
            element={<BranchManagerAvailabilityPage />}
          />
          <Route
            path="roster"
            element={<BranchManagerRosterPage />}
          />
          <Route
            path="requests"
            element={<BranchManagerRequestsPage />}
          />
          <Route
            path="cover-requests"
            element={<BranchManagerCoverRequestsPage />}
          />
          <Route
            path="inventory"
            element={<BranchManagerInventoryItemsPage />}
          />
          <Route path="stock-log" element={<BranchManagerStockLogPage />} />
          <Route
            path="inventory/scan/:scanType"
            element={<BranchManagerInventoryScanSessionPage />}
          />
          <Route
            path="orders"
            element={<BranchManagerOrdersPage />}
          />
          <Route
            path="orders/:orderId/receiving/:sessionId"
            element={<BranchManagerReceivingPage />}
          />
          <Route
            path="orders/:orderId"
            element={<BranchManagerBranchOrderDetailPage />}
          />
          <Route
            path="incidents"
            element={<BranchManagerPlaceholder title="Incidents" />}
          />
          <Route
            path="workwear"
            element={<BranchManagerWorkwearPage />}
          />
          <Route path="audits" element={<BranchManagerAuditReportsPage />} />
          <Route
            path="audits/:auditId"
            element={<BranchManagerAuditReportsPage />}
          />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="operations-history" element={<OperationsHistoryPage />} />
          <Route
            path="settings"
            element={<BranchManagerSettingsPage />}
          />
          <Route
            path="settings/qr-attendance"
            element={<BranchManagerAttendanceQRPage />}
          />
          <Route path="profile" element={<MyProfilePage />} />
          <Route path="vendor-setup" element={<BranchManagerVendorSetupPage />} />
          <Route path="product-catalog" element={<BranchManagerProductCatalogPage />} />
          <Route path="vendor-pricing" element={<BranchManagerVendorPricingPage />} />
          <Route path="direct-po" element={<BranchDirectPOListPage />} />
          <Route path="direct-po/:poId" element={<BranchDirectPODetailPage />} />
          <Route path="direct-po/:poId/invoice/:invoiceId" element={<BranchDirectInvoicePage />} />
          <Route path="direct-po/:poId/receiving/:sessionId" element={<BranchDirectReceivingPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute role="STAKEHOLDER" />}>
        <Route path="/stakeholder" element={<StakeholderDashboard />} />
        <Route
          path="/stakeholder/operations-history"
          element={
            <StakeholderLayout
              title="Operations History"
              subtitle="Daily branch operations history."
            >
              <OperationsHistoryPage />
            </StakeholderLayout>
          }
        />
        <Route path="/stakeholder/audits" element={<StakeholderAuditReportsPage />} />
        <Route
          path="/stakeholder/profile"
          element={
            <StakeholderLayout
              title="Profile"
              subtitle="View and update your profile details."
            >
              <MyProfilePage />
            </StakeholderLayout>
          }
        />
        <Route
          path="/stakeholder/audits/:auditId"
          element={<StakeholderAuditReportsPage />}
        />
        <Route path="/stakeholder/audit-logs" element={<AuditLogsPage />} />
      </Route>
      <Route element={<ProtectedRoute role="STAFF" />}>
        <Route path="/staff" element={<StaffLayout />}>
          <Route index element={<StaffHomePage />} />
          <Route path="stock" element={<StaffStockPage />} />
          <Route path="roster" element={<StaffRosterPage />} />
          <Route path="availability" element={<StaffAvailabilityPage />} />
          <Route path="requests" element={<StaffRequestsPage />} />
          <Route path="profile" element={<MyProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<RoleRedirect />} />
    </Routes>
  );
}


function BranchManagerPlaceholder({ title }: { title: string }) {
  return (
    <section className="rounded-lg border border-white/[0.06] bg-[#141414] p-8 text-center">
      <h1 className="text-2xl font-black text-[#F5F5F5]">{title}</h1>
      <p className="mt-2 text-sm font-semibold text-[#F5F5F5]/50">
        {title} module not connected yet
      </p>
    </section>
  );
}


function OperationsManagerPlaceholder({ title }: { title: string }) {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-8 text-center">
      <h1 className="text-2xl font-extrabold text-[#F5ECD7]">{title}</h1>
      <p className="mt-2 text-sm text-[#F5ECD7]/55">Coming soon</p>
    </section>
  );
}
