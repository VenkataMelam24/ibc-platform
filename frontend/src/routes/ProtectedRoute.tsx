import { Navigate, Outlet } from "react-router-dom";

import { useAuth } from "../services/AuthContext";
import type { UserRole } from "../types/auth";
import { getDashboardPath } from "./roleRoutes";


export default function ProtectedRoute({ role }: { role: UserRole | UserRole[] }) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 text-sm text-neutral-300">
        Loading
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  const allowedRoles = Array.isArray(role) ? role : [role];
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  return <Outlet />;
}
