import { Component, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { UserRole } from '@wms/shared';
import { AuthProvider, useAuth } from '../shared/auth-context';
import { useRole } from '../shared/role-context';
import { LocationSearchPage } from '../features/search/LocationSearchPage';
import { LocationsPage } from '../features/locations/LocationsPage';
import { SuppliesPage } from '../features/supplies/SuppliesPage';
import { LinesPage } from '../features/lines/LinesPage';
import { OrdersPage } from '../features/orders/OrdersPage';
import { ImportPage } from '../features/import/ImportPage';

const NAV = [
  { to: '/', label: 'Búsqueda', end: true },
  { to: '/supplies', label: 'Insumos' },
  { to: '/lines', label: 'Líneas' },
  { to: '/orders', label: 'Pedidos' },
  { to: '/locations', label: 'Ubicaciones' },
  { to: '/import', label: 'Importación' },
] as const;

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Error inesperado',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="panel-form" style={{ maxWidth: 420 }}>
            <h1 style={{ fontSize: '1.15rem', marginBottom: '0.5rem' }}>
              Ocurrió un error en la pantalla
            </h1>
            <p className="status-line error">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
            >
              Recargar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </AppErrorBoundary>
  );
}

function AppGate() {
  const { user, checking } = useAuth();
  if (checking) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <p className="status-line">Verificando sesión…</p>
      </div>
    );
  }
  if (!user) {
    return <LoginScreen />;
  }
  return <AppShell />;
}

function LoginScreen() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '1rem',
      }}
    >
      <form
        className="panel-form"
        onSubmit={onSubmit}
        style={{ width: '100%', maxWidth: 360 }}
      >
        <div className="brand" style={{ marginBottom: '1rem' }}>
          <div className="brand-mark">WMS</div>
          <div className="brand-title">Depósito</div>
        </div>
        <h1 style={{ fontSize: '1.15rem', marginBottom: '0.75rem' }}>
          Iniciar sesión
        </h1>
        {error && <p className="status-line error">{error}</p>}
        <label style={{ display: 'block', marginBottom: '0.75rem' }}>
          Usuario
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </label>
        <label style={{ display: 'block', marginBottom: '1rem' }}>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit" disabled={busy} style={{ width: '100%' }}>
          {busy ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </div>
  );
}

function AppShell() {
  const { role, setRole } = useRole();
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">WMS</div>
          <div className="brand-title">Depósito</div>
        </div>

        <nav className="nav">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) => (isActive ? 'active' : undefined)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="role-box">
          <label htmlFor="role">Rol</label>
          <select
            id="role"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            {Object.values(UserRole).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <div
            style={{
              marginTop: '0.75rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span className="status-line" style={{ margin: 0 }}>
              {user?.username}
            </span>
            <button
              type="button"
              className="secondary"
              onClick={logout}
              style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
            >
              Salir
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <Routes>
          <Route path="/" element={<LocationSearchPage />} />
          <Route path="/supplies" element={<SuppliesPage />} />
          <Route path="/lines" element={<LinesPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/locations" element={<LocationsPage />} />
          <Route path="/import" element={<ImportPage />} />
        </Routes>
      </main>
    </div>
  );
}
