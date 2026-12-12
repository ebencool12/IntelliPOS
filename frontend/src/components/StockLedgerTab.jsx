import { useEffect, useState, useMemo } from 'react'
import {
  Calendar, Clock, Filter, ArrowUpRight, ArrowDownRight,
  RefreshCw, TrendingUp, DollarSign, Package, User, Building2,
  Plus, Search, AlertCircle, FileText, CheckCircle2,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { useBranch } from '../context/BranchContext'
import { useAuth } from '../context/AuthContext'

const UNKNOWN_ACTOR = 'System / Unrecorded'

const roleStyles = {
  SUPERADMIN: { avatar: 'bg-purple-100 text-purple-900 border border-purple-200', badge: 'bg-purple-100 text-purple-800' },
  ADMIN: { avatar: 'bg-emerald-100 text-emerald-900 border border-emerald-200', badge: 'bg-emerald-100 text-emerald-800' },
  MANAGER: { avatar: 'bg-blue-100 text-blue-900 border border-blue-200', badge: 'bg-blue-100 text-blue-800' },
  CASHIER: { avatar: 'bg-amber-100 text-amber-900 border border-amber-200', badge: 'bg-amber-100 text-amber-800' },
}
const unknownRoleStyle = { avatar: 'bg-slate-100 text-slate-500 border border-slate-200', badge: 'bg-slate-100 text-slate-600' }

export default function StockLedgerTab({ currency = 'GHS', onFastRestock }) {
  const { currentBranch } = useBranch()
  const { user } = useAuth()
  const [period, setPeriod] = useState('day') // 'day' | 'month' | 'year' | 'all' | 'custom'
  const [anchorDate, setAnchorDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [reasonFilter, setReasonFilter] = useState('ALL')
  const [actorFilter, setActorFilter] = useState('ALL')
  const [searchFilter, setSearchFilter] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [entries, setEntries] = useState([])
  const [totals, setTotals] = useState(null)

  async function loadLedger() {
    setLoading(true)
    setError('')
    try {
      let q = `period=${period}&date=${anchorDate}`
      if (period === 'custom') {
        if (customFrom) q += `&from=${customFrom}`
        if (customTo) q += `&to=${customTo}`
      }
      if (reasonFilter !== 'ALL') {
        q += `&reason=${reasonFilter}`
      }

      const data = await api(`/products/stock/history?${q}`)
      setEntries(data.entries || [])
      setTotals(data.totals || {})
    } catch (err) {
      setError(err.message || 'Failed to load stock movements')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLedger()
  }, [period, anchorDate, customFrom, customTo, reasonFilter, currentBranch?.id])

  // Extract distinct staff members who performed actions in this period
  const uniqueActors = useMemo(() => {
    const map = new Map()
    for (const e of entries) {
      const name = e.actor_name || UNKNOWN_ACTOR
      if (!map.has(name)) {
        map.set(name, {
          name,
          role: e.actor_role || '—',
          email: e.actor_email || '',
        })
      }
    }
    return Array.from(map.values())
  }, [entries])

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      const actorName = e.actor_name || UNKNOWN_ACTOR
      if (actorFilter !== 'ALL' && actorName !== actorFilter) {
        return false
      }
      if (!searchFilter.trim()) return true
      const term = searchFilter.toLowerCase()
      return (
        e.product_name?.toLowerCase().includes(term) ||
        e.sku?.toLowerCase().includes(term) ||
        actorName.toLowerCase().includes(term) ||
        e.actor_email?.toLowerCase().includes(term) ||
        e.actor_role?.toLowerCase().includes(term) ||
        e.branch_name?.toLowerCase().includes(term) ||
        e.note?.toLowerCase().includes(term)
      )
    })
  }, [entries, actorFilter, searchFilter])

  const reasonConfig = {
    RESTOCK: { label: 'Stock Intake / Restock', style: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    INITIAL_STOCK: { label: 'Initial Inventory', style: 'bg-blue-100 text-blue-900 border-blue-300' },
    SALE: { label: 'Sale Deduction', style: 'bg-amber-100 text-amber-900 border-amber-300' },
    VOID: { label: 'Sale Void Return', style: 'bg-purple-100 text-purple-900 border-purple-300' },
    MANUAL_ADJUSTMENT: { label: 'Manual Adjustment', style: 'bg-slate-100 text-slate-800 border-slate-300' },
    STOCK_COUNT: { label: 'Stock Audit Count', style: 'bg-cyan-100 text-cyan-900 border-cyan-300' },
    OFFLINE_SALE_DELTA: { label: 'Offline Sale (Synced)', style: 'bg-amber-100 text-amber-900 border-amber-300' },
    INITIAL_STOREROOM_STOCK: { label: 'Initial Storeroom Stock', style: 'bg-blue-100 text-blue-900 border-blue-300' },
    STOREROOM_BULK_INTAKE: { label: 'Storeroom Bulk Intake', style: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    BULK_STOCK_INTAKE: { label: 'Bulk Stock Intake', style: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    STOREROOM_RECEIVE: { label: 'Storeroom Receive', style: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    STOREROOM_TO_FLOOR: { label: 'Storeroom → Floor', style: 'bg-teal-100 text-teal-900 border-teal-300' },
    FLOOR_TO_STOREROOM: { label: 'Floor → Storeroom', style: 'bg-teal-100 text-teal-900 border-teal-300' },
    STOREROOM_MANUAL_ADJUSTMENT: { label: 'Storeroom Adjustment', style: 'bg-slate-100 text-slate-800 border-slate-300' },
    INTER_BRANCH_TRANSFER_IN: { label: 'Branch Transfer In', style: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
    INTER_BRANCH_TRANSFER_OUT: { label: 'Branch Transfer Out', style: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Controls Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 border border-[var(--color-line)] shadow-xs md:flex-row md:items-center md:justify-between">
        {/* Period Selector Pills & Branch */}
        <div className="flex flex-wrap items-center gap-1.5">
          {currentBranch && (
            <span className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-800 flex items-center gap-1 mr-2 shadow-2xs">
              <Building2 size={12} className="text-emerald-600" />
              <span>{currentBranch.name}</span>
            </span>
          )}
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mr-1 flex items-center gap-1">
            <Calendar size={13} /> Period:
          </span>
          {[
            ['day', 'Today'],
            ['month', 'This Month'],
            ['year', 'This Year'],
            ['all', 'All Time'],
            ['custom', 'Custom Range'],
          ].map(([pKey, pLabel]) => (
            <button
              key={pKey}
              type="button"
              onClick={() => setPeriod(pKey)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-2xs ${
                period === pKey
                  ? 'bg-[var(--color-forest)] text-white shadow-xs'
                  : 'bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-ink)]'
              }`}
            >
              {pLabel}
            </button>
          ))}
        </div>

        {/* Date pickers & refresh */}
        <div className="flex flex-wrap items-center gap-2">
          {period === 'day' && (
            <input
              type="date"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-xs font-semibold outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
            />
          )}

          {period === 'custom' && (
            <div className="flex items-center gap-1 text-xs">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs outline-none"
              />
              <span className="text-[var(--color-muted)]">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={loadLedger}
            disabled={loading}
            className="p-2 rounded-xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition"
            title="Refresh Ledger"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-[var(--color-forest)]' : ''} />
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-[10px] font-bold uppercase tracking-wider">Units Stocked / Intake</span>
            <ArrowUpRight size={16} />
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--color-forest-deep)]">
            +{totals?.unitsReceived || 0}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            Cost: {money(totals?.costReceived || 0, currency)}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-amber-800">
            <span className="text-[10px] font-bold uppercase tracking-wider">Units Sold via POS</span>
            <ArrowDownRight size={16} />
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-amber-950">
            {totals?.unitsSold || 0}
          </div>
          <div className="text-[11px] text-amber-800 mt-0.5">Deducted on checkout</div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-blue-800">
            <span className="text-[10px] font-bold uppercase tracking-wider">Adjustments & Audits</span>
            <FileText size={16} />
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-blue-950">
            {totals?.netAdjustments >= 0 ? `+${totals?.netAdjustments || 0}` : totals?.netAdjustments || 0}
          </div>
          <div className="text-[11px] text-blue-800 mt-0.5">Manual counts / edits</div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[var(--color-muted)]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Total Operations</span>
            <Package size={16} />
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--color-ink)]">
            {totals?.movements || 0}
          </div>
          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Ledger entries logged</div>
        </div>
      </div>

      {/* Filter and Search Bar for Table */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={14} />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter by product, SKU, user, branch..."
              className="w-full rounded-xl border border-[var(--color-line)] bg-white py-2 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition shadow-2xs"
            />
          </div>

          {/* Performed By Staff Filter Dropdown */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--color-muted)] flex items-center gap-1">
              <User size={13} /> Action By:
            </span>
            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] shadow-2xs cursor-pointer"
            >
              <option value="ALL">All Staff Members ({uniqueActors.length})</option>
              {uniqueActors.map((u) => (
                <option key={u.name} value={u.name}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-semibold text-[var(--color-muted)]">Reason:</span>
          {['ALL', 'RESTOCK', 'SALE', 'MANUAL_ADJUSTMENT'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReasonFilter(r)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                reasonFilter === r
                  ? 'bg-[var(--color-ink)] text-white shadow-2xs'
                  : 'bg-[var(--color-surface)] text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {r === 'ALL' ? 'All Operations' : r === 'RESTOCK' ? 'Restocks (+)' : r === 'SALE' ? 'Sales (-)' : 'Adjustments'}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger Movements Table */}
      <div className="rounded-3xl border border-[var(--color-line)] bg-white shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-20 text-center text-xs text-[var(--color-muted)]">
            <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[var(--color-forest)]" />
            Loading stock history...
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="py-16 text-center text-xs text-[var(--color-muted)]">
            <AlertCircle size={24} className="mx-auto mb-2 opacity-30" />
            <p className="font-bold text-[var(--color-ink)]">No stock movements recorded</p>
            <p className="mt-0.5">No stock intake, sales, or audits found for the selected period.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="border-b border-[var(--color-line)] bg-[var(--color-surface)]/70 text-[10px] uppercase font-bold text-[var(--color-muted)]">
                <tr>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Performed By</th>
                  <th className="py-3 px-4">Product / Item</th>
                  <th className="py-3 px-3">Operation</th>
                  <th className="py-3 px-3 text-right">Change</th>
                  <th className="py-3 px-3 text-right">Unit Cost</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Reference Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]/50">
                {filteredEntries.map((row) => {
                  const isPositive = row.change_qty > 0
                  const cfg = reasonConfig[row.reason] || { label: row.reason, style: 'bg-gray-100 text-gray-800' }
                  const actorKnown = Boolean(row.actor_name)
                  const rs = roleStyles[row.actor_role] || unknownRoleStyle
                  const isMe = actorKnown && user?.id && row.actor_id === user.id
                  return (
                    <tr key={row.id} className="hover:bg-[var(--color-surface)]/50 transition">
                      <td className="py-3 px-4 whitespace-nowrap text-[var(--color-muted)] font-mono text-[11px]">
                        {new Date(row.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[10px] shrink-0 shadow-2xs ${rs.avatar}`}>
                            {actorKnown ? row.actor_name.slice(0, 2).toUpperCase() : <User size={12} />}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`font-bold text-xs truncate max-w-[140px] ${actorKnown ? 'text-[var(--color-ink)]' : 'text-[var(--color-muted)] italic'}`}>
                                {row.actor_name || UNKNOWN_ACTOR}
                              </span>
                              {row.actor_role && (
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider ${rs.badge}`}>
                                  {row.actor_role}
                                </span>
                              )}
                              {row.actor_removed && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-slate-200 text-slate-700 border border-slate-300">
                                  Archived Staff
                                </span>
                              )}
                              {isMe && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-[var(--color-ink)] text-white">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--color-muted)] truncate max-w-[180px] font-mono">
                              {row.actor_email || (actorKnown ? '' : 'Actor not captured for this entry')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[var(--color-ink)] text-xs truncate max-w-[200px]">
                          {row.product_name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-muted)]">{row.sku}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${cfg.style}`}>
                          {cfg.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <span
                          className={`font-mono font-extrabold text-xs px-2 py-0.5 rounded-md ${
                            isPositive ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                          }`}
                        >
                          {isPositive ? `+${row.change_qty}` : row.change_qty}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap font-mono text-[var(--color-ink)] font-semibold">
                        {money(row.unit_cost, currency)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[var(--color-ink)] font-medium">
                        {row.branch_name ? (
                          <span className="flex items-center gap-1">
                            <Building2 size={12} className="text-emerald-700" />
                            <span>{row.branch_name}</span>
                          </span>
                        ) : (
                          <span className="text-[var(--color-muted)]">Global / All</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-muted)] truncate max-w-[180px]">
                        {row.note || row.reference_id || '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
