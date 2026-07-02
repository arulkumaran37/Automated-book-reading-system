import { useNavigate, useLocation } from "react-router-dom";

const NAV_ITEMS = [
  { icon: "⊞", label: "Home", path: "/" },
  { icon: "📚", label: "Library", path: "/library" },
  { icon: "🔖", label: "Reading", path: "/continue-reading" },
  { icon: "⚙️", label: "Settings", path: "/settings" },
];

export default function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const username = localStorage.getItem("username");

  const handleProfileClick = () => {
    navigate(username ? "/profile" : "/signin");
  };

  const handleLogout = () => {
    if (window.confirm("Do you want to logout?")) {
      localStorage.removeItem("username");
      window.location.href = "/";
    }
  };

  return (
    <>
      {/* ── Desktop Sidebar ── */}
      <aside className="sidebar">
        {/* Avatar */}
        <button
          onClick={handleProfileClick}
          title={username || "Guest"}
          style={{
            width: 44, height: 44, borderRadius: "50%",
            border: "2px solid transparent",
            background: username ? "#f5dfc5" : "#e2ddd6",
            color: username ? "#b35a1a" : "#7a7267",
            fontWeight: 700, fontSize: 17,
            cursor: "pointer", marginBottom: 24,
            transition: "border-color 0.15s",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onMouseEnter={e => e.currentTarget.style.borderColor = "#e07a3a"}
          onMouseLeave={e => e.currentTarget.style.borderColor = "transparent"}
        >
          {username ? username.charAt(0).toUpperCase() : "G"}
        </button>

        {/* Nav items */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
          {NAV_ITEMS.map(item => (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`sidebar-nav-btn ${location.pathname === item.path ? "active" : ""}`}
              title={item.label}
            >
              <span style={{ fontSize: 20 }}>{item.icon}</span>
            </button>
          ))}
        </div>

        {/* Logout */}
        {username && (
          <button
            onClick={handleLogout}
            className="sidebar-nav-btn"
            title="Logout"
            style={{ color: "#c0392b", marginTop: 8 }}
          >
            🚪
          </button>
        )}
      </aside>

      {/* ── Mobile Bottom Nav ── */}
      <nav className="bottom-nav">
        {NAV_ITEMS.map(item => (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            style={{
              display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
              background: "none", border: "none", cursor: "pointer",
              padding: "8px 12px", borderRadius: 12,
              color: location.pathname === item.path ? "#e07a3a" : "#7a7267",
              fontSize: 11, fontWeight: 500, fontFamily: "Inter, sans-serif",
              transition: "color 0.15s",
            }}
          >
            <span style={{ fontSize: 20 }}>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
        <button
          onClick={handleProfileClick}
          style={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
            background: "none", border: "none", cursor: "pointer",
            padding: "8px 12px", borderRadius: 12,
            color: location.pathname === "/profile" ? "#e07a3a" : "#7a7267",
            fontSize: 11, fontWeight: 500, fontFamily: "Inter, sans-serif",
          }}
        >
          <span style={{ fontSize: 20 }}>👤</span>
          <span>{username || "Sign In"}</span>
        </button>
      </nav>
    </>
  );
}
