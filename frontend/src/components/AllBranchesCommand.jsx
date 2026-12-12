import { useEffect, useState, useCallback } from 'react'
import {
  Building2,
  TrendingUp,
  ArrowRightLeft,
  Radio,
  Clock,
  Package,
  Users,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Send,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  Sliders,
  DollarSign,
  Activity,
  Layers,
  LayoutGrid,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { useBranch } from '../context/BranchContext'
import { useStore } from '../context/StoreContext'
import clsx from 'clsx'
import StoreBlocksWalkthrough from './StoreBlocksWalkthrough'

export default function AllBranchesCommand({ onSelectBranch }) {
  const { selectBranch } = useBranch()
  const { settings } = useStore()
  const currency = settings?.currency || 'GHS'

  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('FLEET_MATRIX') // 'FLEET_MATRIX' | 'TRANSFER' | 'BROADCAST' | 'LIVE_FEED'
  const [branchViewMode, setBranchViewMode] = useState('WALKTHROUGH') // 'WALKTHROUGH' | 'GRID'

  // Transfer Form State
  const [fromBranchId, setFromBranchId] = useState('')
  const [toBranchId, setToBranchId] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [transferQty, setTransferQty] = useState('1')
  const [transferNotes, setTransferNotes] = useState('')
  const [transferLoading, setTransferLoading] = useState(false)
  const [transferSuccess, setTransferSuccess] = useState('')
  const [transferError, setTransferError] = useState('')

  // Broadcast Form State
  const [broadcastTitle, setBroadcastTitle] = useState('')
  const [broadcastMessage, setBroadcastMessage] = useState('')
  const [broadcastPriority, setBroadcastPriority] = useState('NORMAL')
  const [broadcastLoading, setBroadcastLoading] = useState(false)
  const [broadcastSuccess, setBroadcastSuccess] = useState('')
  const [broadcastError, setBroadcastError] = useState('')

  const fetchOverview = useCallback(async () => {
    try {
      const res = await api('/branches/consolidated-overview')
      setData(res)
      setError('')
      if (res.branches?.length >= 2) {
        if (!fromBranchId) setFromBranchId(res.branches[0].id)
        if (!toBranchId) setToBranchId(res.branches[1].id)
      }
    } catch (err) {
      setError(err.message || 'Failed to load consolidated branches overview')
    } finally {
      setLoading(false)
    }
  }, [fromBranchId, toBranchId])

  useEffect(() => {
    fetchOverview()
    const timer = setInterval(fetchOverview, 10000)
    return () => clearInterval(timer)
  }, [fetchOverview])

  // Handle Transfer Submit
  async function handleTransferSubmit(e) {
    e.preventDefault()
    setTransferError('')
    setTransferSuccess('')

    if (!fromBranchId || !toBranchId || !selectedProductId) {
      setTransferError('Please select source branch, destination branch, and product')
      return
    }

    if (fromBranchId === toBranchId) {
      setTransferError('Source and destination branches must be different')
      return
    }

    setTransferLoading(true)
    try {
      const res = await api('/branches/inter-branch-transfer', {
        method: 'POST',
        body: {
          fromBranchId,
          toBranchId,
          productId: selectedProductId,
          qty: parseInt(transferQty, 10),
          notes: transferNotes,
        },
      })
      setTransferSuccess(res.message || 'Stock transfer executed successfully!')
      setTransferNotes('')
      setTransferQty('1')
      fetchOverview()
    } catch (err) {
      setTransferError(err.message || 'Transfer failed')
    } finally {
      setTransferLoading(false)
    }
  }

  // Handle Broadcast Submit
  async function handleBroadcastSubmit(e) {
    e.preventDefault()
    setBroadcastError('')
    setBroadcastSuccess('')

    if (!broadcastMessage.trim()) {
      setBroadcastError('Broadcast message cannot be empty')
      return
    }

    setBroadcastLoading(true)
    try {
      const res = await api('/branches/broadcast', {
        method: 'POST',
        body: {
          title: broadcastTitle.trim() || 'Notice from HQ',
          message: broadcastMessage.trim(),
          priority: broadcastPriority,
        },
      })
      setBroadcastSuccess(res.message || 'Broadcast transmitted to all branch terminals!')
      setBroadcastTitle('')
      setBroadcastMessage('')
    } catch (err) {
      setBroadcastError(err.message || 'Failed to transmit broadcast')
    } finally {
      setBroadcastLoading(false)
    }
  }

  const branches = data?.branches || []
  const totals = data?.totals || {}
  const recentSales = data?.recentSales || []
  const transferrableProducts = data?.transferrableProducts || []

  // Filter transferrable products belonging to the selected source branch
  const availableSourceProducts = transferrableProducts.filter(
    (p) => !p.branch_id || p.branch_id === fromBranchId
  )
  const selectedProductObj = transferrableProducts.find((p) => p.id === selectedProductId)

  return (
    <div className="space-y-6">
      {/* Top Multi-Branch Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/20 p-6 sm:p-7 shadow-2xl text-white">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-xs font-semibold uppercase tracking-wider mb-2">
              <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
              Consolidated Fleet Console • {branches.length} Active Branches
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
              All Branches Command Center
            </h1>
            <p className="text-slate-300 text-sm mt-1.5 max-w-2xl leading-relaxed">
              Unified cross-branch operations plane. Monitor consolidated sales, execute inter-branch inventory rebalancing, transmit multi-branch broadcasts, and drill down into branch terminals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={fetchOverview}
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-2 transition"
            >
              <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} />
              Sync Fleet Data
            </button>
          </div>
        </div>

        {/* Global Financial Rollup Ribbon (All Cedis GH₵) */}
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-800/80">
          <div className="rounded-xl bg-slate-950/50 border border-slate-800/80 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Today&apos;s Fleet Revenue</div>
            <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 font-mono mt-0.5">
              {money(totals.today_revenue || 0, 'GHS')}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              <strong className="text-slate-200">{totals.today_transactions || 0}</strong> transactions today
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/50 border border-slate-800/80 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">All-Time Fleet Volume</div>
            <div className="text-xl sm:text-2xl font-extrabold text-white font-mono mt-0.5">
              {money(totals.all_time_revenue || 0, 'GHS')}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              <strong className="text-slate-200">{totals.all_time_transactions || 0}</strong> total sales
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/50 border border-slate-800/80 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Active Branch Outlets</div>
            <div className="text-xl sm:text-2xl font-extrabold text-indigo-300 font-mono mt-0.5">
              {branches.length} <span className="text-xs font-sans text-slate-400 font-normal">Units</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              100% online & connected
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/50 border border-slate-800/80 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total Assigned Staff</div>
            <div className="text-xl sm:text-2xl font-extrabold text-amber-300 font-mono mt-0.5">
              {branches.reduce((acc, b) => acc + (b.staff_count || 0), 0)} <span className="text-xs font-sans text-slate-400 font-normal">Staff</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Cross-branch operational team
            </div>
          </div>
        </div>
      </div>

      {/* Operation Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          onClick={() => setActiveTab('FLEET_MATRIX')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2',
            activeTab === 'FLEET_MATRIX'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
          )}
        >
          <Building2 className="w-3.5 h-3.5" />
          Branch Fleet Matrix ({branches.length})
        </button>

        <button
          onClick={() => setActiveTab('TRANSFER')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2',
            activeTab === 'TRANSFER'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
          )}
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          Inter-Branch Stock Transfer
        </button>

        <button
          onClick={() => setActiveTab('BROADCAST')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2',
            activeTab === 'BROADCAST'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
          )}
        >
          <Radio className="w-3.5 h-3.5" />
          Cross-Branch Broadcast
        </button>

        <button
          onClick={() => setActiveTab('LIVE_FEED')}
          className={clsx(
            'px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2',
            activeTab === 'LIVE_FEED'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
          )}
        >
          <Clock className="w-3.5 h-3.5" />
          Live Fleet Sales Stream
        </button>
      </div>

      {/* TAB 1: FLEET MATRIX */}
      {activeTab === 'FLEET_MATRIX' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setBranchViewMode('WALKTHROUGH')}
                className={clsx(
                  'px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer',
                  branchViewMode === 'WALKTHROUGH'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>3D Blocks</span>
              </button>
              <button
                type="button"
                onClick={() => setBranchViewMode('GRID')}
                className={clsx(
                  'px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer',
                  branchViewMode === 'GRID'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Grid</span>
              </button>
            </div>
          </div>

          {branchViewMode === 'WALKTHROUGH' ? (
            <div className="rounded-2xl bg-[#e6f4ff] border border-[#bae0ff] overflow-hidden shadow-xl">
              <StoreBlocksWalkthrough
                items={branches}
                variant="light"
                emptyTitle="No branches found"
                emptySubtitle="No active branches are registered in this store yet."
                getKey={(b) => b.id}
                getTitle={(b) => b.name}
                getSubtitle={(b) => b.location || 'Primary Location'}
                getBadge={() => ({ label: 'Active', tone: 'emerald', pulse: true })}
                getPrimaryMetric={(b) => ({
                  label: "Today's Revenue",
                  value: money(b.today_revenue || 0, 'GHS'),
                  sub: `${b.today_sales_count || 0} sales today`,
                })}
                getSecondaryMetric={(b) => ({
                  label: 'All-Time Revenue',
                  value: money(b.total_revenue || 0, 'GHS'),
                  sub: `${b.staff_count || 0} staff • ${b.product_count || 0} items`,
                })}
                onOpenItem={(b) => {
                  selectBranch(b)
                  if (onSelectBranch) onSelectBranch(b)
                }}
                openLabel="Enter Branch Context"
                onExit={() => setBranchViewMode('GRID')}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {branches.map((b, idx) => (
              <div
                key={b.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:shadow-md transition relative flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center font-bold text-sm">
                        {idx + 1}
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 dark:text-white text-sm line-clamp-1">{b.name}</h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{b.location || 'Primary Location'}</p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      Active
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 my-4">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Today&apos;s Revenue</div>
                      <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                        {money(b.today_revenue || 0, 'GHS')}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{b.today_sales_count || 0} sales today</div>
                    </div>

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">All-Time Revenue</div>
                      <div className="text-base font-extrabold text-slate-900 dark:text-white font-mono mt-0.5">
                        {money(b.total_revenue || 0, 'GHS')}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{b.total_sales_count || 0} sales total</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3 mb-4">
                    <span className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-indigo-400" /> {b.staff_count || 0} Staff Members
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-amber-400" /> {b.product_count || 0} Inventory Items
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    onClick={() => {
                      selectBranch(b)
                      if (onSelectBranch) onSelectBranch(b)
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-sm"
                  >
                    Enter Branch Context
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTER-BRANCH STOCK TRANSFER */}
      {activeTab === 'TRANSFER' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
            <div className="flex items-center gap-2.5 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                <ArrowRightLeft className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Inter-Branch Stock Transfer Engine</h2>
                <p className="text-xs text-slate-500">Move products securely between branches with automatic double-entry inventory audit</p>
              </div>
            </div>

            {transferSuccess && (
              <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {transferSuccess}
              </div>
            )}

            {transferError && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {transferError}
              </div>
            )}

            <form onSubmit={handleTransferSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Source Branch */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Source Branch (From)
                  </label>
                  <select
                    value={fromBranchId}
                    onChange={(e) => setFromBranchId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.location || 'Main'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Destination Branch */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Destination Branch (To)
                  </label>
                  <select
                    value={toBranchId}
                    onChange={(e) => setToBranchId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id} disabled={b.id === fromBranchId}>
                        {b.name} {b.id === fromBranchId ? '(Source)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Product Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Product to Transfer
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">-- Choose Product from Source Branch --</option>
                  {availableSourceProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (SKU: {p.sku}) — Available Stock: {p.stock_qty}
                    </option>
                  ))}
                </select>
              </div>

              {selectedProductObj && (
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 text-xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-indigo-900 dark:text-indigo-200">{selectedProductObj.name}</span>
                    <span className="text-slate-500 ml-2">Unit Price: {money(selectedProductObj.price, 'GHS')}</span>
                  </div>
                  <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {selectedProductObj.stock_qty} Units in Source Stock
                  </div>
                </div>
              )}

              {/* Quantity & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Units to Transfer
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={selectedProductObj?.stock_qty || 9999}
                    value={transferQty}
                    onChange={(e) => setTransferQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-mono font-bold"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Transfer Reason / Waybill Notes
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Stock rebalancing, high weekend demand..."
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={transferLoading || !selectedProductId}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white text-xs font-bold transition shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  {transferLoading ? 'Executing Cross-Branch Transfer…' : 'Execute Transfer Immediately'}
                </button>
              </div>
            </form>
          </div>

          {/* Quick Transfer Policy Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-500 uppercase tracking-wider mb-2">
                <ShieldCheck className="w-4 h-4" />
                Double-Entry Guarantees
              </div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm mb-3">Enterprise Transfer Protocols</h3>
              <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong>Zero Discrepancy:</strong> Stock is atomically deducted from source and credited to destination inside a single SQLite transaction.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong>Instant POS Availability:</strong> Transferred items become instantly scannable and sellable on the destination branch terminal.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong>Full Traceability:</strong> Immutable audit logs record the authorized user, source, destination, timestamp, and waybill notes.</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              Cross-Branch Waybill ID is generated automatically upon execution.
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CROSS-BRANCH BROADCAST */}
      {activeTab === 'BROADCAST' && (
        <div className="max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
          <div className="flex items-center gap-2.5 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Multi-Branch Announcement Broadcast</h2>
              <p className="text-xs text-slate-500">Dispatch instant notifications, promotions, or instructions to all branch cashiers</p>
            </div>
          </div>

          {broadcastSuccess && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {broadcastSuccess}
            </div>
          )}

          {broadcastError && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {broadcastError}
            </div>
          )}

          <form onSubmit={handleBroadcastSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Notice Title / Subject
              </label>
              <input
                type="text"
                placeholder="e.g. Price sync update, Sunday shift schedule, Promo notice..."
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Priority Tier
              </label>
              <select
                value={broadcastPriority}
                onChange={(e) => setBroadcastPriority(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="NORMAL">Normal Priority (Standard Memo)</option>
                <option value="HIGH">High Priority (Urgent Directive)</option>
                <option value="EMERGENCY">Emergency / Immediate Alert</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Broadcast Content (Pushed to all branch POS terminals)
              </label>
              <textarea
                rows={4}
                placeholder="Enter details for all branch managers and cashiers..."
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={broadcastLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition shadow-md shadow-amber-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {broadcastLoading ? 'Transmitting to Terminals…' : 'Transmit Broadcast to All Branches'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: LIVE FLEET SALES STREAM */}
      {activeTab === 'LIVE_FEED' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                Live Multi-Branch Sales Stream
              </h2>
              <p className="text-xs text-slate-500">Real-time transactions across all branch terminals</p>
            </div>
            <span className="text-xs text-slate-400 font-mono">Last 25 transactions</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-semibold text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Transaction ID</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Cashier</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentSales.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-6 text-center text-slate-400">
                      No transactions recorded today across branches.
                    </td>
                  </tr>
                ) : (
                  recentSales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4 font-mono font-medium text-slate-700 dark:text-slate-300">
                        #{s.id.slice(0, 8)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-indigo-600 dark:text-indigo-400">
                        {s.branch_name}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {s.cashier_name}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {money(s.total, 'GHS')}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {s.payment_method || 'CASH'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-[11px]">
                        {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
