import { useEffect, useState, useRef } from 'react'
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Receipt,
  Bell,
  LogOut,
  Users,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  X,
  Building2,
  TrendingUp,
  ChevronDown,
  Globe,
  Archive,
  Server,
  ShieldCheck,
  Palette,
  Menu,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import { useBranch } from '../context/BranchContext'
import ThemeCustomizerModal from './ThemeCustomizerModal'
import InstallAppButton from './InstallAppButton'
import clsx from 'clsx'

const links = [
  { to: '/superadmin', label: 'Superadmin', icon: ShieldCheck, roles: ['SUPERADMIN'] },
  { to: '/dashboard', label: 'Analytics', icon: LayoutDashboard, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/profit', label: 'Gross Profit', icon: TrendingUp, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/pos', label: 'POS', icon: ShoppingCart, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER', 'CASHIER'] },
  { to: '/products', label: 'Inventory', icon: Package, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/storeroom', label: 'Storeroom', icon: Archive, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/sales', label: 'Sales', icon: Receipt, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER', 'CASHIER'] },
  { to: '/branches', label: 'Branches', icon: Building2, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/cluster', label: 'Cluster & HA', icon: Server, roles: ['SUPERADMIN'] },
  { to: '/notifications', label: 'Comms', icon: Bell, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/users', label: 'Users', icon: Users, roles: ['SUPERADMIN', 'ADMIN', 'MANAGER'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['SUPERADMIN', 'ADMIN'] },
]

function getQueueVars(delta) {
  if (delta === 0) {
    return {
      '--q-tx': '4px',
      '--q-ty': '0px',
      '--q-tz': '22px',
      '--q-rx': '0deg',
      '--q-scale': '1.04',
      '--q-opacity': '1',
      '--q-blur': '0px',
    }
  }

  if (delta < 0) {
    if (delta === -1) {
      return {
        '--q-tx': '0px',
        '--q-ty': '-3px',
        '--q-tz': '-22px',
        '--q-rx': '22deg',
        '--q-scale': '0.90',
        '--q-opacity': '0.42',
        '--q-blur': '0.6px',
      }
    }
    if (delta === -2) {
      return {
        '--q-tx': '0px',
        '--q-ty': '-8px',
        '--q-tz': '-58px',
        '--q-rx': '38deg',
        '--q-scale': '0.76',
        '--q-opacity': '0.10',
        '--q-blur': '1.8px',
      }
    }
    return {
      '--q-tx': '0px',
      '--q-ty': '-14px',
      '--q-tz': '-95px',
      '--q-rx': '55deg',
      '--q-scale': '0.58',
      '--q-opacity': '0',
      '--q-blur': '3px',
    }
  }

  const scale = Math.max(0.5, 1 - delta * 0.08).toFixed(3)
  const rx = -Math.min(44, delta * 8.5).toFixed(1)
  const tz = -Math.min(180, delta * 26)
  const ty = delta === 1 ? 2 : -Math.min(26, (delta - 1) * (delta - 1) * 1.5 - 1)
  const opacity = Math.max(0.04, Math.pow(0.73, delta)).toFixed(3)
  const blur = Math.min(2.4, Math.max(0, (delta - 2) * 0.45)).toFixed(2)

  return {
    '--q-tx': '0px',
    '--q-ty': `${ty}px`,
    '--q-tz': `${tz}px`,
    '--q-rx': `${rx}deg`,
    '--q-scale': scale,
    '--q-opacity': opacity,
    '--q-blur': `${blur}px`,
  }
}

export default function Layout() {
  const { user, logout, updateUser } = useAuth()
  const { settings } = useStore()
  const { branches, currentBranch, selectBranch, clearBranch, isMasterAdmin } = useBranch()
  const [isBranchMenuOpen, setIsBranchMenuOpen] = useState(false)
  const [isSidebarBranchMenuOpen, setIsSidebarBranchMenuOpen] = useState(false)
  const [isDrawerBranchMenuOpen, setIsDrawerBranchMenuOpen] = useState(false)
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false)
  const [isNavHovered, setIsNavHovered] = useState(false)
  const [hoveredNavIndex, setHoveredNavIndex] = useState(null)
  const sidebarBranchRef = useRef(null)
  const headerBranchRef = useRef(null)

  const navigate = useNavigate()
  const location = useLocation()
  const isPOS = location.pathname === '/pos'

  useEffect(() => {
    setIsMobileDrawerOpen(false)
    setIsBranchMenuOpen(false)
    setIsSidebarBranchMenuOpen(false)
    setIsDrawerBranchMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsMobileDrawerOpen(false)
        setIsBranchMenuOpen(false)
        setIsSidebarBranchMenuOpen(false)
      }
    }
    if (isMobileDrawerOpen || isBranchMenuOpen || isSidebarBranchMenuOpen) {
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMobileDrawerOpen, isBranchMenuOpen, isSidebarBranchMenuOpen])

  useEffect(() => {
    if (isMobileDrawerOpen) {
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = isPOS ? 'hidden' : ''
      }
    }
  }, [isMobileDrawerOpen, isPOS])

  useEffect(() => {
    function handleClickOutside(event) {
      if (sidebarBranchRef.current && !sidebarBranchRef.current.contains(event.target)) {
        setIsSidebarBranchMenuOpen(false)
      }
      if (headerBranchRef.current && !headerBranchRef.current.contains(event.target)) {
        setIsBranchMenuOpen(false)
      }
    }
    if (isSidebarBranchMenuOpen || isBranchMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('touchstart', handleClickOutside, { passive: true })
      return () => {
        document.removeEventListener('mousedown', handleClickOutside)
        document.removeEventListener('touchstart', handleClickOutside)
      }
    }
  }, [isSidebarBranchMenuOpen, isBranchMenuOpen])

  // Track active store space for Superadmin
  const [activeShopSpace, setActiveShopSpace] = useState(() => {
    try {
      const id = localStorage.getItem('intellipos_active_shop_id')
      const name = localStorage.getItem('intellipos_active_shop_name')
      const slug = localStorage.getItem('intellipos_active_shop_slug')
      return id ? { id, name, slug } : null
    } catch {
      return null
    }
  })

  useEffect(() => {
    function syncActiveShop() {
      try {
        const id = localStorage.getItem('intellipos_active_shop_id')
        const name = localStorage.getItem('intellipos_active_shop_name')
        const slug = localStorage.getItem('intellipos_active_shop_slug')
        setActiveShopSpace(id ? { id, name, slug } : null)
      } catch {
        setActiveShopSpace(null)
      }
    }
    window.addEventListener('intellipos_shop_changed', syncActiveShop)
    window.addEventListener('storage', syncActiveShop)
    return () => {
      window.removeEventListener('intellipos_shop_changed', syncActiveShop)
      window.removeEventListener('storage', syncActiveShop)
    }
  }, [])

  // Whenever Superadmin navigates to the Fleet Console (/superadmin), automatically clear active store space
  // so the sidebar is strictly restricted to Fleet & Shops and Cluster & HA
  useEffect(() => {
    if (user?.role === 'SUPERADMIN' && location.pathname === '/superadmin') {
      if (localStorage.getItem('intellipos_active_shop_id')) {
        localStorage.removeItem('intellipos_active_shop_id')
        localStorage.removeItem('intellipos_active_shop_name')
        localStorage.removeItem('intellipos_active_shop_slug')
        localStorage.removeItem('intellipos_active_shop_currency')
        localStorage.removeItem('intellipos_inspect_tenant_id')
        localStorage.removeItem('intellipos_inspect_tenant_name')
        localStorage.removeItem('intellipos_active_branch')
        localStorage.removeItem('intellipos_active_branch_id')
        localStorage.removeItem('intellipos_active_branch_name')
        setActiveShopSpace(null)
        window.dispatchEvent(new Event('intellipos_shop_changed'))
      }
    }
  }, [user?.role, location.pathname])

  function handleExitStoreSpace() {
    localStorage.removeItem('intellipos_active_shop_id')
    localStorage.removeItem('intellipos_active_shop_name')
    localStorage.removeItem('intellipos_active_shop_slug')
    localStorage.removeItem('intellipos_active_shop_currency')
    localStorage.removeItem('intellipos_inspect_tenant_id')
    localStorage.removeItem('intellipos_inspect_tenant_name')
    localStorage.removeItem('intellipos_active_branch')
    localStorage.removeItem('intellipos_active_branch_id')
    localStorage.removeItem('intellipos_active_branch_name')
    window.dispatchEvent(new Event('intellipos_shop_changed'))
    navigate('/superadmin')
  }

  // Password Modal State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPwd, setShowCurrentPwd] = useState(false)
  const [showNewPwd, setShowNewPwd] = useState(false)
  const [showConfirmPwd, setShowConfirmPwd] = useState(false)
  const [pwdError, setPwdError] = useState('')
  const [pwdSuccess, setPwdSuccess] = useState('')
  const [isSavingPwd, setIsSavingPwd] = useState(false)

  // Auto-prompt user to change password if flagged
  useEffect(() => {
    if (user?.must_change_password) {
      openPasswordModal()
    }
  }, [user?.must_change_password])

  const [isSidebarHidden, setIsSidebarHidden] = useState(() => {
    try {
      return localStorage.getItem('intellipos_sidebar_hidden') === 'true'
    } catch {
      return false
    }
  })

  function toggleSidebar() {
    setIsSidebarHidden((prev) => {
      const next = !prev
      try {
        localStorage.setItem('intellipos_sidebar_hidden', String(next))
      } catch {}
      return next
    })
  }

  function handleLogout() {
    logout()
    navigate('/login')
  }

  function openPasswordModal() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPwdError('')
    setPwdSuccess('')
    setIsPasswordModalOpen(true)
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault()
    setPwdError('')
    setPwdSuccess('')

    if (newPassword.trim().length < 4) {
      setPwdError('New password must be at least 4 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPwdError('New passwords do not match.')
      return
    }

    setIsSavingPwd(true)
    try {
      await api('/auth/change-password', {
        method: 'PUT',
        body: { currentPassword, newPassword: newPassword.trim() },
      })
      updateUser?.({ must_change_password: false })
      setPwdSuccess('Password changed successfully! Keep it safe.')
      setTimeout(() => {
        setIsPasswordModalOpen(false)
      }, 1500)
    } catch (err) {
      setPwdError(err.message || 'Incorrect password. Please try again.')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } finally {
      setIsSavingPwd(false)
    }
  }

  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false)
  const isSuperAdmin = user?.role === 'SUPERADMIN'
  const isSuperAdminFleet = isSuperAdmin && !activeShopSpace
  const canCustomizeTheme = user?.role === 'ADMIN' || (isSuperAdmin && !!activeShopSpace)

  // Superadmin cannot have shop features in sidebar if they have not clicked on a particular store!
  const visible = links
    .filter((l) => {
      // Superadmin with NO store space selected: only show Platform controls (Fleet & Cluster)
      if (isSuperAdmin && !activeShopSpace) {
        return l.to === '/superadmin' || l.to === '/cluster'
      }
      // Superadmin WITH a store space selected: show store features + Fleet Console
      if (isSuperAdmin && activeShopSpace) {
        return true
      }
      // Regular tenant staff (ADMIN, MANAGER, CASHIER): show according to role
      return l.roles.includes(user?.role)
    })
    .map((l) => {
      if (l.to === '/superadmin' && isSuperAdmin && activeShopSpace) {
        return { ...l, label: '← Fleet Console' }
      }
      if (l.to === '/superadmin' && isSuperAdmin && !activeShopSpace) {
        return { ...l, label: 'Fleet & Shops' }
      }
      return l
    })

  const storeName = settings?.store_name || 'IntelliPOS Retail'
  const activeNavIndex = visible.findIndex(
    (item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
  )
  const focusIndex = hoveredNavIndex !== null ? hoveredNavIndex : activeNavIndex >= 0 ? activeNavIndex : 0
  const remainingBelow = Math.max(0, visible.length - 1 - focusIndex)
  const isAtBottom = remainingBelow === 0

  const queueMaskVars = {
    ...(focusIndex === 0
      ? { '--q-mask-top-fade': '0%', '--q-mask-top-solid': '0%' }
      : focusIndex === 1
      ? { '--q-mask-top-fade': '2%', '--q-mask-top-solid': '10%' }
      : { '--q-mask-top-fade': '5%', '--q-mask-top-solid': '18%' }),
    ...(remainingBelow === 0
      ? { '--q-mask-bottom-solid': '100%', '--q-mask-bottom-fade': '100%', '--q-mask-bottom-alpha': '1' }
      : remainingBelow === 1
      ? { '--q-mask-bottom-solid': '88%', '--q-mask-bottom-fade': '100%', '--q-mask-bottom-alpha': '0.75' }
      : { '--q-mask-bottom-solid': '76%', '--q-mask-bottom-fade': '94%', '--q-mask-bottom-alpha': '0' }),
  }

  // Lock document and body scrolling completely whenever on POS
  useEffect(() => {
    if (isPOS) {
      document.documentElement.style.overflow = 'hidden'
      document.body.style.overflow = 'hidden'
      return () => {
        document.documentElement.style.overflow = ''
        document.body.style.overflow = ''
      }
    }
  }, [isPOS])

  return (
    <div
      className={clsx(
        'w-full flex',
        isPOS
          ? 'h-[100dvh] max-h-[100dvh] overflow-hidden flex-col lg:flex-row fixed inset-0'
          : 'min-h-[100dvh] flex-col lg:flex-row'
      )}
    >
      {/* Desktop Sidebar Navigation (Static & Sticky) */}
      {!isSidebarHidden && (
        <aside
          className={clsx(
            'hidden lg:flex flex-col shrink-0 overflow-hidden w-[240px] lg:sticky lg:top-0 lg:h-[100dvh] lg:max-h-[100dvh] lg:border-r z-30',
            isSuperAdminFleet
              ? 'bg-gradient-to-b from-[#a8d8ff] via-[#cce8ff] to-[#e6f4ff] text-[#0b3556] border-[#9fd2fb] shadow-sm'
              : 'border-[var(--color-line)] bg-gradient-to-b from-[#005a82] via-[#006994] to-[#004b6b] dark:from-[#041d2e] dark:via-[#06283d] dark:to-[#031522] text-white shadow-lg',
            !isSuperAdminFleet && 'lg:border-white/15'
          )}
        >
          {/* Sidebar Header with Hide Button */}
          <div
            className={clsx(
              'px-5 py-4 lg:py-4 shrink-0 flex items-center justify-between border-b',
              isSuperAdminFleet ? 'border-[#9fd2fb]/70' : 'border-white/10'
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {settings?.store_logo && (!isSuperAdmin || activeShopSpace) ? (
                <img
                  src={settings.store_logo}
                  alt="Store Logo"
                  className="h-8 w-8 rounded-lg object-contain bg-white/10 p-0.5 shrink-0"
                />
              ) : null}
              <div className="min-w-0">
                <div className="font-display text-xl font-extrabold tracking-tight truncate">
                  {isSuperAdmin
                    ? (activeShopSpace ? activeShopSpace.name : 'IntelliPOS Platform')
                    : (settings?.store_name || 'IntelliPOS')}
                </div>
                <p className={clsx('mt-0.5 text-[11px] truncate', isSuperAdminFleet ? 'text-[#0369a1]' : 'text-white/75')}>
                  {isSuperAdmin ? (
                    activeShopSpace ? (
                      <span className="text-sky-200 font-bold flex items-center gap-1 truncate">
                        🏬 Store Space • Superadmin
                      </span>
                    ) : (
                      <span className="text-[#0369a1] font-bold flex items-center gap-1">
                        Master Superadmin Plane
                      </span>
                    )
                  ) : (
                    <span className="text-sky-200 font-semibold">{user?.shop_name || 'Retail operations'}</span>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleSidebar}
              className={clsx(
                'hidden lg:flex p-1.5 rounded-lg transition shrink-0 ml-2',
                isSuperAdminFleet
                  ? 'text-[#0369a1] hover:text-[#0b3556] hover:bg-white/60'
                  : 'text-white/60 hover:text-white hover:bg-white/10'
              )}
              title="Hide Sidebar"
            >
              <PanelLeftClose size={18} />
            </button>
          </div>

          {/* Resized, Dedicated Branch Context Switcher on Sidebar */}
          {(!isSuperAdmin || activeShopSpace) ? (
            <div className="relative z-30 px-3 pt-2.5 pb-2 shrink-0 border-b border-white/10" ref={sidebarBranchRef}>
              <div className="relative">
                {isMasterAdmin ? (
                  <button
                    type="button"
                    onClick={() => setIsSidebarBranchMenuOpen((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-xs font-semibold text-white transition group cursor-pointer"
                    title="Switch Branch Context"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={clsx('h-2 w-2 rounded-full shrink-0', currentBranch ? 'bg-emerald-400 animate-pulse' : 'bg-blue-400')} />
                      <Building2 size={13} className={clsx('shrink-0', currentBranch ? 'text-emerald-400' : 'text-blue-300')} />
                      <div className="min-w-0 text-left">
                        <div className="text-[9px] uppercase font-bold tracking-wider text-white/50 leading-none">Branch Context</div>
                        <div className="truncate text-xs font-bold text-white leading-tight mt-0.5 max-w-[130px]">
                          {currentBranch?.name || 'All Branches (Global)'}
                        </div>
                      </div>
                    </div>
                    <ChevronDown size={13} className="text-white/40 group-hover:text-white shrink-0 transition" />
                  </button>
                ) : (
                  <div className="w-full flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-white/80">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                    <Building2 size={13} className="text-emerald-400 shrink-0" />
                    <div className="min-w-0 text-left">
                      <div className="text-[9px] uppercase font-bold tracking-wider text-white/50 leading-none">Branch</div>
                      <div className="truncate text-xs font-bold text-white leading-tight mt-0.5 max-w-[140px]">
                        {currentBranch?.name || user?.branch_name || 'Assigned Branch'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Sidebar Branch Menu Dropdown */}
                {isSidebarBranchMenuOpen && isMasterAdmin && (
                  <div
                    className="absolute left-0 top-full mt-1.5 w-[214px] rounded-xl border border-white/20 bg-[#004361] p-1.5 shadow-2xl z-50 text-white animate-scale-up"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-2.5 py-1 text-[10px] uppercase font-bold tracking-wider text-white/50 flex items-center justify-between">
                      <span>Switch Branch</span>
                      <button
                        type="button"
                        onClick={() => setIsSidebarBranchMenuOpen(false)}
                        className="text-white/40 hover:text-white"
                      >
                        <X size={12} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => { clearBranch(); setIsSidebarBranchMenuOpen(false); navigate('/branches'); }}
                      className={clsx(
                        'w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition',
                        !currentBranch
                          ? 'bg-white text-[#005a82] shadow-xs'
                          : 'hover:bg-white/10 text-white/90'
                      )}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <Globe size={13} className="shrink-0" /> All Branches
                      </span>
                      {!currentBranch && <CheckCircle2 size={12} className="shrink-0" />}
                    </button>

                    <div className="my-1 border-t border-white/10" />

                    <div className="max-h-52 overflow-y-auto space-y-0.5">
                      {branches.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => { selectBranch(b); setIsSidebarBranchMenuOpen(false); }}
                          className={clsx(
                            'w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition',
                            currentBranch?.id === b.id
                              ? 'bg-white text-[#005a82] shadow-xs'
                              : 'hover:bg-white/10 text-white/90'
                          )}
                        >
                          <div className="min-w-0 pr-1">
                            <div className="truncate font-bold">{b.name}</div>
                            {b.location && (
                              <div className={clsx('text-[10px] truncate', currentBranch?.id === b.id ? 'text-[#005a82]/75' : 'text-white/55')}>
                                {b.location}
                              </div>
                            )}
                          </div>
                          {currentBranch?.id === b.id && <CheckCircle2 size={12} className="shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="relative z-30 px-3 pt-2.5 pb-2 shrink-0 border-b border-[#9fd2fb]/70">
              <div className="w-full flex items-center gap-2 rounded-xl border border-[#9fd2fb] bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-[#0b3556]">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <ShieldCheck size={13} className="text-[#0284c7] shrink-0" />
                <div className="min-w-0 text-left">
                  <div className="text-[9px] uppercase font-bold tracking-wider text-[#466d8c] leading-none">Global Control</div>
                  <div className="truncate text-xs font-bold text-[#0b3556] leading-tight mt-0.5">Fleet Command Console</div>
                </div>
              </div>
            </div>
          )}

          <div
            className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
            onMouseEnter={() => setIsNavHovered(true)}
            onMouseLeave={() => {
              setIsNavHovered(false)
              setHoveredNavIndex(null)
            }}
          >
            {/* Ambient Rising Queue Stream Overlay */}
            <div
              className={clsx(
                'sidebar-queue-stream pointer-events-none hidden lg:block absolute inset-0 overflow-hidden transition-opacity duration-300',
                isNavHovered && !isAtBottom ? 'opacity-100' : 'opacity-0'
              )}
              aria-hidden="true"
            >
              {[0, -0.9, -1.8, -2.7].map((delay, i) => (
                <div
                  key={i}
                  className="sidebar-queue-stream-rib"
                  style={{ animationDelay: `${delay}s` }}
                />
              ))}
            </div>

            {/* Top Vanish Mist (active only once focus moves past top item) */}
            <div
              className={clsx(
                'pointer-events-none hidden lg:block absolute top-0 left-0 right-0 h-8 z-20 bg-gradient-to-b to-transparent transition-opacity duration-300',
                isSuperAdminFleet
                  ? 'from-[#a8d8ff] via-[#a8d8ff]/65'
                  : 'from-[#005a82] via-[#005a82]/60',
                isNavHovered && focusIndex > 0 ? 'opacity-95' : 'opacity-0'
              )}
              aria-hidden="true"
            />

            <nav
              style={isNavHovered ? queueMaskVars : undefined}
              className={clsx(
                'sidebar-queue-stage relative z-10 flex gap-1 overflow-x-auto px-3 py-3 lg:pt-4 lg:pb-6 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden flex-1 min-h-0 space-y-1 no-scrollbar',
                isNavHovered && 'is-queue-active'
              )}
            >
              {visible.map(({ to, label, icon: Icon }, idx) => (
                <div
                  key={to}
                  className="sidebar-queue-slot shrink-0"
                  style={{ zIndex: isNavHovered ? Math.max(1, 30 - Math.abs(idx - focusIndex) * 3) : undefined }}
                  onMouseEnter={() => setHoveredNavIndex(idx)}
                >
                  <NavLink
                    to={to}
                    style={isNavHovered ? getQueueVars(idx - focusIndex) : undefined}
                    className={({ isActive }) =>
                      clsx(
                        'sidebar-queue-item-visual flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition whitespace-nowrap',
                        isActive
                          ? clsx(
                              'bg-white font-bold',
                              isSuperAdminFleet ? 'text-[#0369a1] shadow-xs' : 'text-[#005a82]',
                              !isSuperAdminFleet && !(isNavHovered && isAtBottom) && 'shadow-md'
                            )
                          : isSuperAdminFleet
                          ? 'text-[#0b3556]/80 hover:bg-white/65 hover:text-[#0b3556]'
                          : 'text-white/85 hover:bg-white/15 hover:text-white',
                        isNavHovered && idx === focusIndex && 'is-queue-focus'
                      )
                    }
                  >
                    <Icon size={18} />
                    {label}
                  </NavLink>
                </div>
              ))}
            </nav>
          </div>

          <div
            className={clsx(
              'mt-auto hidden border-t px-5 py-4 lg:block shrink-0',
              isSuperAdminFleet ? 'border-[#9fd2fb]/70' : 'border-white/10'
            )}
          >
            <div className="flex items-center gap-3 mb-2">
              {user?.avatar ? (
                <img
                  src={user.avatar}
                  alt={user?.name}
                  className="h-9 w-9 rounded-xl object-cover border border-white/20 shadow-xs bg-white shrink-0"
                />
              ) : (
                <div
                  className={clsx(
                    'h-9 w-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0',
                    isSuperAdminFleet ? 'bg-white text-[#0369a1] border border-[#9fd2fb]' : 'bg-white/10 text-white'
                  )}
                >
                  {user?.name?.slice(0, 2).toUpperCase() || 'IP'}
                </div>
              )}
              <div className="min-w-0">
                <div className={clsx('text-sm font-semibold truncate', isSuperAdminFleet ? 'text-[#0b3556]' : 'text-white')}>
                  {user?.name}
                </div>
                <div className={clsx('text-[10px] uppercase tracking-wider', isSuperAdminFleet ? 'text-[#466d8c]' : 'text-white/50')}>
                  {user?.role}
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={openPasswordModal}
                className={clsx(
                  'flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border py-1.5 px-2 text-xs font-semibold transition',
                  isSuperAdminFleet
                    ? 'border-[#9fd2fb] bg-white/80 text-[#0b3556] hover:bg-white'
                    : 'border-white/15 bg-white/5 text-white/90 hover:bg-white/10 hover:text-white'
                )}
                title="Change My Password"
              >
                <KeyRound size={13} />
                <span>Password</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className={clsx(
                  'inline-flex items-center justify-center p-1.5 rounded-lg transition',
                  isSuperAdminFleet
                    ? 'text-[#0369a1] hover:text-[#0b3556] hover:bg-white/80'
                    : 'text-white/60 hover:text-white hover:bg-white/10'
                )}
                title="Sign out"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Mobile Slide-Over Navigation Drawer */}
      {isMobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs animate-fade-in"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          <aside
            className={clsx(
              'relative z-10 w-[min(84vw,300px)] h-[100dvh] flex flex-col overflow-hidden shadow-2xl safe-pt safe-pb',
              isSuperAdminFleet
                ? 'bg-gradient-to-b from-[#a8d8ff] via-[#cce8ff] to-[#e6f4ff] text-[#0b3556] border-r border-[#9fd2fb]'
                : 'bg-gradient-to-b from-[#005a82] via-[#006994] to-[#004b6b] dark:from-[#041d2e] dark:via-[#06283d] dark:to-[#031522] text-white border-r border-white/15'
            )}
          >
            {/* Drawer Header */}
            <div
              className={clsx(
                'px-4 py-3.5 shrink-0 flex items-center justify-between gap-2 border-b',
                isSuperAdminFleet ? 'border-[#9fd2fb]/70' : 'border-white/15'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {settings?.store_logo && (!isSuperAdmin || activeShopSpace) ? (
                  <img
                    src={settings.store_logo}
                    alt="Store Logo"
                    className="h-8 w-8 rounded-lg object-contain bg-white/10 p-0.5 shrink-0"
                  />
                ) : null}
                <div className="min-w-0">
                  <div className="font-display text-lg font-extrabold tracking-tight truncate">
                    {isSuperAdmin
                      ? (activeShopSpace ? activeShopSpace.name : 'IntelliPOS Platform')
                      : (settings?.store_name || 'IntelliPOS')}
                  </div>
                  <p className={clsx('text-[11px] truncate', isSuperAdminFleet ? 'text-[#0369a1]' : 'text-white/75')}>
                    {isSuperAdmin
                      ? (activeShopSpace ? 'Store Space • Superadmin' : 'Master Superadmin Plane')
                      : (user?.shop_name || 'Retail operations')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                aria-label="Close menu"
                className={clsx(
                  'min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition shrink-0',
                  isSuperAdminFleet
                    ? 'text-[#0b3556] hover:bg-white/60'
                    : 'text-white/80 hover:text-white hover:bg-white/15'
                )}
              >
                <X size={20} />
              </button>
            </div>

            {/* Drawer Branch Context Switcher */}
            {(!isSuperAdmin || activeShopSpace) ? (
              <div className="px-3 pt-2.5 pb-2 shrink-0 border-b border-white/15">
                {isMasterAdmin ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => setIsDrawerBranchMenuOpen((prev) => !prev)}
                      className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.08] hover:bg-white/[0.14] px-3 py-2 text-xs font-semibold text-white transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={clsx('h-2 w-2 rounded-full shrink-0', currentBranch ? 'bg-emerald-400 animate-pulse' : 'bg-blue-400')} />
                        <Building2 size={14} className={clsx('shrink-0', currentBranch ? 'text-emerald-400' : 'text-blue-300')} />
                        <div className="min-w-0 text-left">
                          <div className="text-[9px] uppercase font-bold tracking-wider text-white/60 leading-none">Branch Context</div>
                          <div className="truncate text-xs font-bold text-white leading-tight mt-0.5">
                            {currentBranch?.name || 'All Branches (Global)'}
                          </div>
                        </div>
                      </div>
                      <ChevronDown size={14} className={clsx('text-white/60 shrink-0 transition-transform', isDrawerBranchMenuOpen && 'rotate-180')} />
                    </button>

                    {isDrawerBranchMenuOpen && (
                      <div className="mt-2 rounded-xl border border-white/20 bg-[#004361] p-1.5 space-y-1 max-h-48 overflow-y-auto">
                        <button
                          type="button"
                          onClick={() => { clearBranch(); setIsDrawerBranchMenuOpen(false); setIsMobileDrawerOpen(false); navigate('/branches'); }}
                          className={clsx(
                            'w-full min-h-[38px] flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition',
                            !currentBranch ? 'bg-white text-[#005a82]' : 'hover:bg-white/10 text-white/90'
                          )}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <Globe size={13} className="shrink-0" /> All Branches
                          </span>
                          {!currentBranch && <CheckCircle2 size={13} className="shrink-0" />}
                        </button>
                        {branches.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => { selectBranch(b); setIsDrawerBranchMenuOpen(false); setIsMobileDrawerOpen(false); }}
                            className={clsx(
                              'w-full min-h-[38px] flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition',
                              currentBranch?.id === b.id ? 'bg-white text-[#005a82]' : 'hover:bg-white/10 text-white/90'
                            )}
                          >
                            <div className="min-w-0 pr-1">
                              <div className="truncate font-bold">{b.name}</div>
                              {b.location && (
                                <div className={clsx('text-[10px] truncate', currentBranch?.id === b.id ? 'text-[#005a82]/75' : 'text-white/60')}>
                                  {b.location}
                                </div>
                              )}
                            </div>
                            {currentBranch?.id === b.id && <CheckCircle2 size={13} className="shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="w-full flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-white/90">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                    <Building2 size={14} className="text-emerald-400 shrink-0" />
                    <div className="min-w-0 text-left">
                      <div className="text-[9px] uppercase font-bold tracking-wider text-white/60 leading-none">Branch</div>
                      <div className="truncate text-xs font-bold text-white leading-tight mt-0.5">
                        {currentBranch?.name || user?.branch_name || 'Assigned Branch'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="px-3 pt-2.5 pb-2 shrink-0 border-b border-[#9fd2fb]/70">
                <div className="w-full flex items-center gap-2 rounded-xl border border-[#9fd2fb] bg-white/85 px-3 py-2 text-xs font-semibold text-[#0b3556]">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <ShieldCheck size={14} className="text-[#0284c7] shrink-0" />
                  <div className="min-w-0 text-left">
                    <div className="text-[9px] uppercase font-bold tracking-wider text-[#466d8c] leading-none">Global Control</div>
                    <div className="truncate text-xs font-bold text-[#0b3556] leading-tight mt-0.5">Fleet Command Console</div>
                  </div>
                </div>
              </div>
            )}

            {/* Drawer Scrollable Links */}
            <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-1">
              {visible.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className={({ isActive }) =>
                    clsx(
                      'min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition',
                      isActive
                        ? clsx(
                            'bg-white font-bold shadow-sm',
                            isSuperAdminFleet ? 'text-[#0369a1]' : 'text-[#005a82]'
                          )
                        : isSuperAdminFleet
                        ? 'text-[#0b3556]/85 hover:bg-white/65 hover:text-[#0b3556]'
                        : 'text-white/90 hover:bg-white/15 hover:text-white'
                    )
                  }
                >
                  <Icon size={18} className="shrink-0" />
                  <span className="truncate">{label}</span>
                </NavLink>
              ))}
            </nav>

            {/* Drawer Bottom Account Actions */}
            <div
              className={clsx(
                'mt-auto border-t px-4 py-3.5 shrink-0',
                isSuperAdminFleet ? 'border-[#9fd2fb]/70' : 'border-white/15'
              )}
            >
              <div className="flex items-center gap-3 mb-3">
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user?.name}
                    className="h-9 w-9 rounded-xl object-cover border border-white/20 shadow-xs bg-white shrink-0"
                  />
                ) : (
                  <div
                    className={clsx(
                      'h-9 w-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0',
                      isSuperAdminFleet ? 'bg-white text-[#0369a1] border border-[#9fd2fb]' : 'bg-white/15 text-white'
                    )}
                  >
                    {user?.name?.slice(0, 2).toUpperCase() || 'IP'}
                  </div>
                )}
                <div className="min-w-0">
                  <div className={clsx('text-sm font-semibold truncate', isSuperAdminFleet ? 'text-[#0b3556]' : 'text-white')}>
                    {user?.name}
                  </div>
                  <div className={clsx('text-[10px] uppercase tracking-wider', isSuperAdminFleet ? 'text-[#466d8c]' : 'text-white/60')}>
                    {user?.role}
                  </div>
                </div>
              </div>
              <InstallAppButton
                variant="drawer"
                isSuperAdminFleet={isSuperAdminFleet}
                onBeforeOpen={() => setIsMobileDrawerOpen(false)}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setIsMobileDrawerOpen(false); openPasswordModal(); }}
                  className={clsx(
                    'flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition',
                    isSuperAdminFleet
                      ? 'border-[#9fd2fb] bg-white/85 text-[#0b3556] hover:bg-white'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  )}
                >
                  <KeyRound size={14} />
                  <span>Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileDrawerOpen(false); handleLogout(); }}
                  className={clsx(
                    'flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition',
                    isSuperAdminFleet
                      ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : 'border-white/20 bg-rose-500/20 text-white hover:bg-rose-500/35'
                  )}
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={clsx(
          'flex-1 min-w-0 flex flex-col relative w-full',
          isPOS ? 'h-full max-h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'
        )}
      >
        {/* Unified Sleek In-Flow Mobile Top Bar */}
        <div
          className={clsx(
            'sticky top-0 z-30 lg:hidden safe-pt safe-px flex items-center justify-between gap-2 border-b px-3 py-2 shrink-0 backdrop-blur-md',
            isSuperAdminFleet
              ? 'bg-[#d8eeff]/90 border-[#9fd2fb] text-[#0b3556]'
              : 'bg-white/95 border-[var(--color-line)] text-[var(--color-ink)] shadow-2xs'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen(true)}
              aria-label="Open menu"
              className={clsx(
                'min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition shrink-0',
                isSuperAdminFleet
                  ? 'border-[#9fd2fb] bg-white/85 text-[#0369a1] hover:bg-white'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-forest)] hover:bg-[var(--color-surface-2)]'
              )}
            >
              <Menu size={19} />
            </button>
            <div className="min-w-0">
              <div className="font-display text-sm font-extrabold tracking-tight truncate">
                {isSuperAdmin
                  ? (activeShopSpace ? activeShopSpace.name : 'IntelliPOS Fleet')
                  : storeName}
              </div>
              <div className={clsx('text-[10px] font-semibold truncate', isSuperAdminFleet ? 'text-[#0369a1]' : 'text-[var(--color-muted)]')}>
                {isPOS ? 'POS Checkout' : isSuperAdmin && !activeShopSpace ? 'Master Superadmin' : (user?.role || 'Console')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0" ref={headerBranchRef}>
            {(!isSuperAdmin || activeShopSpace) ? (
              <div className="relative">
                {isMasterAdmin ? (
                  <button
                    type="button"
                    onClick={() => setIsBranchMenuOpen((prev) => !prev)}
                    className={clsx(
                      'min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition shadow-2xs',
                      currentBranch
                        ? 'border-[var(--color-forest)]/40 bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)]'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-ink)]'
                    )}
                    title="Select Active Branch"
                  >
                    <span className={clsx('h-2 w-2 rounded-full shrink-0', currentBranch ? 'bg-[var(--color-forest)] animate-pulse' : 'bg-blue-500')} />
                    <span className="max-w-[105px] xs:max-w-[135px] truncate">
                      {currentBranch?.name || 'All Branches'}
                    </span>
                    <ChevronDown size={13} className="text-[var(--color-muted)] shrink-0" />
                  </button>
                ) : (
                  <div className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-forest)]/30 bg-[var(--color-forest)]/10 px-2.5 py-1.5 text-xs font-bold text-[var(--color-forest-deep)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--color-forest)] shrink-0" />
                    <span className="max-w-[115px] truncate">
                      {currentBranch?.name || user?.branch_name || 'Main Branch'}
                    </span>
                  </div>
                )}

                {isBranchMenuOpen && isMasterAdmin && (
                  <div
                    className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[var(--color-line)] bg-white p-2 shadow-2xl z-50 text-[var(--color-ink)] animate-scale-up"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-[var(--color-muted)] flex items-center justify-between">
                      <span>Branch Context</span>
                      <button
                        type="button"
                        onClick={() => setIsBranchMenuOpen(false)}
                        className="p-1 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                      >
                        <X size={13} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => { clearBranch(); setIsBranchMenuOpen(false); navigate('/branches'); }}
                      className={clsx(
                        'w-full min-h-[38px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition',
                        !currentBranch ? 'bg-[var(--color-forest)] text-white' : 'hover:bg-[var(--color-surface)] text-[var(--color-ink)]'
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Globe size={14} /> All Branches
                      </span>
                      {!currentBranch && <CheckCircle2 size={13} />}
                    </button>
                    <div className="my-1 border-t border-[var(--color-line)]/60" />
                    <div className="max-h-56 overflow-y-auto space-y-1">
                      {branches.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => { selectBranch(b); setIsBranchMenuOpen(false); }}
                          className={clsx(
                            'w-full min-h-[38px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-left transition',
                            currentBranch?.id === b.id ? 'bg-[var(--color-forest)] text-white' : 'hover:bg-[var(--color-surface)] text-[var(--color-ink)]'
                          )}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-bold">{b.name}</div>
                            {b.location && (
                              <div className={clsx('text-[10px] truncate', currentBranch?.id === b.id ? 'text-white/80' : 'text-[var(--color-muted)]')}>
                                {b.location}
                              </div>
                            )}
                          </div>
                          {currentBranch?.id === b.id && <CheckCircle2 size={13} className="shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[#9fd2fb] bg-white/85 px-2.5 py-1 text-[11px] font-bold text-[#0b3556]">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span>Fleet</span>
              </div>
            )}

            <InstallAppButton variant="mobile-bar" isSuperAdminFleet={isSuperAdminFleet} />

            {canCustomizeTheme && (
              <button
                type="button"
                onClick={() => setIsThemeModalOpen(true)}
                aria-label="Customize Store Theme"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--color-line)] bg-white text-[var(--color-forest)] hover:bg-[var(--color-surface)] shadow-2xs transition"
                title="Customize Store Theme"
              >
                <Palette size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Superadmin Active Store Space Mode Banner */}
        {user?.role === 'SUPERADMIN' && activeShopSpace && (
          <div className="bg-gradient-to-r from-[#004b6b] via-[#006994] to-[#005a82] border-b border-sky-300/30 text-white px-3 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-md z-30 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-300 animate-pulse shrink-0" />
              <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm min-w-0">
                <Building2 className="w-4 h-4 text-sky-200 shrink-0" />
                <span className="hidden sm:inline text-sky-100">Active Store Space:</span>
                <span className="text-white font-extrabold truncate">{activeShopSpace.name || 'Store'}</span>
                <span className="hidden xs:inline text-[10px] font-mono text-white bg-white/15 px-1.5 py-0.5 rounded border border-white/25">
                  {activeShopSpace.slug}
                </span>
              </div>
              <span className="hidden xl:inline-block text-[11px] text-sky-100 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/15">
                Superadmin Master Space Mode • Operations Scoped to this Store
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/superadmin')}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white text-[#005a82] hover:bg-sky-50 text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                title="Return to global fleet dashboard"
              >
                <ShieldCheck size={14} />
                <span>Fleet Console</span>
              </button>
              <button
                type="button"
                onClick={handleExitStoreSpace}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                title="Exit store space and return to global fleet"
              >
                <X size={14} />
                <span>Exit Space</span>
              </button>
            </div>
          </div>
        )}

        {/* In-Flow Desktop Unhide Bar for POS when sidebar is hidden */}
        {isPOS && isSidebarHidden && (
          <div className="hidden lg:flex items-center gap-2 px-3.5 pt-2.5 pb-0.5 shrink-0 z-30">
            <button
              type="button"
              onClick={toggleSidebar}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white/95 px-2.5 py-1.5 text-xs font-bold text-[var(--color-ink)] shadow-2xs hover:bg-white hover:border-[var(--color-forest)] transition"
              title="Unhide Sidebar"
            >
              <PanelLeftOpen size={14} className="text-[var(--color-forest)]" />
              <span>Menu</span>
            </button>

            <InstallAppButton variant="header" />

            {canCustomizeTheme && (
              <button
                type="button"
                onClick={() => setIsThemeModalOpen(true)}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white/95 px-2.5 py-1.5 text-xs font-bold text-[var(--color-ink)] shadow-2xs hover:bg-white hover:border-[var(--color-forest)] transition cursor-pointer"
                title="Customize Store Theme"
              >
                <Palette size={14} className="text-[var(--color-forest)]" />
                <span>Theme</span>
              </button>
            )}

            {/* Compact POS Branch Context Badge / Switcher */}
            <div className="relative">
              {isMasterAdmin ? (
                <button
                  type="button"
                  onClick={() => setIsBranchMenuOpen((prev) => !prev)}
                  className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] px-2.5 py-1.5 text-xs font-bold shadow-2xs hover:bg-[var(--color-surface-2)] transition cursor-pointer"
                  title="Switch Branch Context"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-forest)] animate-pulse" />
                  <Building2 size={12} className="text-[var(--color-forest-readable)]" />
                  <span className="max-w-[140px] truncate">
                    {currentBranch?.name || 'All Branches'}
                  </span>
                  <ChevronDown size={12} className="text-[var(--color-muted)]" />
                </button>
              ) : (
                <div className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] px-2.5 py-1.5 text-xs font-bold shadow-2xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-forest)]" />
                  <Building2 size={12} className="text-[var(--color-forest-readable)]" />
                  <span className="max-w-[140px] truncate">
                    {currentBranch?.name || user?.branch_name || 'Main Branch'}
                  </span>
                </div>
              )}

              {/* POS Admin Branch Dropdown */}
              {isBranchMenuOpen && isMasterAdmin && (
                <div
                  className="absolute left-0 mt-2 w-64 rounded-2xl border border-[var(--color-line)] bg-white p-2 shadow-2xl z-50 text-[var(--color-ink)] animate-scale-up"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-[var(--color-muted)]">
                    Switch Branch Context
                  </div>
                  <button
                    type="button"
                    onClick={() => { clearBranch(); setIsBranchMenuOpen(false); navigate('/branches'); }}
                    className={clsx(
                      'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition',
                      !currentBranch ? 'bg-[var(--color-forest)] text-white' : 'hover:bg-[var(--color-surface)]'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Globe size={14} /> All Branches (Global)
                    </span>
                    {!currentBranch && <CheckCircle2 size={13} />}
                  </button>
                  <div className="my-1 border-t border-[var(--color-line)]/60" />
                  <div className="max-h-56 overflow-y-auto space-y-1">
                    {branches.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => { selectBranch(b); setIsBranchMenuOpen(false); }}
                        className={clsx(
                          'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-left transition',
                          currentBranch?.id === b.id ? 'bg-[var(--color-forest)] text-white' : 'hover:bg-[var(--color-surface)]'
                        )}
                      >
                        <span className="truncate pr-2">{b.name}</span>
                        {currentBranch?.id === b.id && <CheckCircle2 size={13} className="shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Desktop Non-POS Header Bar */}
        {!isPOS && (
          <header className="hidden lg:flex items-center justify-between border-b border-[var(--color-line)] bg-white/90 px-5 py-4 backdrop-blur lg:px-8 shrink-0 shadow-2xs">
            <div className="flex items-center gap-3">
              {isSidebarHidden && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  className="p-2 rounded-xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition"
                  title="Unhide Sidebar"
                >
                  <PanelLeftOpen size={18} className="text-[var(--color-forest)]" />
                </button>
              )}
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-muted)]">
                  {isSuperAdmin
                    ? (activeShopSpace ? activeShopSpace.name : 'Master Superadmin Platform')
                    : storeName}
                </div>
                <div className="font-display text-lg font-bold text-[var(--color-ink)]">
                  {isSuperAdmin && !activeShopSpace
                    ? 'Global Fleet Management'
                    : user?.role === 'CASHIER'
                    ? 'Checkout workspace'
                    : 'Operations console'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {/* Branch Selector / Context Badge in Header */}
              {(!isSuperAdmin || activeShopSpace) ? (
                <div className="relative">
                  {isMasterAdmin ? (
                    <button
                      type="button"
                      onClick={() => setIsBranchMenuOpen((prev) => !prev)}
                      className={clsx(
                        'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition shadow-2xs',
                        currentBranch
                          ? 'border-[var(--color-forest)]/40 bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)] hover:bg-[var(--color-forest)]/15'
                          : 'border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
                      )}
                      title="Select Active Branch"
                    >
                      <span className={clsx('h-2 w-2 rounded-full', currentBranch ? 'bg-[var(--color-forest)] animate-pulse' : 'bg-blue-500')} />
                      <Building2 size={14} className={currentBranch ? 'text-[var(--color-forest-readable)]' : 'text-blue-600'} />
                      <span className="max-w-[130px] truncate sm:max-w-[200px]">
                        {currentBranch?.name || 'All Branches'}
                      </span>
                      <ChevronDown size={13} className="text-[var(--color-muted)]" />
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-forest)]/30 bg-[var(--color-forest)]/10 px-3 py-1.5 text-xs font-bold text-[var(--color-forest-deep)] shadow-2xs">
                      <span className="h-2 w-2 rounded-full bg-[var(--color-forest)]" />
                      <Building2 size={13} className="text-[var(--color-forest-readable)]" />
                      <span className="max-w-[140px] truncate sm:max-w-none">
                        {currentBranch?.name || user?.branch_name || 'Assigned Branch'}
                      </span>
                    </div>
                  )}

                  {/* Dropdown for Admin */}
                  {isBranchMenuOpen && isMasterAdmin && (
                    <div
                      className="absolute right-0 mt-2 w-72 rounded-2xl border border-[var(--color-line)] bg-white p-2 shadow-2xl z-50 animate-scale-up"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-[var(--color-muted)] flex items-center justify-between">
                        <span>Branch Context</span>
                        <button
                          onClick={() => setIsBranchMenuOpen(false)}
                          className="text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                        >
                          <X size={12} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => { clearBranch(); setIsBranchMenuOpen(false); navigate('/branches'); }}
                        className={clsx(
                          'w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition',
                          !currentBranch ? 'bg-[var(--color-forest)] text-white' : 'hover:bg-[var(--color-surface)] text-[var(--color-ink)]'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Globe size={15} /> All Branches (Global Overview)
                        </span>
                        {!currentBranch && <CheckCircle2 size={14} />}
                      </button>

                      <div className="my-1.5 border-t border-[var(--color-line)]/60" />

                      <div className="max-h-60 overflow-y-auto space-y-1">
                        {branches.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => { selectBranch(b); setIsBranchMenuOpen(false); }}
                            className={clsx(
                              'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-left transition',
                              currentBranch?.id === b.id ? 'bg-[var(--color-forest)] text-white' : 'hover:bg-[var(--color-surface)] text-[var(--color-ink)]'
                            )}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="truncate font-bold">{b.name}</div>
                              {b.location && <div className={clsx('text-[10px] truncate', currentBranch?.id === b.id ? 'text-white/80' : 'text-[var(--color-muted)]')}>{b.location}</div>}
                            </div>
                            {currentBranch?.id === b.id && <CheckCircle2 size={14} className="shrink-0" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#9fd2fb] bg-[#e6f4ff] px-3 py-1.5 text-xs font-bold text-[#0b3556] shadow-2xs">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <ShieldCheck size={13} className="text-[#0284c7]" />
                  <span className="max-w-[140px] truncate sm:max-w-none">
                    Fleet Plane (Global)
                  </span>
                </div>
              )}

              <InstallAppButton variant="header" />

              {canCustomizeTheme && (
                <button
                  type="button"
                  onClick={() => setIsThemeModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition cursor-pointer"
                  title="Customize Store Theme & Branding"
                >
                  <Palette size={15} className="text-[var(--color-forest)]" />
                  <span className="hidden sm:inline">Theme</span>
                </button>
              )}

              <button
                type="button"
                onClick={openPasswordModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition"
              >
                <KeyRound size={15} className="text-[var(--color-forest)]" />
                <span className="hidden sm:inline">Change Password</span>
              </button>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition"
              >
                <LogOut size={15} />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>
        )}

        <main
          className={clsx(
            isPOS
              ? 'flex-1 p-2 sm:p-3 lg:p-3.5 overflow-hidden h-full max-h-full min-h-0 flex flex-col'
              : 'px-3 py-4 sm:px-4 sm:py-6 lg:px-8 lg:py-8'
          )}
        >
          <Outlet />
        </main>
      </div>

      {/* Change Password Modal */}
      {isPasswordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-7 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--color-line)]">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-[var(--color-forest)]/10 flex items-center justify-center text-[var(--color-forest)]">
                  <Lock size={20} />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Change Password
                  </h3>
                  <p className="text-xs text-[var(--color-muted)]">
                    Update your personal login security
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(false)}
                className="rounded-xl p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition"
              >
                <X size={18} />
              </button>
            </div>

            {user?.must_change_password && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
                <AlertCircle size={17} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Initial Password Change Required</p>
                  <p className="mt-0.5 text-amber-800">
                    Your account was recently created with a temporary password. Please set a new personal password or PIN before continuing.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    required
                    type={showCurrentPwd ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your current password"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 pr-10 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                  >
                    {showCurrentPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  New Password (or 4-Digit PIN)
                </label>
                <div className="relative">
                  <input
                    required
                    type={showNewPwd ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 4 characters (e.g. 1234)"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 pr-10 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd(!showNewPwd)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                  >
                    {showNewPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    required
                    type={showConfirmPwd ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 pr-10 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPwd(!showConfirmPwd)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                  >
                    {showConfirmPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {pwdError && (
                <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{pwdError}</span>
                </div>
              )}

              {pwdSuccess && (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{pwdSuccess}</span>
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsPasswordModalOpen(false)}
                  className="flex-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] py-2.5 text-xs font-bold text-[var(--color-ink)] hover:bg-slate-200 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPwd}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-forest)] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[var(--color-forest-deep)] transition disabled:opacity-60"
                >
                  <span>{isSavingPwd ? 'Updating…' : 'Save Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Theme Customizer Modal for Store Admin */}
      {canCustomizeTheme && (
        <ThemeCustomizerModal
          isOpen={isThemeModalOpen}
          onClose={() => setIsThemeModalOpen(false)}
        />
      )}
    </div>
  )
}
