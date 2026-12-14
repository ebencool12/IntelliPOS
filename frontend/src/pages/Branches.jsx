import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import {
  Building2, Plus, Pencil, Trash2, Users, MapPin, Phone,
  TrendingUp, CheckCircle2, XCircle, Eye, X, ArrowRight,
  AlertTriangle, RefreshCw, UserPlus, UserMinus, DollarSign,
  ShoppingCart, Package, CreditCard, ShieldCheck, LogIn,
  Calendar, Clock, Check,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { useStore } from '../context/StoreContext'
import { useBranch } from '../context/BranchContext'
import StaffCardModal from '../components/StaffCardModal'
import AllBranchesCommand from '../components/AllBranchesCommand'

export default function Branches() {
  const { settings } = useStore()
  const { currentBranch, selectBranch, refreshBranches: refreshGlobalBranches, isMasterAdmin } = useBranch()
  const navigate = useNavigate()
  const currency = settings?.currency || 'GHS'

  const [viewMode, setViewMode] = useState(!currentBranch ? 'ALL_BRANCHES' : 'SINGLE_BRANCH')
  const [branches, setBranches] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!currentBranch) {
      setViewMode('ALL_BRANCHES')
    }
  }, [currentBranch])

  // Selected branch for detail view
  const [detailBranch, setDetailBranch] = useState(null)
  const [detailData, setDetailData] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  // Form state for Branch creation/editing
  const [showForm, setShowForm] = useState(false)
  const [editingBranch, setEditingBranch] = useState(null)
  const [formName, setFormName] = useState('')
  const [formLocation, setFormLocation] = useState('')
  const [formPhone, setFormPhone] = useState('')
  const [formSaving, setFormSaving] = useState(false)
  const [formError, setFormError] = useState('')

  // Assign existing user
  const [showAssign, setShowAssign] = useState(null)
  const [assignUserId, setAssignUserId] = useState('')
  const [assignSaving, setAssignSaving] = useState(false)

  // Create new staff directly at branch
  const [showCreateStaff, setShowCreateStaff] = useState(null)
  const [newStaffName, setNewStaffName] = useState('')
  const [newStaffEmail, setNewStaffEmail] = useState('')
  const [newStaffPassword, setNewStaffPassword] = useState('1234')
  const [newStaffRole, setNewStaffRole] = useState('CASHIER')
  const [createStaffSaving, setCreateStaffSaving] = useState(false)
  const [createStaffError, setCreateStaffError] = useState('')

  // Staff ID card modal
  const [selectedStaffForCard, setSelectedStaffForCard] = useState(null)

  async function loadBranches(preferId) {
    try {
      const [bData, uData] = await Promise.all([
        api('/branches'),
        api('/users'),
      ])
      const list = bData.branches || []
      setBranches(list)
      setUsers(uData.users || [])

      // Auto-select a branch so detail panel is immediately visible
      if (list.length > 0) {
        setDetailBranch((prev) => {
          const targetId = preferId || prev?.id || list[0].id
          const selected = list.find((b) => b.id === targetId) || list[0]
          loadDetail(selected.id)
          return selected
        })
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadBranches() }, [])

  async function loadDetail(branchId) {
    setDetailLoading(true)
    try {
      const data = await api(`/branches/${branchId}`)
      setDetailData(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setDetailLoading(false)
    }
  }

  function openDetail(branch) {
    setDetailBranch(branch)
    loadDetail(branch.id)
  }

  function handleEnterBranch(branch, targetPath = '/pos') {
    selectBranch(branch)
    navigate(targetPath)
  }

  async function handleRemoveStaff(staffMember) {
    if (!detailBranch) return
    const confirmed = window.confirm(`Remove ${staffMember.name} from "${detailBranch.name}"? They will become unassigned and can be assigned to another branch.`)
    if (!confirmed) return

    try {
      await api(`/branches/${detailBranch.id}/staff/${staffMember.id}`, {
        method: 'DELETE',
      })
      await loadDetail(detailBranch.id)
      await loadBranches(detailBranch.id)
    } catch (e) {
      setError(e.message || 'Failed to remove staff from branch')
    }
  }

  function openCreate() {
    setEditingBranch(null)
    setFormName('')
    setFormLocation('')
    setFormPhone('')
    setFormError('')
    setShowForm(true)
  }

  function openEdit(branch) {
    setEditingBranch(branch)
    setFormName(branch.name)
    setFormLocation(branch.location || '')
    setFormPhone(branch.phone || '')
    setFormError('')
    setShowForm(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!formName.trim()) { setFormError('Branch name is required'); return }
    setFormSaving(true)
    setFormError('')
    try {
      if (editingBranch) {
        await api(`/branches/${editingBranch.id}`, {
          method: 'PATCH',
          body: { name: formName.trim(), location: formLocation.trim() || null, phone: formPhone.trim() || null },
        })
      } else {
        await api('/branches', {
          method: 'POST',
          body: { name: formName.trim(), location: formLocation.trim() || null, phone: formPhone.trim() || null },
        })
      }
      setShowForm(false)
      await loadBranches()
      await refreshGlobalBranches()
    } catch (e) {
      setFormError(e.message)
    } finally {
      setFormSaving(false)
    }
  }

  async function handleDelete(branch) {
    if (!window.confirm(`Delete branch "${branch.name}"? This cannot be undone.`)) return
    try {
      await api(`/branches/${branch.id}`, { method: 'DELETE' })
      await loadBranches()
      await refreshGlobalBranches()
      if (detailBranch?.id === branch.id) setDetailBranch(null)
    } catch (e) {
      setError(e.message)
    }
  }

  async function handleAssign(e) {
    e.preventDefault()
    if (!assignUserId || !showAssign) return
    setAssignSaving(true)
    try {
      await api(`/branches/${showAssign.id}/assign-user`, {
        method: 'POST',
        body: { userId: assignUserId },
      })
      setShowAssign(null)
      setAssignUserId('')
      await loadBranches(showAssign.id)
      if (detailBranch?.id === showAssign.id) {
        await loadDetail(showAssign.id)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setAssignSaving(false)
    }
  }

  async function handleCreateStaffSubmit(e) {
    e.preventDefault()
    if (!showCreateStaff) return
    setCreateStaffSaving(true)
    setCreateStaffError('')

    try {
      const data = await api(`/branches/${showCreateStaff.id}/staff`, {
        method: 'POST',
        body: {
          name: newStaffName.trim(),
          email: newStaffEmail.trim(),
          password: newStaffPassword.trim(),
          role: newStaffRole,
        },
      })
      setShowCreateStaff(null)
      setNewStaffName('')
      setNewStaffEmail('')
      setNewStaffPassword('1234')
      setNewStaffRole('CASHIER')
      await loadBranches(showCreateStaff.id)
      if (detailBranch?.id === showCreateStaff.id) {
        await loadDetail(showCreateStaff.id)
      }
      // Optionally open the newly created staff member's ID card immediately!
      if (data?.user) {
        setSelectedStaffForCard(data.user)
      }
    } catch (err) {
      setCreateStaffError(err.message || 'Failed to create staff account')
    } finally {
      setCreateStaffSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-[var(--color-muted)] text-sm">
        Loading branches…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
              Branch Network
            </h1>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              {branches.length} {branches.length === 1 ? 'Location' : 'Locations'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Manage multi-store locations, assign staff, generate staff ID badges, and enter branch operations.
          </p>
        </div>
        {isMasterAdmin && (
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-4 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition"
          >
            <Plus size={16} /> New Branch
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle size={14} /> {error}
          <button onClick={() => setError('')} className="ml-auto"><X size={14} /></button>
        </div>
      )}

      {/* View Switcher Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-line)] pb-3">
        <button
          type="button"
          onClick={() => setViewMode('ALL_BRANCHES')}
          className={clsx(
            'flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer',
            viewMode === 'ALL_BRANCHES'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          )}
        >
          <Building2 size={14} />
          All Branches Command Center
        </button>
        <button
          type="button"
          onClick={() => setViewMode('SINGLE_BRANCH')}
          className={clsx(
            'flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer',
            viewMode === 'SINGLE_BRANCH'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          )}
        >
          <Eye size={14} />
          Individual Branch Inspector {currentBranch ? `(${currentBranch.name})` : ''}
        </button>
      </div>

      {viewMode === 'ALL_BRANCHES' ? (
        <AllBranchesCommand
          onSelectBranch={(b) => {
            selectBranch(b)
            setViewMode('SINGLE_BRANCH')
          }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        {/* Left: Branch Cards */}
        <div className="space-y-4">
          {branches.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 rounded-3xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)]/40 text-center">
              <Building2 className="h-10 w-10 text-[var(--color-muted)]/30 mb-3" />
              <p className="font-bold text-[var(--color-ink)]">No branches yet</p>
              <p className="text-xs text-[var(--color-muted)] mt-1">
                Create your first branch to start assigning staff and tracking sales by location.
              </p>
              <button
                onClick={openCreate}
                className="mt-4 flex items-center gap-2 rounded-xl bg-[var(--color-forest)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition"
              >
                <Plus size={14} /> Create First Branch
              </button>
            </div>
          )}

          {branches.map((branch) => {
            const isActiveContext = currentBranch?.id === branch.id
            return (
              <div
                key={branch.id}
                className={`rounded-3xl border bg-white p-5 shadow-sm transition hover:shadow-md cursor-pointer ${
                  detailBranch?.id === branch.id
                    ? 'border-[var(--color-forest)] ring-2 ring-[var(--color-forest)]/20'
                    : 'border-[var(--color-line)]'
                }`}
                onClick={() => openDetail(branch)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-extrabold text-white shadow-sm ${
                        branch.is_active ? 'bg-gradient-to-br from-[var(--color-forest)] to-emerald-600' : 'bg-slate-400'
                      }`}
                    >
                      {branch.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-[var(--color-ink)] truncate">
                          {branch.name}
                        </h3>
                        {isActiveContext && (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            Active Scope
                          </span>
                        )}
                        <span
                          className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            branch.is_active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {branch.is_active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                          {branch.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                        {branch.location && (
                          <span className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
                            <MapPin size={11} /> {branch.location}
                          </span>
                        )}
                        {branch.phone && (
                          <span className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
                            <Phone size={11} /> {branch.phone}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleEnterBranch(branch, '/pos')}
                      className="flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition shadow-2xs"
                      title="Enter POS under this branch"
                    >
                      <ShoppingCart size={13} />
                      <span>Enter POS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEnterBranch(branch, '/products')}
                      className="flex items-center gap-1 rounded-xl bg-[var(--color-forest)] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition shadow-2xs"
                      title="Open branch inventory"
                    >
                      <Package size={13} />
                      <span>Inventory</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEdit(branch)}
                      className="p-1.5 rounded-xl text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition border border-[var(--color-line)]"
                      title="Edit branch details"
                    >
                      <Pencil size={13} />
                    </button>
                    {isMasterAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDelete(branch)}
                        className="p-1.5 rounded-xl text-[var(--color-muted)] hover:bg-rose-50 hover:text-rose-600 transition border border-[var(--color-line)]"
                        title="Delete branch"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {/* 4-Column Stats Row: Staff, Products, Today, and All-Time Revenue */}
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-2xl bg-[var(--color-surface)]/70 p-2.5 text-center">
                    <div className="text-[10px] uppercase font-bold text-[var(--color-muted)]">Staff</div>
                    <div className="font-display text-lg font-extrabold text-[var(--color-ink)] mt-0.5">
                      {branch.staff_count || 0}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[var(--color-surface)]/70 p-2.5 text-center">
                    <div className="text-[10px] uppercase font-bold text-[var(--color-muted)]">Products</div>
                    <div className="font-display text-lg font-extrabold text-[var(--color-ink)] mt-0.5">
                      {branch.product_count || 0}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-2.5 text-center border border-emerald-100">
                    <div className="text-[10px] uppercase font-bold text-emerald-700">Today Sales</div>
                    <div className="font-display text-xs font-extrabold text-[var(--color-forest-deep)] mt-0.5 truncate">
                      {money(branch.today_revenue || 0, currency)}
                    </div>
                    <div className="text-[9px] text-emerald-600 mt-0.5">
                      {branch.today_sales_count || 0} orders
                    </div>
                  </div>
                  <div className="rounded-2xl bg-blue-50 p-2.5 text-center border border-blue-100">
                    <div className="text-[10px] uppercase font-bold text-blue-700">All-Time Sales</div>
                    <div className="font-display text-xs font-extrabold text-blue-900 mt-0.5 truncate">
                      {money(branch.total_revenue || 0, currency)}
                    </div>
                    <div className="text-[9px] text-blue-600 mt-0.5">
                      {branch.total_sales_count || 0} total sales
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Right: Detailed Branch Drawer */}
        <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-sm h-fit sticky top-4">
          {!detailBranch ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-[var(--color-muted)]">
              <Eye className="h-8 w-8 opacity-30 mb-2" />
              <p className="text-sm font-semibold text-[var(--color-ink)]">Select a Branch</p>
              <p className="text-xs mt-1">Click any branch card to view staff credentials and sale history.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--color-line)]">
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--color-ink)]">{detailBranch.name}</h2>
                  <p className="text-[11px] text-[var(--color-muted)]">{detailBranch.location || 'Location not specified'}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => loadDetail(detailBranch.id)}
                    className="p-1.5 rounded-xl text-[var(--color-muted)] hover:bg-[var(--color-surface)] transition"
                    title="Refresh data"
                  >
                    <RefreshCw size={14} className={detailLoading ? 'animate-spin' : ''} />
                  </button>
                  <button
                    onClick={() => { setDetailBranch(null); setDetailData(null) }}
                    className="p-1.5 rounded-xl text-[var(--color-muted)] hover:bg-[var(--color-surface)] transition"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              {/* Enter Branch Operations Bar */}
              <div className="rounded-2xl bg-gradient-to-r from-emerald-950 to-[var(--color-forest-deep)] p-3 text-white flex items-center justify-between shadow-xs">
                <div>
                  <div className="text-[10px] uppercase font-bold text-emerald-300">Launch Branch Workspace</div>
                  <div className="text-xs font-bold mt-0.5">Operate in {detailBranch.name}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleEnterBranch(detailBranch, '/pos')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition"
                  >
                    <ShoppingCart size={12} /> POS
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEnterBranch(detailBranch, '/products')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition"
                  >
                    <Package size={12} /> Stock
                  </button>
                </div>
              </div>

              {detailLoading && (
                <div className="text-xs text-[var(--color-muted)] text-center py-8">Loading branch data…</div>
              )}

              {detailData && !detailLoading && (
                <>
                  {/* Revenue Summary: Today & All-Time */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3 text-center">
                      <div className="text-[10px] font-bold text-emerald-800">Today Revenue</div>
                      <div className="font-display text-base font-extrabold text-[var(--color-forest-deep)] mt-0.5">
                        {money(detailData.todaySales?.revenue || 0, currency)}
                      </div>
                      <div className="text-[10px] text-emerald-700 mt-0.5">
                        {detailData.todaySales?.transactions || 0} today orders
                      </div>
                    </div>

                    <div className="rounded-2xl bg-blue-50 border border-blue-100 p-3 text-center">
                      <div className="text-[10px] font-bold text-blue-800">All-Time Revenue</div>
                      <div className="font-display text-base font-extrabold text-blue-900 mt-0.5">
                        {money(detailData.allTimeSales?.revenue || 0, currency)}
                      </div>
                      <div className="text-[10px] text-blue-700 mt-0.5">
                        {detailData.allTimeSales?.transactions || 0} total orders
                      </div>
                    </div>
                  </div>

                  {/* Assigned Staff with ID Badges */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)] flex items-center gap-1.5">
                        <Users size={12} /> Assigned Staff ({detailData.staff?.length || 0})
                      </h3>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowCreateStaff(detailBranch)
                            setCreateStaffError('')
                          }}
                          className="text-[11px] font-bold text-[var(--color-forest)] hover:underline flex items-center gap-1"
                        >
                          <Plus size={11} /> New Staff
                        </button>
                        <span className="text-[var(--color-line)]">|</span>
                        <button
                          type="button"
                          onClick={() => setShowAssign(detailBranch)}
                          className="text-[11px] font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1"
                        >
                          <UserPlus size={11} /> Assign
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {!detailData.staff?.length && (
                        <div className="rounded-xl border border-dashed border-[var(--color-line)] p-4 text-center">
                          <p className="text-xs text-[var(--color-muted)]">No staff assigned to this branch.</p>
                          <button
                            type="button"
                            onClick={() => setShowCreateStaff(detailBranch)}
                            className="mt-2 text-xs font-bold text-[var(--color-forest)] hover:underline inline-flex items-center gap-1"
                          >
                            <Plus size={12} /> Create staff account here
                          </button>
                        </div>
                      )}

                      {detailData.staff?.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between rounded-2xl bg-[var(--color-surface)]/60 px-3 py-2 border border-[var(--color-line)]/50 hover:bg-white transition group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {s.avatar ? (
                              <img
                                src={s.avatar}
                                alt={s.name}
                                className="h-8 w-8 rounded-xl object-cover shadow-2xs border border-white bg-white shrink-0"
                              />
                            ) : (
                              <div
                                className={`h-8 w-8 rounded-xl flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-2xs ${
                                  s.role === 'ADMIN'
                                    ? 'bg-amber-600'
                                    : s.role === 'MANAGER'
                                    ? 'bg-[var(--color-forest)]'
                                    : 'bg-blue-600'
                                }`}
                              >
                                {s.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[var(--color-ink)] truncate flex items-center gap-1.5">
                                {s.name}
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ${
                                    s.role === 'ADMIN'
                                      ? 'bg-amber-100 text-amber-900'
                                      : s.role === 'MANAGER'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-blue-100 text-blue-800'
                                  }`}
                                >
                                  {s.role}
                                </span>
                              </div>
                              <div className="text-[10px] text-[var(--color-muted)] truncate">{s.email}</div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Staff ID Card Button */}
                            <button
                              type="button"
                              onClick={() => setSelectedStaffForCard({ ...s, branch_name: detailBranch.name })}
                              className="flex items-center gap-1 rounded-lg bg-white border border-[var(--color-line)] px-2 py-1 text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-forest)] hover:text-[var(--color-forest)] shadow-2xs transition"
                              title="Generate Official Staff ID Card"
                            >
                              <CreditCard size={12} className="text-[var(--color-forest)]" />
                              <span>Card</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveStaff(s)}
                              className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition"
                              title={`Remove ${s.name} from ${detailBranch.name}`}
                            >
                              <UserMinus size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recent Branch Sales with full details */}
                  <div>
                    <h3 className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)] mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <TrendingUp size={12} /> Recent Sales Log ({detailData.recentSales?.length || 0})
                      </span>
                      <span className="text-[10px] text-[var(--color-muted)] font-normal">All-time transactions</span>
                    </h3>

                    <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                      {!detailData.recentSales?.length && (
                        <p className="text-xs text-[var(--color-muted)] text-center py-4">No sales recorded for this branch yet.</p>
                      )}

                      {detailData.recentSales?.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between text-xs rounded-xl bg-[var(--color-surface)]/60 px-3 py-2 border border-[var(--color-line)]/40 hover:bg-white transition"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[var(--color-ink)]">{s.receipt_no}</span>
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded-md ${
                                  s.payment_method === 'MANUAL_MOMO'
                                    ? 'bg-purple-100 text-purple-900 border border-purple-200'
                                    : s.payment_method === 'MOMO'
                                    ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                    : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                                }`}
                              >
                                {s.payment_method === 'MANUAL_MOMO'
                                  ? 'Direct MoMo'
                                  : s.payment_method === 'MOMO'
                                  ? 'Paystack'
                                  : 'Cash'}
                              </span>
                            </div>
                            <div className="text-[10px] text-[var(--color-muted)] truncate mt-0.5">
                              {s.cashier_name} · {new Date(s.created_at).toLocaleString()}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="font-display font-extrabold text-[var(--color-forest-deep)]">
                              {money(s.total, currency)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Staff ID Card Modal */}
      {selectedStaffForCard && (
        <StaffCardModal
          staff={selectedStaffForCard}
          branch={detailBranch || { name: selectedStaffForCard.branch_name }}
          onClose={() => setSelectedStaffForCard(null)}
          onStaffUpdate={(updated) => {
            setSelectedStaffForCard(updated)
            if (detailBranch?.id) loadDetail(detailBranch.id)
          }}
        />
      )}

      {/* Create New Staff Modal */}
      {showCreateStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-7 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[var(--color-line)]">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                  Add Staff to {showCreateStaff.name}
                </h2>
                <p className="text-xs text-[var(--color-muted)] mt-0.5">
                  Create a staff account with automatic ID badge generation.
                </p>
              </div>
              <button onClick={() => setShowCreateStaff(null)} className="text-[var(--color-muted)] hover:text-[var(--color-ink)]">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateStaffSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Full Name *</label>
                <input
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  required
                  placeholder="e.g. John Mensah"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Email Address *</label>
                <input
                  type="email"
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  required
                  placeholder="e.g. staff@branch.com"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Account Role</label>
                  <select
                    value={newStaffRole}
                    onChange={(e) => setNewStaffRole(e.target.value)}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  >
                    <option value="CASHIER">Cashier</option>
                    <option value="MANAGER">Manager</option>
                    <option value="ADMIN">Branch Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Initial Password</label>
                  <input
                    type="text"
                    value={newStaffPassword}
                    onChange={(e) => setNewStaffPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
              </div>

              {createStaffError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-700">
                  {createStaffError}
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateStaff(null)}
                  className="flex-1 rounded-xl border border-[var(--color-line)] py-2 text-xs font-bold hover:bg-[var(--color-surface)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createStaffSaving || !newStaffName || !newStaffEmail}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-forest)] py-2 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition disabled:opacity-60 shadow-xs"
                >
                  <Plus size={14} />
                  <span>{createStaffSaving ? 'Creating…' : 'Create & Generate Card'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Branch Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-7 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                {editingBranch ? 'Edit Branch' : 'Create New Branch'}
              </h2>
              <button onClick={() => setShowForm(false)} className="text-[var(--color-muted)] hover:text-[var(--color-ink)]">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">Branch Name *</label>
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  required
                  placeholder="e.g. Accra Main Branch"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">Location / Address</label>
                <input
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="e.g. Ring Road Central, Accra"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">Phone Number</label>
                <input
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="e.g. +233 24 123 4567"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 rounded-xl border border-[var(--color-line)] py-2.5 text-sm font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[var(--color-forest)] py-2.5 text-sm font-bold text-white hover:bg-[var(--color-forest-deep)] transition disabled:opacity-60"
                >
                  {formSaving ? 'Saving…' : (editingBranch ? 'Save Changes' : 'Create Branch')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign User Modal */}
      {showAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-7 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">Assign Staff</h2>
                <p className="text-xs text-[var(--color-muted)] mt-0.5">
                  Assign a user to <strong>{showAssign.name}</strong>
                </p>
              </div>
              <button onClick={() => setShowAssign(null)} className="text-[var(--color-muted)] hover:text-[var(--color-ink)]">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAssign} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">Select Staff Member</label>
                <select
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                >
                  <option value="">— Choose a user —</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role}) {u.branch_id ? '⚡ Reassign' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAssign(null)}
                  className="flex-1 rounded-xl border border-[var(--color-line)] py-2.5 text-sm font-bold hover:bg-[var(--color-surface)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assignSaving || !assignUserId}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[var(--color-forest)] py-2.5 text-sm font-bold text-white hover:bg-[var(--color-forest-deep)] transition disabled:opacity-60"
                >
                  <UserPlus size={14} /> {assignSaving ? 'Assigning…' : 'Assign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
