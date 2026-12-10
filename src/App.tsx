import { BrowserRouter, Navigate, Routes, Route } from "react-router";
import { HomePage, AdminPage, WalletPage } from "@/pages";
import { visitCardEnabled } from "@/consts/features";

const App = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/wallet" element={visitCardEnabled ? <WalletPage /> : <Navigate to="/" replace />} />
        <Route path="/admin" element={<AdminPage />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
