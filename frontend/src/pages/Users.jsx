import { useEffect, useMemo, useState } from 'react'
import {
  UserPlus,
  Shield,
  KeyRound,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Search,
  Eye,
  EyeOff,
  QrCode,
  Building2,
  Camera,
  User,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import StaffCardModal from '../components/StaffCardModal'
import StaffAvatarModal from '../components/StaffAvatarModal'

const emptyForm = {
  name: '',
  email: '',
  password: '',
  role: 'CASHIER',
  branchId: '',
  avatar: '',
}

export default function Users() {
  const { user: currentUser } = useAuth()
  const { branches, currentBranch, isMasterAdmin, isBranchAdmin } = useBranch()
  const isAdmin = currentUser?.role === 'ADMIN'
  const isManager = currentUser?.role === 'MANAGER'
  const canAddStaff = isAdmin || isManager

  const [users, setUsers] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [revealedPasswords, setRevealedPasswords] = useState({})

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  // Prompt to change password notice modal for newly created user
  const [createdUserNotice, setCreatedUserNotice] = useState(null)
  const [copiedPassword, setCopiedPassword] = useState(false)
  const [cardUser, setCardUser] = useState(null)
  const [avatarTargetUser, setAvatarTargetUser] = useState(null)
  const [creatingAvatarModalOpen, setCreatingAvatarModalOpen] = useState(false)

  // Delete modal state
  const [userToDelete, setUserToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  function toggleRevealPassword(id) {
    setRevealedPasswords((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  function canManageAvatar(u) {
    if (isMasterAdmin) return true
    if (isBranchAdmin && (!u.branch_id || u.branch_id === currentUser?.branch_id)) return true
    if (isManager && (u.created_by === currentUser?.id || u.id === currentUser?.id)) return true
    if (currentUser?.id === u.id) return true
    return false
  }

  async function load() {
    try {
      const data = await api('/users')
      setUsers(data.users || [])
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Filtered Users List - Manager sees ONLY staffs created by itself (plus themselves). Only super admin can see all staffs and details.
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (isManager && u.id !== currentUser?.id && u.created_by !== currentUser?.id) {
        return false
      }
      const matchesSearch =
        u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (u.email && u.email.toLowerCase().includes(searchQuery.toLowerCase()))
      const matchesRole = roleFilter === 'ALL' || u.role === roleFilter
      const matchesStatus =
        statusFilter === 'ALL' || (u.status || 'ACTIVE') === statusFilter
      return matchesSearch && matchesRole && matchesStatus
    })
  }, [users, searchQuery, roleFilter, statusFilter, isManager, currentUser?.id])

  // Statistics
  const stats = useMemo(() => {
    const visibleUsers = isManager
      ? users.filter((u) => u.id === currentUser?.id || u.created_by === currentUser?.id)
      : users
    return {
      total: visibleUsers.length,
      cashiers: visibleUsers.filter((u) => u.role === 'CASHIER').length,
      managers: isManager ? 1 : visibleUsers.filter((u) => u.role === 'MANAGER').length,
      admins: isManager ? 0 : visibleUsers.filter((u) => u.role === 'ADMIN').length,
      active: visibleUsers.filter((u) => (u.status || 'ACTIVE') === 'ACTIVE').length,
    }
  }, [users, isManager, currentUser?.id])

  async function createUser(e) {
    e.preventDefault()
    if (!canAddStaff) return
    setError('')
    setSuccess('')

    const trimmedName = form.name.trim()
    if (/^\d/.test(trimmedName)) {
      setError('Staff name cannot start with a number.')
      return
    }

    setIsCreating(true)
    try {
      const targetBranchId = (isBranchAdmin || isManager)
        ? (currentUser?.branch_id || currentBranch?.id)
        : (form.branchId || currentBranch?.id || null)

      const payload = {
        ...form,
        name: trimmedName,
        role: isManager ? 'CASHIER' : form.role,
        branchId: targetBranchId || null,
      }
      const data = await api('/users', { method: 'POST', body: payload })
      setCreatedUserNotice({
        name: data.user.name,
        email: data.user.email,
        role: data.user.role,
        password: form.password,
      })
      setForm(emptyForm)
      setSuccess(`Staff account created for ${data.user.name}.`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setIsCreating(false)
    }
  }

  async function patchUser(id, body, message) {
    setError('')
    setSuccess('')
    try {
      await api(`/users/${id}`, { method: 'PATCH', body })
      setSuccess(message)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  function handleResetPassword(u) {
    const password = window.prompt(`Enter new password for ${u.name} (minimum 4 characters):`)
    if (password == null) return
    if (password.length < 4) {
      setError('Password must be at least 4 characters')
      return
    }
    patchUser(u.id, { password }, `Password reset successfully for ${u.name}`)
  }

  async function handleDeleteUser() {
    if (!userToDelete) return
    setIsDeleting(true)
    setError('')
    setSuccess('')
    try {
      const res = await api(`/users/${userToDelete.id}`, { method: 'DELETE' })
      setSuccess(res.message || `${userToDelete.name} was removed.`)
      setUserToDelete(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold text-[var(--color-ink)]">
              {isManager ? 'My Staff Members' : 'Staff & User Management'}
            </h1>
            {isMasterAdmin && (
              <span className="rounded-full bg-purple-100 text-purple-900 border border-purple-300 px-2.5 py-0.5 text-xs font-bold">
                Super Admin Access — All Staff & Details
              </span>
            )}
            {isManager && (
              <span className="rounded-full bg-blue-100 text-blue-900 border border-blue-300 px-2.5 py-0.5 text-xs font-bold">
                Manager View — Staff Created By You
              </span>
            )}
          </div>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            {isMasterAdmin
              ? 'Global Super Admin: full visibility over all staff accounts, plain passwords, branches, and system permissions.'
              : isManager
              ? 'Showing staff created by your manager account and your profile. Only Super Admin can see all staffs and details.'
              : 'Directory of staff roles and permissions for your branch.'}
          </p>
        </div>
      </div>

      {/* Quick Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
          <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
            Total Staff
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--color-ink)]">
            {stats.total}
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
            {stats.active} Active
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
          <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
            Cashiers
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--color-forest-deep)]">
            {stats.cashiers}
          </div>
          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Front-desk POS</div>
        </div>

        {!isManager ? (
          <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
            <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
              Managers
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-blue-800">
              {stats.managers}
            </div>
            <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Operations & Comms</div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
            <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
              Your Profile
            </div>
            <div className="mt-1 font-display text-xl font-bold text-blue-800 truncate">
              {currentUser?.name}
            </div>
            <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Manager Console</div>
          </div>
        )}

        {!isManager ? (
          <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
            <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
              Admins
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-amber-700">
              {stats.admins}
            </div>
            <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Full System Access</div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
            <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
              Active Cashiers
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-emerald-700">
              {stats.cashiers}
            </div>
            <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Under your management</div>
          </div>
        )}
      </div>

      {/* Global Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-800 animate-fade-up">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm text-emerald-900 animate-fade-up">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Main Grid: Add Staff Form + Staff Directory */}
      <div className="grid gap-6 xl:grid-cols-[380px_1fr] items-start">
        {/* ========================================================================= */}
        {/* 1. ADD NEW STAFF FORM (Admin and Manager)                                  */}
        {/* ========================================================================= */}
        <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <UserPlus className="h-5 w-5 text-[var(--color-forest)]" />
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
              {isAdmin ? 'Add New Staff' : isManager ? 'Add New Cashier' : 'Access Control'}
            </h2>
          </div>
          <p className="text-xs text-[var(--color-muted)] mb-5">
            {isAdmin
              ? 'Create a new employee account with dedicated credentials and role.'
              : isManager
              ? 'Create a new Cashier account and assign login credentials.'
              : 'Staff provisioning is restricted to Administrators and Managers.'}
          </p>

          {canAddStaff ? (
            <form onSubmit={createUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Full Name
                </label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Kwame Mensah"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className={`w-full rounded-xl border bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 transition ${
                    /^\d/.test(form.name.trim())
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-[var(--color-line)] focus:ring-[var(--color-forest)]'
                  }`}
                />
                {/^\d/.test(form.name.trim()) && (
                  <span className="mt-1 block text-[11px] font-semibold text-rose-600">
                    Human name cannot start with a number.
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Email Address
                </label>
                <input
                  required
                  type="email"
                  placeholder="e.g. kwame@intellipos.com"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Temporary Password
                </label>
                <input
                  required
                  type="password"
                  placeholder="Minimum 4 characters (e.g. 1234)"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
                <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                  The user will be prompted to change this on their first login.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Role & Permissions
                </label>
                {isManager ? (
                  <div className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-forest-deep)] flex items-center justify-between">
                    <span>Cashier (POS & Sales)</span>
                    <span className="text-[10px] uppercase tracking-wider rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800 font-bold">
                      Manager Provisioned
                    </span>
                  </div>
                ) : (
                  <select
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  >
                    <option value="CASHIER">Cashier (POS & Sales)</option>
                    <option value="MANAGER">Manager (Inventory, Analytics, Comms)</option>
                    <option value="ADMIN">Admin (Branch or Global Access)</option>
                  </select>
                )}
              </div>

              {/* Branch Assignment Field */}
              {isBranchAdmin || isManager ? (
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                    Assigned Branch
                  </label>
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-bold text-emerald-950">
                    <Building2 size={15} className="text-emerald-600 shrink-0" />
                    <span className="truncate">{currentBranch?.name || currentUser?.branch_name || 'Assigned Branch'}</span>
                    <span className="ml-auto text-[10px] uppercase font-bold tracking-wider rounded bg-emerald-200/80 px-2 py-0.5 text-emerald-800 shrink-0">
                      Your Branch
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                    Staff created will automatically have full power under {currentBranch?.name || currentUser?.branch_name || 'your branch'}.
                  </p>
                </div>
              ) : isMasterAdmin ? (
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                    Branch Assignment
                  </label>
                  <select
                    value={form.branchId || ''}
                    onChange={(e) => setForm((f) => ({ ...f, branchId: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  >
                    {form.role === 'ADMIN' ? (
                      <>
                        <option value="">Global (Super Admin — All Branches)</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} (Branch Admin)
                          </option>
                        ))}
                      </>
                    ) : (
                      <>
                        <option value="">— Select Assigned Branch —</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                    {form.role === 'ADMIN' && form.branchId
                      ? 'This admin will have administrative power focused specifically on the selected branch.'
                      : form.role === 'ADMIN'
                      ? 'Global Super Admin has administrative access over all branches.'
                      : 'Assign this staff member to a specific physical location.'}
                  </p>
                </div>
              ) : null}

              {/* Staff Photo / Avatar Selection */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                  Staff Photo / Avatar <span className="text-[var(--color-muted)] font-normal">(Optional)</span>
                </label>
                <div className="flex items-center gap-3 p-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/60">
                  <div className="relative shrink-0">
                    {form.avatar ? (
                      <img
                        src={form.avatar}
                        alt="Staff Avatar"
                        className="h-12 w-12 rounded-xl object-cover border-2 border-white shadow-xs bg-white"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-xl bg-[var(--color-forest)] text-white font-bold flex items-center justify-center text-sm shadow-xs">
                        {form.name ? form.name.slice(0, 2).toUpperCase() : <User size={18} />}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--color-ink)] truncate">
                      {form.avatar ? 'Avatar Selected' : 'No photo selected'}
                    </div>
                    <div className="text-[10px] text-[var(--color-muted)] truncate">
                      {form.avatar ? 'Will print on official ID card' : 'Initials used if none chosen'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {form.avatar && (
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, avatar: '' }))}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition text-xs font-bold cursor-pointer"
                        title="Remove photo"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCreatingAvatarModalOpen(true)}
                      className="px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-white text-xs font-bold text-[var(--color-ink)] hover:bg-slate-100 transition shadow-2xs flex items-center gap-1 cursor-pointer"
                    >
                      <Camera size={13} className="text-[var(--color-forest)]" />
                      <span>{form.avatar ? 'Change' : 'Choose'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreating || /^\d/.test(form.name.trim())}
                className="w-full rounded-xl bg-[var(--color-forest)] py-3 text-sm font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 mt-2"
              >
                {isCreating
                  ? 'Creating Staff Account…'
                  : isManager
                  ? 'Create Cashier Account'
                  : 'Create Staff Member'}
              </button>
            </form>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-center text-xs text-[var(--color-muted)]">
              <Shield className="h-8 w-8 mx-auto mb-2 text-[var(--color-muted)]/50" />
              <p className="font-semibold text-[var(--color-ink)]">Elevated privileges required</p>
              <p className="mt-1">Only Administrators and Managers can add staff members.</p>
            </div>
          )}
        </section>

        {/* ========================================================================= */}
        {/* 2. STAFF DIRECTORY WITH DELETE & EDIT CONTROLS                            */}
        {/* ========================================================================= */}
        <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
          {/* Header & Filter Controls */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between pb-4 border-b border-[var(--color-line)]">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                Staff Directory ({filteredUsers.length})
              </h2>
              <p className="text-xs text-[var(--color-muted)]">
                {isAdmin
                  ? 'Manage roles, passwords, activation status, and remove accounts.'
                  : 'Manage cashiers under your supervision.'}
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={14} />
                <input
                  type="text"
                  placeholder="Search staff..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] py-1.5 pl-8 pr-3 text-xs outline-none focus:bg-white focus:ring-1 focus:ring-[var(--color-forest)]"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="ALL">All Roles</option>
                <option value="CASHIER">Cashiers</option>
                {!isManager && <option value="MANAGER">Managers</option>}
                {!isManager && <option value="ADMIN">Admins</option>}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </div>

          {/* Staff Cards List */}
          <div className="mt-4 space-y-3">
            {!filteredUsers.length && (
              <div className="py-12 text-center text-[var(--color-muted)] text-sm">
                No staff members match the selected filters.
              </div>
            )}

            {filteredUsers.map((u) => {
              const isSelf = currentUser?.id === u.id
              const isActive = (u.status || 'ACTIVE') === 'ACTIVE'

              return (
                <div
                  key={u.id}
                  className={`rounded-2xl border p-4 transition-all duration-150 ${
                    isActive
                      ? 'border-[var(--color-line)] bg-[var(--color-surface)]/50 hover:bg-white hover:border-[var(--color-forest)]/40 hover:shadow-xs'
                      : 'border-dashed border-rose-200 bg-rose-50/40 opacity-75'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* User Info */}
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Avatar Circle */}
                      <div className="relative group shrink-0">
                        {u.avatar ? (
                          <img
                            src={u.avatar}
                            alt={u.name}
                            className="h-11 w-11 rounded-2xl object-cover shadow-xs border-2 border-white bg-white"
                          />
                        ) : (
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-bold text-white shadow-xs ${
                              u.role === 'ADMIN'
                                ? 'bg-[var(--color-amber)]'
                                : u.role === 'MANAGER'
                                ? 'bg-blue-600'
                                : 'bg-[var(--color-forest)]'
                            }`}
                          >
                            {u.name
                              .split(' ')
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join('')
                              .toUpperCase()}
                          </div>
                        )}
                        {canManageAvatar(u) && (
                          <button
                            type="button"
                            onClick={() => setAvatarTargetUser(u)}
                            title="Add / Change Staff Photo or Avatar"
                            className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-white text-slate-700 border border-slate-300 shadow-xs flex items-center justify-center hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition opacity-80 group-hover:opacity-100 cursor-pointer"
                          >
                            <Camera size={10} />
                          </button>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-[var(--color-ink)] truncate">
                            {u.name}
                          </span>
                          {isSelf && (
                            <span className="rounded-full bg-[var(--color-forest)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--color-forest)]">
                              You
                            </span>
                          )}
                        </div>

                        {u.email && (
                          <div className="text-xs text-[var(--color-muted)] font-mono truncate">
                            {u.email}
                          </div>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                          <span
                            className={`rounded-md px-1.5 py-0.5 ${
                              u.role === 'ADMIN'
                                ? (u.branch_id ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-purple-100 text-purple-900 border border-purple-300')
                                : u.role === 'MANAGER'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {u.role === 'ADMIN' ? (u.branch_id ? 'BRANCH ADMIN' : 'GLOBAL ADMIN') : u.role}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 ${
                              isActive ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isActive ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                            />
                            {isActive ? 'Active' : 'Inactive'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[var(--color-muted)] font-semibold normal-case">
                            <Building2 size={11} className="text-emerald-600 shrink-0" />
                            <span className="truncate max-w-[190px]">
                              {u.branch_name || (u.branch_id ? 'Assigned Branch' : 'All Branches (Global)')}
                            </span>
                          </span>
                          {u.creator_name && (
                            <span className="inline-flex items-center gap-1 text-[var(--color-muted)] font-normal normal-case">
                              • Created by: <strong className="text-[var(--color-ink)] font-semibold">{u.creator_name}</strong>
                            </span>
                          )}
                        </div>

                        {/* Password View Badge */}
                        {(isMasterAdmin || isSelf || (isManager && (u.created_by === currentUser?.id || isSelf))) && (
                          <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs">
                            <span className="text-[10px] uppercase font-bold text-[var(--color-muted)]">
                              Current Password:
                            </span>
                            <span className="font-mono font-bold text-[var(--color-ink)] select-all">
                              {revealedPasswords[u.id] ? (u.plain_password || '1234') : '••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleRevealPassword(u.id)}
                              className="ml-1 text-[var(--color-muted)] hover:text-[var(--color-forest)] transition"
                              title={revealedPasswords[u.id] ? 'Hide password' : 'View password'}
                            >
                              {revealedPasswords[u.id] ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Admin & Manager Actions */}
                    {(isAdmin || (isManager && u.role === 'CASHIER' && (u.created_by === currentUser?.id || isSelf))) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--color-line)]/50">
                        {/* Change Role Dropdown (Admin only) */}
                        {isAdmin && (
                          <select
                            value={u.role}
                            onChange={(e) =>
                              patchUser(u.id, { role: e.target.value }, `Updated role for ${u.name}`)
                            }
                            className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] shadow-2xs hover:bg-[var(--color-surface)]"
                          >
                            <option value="CASHIER">Cashier</option>
                            <option value="MANAGER">Manager</option>
                            <option value="ADMIN">Admin</option>
                          </select>
                        )}

                        {/* Activate / Deactivate Toggle */}
                        <button
                          type="button"
                          onClick={() =>
                            patchUser(
                              u.id,
                              { status: isActive ? 'INACTIVE' : 'ACTIVE' },
                              `${u.name} is now ${isActive ? 'inactive' : 'active'}`
                            )
                          }
                          className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition shadow-2xs ${
                            isActive
                              ? 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          {isActive ? 'Deactivate' : 'Activate'}
                        </button>

                        {/* Reset Password */}
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u)}
                          className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] shadow-2xs hover:bg-[var(--color-surface)]"
                          title="Reset Password"
                        >
                          <KeyRound size={13} className="inline mr-1 text-[var(--color-muted)]" />
                          Password
                        </button>

                        {/* Staff Photo / Avatar Button */}
                        {canManageAvatar(u) && (
                          <button
                            type="button"
                            onClick={() => setAvatarTargetUser(u)}
                            className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] shadow-2xs hover:bg-[var(--color-surface)] flex items-center gap-1 cursor-pointer"
                            title={`Upload Image / Avatar for ${u.name}`}
                          >
                            <Camera size={13} className="text-[var(--color-forest)]" />
                            <span>Photo</span>
                          </button>
                        )}

                        {/* Staff ID Card Badge */}
                        <button
                          type="button"
                          onClick={() => setCardUser(u)}
                          className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] shadow-2xs hover:bg-[var(--color-surface)] flex items-center gap-1"
                          title={`View / Print Staff ID Card for ${u.name}`}
                        >
                          <QrCode size={13} className="text-[var(--color-forest)]" />
                          <span>Staff Card</span>
                        </button>

                        {/* 🗑️ DELETE / REMOVE BUTTON */}
                        {!isSelf && (isAdmin || (isManager && u.created_by === currentUser?.id)) && (
                          <button
                            type="button"
                            onClick={() => setUserToDelete(u)}
                            className="rounded-xl border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition shadow-2xs"
                            title={`Delete / Remove ${u.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* ========================================================================= */}
      {/* 3. DELETE / REMOVE STAFF CONFIRMATION MODAL                               */}
      {/* ========================================================================= */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-line)]">
              <div className="flex items-center gap-2 text-rose-600 font-display text-lg font-bold">
                <AlertCircle className="h-5 w-5" />
                <span>Remove Staff Member</span>
              </div>
              <button
                onClick={() => setUserToDelete(null)}
                className="rounded-full p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="py-4 space-y-3">
              <p className="text-sm text-[var(--color-ink)]">
                Are you sure you want to remove <strong>{userToDelete.name}</strong> (
                {userToDelete.email}) from the system?
              </p>

              <div className="rounded-2xl bg-rose-50 p-3.5 border border-rose-200 text-xs text-rose-950 leading-relaxed space-y-1">
                <p>
                  <strong>Permanent Deletion:</strong> This staff account and email (
                  <span className="font-mono font-bold">{userToDelete.email}</span>) will be completely removed from the software.
                </p>
                <p className="text-rose-800 text-[11px]">
                  Historic sales and financial records will be preserved in reports. The email address will be completely freed up.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--color-line)]">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setUserToDelete(null)}
                className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-2.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteUser}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-rose-700 transition disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>{isDeleting ? 'Deleting…' : 'Delete Account & Email'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. PROMPT USER TO CHANGE PASSWORD / CREDENTIALS MODAL                      */}
      {/* ========================================================================= */}
      {createdUserNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-line)]">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-2xl bg-amber-100 flex items-center justify-center text-amber-800">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Staff Account Created
                  </h3>
                  <p className="text-xs text-[var(--color-muted)]">
                    Prompt user to change temporary password
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setCreatedUserNotice(null)
                  setCopiedPassword(false)
                }}
                className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                <AlertCircle size={16} className="text-amber-700 shrink-0" />
                <span>Important Security Step:</span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                Please instruct <strong>{createdUserNotice.name}</strong> to sign in and immediately change their temporary password or PIN. The system will automatically prompt them on first login.
              </p>
            </div>

            {/* Credentials Card */}
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-[var(--color-muted)] font-semibold">Staff Name:</span>
                <span className="font-bold text-[var(--color-ink)]">{createdUserNotice.name}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[var(--color-muted)] font-semibold">Email Login:</span>
                <span className="font-mono font-bold text-[var(--color-ink)]">{createdUserNotice.email}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[var(--color-muted)] font-semibold">Role:</span>
                <span className="font-bold text-[var(--color-forest)] uppercase">{createdUserNotice.role}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[var(--color-line)]">
                <span className="text-[var(--color-muted)] font-semibold">Temporary Password:</span>
                <span className="font-mono font-extrabold text-sm text-[var(--color-ink)] bg-white px-2 py-0.5 rounded border border-[var(--color-line)]">
                  {createdUserNotice.password}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText?.(
                    `IntelliPOS Staff Credentials:\nName: ${createdUserNotice.name}\nEmail: ${createdUserNotice.email}\nTemporary Password: ${createdUserNotice.password}\nRole: ${createdUserNotice.role}\nNote: You will be prompted to change your password upon your first sign in.`
                  )
                  setCopiedPassword(true)
                  setTimeout(() => setCopiedPassword(false), 2000)
                }}
                className="flex-1 rounded-xl border border-[var(--color-line)] bg-white py-2.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 size={14} className={copiedPassword ? 'text-emerald-600' : 'text-slate-400'} />
                <span>{copiedPassword ? 'Credentials Copied!' : 'Copy Credentials'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatedUserNotice(null)
                  setCopiedPassword(false)
                }}
                className="flex-1 rounded-xl bg-[var(--color-forest)] py-2.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff ID Badge Modal */}
      {cardUser && (
        <StaffCardModal
          staff={cardUser}
          branch={branches.find((b) => b.id === cardUser.branch_id) || { name: cardUser.branch_name || 'Assigned Branch' }}
          onClose={() => setCardUser(null)}
          onStaffUpdate={(updated) => {
            setUsers((prev) => prev.map((usr) => (usr.id === updated.id ? updated : usr)))
            setCardUser(updated)
          }}
        />
      )}

      {/* Direct Staff Avatar / Photo Modal */}
      {avatarTargetUser && (
        <StaffAvatarModal
          staff={avatarTargetUser}
          onClose={() => setAvatarTargetUser(null)}
          onSuccess={(updated) => {
            setUsers((prev) => prev.map((usr) => (usr.id === updated.id ? updated : usr)))
            if (cardUser?.id === updated.id) {
              setCardUser(updated)
            }
          }}
        />
      )}

      {/* Avatar Modal for Provisioning New Staff Form */}
      {creatingAvatarModalOpen && (
        <StaffAvatarModal
          staff={{ name: form.name || 'New Staff', role: form.role, avatar: form.avatar }}
          onClose={() => setCreatingAvatarModalOpen(false)}
          onSuccess={(updated) => {
            setForm((f) => ({ ...f, avatar: updated.avatar || '' }))
            setCreatingAvatarModalOpen(false)
          }}
        />
      )}
    </div>
  )
}
