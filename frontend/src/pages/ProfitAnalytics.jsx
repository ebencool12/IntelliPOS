import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  TrendingUp, TrendingDown, DollarSign, Package, BarChart3,
  ChevronDown, ChevronUp, ArrowUpRight, Calendar, RefreshCw,
  ShoppingCart, AlertTriangle, Award, Info, WifiOff, Database,
  Radio, CheckCircle2,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { useStore } from '../context/StoreContext'
import { useAuth } from '../context/AuthContext'
import { getLocalProfitAnalytics, mergeOfflineIntoOnlineProfitAnalytics } from '../lib/offlineDb'

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'year', label: 'This Year' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom Range' },
]

function getDateRange(period) {
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  switch (period) {
    case 'today':
      return { from: today, to: today }
    case 'week': {
      const d = new Date(now)
      d.setDate(d.getDate() - 6)
      return { from: d.toISOString().slice(0, 10), to: today }
    }
    case 'month': {
      const d = new Date(now.getFullYear(), now.getMonth(), 1)
      return { from: d.toISOString().slice(0, 10), to: today }
    }
    case 'year': {
      return { from: `${now.getFullYear()}-01-01`, to: today }
    }
    case 'all': {
      return { from: null, to: null, all: true }
    }
    default:
      return { from: today, to: today }
  }
}

function StatCard({ label, value, sub, icon, colorClass, trend }) {
  return (
    <div className={`rounded-3xl border bg-white p-5 shadow-sm flex flex-col gap-3 ${colorClass || 'border-[var(--color-line)]'}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">{label}</span>
        <div className={`h-9 w-9 rounded-2xl flex items-center justify-center ${colorClass ? '' : 'bg-[var(--color-surface)]'}`}>
          {icon}
        </div>
      </div>
      <div>
        <div className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)] leading-none">{value}</div>
        {sub && <div className="text-xs text-[var(--color-muted)] mt-1">{sub}</div>}
      </div>
      {trend !== undefined && (
        <div className={`flex items-center gap-1 text-xs font-bold ${trend >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
          {trend >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
          <span>{Math.abs(trend).toFixed(1)}% margin</span>
        </div>
      )}
    </div>
  )
}

export default function ProfitAnalytics() {
  const { settings } = useStore()
  const auth = useAuth()
  const user = auth?.user
  const shopId = user?.shop_id || (typeof localStorage !== 'undefined' ? (localStorage.getItem('intellipos_active_shop_id') || 'shop-idol-mart') : 'shop-idol-mart')
  const currency = settings?.currency || 'GHS'

  const [period, setPeriod] = useState('today')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [overview, setOverview] = useState(null)
  const [breakdown, setBreakdown] = useState([])
  const [trend, setTrend] = useState([])

  const [sortField, setSortField] = useState('totalProfit')
  const [sortDir, setSortDir] = useState('desc')
  const [expandedItem, setExpandedItem] = useState(null)
  const [trendPeriod, setTrendPeriod] = useState('day')

  // Offline status & ledger states
  const [isOfflineLedger, setIsOfflineLedger] = useState(!navigator.onLine)
  const [offlineTransactionCount, setOfflineTransactionCount] = useState(0)

  const dateRange = useMemo(() => {
    if (period === 'custom') {
      return {
        from: customFrom || new Date().toISOString().slice(0, 10),
        to: customTo || new Date().toISOString().slice(0, 10),
      }
    }
    return getDateRange(period)
  }, [period, customFrom, customTo])

  const trendGrouping = period === 'today' ? 'day' : period === 'week' ? 'day' : period === 'month' ? 'day' : 'month'

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const q = period === 'all'
        ? 'range=all'
        : `from=${dateRange.from}&to=${dateRange.to}`

      // 1. Fetch local offline analytics directly from IndexedDB
      let localData = null
      try {
        localData = await getLocalProfitAnalytics(shopId, dateRange, trendGrouping)
      } catch (idbErr) {
        console.warn('Could not read local offline profit analytics:', idbErr)
      }

      let onlineSuccess = false
      let ov = null
      let bd = null
      let tr = null

      // 2. If online, attempt to fetch cloud analytics
      if (navigator.onLine) {
        try {
          const [ovRes, bdRes, trRes] = await Promise.all([
            api(`/analytics/profit-overview?${q}`),
            api(`/analytics/profit-breakdown?${q}&detail=true`),
            api(`/analytics/profit-trend?${q}&period=${trendGrouping}`),
          ])
          ov = ovRes
          bd = bdRes
          tr = trRes
          onlineSuccess = true
        } catch (netErr) {
          console.warn('Cloud analytics fetch failed (offline/unreachable), falling back to offline IndexedDB ledger:', netErr)
          onlineSuccess = false
        }
      }

      // 3. Reconcile online vs offline data
      if (onlineSuccess && ov) {
        // If there are unsynced local offline sales, fold them into the online data
        if (localData?.unsyncedSales && localData.unsyncedSales.length > 0) {
          const merged = mergeOfflineIntoOnlineProfitAnalytics(
            { overview: ov, breakdown: bd?.items || [], trend: tr?.trend || [] },
            localData.unsyncedSales,
            dateRange,
            trendGrouping
          )
          setOverview(merged.overview)
          setBreakdown(merged.breakdown)
          setTrend(merged.trend)
          setIsOfflineLedger(false)
          setOfflineTransactionCount(localData.unsyncedSales.length)
        } else {
          setOverview(ov)
          setBreakdown(bd?.items || [])
          setTrend(tr?.trend || [])
          setIsOfflineLedger(false)
          setOfflineTransactionCount(0)
        }
      } else {
        // Pure offline mode or cloud server offline: Use local IndexedDB transactions
        if (localData?.overview) {
          setOverview(localData.overview)
          setBreakdown(localData.breakdown || [])
          setTrend(localData.trend || [])
          setIsOfflineLedger(true)
          setOfflineTransactionCount(localData.totalSalesCount || 0)
        } else {
          setOverview({
            totalRevenue: 0,
            totalCost: 0,
            totalProfit: 0,
            profitMargin: '0.0',
            transactionCount: 0,
            totalUnitsSold: 0,
          })
          setBreakdown([])
          setTrend([])
          setIsOfflineLedger(true)
          setOfflineTransactionCount(0)
        }
      }
    } catch (e) {
      console.error('Profit analytics load error:', e)
      // Fallback directly to local data
      try {
        const localData = await getLocalProfitAnalytics(shopId, dateRange, trendGrouping)
        if (localData?.overview) {
          setOverview(localData.overview)
          setBreakdown(localData.breakdown || [])
          setTrend(localData.trend || [])
          setIsOfflineLedger(true)
          setOfflineTransactionCount(localData.totalSalesCount || 0)
        } else {
          setError(e.message)
        }
      } catch {
        setError(e.message)
      }
    } finally {
      setLoading(false)
    }
  }, [period, dateRange, trendGrouping, shopId])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Instant reactive updates whenever a sale is recorded locally or online
  useEffect(() => {
    const handleRefresh = () => {
      loadData()
    }
    window.addEventListener('intellipos_sale_recorded', handleRefresh)
    window.addEventListener('intellipos_local_sale_recorded', handleRefresh)
    window.addEventListener('intellipos_sync_completed', handleRefresh)
    window.addEventListener('online', handleRefresh)
    window.addEventListener('offline', handleRefresh)

    return () => {
      window.removeEventListener('intellipos_sale_recorded', handleRefresh)
      window.removeEventListener('intellipos_local_sale_recorded', handleRefresh)
      window.removeEventListener('intellipos_sync_completed', handleRefresh)
      window.removeEventListener('online', handleRefresh)
      window.removeEventListener('offline', handleRefresh)
    }
  }, [loadData])

  const sorted = useMemo(() => {
    return [...breakdown].sort((a, b) => {
      const av = Number(a[sortField]) || 0
      const bv = Number(b[sortField]) || 0
      return sortDir === 'desc' ? bv - av : av - bv
    })
  }, [breakdown, sortField, sortDir])

  function toggleSort(field) {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortField(field)
      setSortDir('desc')
    }
  }

  const SortIcon = ({ field }) =>
    sortField === field
      ? sortDir === 'desc' ? <ChevronDown size={13} /> : <ChevronUp size={13} />
      : null

  const maxTrendProfit = Math.max(...trend.map((t) => Number(t.profit)), 1)
  const maxTrendRevenue = Math.max(...trend.map((t) => Number(t.revenue)), 1)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-line)] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-6 w-6 text-[var(--color-forest)]" />
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)]">
              Profit Analytics
            </h1>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-[var(--color-muted)]">
            Gross profit per unit · itemized breakdown · daily/weekly/monthly/yearly reporting
          </p>
        </div>
        <button onClick={loadData} disabled={loading}
          className="flex items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-white px-4 py-2 text-sm font-bold text-[var(--color-ink)] shadow-sm hover:bg-[var(--color-surface)] transition disabled:opacity-50">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Period Selector */}
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <button key={p.key} onClick={() => setPeriod(p.key)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              period === p.key
                ? 'bg-[var(--color-forest)] text-white shadow-md'
                : 'bg-white border border-[var(--color-line)] text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:border-[var(--color-forest)]/40'
            }`}>
            {p.label}
          </button>
        ))}
      </div>

      {/* Custom Date Range */}
      {period === 'custom' && (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-white p-4">
          <Calendar size={16} className="text-[var(--color-muted)] shrink-0" />
          <div className="flex items-center gap-2 flex-wrap">
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition" />
            <span className="text-xs text-[var(--color-muted)] font-bold">to</span>
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition" />
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle size={14} /> {error}
        </div>
      )}

      {/* Offline and Hybrid status badges */}
      {isOfflineLedger && (
        <div className="rounded-3xl bg-amber-500/10 border border-amber-500/30 p-4 text-xs font-semibold text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-2xl bg-amber-500/20 flex items-center justify-center text-amber-700 shrink-0">
              <WifiOff size={18} />
            </div>
            <div>
              <div className="font-bold flex items-center gap-2 text-amber-950 text-sm">
                <span>Offline Terminal Ledger Active</span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/20 text-amber-900 border border-amber-500/30">
                  {offlineTransactionCount} local sale{offlineTransactionCount === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-[11px] text-amber-800 font-normal mt-0.5">
                Gross profit, cost of goods, and per-unit margins are reflecting live from sales recorded on this device.
              </p>
            </div>
          </div>
          <span className="self-start sm:self-auto text-[10px] font-mono font-bold uppercase tracking-wider text-amber-800 bg-white/80 px-2.5 py-1 rounded-xl border border-amber-300 shrink-0">
            Encrypted Local DB
          </span>
        </div>
      )}

      {!isOfflineLedger && offlineTransactionCount > 0 && (
        <div className="rounded-3xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-xs font-semibold text-emerald-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-700 shrink-0">
              <Database size={18} />
            </div>
            <div>
              <div className="font-bold flex items-center gap-2 text-emerald-950 text-sm">
                <span>Hybrid Live Ledger</span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-500/20 text-emerald-900 border border-emerald-500/30">
                  +{offlineTransactionCount} pending offline sale{offlineTransactionCount === 1 ? '' : 's'} merged
                </span>
              </div>
              <p className="text-[11px] text-emerald-800 font-normal mt-0.5">
                Your Gross Profit metrics combine cloud analytics with new offline sales waiting to sync.
              </p>
            </div>
          </div>
          <span className="self-start sm:self-auto text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800 bg-white/80 px-2.5 py-1 rounded-xl border border-emerald-300 shrink-0">
            Real-Time Sync Ready
          </span>
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Revenue"
          value={overview ? money(overview.totalRevenue, currency) : '—'}
          sub={`${overview?.transactionCount || 0} transactions`}
          icon={<DollarSign size={18} className="text-blue-600" />}
          colorClass="border-blue-100 bg-gradient-to-br from-blue-50 to-white"
        />
        <StatCard
          label="Total Cost"
          value={overview ? money(overview.totalCost, currency) : '—'}
          sub={`${overview?.totalUnitsSold || 0} units sold`}
          icon={<ShoppingCart size={18} className="text-orange-600" />}
          colorClass="border-orange-100 bg-gradient-to-br from-orange-50 to-white"
        />
        <StatCard
          label="Gross Profit"
          value={overview ? money(overview.totalProfit, currency) : '—'}
          sub="Revenue minus cost of goods"
          icon={<TrendingUp size={18} className="text-emerald-600" />}
          colorClass="border-emerald-100 bg-gradient-to-br from-emerald-50 to-white"
          trend={overview?.profitMargin}
        />
        <StatCard
          label="Profit Margin"
          value={overview ? `${overview.profitMargin}%` : '—'}
          sub="(Profit / Revenue) × 100"
          icon={<Award size={18} className="text-purple-600" />}
          colorClass="border-purple-100 bg-gradient-to-br from-purple-50 to-white"
        />
      </div>

      {/* Trend Chart */}
      {trend.length > 0 && (
        <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-display text-base font-bold text-[var(--color-ink)]">Revenue vs Profit Trend</h2>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue-500 inline-block" /> Revenue</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" /> Profit</span>
            </div>
          </div>
          <div className="relative h-40 flex items-end gap-1.5 overflow-x-auto pb-2">
            {trend.map((t, i) => {
              const revPct = Math.max((Number(t.revenue) / maxTrendRevenue) * 100, 2)
              const profPct = Math.max((Number(t.profit) / maxTrendRevenue) * 100, 1)
              return (
                <div key={i} className="group flex flex-col items-center gap-0.5 shrink-0" style={{ width: `${Math.max(100 / trend.length, 28)}%` }}>
                  <div className="relative flex items-end gap-0.5 w-full justify-center" style={{ height: 120 }}>
                    {/* Revenue bar */}
                    <div
                      className="w-[45%] rounded-t-lg bg-blue-400/60 transition-all duration-500 hover:bg-blue-500"
                      style={{ height: `${revPct}%` }}
                      title={`Revenue: ${money(t.revenue, currency)}`}
                    />
                    {/* Profit bar */}
                    <div
                      className="w-[45%] rounded-t-lg bg-emerald-500 transition-all duration-500 hover:bg-emerald-600"
                      style={{ height: `${profPct}%` }}
                      title={`Profit: ${money(t.profit, currency)}`}
                    />
                  </div>
                  <span className="text-[10px] text-[var(--color-muted)] text-center truncate w-full px-1">{t.period}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Per-Item Profit Breakdown Table */}
      <div className="rounded-3xl border border-[var(--color-line)] bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-line)]/60">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--color-ink)]">
              Per-Item Profit Breakdown
            </h2>
            <p className="text-[11px] text-[var(--color-muted)] mt-0.5">
              Every product sold in the selected period — with gross profit per unit
            </p>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
            <Info size={12} /> Click any row to expand
          </div>
        </div>

        {loading && (
          <div className="flex items-center justify-center h-24 text-xs text-[var(--color-muted)]">Loading breakdown…</div>
        )}

        {!loading && sorted.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center text-[var(--color-muted)]">
            <Package className="h-8 w-8 opacity-30 mb-2" />
            <p className="text-sm font-semibold text-[var(--color-ink)]">No sales data for this period</p>
            <p className="text-xs mt-1">Try selecting a different date range.</p>
          </div>
        )}

        {!loading && sorted.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase font-bold text-[var(--color-muted)] border-b border-[var(--color-line)]/50 bg-[var(--color-surface)]/40">
                <tr>
                  <th className="px-5 py-3 font-bold">Product</th>
                  <th className="px-4 py-3 font-bold hidden sm:table-cell">Category</th>
                  <th className="px-4 py-3 font-bold text-right cursor-pointer hover:text-[var(--color-ink)]" onClick={() => toggleSort('totalQty')}>
                    <span className="flex items-center justify-end gap-0.5">Units <SortIcon field="totalQty" /></span>
                  </th>
                  <th className="px-4 py-3 font-bold text-right hidden md:table-cell">Sell Price</th>
                  <th className="px-4 py-3 font-bold text-right hidden md:table-cell">Cost Price</th>
                  <th className="px-4 py-3 font-bold text-right cursor-pointer hover:text-[var(--color-ink)]" onClick={() => toggleSort('grossProfitPerUnit')}>
                    <span className="flex items-center justify-end gap-0.5">GP/Unit <SortIcon field="grossProfitPerUnit" /></span>
                  </th>
                  <th className="px-4 py-3 font-bold text-right cursor-pointer hover:text-[var(--color-ink)]" onClick={() => toggleSort('totalRevenue')}>
                    <span className="flex items-center justify-end gap-0.5">Revenue <SortIcon field="totalRevenue" /></span>
                  </th>
                  <th className="px-4 py-3 font-bold text-right cursor-pointer hover:text-[var(--color-ink)]" onClick={() => toggleSort('totalProfit')}>
                    <span className="flex items-center justify-end gap-0.5">Profit <SortIcon field="totalProfit" /></span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]/40">
                {sorted.map((item, i) => {
                  const margin = Number(item.totalRevenue) > 0
                    ? ((Number(item.totalProfit) / Number(item.totalRevenue)) * 100).toFixed(1)
                    : '0.0'
                  const isExpanded = expandedItem === item.product_id
                  const isProfit = Number(item.grossProfitPerUnit) >= 0

                  return (
                    <>
                      <tr
                        key={item.product_id + i}
                        onClick={() => setExpandedItem(isExpanded ? null : item.product_id)}
                        className="hover:bg-[var(--color-surface)]/40 cursor-pointer transition"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <div className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center text-[9px] font-bold text-white ${
                              i === 0 ? 'bg-amber-500' : i === 1 ? 'bg-slate-400' : i === 2 ? 'bg-orange-400' : 'bg-[var(--color-forest)]'
                            }`}>
                              #{i + 1}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[var(--color-ink)] truncate max-w-[160px] sm:max-w-[240px]">{item.name}</div>
                              <div className="text-[10px] text-[var(--color-muted)] font-mono">{item.sku}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-muted)]">
                            {item.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-display font-extrabold text-[var(--color-ink)]">{item.totalQty}</td>
                        <td className="px-4 py-3 text-right hidden md:table-cell text-[var(--color-muted)]">{money(item.sellingPrice, currency)}</td>
                        <td className="px-4 py-3 text-right hidden md:table-cell text-[var(--color-muted)]">{money(item.costPrice, currency)}</td>
                        <td className="px-4 py-3 text-right">
                          <span className={`font-display font-extrabold text-sm ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {isProfit ? '+' : ''}{money(item.grossProfitPerUnit, currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[var(--color-ink)]">{money(item.totalRevenue, currency)}</td>
                        <td className="px-4 py-3 text-right">
                          <div>
                            <div className={`font-display font-extrabold text-sm ${Number(item.totalProfit) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {money(item.totalProfit, currency)}
                            </div>
                            <div className="text-[10px] text-[var(--color-muted)]">{margin}% margin</div>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${item.product_id}-exp`} className="bg-[var(--color-surface)]/30">
                          <td colSpan={8} className="px-5 pb-4 pt-2">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                              <div className="rounded-2xl bg-white border border-[var(--color-line)] p-3">
                                <div className="text-[10px] font-bold text-[var(--color-muted)] uppercase">Total Units</div>
                                <div className="font-display text-xl font-extrabold text-[var(--color-ink)] mt-0.5">{item.totalQty}</div>
                              </div>
                              <div className="rounded-2xl bg-white border border-[var(--color-line)] p-3">
                                <div className="text-[10px] font-bold text-[var(--color-muted)] uppercase">Total Revenue</div>
                                <div className="font-display text-lg font-extrabold text-blue-700 mt-0.5">{money(item.totalRevenue, currency)}</div>
                              </div>
                              <div className="rounded-2xl bg-white border border-[var(--color-line)] p-3">
                                <div className="text-[10px] font-bold text-[var(--color-muted)] uppercase">Total Cost</div>
                                <div className="font-display text-lg font-extrabold text-orange-700 mt-0.5">{money(item.totalCostValue, currency)}</div>
                              </div>
                              <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3">
                                <div className="text-[10px] font-bold text-emerald-700 uppercase">Gross Profit</div>
                                <div className={`font-display text-lg font-extrabold mt-0.5 ${Number(item.totalProfit) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                  {money(item.totalProfit, currency)}
                                </div>
                              </div>
                            </div>
                            {/* Mini margin bar */}
                            <div className="mt-3 px-1">
                              <div className="flex items-center justify-between text-[10px] text-[var(--color-muted)] mb-1">
                                <span>Profit Margin</span>
                                <span className="font-bold text-[var(--color-ink)]">{margin}%</span>
                              </div>
                              <div className="h-2 rounded-full bg-[var(--color-surface)] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all"
                                  style={{ width: `${Math.min(Math.max(Number(margin), 0), 100)}%` }}
                                />
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
              {/* Summary Footer */}
              {overview && (
                <tfoot className="border-t-2 border-[var(--color-line)] bg-[var(--color-surface)]/60">
                  <tr>
                    <td colSpan={2} className="px-5 py-3 font-bold text-xs text-[var(--color-ink)]">
                      TOTAL ({sorted.length} products)
                    </td>
                    <td className="px-4 py-3 text-right font-display font-extrabold text-[var(--color-ink)]">{overview.totalUnitsSold}</td>
                    <td colSpan={2} className="hidden md:table-cell" />
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3 text-right font-display font-extrabold text-blue-700">{money(overview.totalRevenue, currency)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-display font-extrabold text-sm text-emerald-600">{money(overview.totalProfit, currency)}</div>
                      <div className="text-[10px] text-[var(--color-muted)]">{overview.profitMargin}% avg margin</div>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
