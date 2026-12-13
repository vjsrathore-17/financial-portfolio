import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Layout from "./components/Layout";
import CalendarPage from "./pages/CalendarPage";
import Dashboard from "./pages/Dashboard";
import EmiDetailPage from "./pages/EmiDetailPage";
import EmisPage from "./pages/EmisPage";
import Login from "./pages/Login";
import TransactionsPage from "./pages/TransactionsPage";
import MonthPage from "./pages/MonthPage";
import Onboarding from "./pages/Onboarding";
import Signup from "./pages/Signup";

function Guard({ needOnboarding }: { needOnboarding?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="p-10 text-muted">Loading ledger…</div>;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!user.onboarding_complete && !needOnboarding) return <Navigate to="/onboarding" replace />;
  if (user.onboarding_complete && needOnboarding) return <Navigate to="/" replace />;
  return <Outlet />;
}

function Guest() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10 text-muted">Loading ledger…</div>;
  if (user) return <Navigate to={user.onboarding_complete ? "/" : "/onboarding"} replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Guest />}>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
      </Route>
      <Route element={<Guard needOnboarding />}>
        <Route path="/onboarding" element={<Onboarding />} />
      </Route>
      <Route element={<Guard />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/calendar/:year/:month" element={<MonthPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/expenses" element={<Navigate to="/transactions?type=recent" replace />} />
          <Route path="/income" element={<Navigate to="/transactions?type=recent" replace />} />
          <Route path="/emis" element={<EmisPage />} />
          <Route path="/emis/:id" element={<EmiDetailPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
