import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts'
import {
  TrendingUp,
  DollarSign,
  ShoppingBag,
  Receipt,
  Smartphone,
  Banknote,
  AlertTriangle,
  Sparkles,
  Printer,
  RefreshCw,
  Award,
  Layers,
  Users as UsersIcon,
  Calendar,
  ArrowUpRight,
  Package,
  CheckCircle2,
  ChevronRight,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { printElement } from '../lib/print'
import { useStore } from '../context/StoreContext'
import { useAuth } from '../context/AuthContext'
import { getLocalProfitAnalytics } from '../lib/offlineDb'

const PIE_COLORS = ['#006994', '#0ea5e9', '#0284c7', '#38bdf8', '#004b6b']

export default function Dashboard() {
  const { settings } = useStore()
  const auth = useAuth()
  const user = auth?.user
  const shopId = user?.shop_id || (typeof localStorage !== 'undefined' ? (localStorage.getItem('intellipos_active_shop_id') || 'shop-idol-mart') : 'shop-idol-mart')
  const currency = settings?.currency || 'GHS'
  const today = new Date().toISOString().slice(0, 10)

  // Date Filters
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [datePreset, setDatePreset] = useState('today')
  const [eodDate, setEodDate] = useState(today)

  // Analytics Data States
  const [overview, setOverview] = useState(null)
  const [trend, setTrend] = useState([])
  const [top, setTop] = useState([])
  const [mix, setMix] = useState([])
  const [categorySales, setCategorySales] = useState([])
  const [cashierPerformance, setCashierPerformance] = useState([])
  const [lowStock, setLowStock] = useState([])
  const [eod, setEod] = useState(null)

  // Tab & UI States
  const [tab, setTab] = useState('overview') // 'overview' | 'breakdown' | 'eod'
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState('')

  // Handle Preset Changes
  function handlePresetChange(preset) {
    setDatePreset(preset)
    const now = new Date()
    const ymd = (d) => d.toISOString().slice(0, 10)

    if (preset === 'today') {
      setFrom(ymd(now))
      setTo(ymd(now))
    } else if (preset === 'yesterday') {
      const y = new Date(now)
      y.setDate(y.getDate() - 1)
      setFrom(ymd(y))
      setTo(ymd(y))
    } else if (preset === 'week') {
      const w = new Date(now)
      w.setDate(w.getDate() - 6)
      setFrom(ymd(w))
      setTo(ymd(now))
    } else if (preset === 'month') {
      const m = new Date(now.getFullYear(), now.getMonth(), 1)
      setFrom(ymd(m))
      setTo(ymd(now))
    } else if (preset === 'year') {
      setFrom(`${now.getFullYear()}-01-01`)
      setTo(ymd(now))
    } else if (preset === 'all') {
      setFrom('2020-01-01')
      setTo(ymd(now))
    }
  }

  async function loadData(showSpin = false) {
    if (showSpin) setIsRefreshing(true)
    const q = datePreset === 'all' ? 'range=all' : `from=${from}&to=${to}`
    try {
      if (navigator.onLine) {
        const [o, t, p, m, c, cp, l] = await Promise.all([
          api(`/analytics/overview?${q}`),
          api(`/analytics/sales-trend?${q}`),
          api(`/analytics/top-products?${q}`),
          api(`/analytics/payment-mix?${q}`),
          api(`/analytics/category-sales?${q}`),
          api(`/analytics/cashier-performance?${q}`),
          api('/analytics/low-stock'),
        ])
        setOverview(o)
        setTrend(t.trend || [])
        setTop(p.products || [])
        setMix(m.mix || [])
        setCategorySales(c.categories || [])
        setCashierPerformance(cp.cashiers || [])
        setLowStock(l.products || [])
        setError('')
      } else {
        throw new Error('Offline Mode')
      }
    } catch (e) {
      // Offline fallback: Compute overview & trend directly from local IndexedDB
      try {
        const dateRange = datePreset === 'all' ? { all: true } : { from, to }
        const local = await getLocalProfitAnalytics(shopId, dateRange, 'day')
        if (local?.overview) {
          setOverview((prev) => ({
            ...(prev || {}),
            totalSales: local.overview.totalRevenue,
            transactionCount: local.overview.transactionCount,
            averageTicket: local.overview.transactionCount > 0 ? (local.overview.totalRevenue / local.overview.transactionCount) : 0,
            grossProfit: local.overview.totalProfit,
            profitMargin: local.overview.profitMargin,
          }))
          if (local.trend?.length > 0) {
            setTrend(local.trend.map((t) => ({ bucket: t.period, sales: t.revenue, count: t.units })))
          }
          if (local.breakdown?.length > 0) {
            setTop(local.breakdown.slice(0, 5).map((b) => ({ name: b.name, revenue: b.totalRevenue, qty: b.totalQty })))
          }
          setError('')
        } else {
          setError(e.message)
        }
      } catch {
        setError(e.message)
      }
    } finally {
      if (showSpin) setIsRefreshing(false)
    }
  }

  async function loadEod() {
    try {
      const data = await api(`/analytics/end-of-day?date=${eodDate}`)
      setEod(data)
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    loadData()
    const id = setInterval(() => {
      loadData(false).catch(() => {})
    }, 4000)
    return () => clearInterval(id)
  }, [from, to])

  useEffect(() => {
    if (tab === 'eod') {
      loadEod()
    }
  }, [tab, eodDate])

  // Computed Totals & Metrics
  const totalRevenue = overview?.totalSales || 0
  const transactionCount = overview?.transactionCount || 0
  const averageTicket = overview?.averageTicket || 0
  const lowStockCount = overview?.lowStockCount || 0
  const outOfStockCount = overview?.outOfStockCount || 0
  const momoShare = overview?.momoShare || 0

  return (
    <div className="space-y-6">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER & CONTROLS BAR                                              */}
      {/* ========================================================================= */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--color-line)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)]">
              Sales & Performance Analytics
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 border border-emerald-200 shadow-2xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
              </span>
              Live Sync
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-[var(--color-muted)]">
            Real-time revenue metrics, hourly velocity, payment distribution, and cashier performance.
          </p>
        </div>

        {/* Tab Selector & Refresh Action */}
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          {/* Main Segmented Tabs */}
          <div className="flex max-w-full overflow-x-auto no-scrollbar rounded-2xl border border-[var(--color-line)] bg-white p-1 shadow-2xs">
            <button
              onClick={() => setTab('overview')}
              className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                tab === 'overview'
                  ? 'bg-[var(--color-forest)] text-white shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <TrendingUp size={14} />
              <span>Overview</span>
            </button>
            <button
              onClick={() => setTab('breakdown')}
              className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                tab === 'breakdown'
                  ? 'bg-[var(--color-forest)] text-white shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Layers size={14} />
              <span>Breakdown</span>
            </button>
            <button
              onClick={() => setTab('eod')}
              className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                tab === 'eod'
                  ? 'bg-[var(--color-forest)] text-white shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Receipt size={14} />
              <span>End-of-Day</span>
            </button>
            <Link
              to="/profit"
              className="shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition border border-emerald-200"
              title="View gross profit per unit and period profit breakdown"
            >
              <DollarSign size={14} className="text-emerald-700" />
              <span>Gross Profit Analysis</span>
              <ArrowUpRight size={12} className="text-emerald-700" />
            </Link>
          </div>

          {/* Manual Refresh Button */}
          <button
            onClick={() => loadData(true)}
            className="flex items-center justify-center p-2.5 rounded-2xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition"
            title="Refresh Analytics"
          >
            <RefreshCw size={15} className={isRefreshing ? 'animate-spin text-[var(--color-forest)]' : ''} />
          </button>
        </div>
      </div>

      {/* Date Presets Toolbar (When on Overview or Breakdown) */}
      {tab !== 'eod' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--color-surface)]/70 p-2.5 border border-[var(--color-line)]">
          {/* Quick Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['week', 'Last 7 Days'],
              ['month', 'This Month'],
              ['year', 'This Year'],
              ['all', 'All Time'],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => handlePresetChange(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  datePreset === key
                    ? 'bg-white text-[var(--color-forest-deep)] shadow-2xs border border-[var(--color-line)]'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-white/50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Custom Date Inputs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Custom:</span>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setDatePreset('custom')
                setFrom(e.target.value)
              }}
              className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1 text-xs outline-none focus:ring-1 focus:ring-[var(--color-forest)]"
            />
            <span className="text-xs text-[var(--color-muted)]">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setDatePreset('custom')
                setTo(e.target.value)
              }}
              className="rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1 text-xs outline-none focus:ring-1 focus:ring-[var(--color-forest)]"
            />
          </div>
        </div>
      )}

      {/* Global Error Banner */}
      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. TAB 1: EXECUTIVE LIVE OVERVIEW                                         */}
      {/* ========================================================================= */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Executive KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* Card 1: Gross Sales */}
            <div className="group rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-sm transition hover:shadow-md hover:border-[var(--color-forest)]/40 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-[var(--color-forest)]/5 rounded-bl-full pointer-events-none" />
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
                  Gross Revenue
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--color-forest)]/10 text-[var(--color-forest)]">
                  <DollarSign size={18} />
                </div>
              </div>
              <div className="mt-3 font-display text-3xl font-extrabold text-[var(--color-forest-deep)]">
                {money(totalRevenue, currency)}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                <span className="font-semibold text-emerald-700">MoMo share:</span>
                <span className="font-bold text-[var(--color-ink)]">{momoShare.toFixed(1)}%</span>
              </div>
            </div>

            {/* Card 2: Transactions Count */}
            <div className="group rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-sm transition hover:shadow-md hover:border-blue-400/40 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 rounded-bl-full pointer-events-none" />
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
                  Completed Sales
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <ShoppingBag size={18} />
                </div>
              </div>
              <div className="mt-3 font-display text-3xl font-extrabold text-[var(--color-ink)]">
                {transactionCount}
              </div>
              <div className="mt-2 text-xs text-[var(--color-muted)]">
                Orders processed in selected window
              </div>
            </div>

            {/* Card 3: Average Ticket */}
            <div className="group rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-sm transition hover:shadow-md hover:border-amber-400/40 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-bl-full pointer-events-none" />
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
                  Average Ticket
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                  <Receipt size={18} />
                </div>
              </div>
              <div className="mt-3 font-display text-3xl font-extrabold text-[var(--color-amber)]">
                {money(averageTicket, currency)}
              </div>
              <div className="mt-2 text-xs text-[var(--color-muted)]">
                Average spend per customer order
              </div>
            </div>

            {/* Card 4: Inventory Health */}
            <Link
              to="/products"
              className="group rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-sm transition hover:shadow-md hover:border-rose-400/40 relative overflow-hidden block"
            >
              <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/5 rounded-bl-full pointer-events-none" />
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
                  Inventory Alerts
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <AlertTriangle size={18} />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <div className="font-display text-3xl font-extrabold text-rose-600">
                  {lowStockCount}
                </div>
                <span className="text-xs font-semibold text-[var(--color-muted)]">low stock</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs font-semibold text-rose-700 group-hover:underline">
                <span>{outOfStockCount > 0 ? `${outOfStockCount} out of stock` : 'Restock Catalogue'}</span>
                <ArrowUpRight size={14} />
              </div>
            </Link>
          </div>

          {/* AI / Smart Operational Insights Banner */}
          {overview?.insights?.length > 0 && (
            <div className="rounded-3xl border border-[var(--color-forest)]/25 bg-gradient-to-r from-[var(--color-forest)]/10 via-[var(--color-forest)]/5 to-transparent p-5 sm:p-6 shadow-xs">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="h-5 w-5 text-[var(--color-forest)]" />
                <h2 className="font-display text-base sm:text-lg font-bold text-[var(--color-forest-deep)]">
                  Smart Business Insights & Highlights
                </h2>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {overview.insights.map((insight, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-2xl bg-white/90 p-3.5 text-xs font-semibold text-[var(--color-ink)] border border-[var(--color-line)]/50 shadow-2xs backdrop-blur-xs"
                  >
                    <CheckCircle2 size={15} className="text-[var(--color-forest)] shrink-0 mt-0.5" />
                    <span>{insight}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Charts Row: Hourly Revenue Area Chart + Payment Mix Donut */}
          <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            {/* 1. Hourly Sales Trend */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Hourly Sales Velocity
                  </h2>
                  <p className="text-xs text-[var(--color-muted)]">
                    Revenue & transaction frequency timeline
                  </p>
                </div>
                <div className="text-xs font-bold text-[var(--color-forest)] bg-[var(--color-forest)]/10 px-3 py-1 rounded-xl">
                  {trend.length} Active Intervals
                </div>
              </div>

              <div className="h-72 w-full">
                {trend.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center text-[var(--color-muted)]">
                    <Calendar className="h-8 w-8 opacity-40 mb-1" />
                    <p className="text-xs font-semibold">No sales recorded for this period</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trend} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                      <defs>
                        <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#006994" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#006994" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#e8f4fc" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="hour" tick={{ fill: '#4a6b82', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#4a6b82', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (active && payload && payload.length) {
                            return (
                              <div className="rounded-2xl border border-[var(--color-line)] bg-white p-3 shadow-xl text-xs">
                                <div className="font-bold text-[var(--color-muted)] font-mono mb-1">{label}</div>
                                <div className="font-display text-sm font-extrabold text-[var(--color-forest-deep)]">
                                  {money(payload[0].value, currency)}
                                </div>
                                <div className="text-[10px] text-[var(--color-muted)] mt-0.5">
                                  {payload[0].payload.count} transactions
                                </div>
                              </div>
                            )
                          }
                          return null
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="total"
                        stroke="#006994"
                        fill="url(#salesGrad)"
                        strokeWidth={3}
                        dot={{ r: 3, fill: '#006994', strokeWidth: 2, stroke: '#fff' }}
                        activeDot={{ r: 6, fill: '#004b6b' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 2. Payment Mix Donut */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Payment Mix
                  </h2>
                  <span className="text-xs text-[var(--color-muted)]">By Method</span>
                </div>
                <p className="text-xs text-[var(--color-muted)]">
                  Breakdown between Cash and Mobile Money
                </p>
              </div>

              <div className="h-56 w-full my-2">
                {mix.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center text-[var(--color-muted)]">
                    <Smartphone className="h-8 w-8 opacity-40 mb-1" />
                    <p className="text-xs font-semibold">No payments recorded</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={mix}
                        dataKey="amount"
                        nameKey="method"
                        innerRadius={60}
                        outerRadius={85}
                        paddingAngle={4}
                      >
                        {mix.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v) => [money(v, currency), 'Revenue']}
                        contentStyle={{
                          borderRadius: '16px',
                          border: '1px solid #cfd8d2',
                          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Payment Mix Legend Details */}
              <div className="space-y-2 pt-3 border-t border-[var(--color-line)]/60">
                {mix.map((m, i) => {
                  const sharePct = totalRevenue > 0 ? (m.amount / totalRevenue) * 100 : 0
                  return (
                    <div key={m.method} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full shrink-0 shadow-2xs"
                          style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                        />
                        <span className="font-semibold text-[var(--color-ink)]">{m.method}</span>
                        <span className="text-[10px] text-[var(--color-muted)] font-mono">({m.count} tx)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--color-muted)]">
                          {sharePct.toFixed(1)}%
                        </span>
                        <span className="font-bold text-[var(--color-ink)]">{money(m.amount, currency)}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Performance Leaderboards: Top Products & Low Stock */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Top Products Leaderboard */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-[var(--color-amber)]" />
                  <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Top Selling Products
                  </h2>
                </div>
                <span className="text-xs text-[var(--color-muted)] font-semibold">By Revenue</span>
              </div>

              <div className="space-y-3">
                {top.length === 0 && (
                  <p className="text-xs text-[var(--color-muted)] text-center py-8">
                    No product sales recorded yet.
                  </p>
                )}
                {top.map((p, idx) => {
                  const percent = totalRevenue > 0 ? (p.revenue / totalRevenue) * 100 : 0
                  return (
                    <div
                      key={p.sku}
                      className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-3.5 transition hover:bg-white hover:shadow-xs"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-extrabold ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800'
                                : idx === 1
                                ? 'bg-slate-200 text-slate-800'
                                : idx === 2
                                ? 'bg-amber-700/20 text-amber-900'
                                : 'bg-[var(--color-surface-2)] text-[var(--color-muted)]'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--color-ink)] truncate">{p.name}</div>
                            <div className="text-[10px] text-[var(--color-muted)] font-mono">{p.sku}</div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-display text-sm font-bold text-[var(--color-forest-deep)]">
                            {money(p.revenue, currency)}
                          </div>
                          <div className="text-[10px] text-[var(--color-muted)] font-semibold">
                            {p.quantity} units sold ({percent.toFixed(1)}%)
                          </div>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="mt-2.5 h-1.5 w-full rounded-full bg-[var(--color-line)]/50 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--color-forest)] transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(8, percent))}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Low Stock Urgent Alerts */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-rose-600" />
                  <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Stock Replenishment Alerts
                  </h2>
                </div>
                <Link
                  to="/products"
                  className="text-xs font-bold text-[var(--color-forest)] hover:underline flex items-center gap-0.5"
                >
                  <span>Inventory</span>
                  <ChevronRight size={14} />
                </Link>
              </div>

              <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                {lowStock.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-[var(--color-muted)]">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-1" />
                    <p className="text-xs font-semibold text-[var(--color-ink)]">Inventory is Healthy</p>
                    <p className="text-[11px] mt-0.5">All products are currently above their reorder thresholds.</p>
                  </div>
                )}
                {lowStock.map((p) => {
                  const isOut = p.stock_qty <= 0
                  return (
                    <Link
                      key={p.id}
                      to="/products"
                      className={`flex items-center justify-between rounded-2xl border p-3 transition ${
                        isOut
                          ? 'border-rose-300 bg-rose-50/70 hover:bg-rose-50'
                          : 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-[var(--color-ink)] truncate">{p.name}</div>
                        <div className="text-[10px] text-[var(--color-muted)] font-mono">{p.sku}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-extrabold ${
                            isOut ? 'text-rose-700' : 'text-amber-800'
                          }`}
                        >
                          {isOut ? 'Out of Stock' : `${p.stock_qty} units remaining`}
                        </div>
                        <div className="text-[10px] text-[var(--color-muted)]">
                          Reorder at {p.reorder_level}
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. TAB 2: CATEGORY & CASHIER PERFORMANCE BREAKDOWN                        */}
      {/* ========================================================================= */}
      {tab === 'breakdown' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Category Revenue Breakdown */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Layers className="h-5 w-5 text-[var(--color-forest)]" />
                  <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Category Revenue Distribution
                  </h2>
                </div>
                <span className="text-xs text-[var(--color-muted)] font-semibold">
                  {categorySales.length} Categories
                </span>
              </div>

              <div className="space-y-3">
                {!categorySales.length && (
                  <p className="text-xs text-[var(--color-muted)] text-center py-8">
                    No category data for selected period.
                  </p>
                )}
                {categorySales.map((cat, i) => {
                  const share = totalRevenue > 0 ? (cat.revenue / totalRevenue) * 100 : 0
                  return (
                    <div key={cat.category} className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-4">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 rounded-md"
                            style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                          />
                          <span className="font-bold text-sm text-[var(--color-ink)]">{cat.category}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-display text-sm font-extrabold text-[var(--color-forest-deep)]">
                            {money(cat.revenue, currency)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--color-muted)] mb-2">
                        <span>{cat.quantity} items sold</span>
                        <span>{share.toFixed(1)}% of revenue</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[var(--color-line)]/50 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(5, share))}%`,
                            background: PIE_COLORS[i % PIE_COLORS.length],
                          }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Cashier Performance Leaderboard */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <UsersIcon className="h-5 w-5 text-blue-600" />
                  <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                    Cashier & Staff Sales Performance
                  </h2>
                </div>
                <span className="text-xs text-[var(--color-muted)] font-semibold">
                  {cashierPerformance.length} Active Staff
                </span>
              </div>

              <div className="space-y-3">
                {!cashierPerformance.length && (
                  <p className="text-xs text-[var(--color-muted)] text-center py-8">
                    No cashier sales recorded in this period.
                  </p>
                )}
                {cashierPerformance.map((c, i) => (
                  <div key={c.id} className="flex items-center justify-between rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-3.5 hover:bg-white transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-display text-xs font-bold text-white shadow-2xs">
                        {c.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-[var(--color-ink)] truncate">{c.name}</div>
                        <div className="text-[10px] text-[var(--color-muted)] font-mono">{c.email}</div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-display text-sm font-bold text-[var(--color-forest-deep)]">
                        {money(c.revenue, currency)}
                      </div>
                      <div className="text-[10px] text-[var(--color-muted)] font-semibold">
                        {c.transactions} sales · Avg {money(c.averageTicket, currency)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. TAB 3: END-OF-DAY Z-CLOSEOUT REPORT                                     */}
      {/* ========================================================================= */}
      {tab === 'eod' && (
        <div className="space-y-5">
          {/* EOD Controls Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                Closeout Date:
              </label>
              <input
                type="date"
                value={eodDate}
                onChange={(e) => setEodDate(e.target.value)}
                className="rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-[var(--color-forest)] shadow-2xs"
              />
            </div>
            <button
              onClick={() =>
                printElement('eod-sheet', {
                  title: `End of Day Report — ${eodDate}`,
                  maxWidth: '850px',
                })
              }
              className="flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition"
            >
              <Printer size={15} />
              <span>Print Z-Report Summary</span>
            </button>
          </div>

          {eod && (
            <div
              id="eod-sheet"
              className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6"
            >
              {/* Store & EOD Title Header */}
              <div className="text-center pb-5 border-b border-[var(--color-line)]">
                <div className="text-xs uppercase font-extrabold tracking-[0.2em] text-[var(--color-muted)]">
                  Official End-of-Day Closeout (Z-Report)
                </div>
                <h2 className="font-display text-3xl font-extrabold text-[var(--color-ink)] mt-1">
                  {settings?.store_name || 'IntelliPOS Retail'}
                </h2>
                <div className="text-xs text-[var(--color-muted)] mt-1 font-mono">
                  Report Date: {eod.date} · Generated at {new Date().toLocaleTimeString()}
                </div>
              </div>

              {/* Financial KPI Summary Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-[var(--color-surface)] p-4 text-center border border-[var(--color-line)]">
                  <div className="text-[10px] uppercase font-bold text-[var(--color-muted)]">
                    Total Gross Revenue
                  </div>
                  <div className="font-display text-2xl font-extrabold text-[var(--color-forest-deep)] mt-1">
                    {money(eod.revenue, currency)}
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--color-surface)] p-4 text-center border border-[var(--color-line)]">
                  <div className="text-[10px] uppercase font-bold text-[var(--color-muted)]">
                    Total Transactions
                  </div>
                  <div className="font-display text-2xl font-extrabold text-[var(--color-ink)] mt-1">
                    {eod.transactions}
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--color-surface)] p-4 text-center border border-[var(--color-line)]">
                  <div className="text-[10px] uppercase font-bold text-[var(--color-muted)]">
                    Average Transaction
                  </div>
                  <div className="font-display text-2xl font-extrabold text-[var(--color-amber)] mt-1">
                    {money(eod.averageTicket, currency)}
                  </div>
                </div>
              </div>

              {/* Payment Reconciliation & Voids */}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="rounded-2xl border border-[var(--color-line)] p-4">
                  <h3 className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)] mb-3">
                    Payment Method Reconciliation
                  </h3>
                  <div className="space-y-2">
                    {eod.paymentMix.map((m) => (
                      <div
                        key={m.method}
                        className="flex justify-between items-center text-xs py-1.5 border-b border-[var(--color-line)]/50 last:border-0"
                      >
                        <span className="font-semibold text-[var(--color-ink)]">
                          {m.method} <span className="text-[var(--color-muted)]">({m.count} tx)</span>
                        </span>
                        <span className="font-bold text-[var(--color-ink)]">{money(m.amount, currency)}</span>
                      </div>
                    ))}
                    {!eod.paymentMix.length && (
                      <p className="text-xs text-[var(--color-muted)]">No payments recorded</p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--color-line)] p-4 space-y-3">
                  <h3 className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)]">
                    Voided Sales & Audit Discrepancies
                  </h3>
                  <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-900 border border-rose-200 flex justify-between items-center">
                    <span>Total Voids:</span>
                    <span className="font-bold text-rose-700">
                      {eod.voids.count} voids ({money(eod.voids.value, currency)})
                    </span>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 border border-amber-200 flex justify-between items-center">
                    <span>Critical Low Stock Count:</span>
                    <span className="font-bold text-amber-800">{eod.lowStockCount} items</span>
                  </div>
                </div>
              </div>

              {/* Cashier Shift Breakdown Table */}
              <div className="rounded-2xl border border-[var(--color-line)] p-4">
                <h3 className="text-xs uppercase font-bold tracking-wider text-[var(--color-muted)] mb-3">
                  Cashier Shift Breakdown
                </h3>
                <div className="space-y-2">
                  {eod.cashiers.map((c) => (
                    <div
                      key={c.id}
                      className="flex justify-between items-center text-xs py-1.5 border-b border-[var(--color-line)]/50 last:border-0"
                    >
                      <div>
                        <span className="font-bold text-[var(--color-ink)]">{c.name}</span>
                        <span className="text-[var(--color-muted)] ml-2 font-mono">
                          {c.transactions} completed transactions
                        </span>
                      </div>
                      <span className="font-display font-extrabold text-sm text-[var(--color-forest-deep)]">
                        {money(c.revenue, currency)}
                      </span>
                    </div>
                  ))}
                  {!eod.cashiers.length && (
                    <p className="text-xs text-[var(--color-muted)]">No cashier activity recorded</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
