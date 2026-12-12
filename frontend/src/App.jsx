import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { StoreProvider } from './context/StoreContext'
import { BranchProvider } from './context/BranchContext'
import { SyncProvider } from './context/SyncContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import POS from './pages/POS'
import Dashboard from './pages/Dashboard'
import Products from './pages/Products'
import Sales from './pages/Sales'
import Notifications from './pages/Notifications'
import Users from './pages/Users'
import Settings from './pages/Settings'
import Branches from './pages/Branches'
import ProfitAnalytics from './pages/ProfitAnalytics'
import Storeroom from './pages/Storeroom'
import ClusterMonitoring from './pages/ClusterMonitoring'
import SuperadminDashboard from './pages/SuperadminDashboard'

function Protected({ children, roles, requiresStoreSpace = false }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-[var(--color-muted)]">
        Loading IntelliPOS…
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) {
    if (user.role === 'SUPERADMIN') return <Navigate to="/superadmin" replace />
    return <Navigate to={user.role === 'CASHIER' ? '/pos' : '/dashboard'} replace />
  }
  // Superadmin cannot access shop features if they haven't entered a store space
  if (user.role === 'SUPERADMIN' && requiresStoreSpace) {
    const activeShopId = localStorage.getItem('intellipos_active_shop_id')
    if (!activeShopId) {
      return <Navigate to="/superadmin" replace />
    }
  }
  return children
}

function RootRedirect() {
  const { user } = useAuth()
  if (user?.role === 'SUPERADMIN') {
    return <Navigate to="/superadmin" replace />
  }
  if (user?.role === 'CASHIER') return <Navigate to="/pos" replace />
  return <Navigate to="/dashboard" replace />
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<RootRedirect />} />
        <Route
          path="superadmin"
          element={
            <Protected roles={['SUPERADMIN']}>
              <SuperadminDashboard />
            </Protected>
          }
        />
        <Route
          path="dashboard"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <Dashboard />
            </Protected>
          }
        />
        <Route
          path="pos"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER', 'CASHIER']} requiresStoreSpace>
              <POS />
            </Protected>
          }
        />
        <Route
          path="products"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <Products />
            </Protected>
          }
        />
        <Route
          path="storeroom"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <Storeroom />
            </Protected>
          }
        />
        <Route
          path="sales"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER', 'CASHIER']} requiresStoreSpace>
              <Sales />
            </Protected>
          }
        />
        <Route
          path="notifications"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <Notifications />
            </Protected>
          }
        />
        <Route
          path="users"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <Users />
            </Protected>
          }
        />
        <Route
          path="profit"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <ProfitAnalytics />
            </Protected>
          }
        />
        <Route
          path="branches"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN', 'MANAGER']} requiresStoreSpace>
              <Branches />
            </Protected>
          }
        />
        <Route
          path="settings"
          element={
            <Protected roles={['SUPERADMIN', 'ADMIN']} requiresStoreSpace>
              <Settings />
            </Protected>
          }
        />
        <Route
          path="cluster"
          element={
            <Protected roles={['SUPERADMIN']}>
              <ClusterMonitoring />
            </Protected>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <SyncProvider>
        <BranchProvider>
          <StoreProvider>
            <AppRoutes />
          </StoreProvider>
        </BranchProvider>
      </SyncProvider>
    </AuthProvider>
  )
}
