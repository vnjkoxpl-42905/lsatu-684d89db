import { Navigate, useLocation } from "react-router-dom";
import AppLoading from "@/components/common/AppLoading";
import { useAuth } from "@/contexts/AuthContext";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { closedLibraryTarget, type OldLibraryPage } from "@/lib/closedLibrary";
import { preserveRedirectLocation } from "@/lib/preserveRedirectLocation";

/** Sends an old Library, Activities or Bootcamps address to where that work lives now. */
export default function ClosedLibraryRedirect({ page }: { page: OldLibraryPage }) {
  const { user, authReady } = useAuth();
  const permissions = useUserPermissions();
  const { search, hash } = useLocation();
  // The address depends on who is asking, so wait until that is known. A
  // signed-out visitor goes on: the page they land on asks them to sign in.
  if (!authReady || (user && permissions.loading)) return <AppLoading />;
  return <Navigate to={preserveRedirectLocation(closedLibraryTarget(page, permissions), search, hash)} replace />;
}
