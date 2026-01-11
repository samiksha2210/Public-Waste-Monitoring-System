import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from "./components/context/AuthContext";
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Register from './pages/Register';
import ReportBin from './pages/ReportBin';
import MapView from './pages/MapView';
import NotificationBell from './components/NotificationBell';
import './styles.css';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div>Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

const RequireRole = ({ children, roles }) => {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
};

const Navigation = () => {
  const { user, logout } = useAuth();

  if (!user) return null;

  const getNavItems = () => {
    const items = [
      { path: '/dashboard', label: 'Dashboard' },
      { path: '/map', label: 'City Map' }
    ];

    if (['citizen', 'volunteer', 'supervisor', 'admin'].includes(user.role)) {
      items.push({ path: '/report', label: 'Report Bin' });
    }

    return items;
  };

  return (
    <nav className="nav-tabs">
      {getNavItems().map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) => (isActive ? 'tab active' : 'tab')}
        >
          {item.label}
        </NavLink>
      ))}
      <div className="user-info">
        <NotificationBell />
        <span>{user.name} ({user.role})</span>
        <button onClick={logout} className="logout-btn">Logout</button>
      </div>
    </nav>
  );
};

const App = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="app-shell">
          <header className="top-bar">
            <h1>Smart Public Waste Monitoring</h1>
            <p className="subtitle">Role-based waste management system</p>
          </header>
          <Navigation />
          <main className="main-content">
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/map"
                element={
                  <ProtectedRoute>
                    <MapView />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/report"
                element={
                  <ProtectedRoute>
                    <RequireRole roles={['citizen']}>
                      <ReportBin />
                    </RequireRole>
                  </ProtectedRoute>
                }
              />
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </main>
          <footer className="footer">
            <span>Smart Public Waste Monitoring Dashboard</span>
          </footer>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);




