import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";

const links = [
  { to: "/", label: "Home", end: true, icon: HomeIcon },
  { to: "/transactions", label: "Activity", end: false, icon: ListIcon },
  { to: "/calendar", label: "Calendar", end: false, icon: CalIcon },
  { to: "/emis", label: "Loans", end: false, icon: LoanIcon },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function signOut() {
    await logout();
    navigate("/login");
  }

  return (
    <div className="app-frame">
      <aside className="app-nav">
        <div className="app-nav-brand">
          <p className="font-display text-2xl text-forest">Khata</p>
          <p className="text-sm text-muted">Your ledger</p>
        </div>
        <nav className="app-nav-links" aria-label="Main">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `app-nav-item ${isActive ? "is-active" : ""}`}
            >
              <link.icon />
              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="app-nav-foot">
          <p className="truncate text-sm">{user?.name}</p>
          <button type="button" className="app-nav-signout" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </aside>
      <div className="app-body">
        <header className="app-top">
          <p className="font-display text-xl text-forest">Khata</p>
          <button type="button" className="text-sm text-muted" onClick={() => void signOut()}>
            Sign out
          </button>
        </header>
        <main className="app-main">
          <Outlet />
        </main>
        <nav className="app-bottom" aria-label="Main">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `app-bottom-item ${isActive ? "is-active" : ""}`}
            >
              <link.icon />
              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 6h12v2H8zm0 5h12v2H8zm0 5h12v2H8zM4 6h2v2H4zm0 5h2v2H4zm0 5h2v2H4z" />
    </svg>
  );
}

function CalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3h2v2h6V3h2v2h3v16H4V5h3zm12 6H5v10h14z" />
    </svg>
  );
}

function LoanIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16v3H4zm0 5h16v8H4zm3 2v4h2v-4zm5 0v4h2v-4zM3 4h18v2H3z" />
    </svg>
  );
}
