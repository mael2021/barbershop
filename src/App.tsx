import { useEffect } from "react";
import { BrowserRouter, Navigate, Routes, Route, useLocation } from "react-router";
import { HomePage, AdminPage, WalletPage } from "@/pages";
import { ResetPasswordView } from "@/components/ResetPasswordView";
import { visitCardEnabled } from "@/consts/features";
import { useSession } from "@/lib/auth";
import { syncPwaHeadMetadata } from "@/lib/pwa";

const PwaRouteSync = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    syncPwaHeadMetadata(pathname.startsWith("/admin") ? "admin" : "main");
  }, [pathname]);
  return null;
};

const App = () => {
  const { session, isPasswordRecovery } = useSession();

  if (isPasswordRecovery) {
    return <ResetPasswordView email={session?.user.email} />;
  }

  return (
    <BrowserRouter>
      <PwaRouteSync />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/wallet" element={visitCardEnabled ? <WalletPage /> : <Navigate to="/" replace />} />
        <Route path="/admin" element={<AdminPage />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
