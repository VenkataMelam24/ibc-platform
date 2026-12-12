import { Navigate } from "react-router-dom";

import { useAuth } from "../services/AuthContext";
import { getDashboardPath } from "./roleRoutes";


export default function RoleRedirect() {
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

  return <Navigate to={getDashboardPath(user.role)} replace />;
}
