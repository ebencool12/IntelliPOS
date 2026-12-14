import { useEffect, useMemo, useState } from 'react'
import {
  Receipt,
  Search,
  Filter,
  Download,
  Printer,
  Send,
  AlertTriangle,
  CheckCircle2,
  X,
  CreditCard,
  Smartphone,
  Banknote,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  User,
  Calendar,
  Layers,
  ChevronRight,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { printSaleReceipt } from '../lib/print'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import Receipt3DStage from '../components/Receipt3DStage'

const emptyFilters = {
  from: '',
  to: '',
  status: '',
  method: '',
  cashierId: '',
}

export default function Sales() {
  const { user } = useAuth()
  const { settings } = useStore()
  const currency = settings?.currency || 'GHS'
  const isManagerOrAdmin = ['ADMIN', 'MANAGER'].includes(user?.role)

  const [sales, setSales] = useState([])
  const [cashiers, setCashiers] = useState([])
  const [filters, setFilters] = useState(emptyFilters)
  const [datePreset, setDatePreset] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [store, setStore] = useState(null)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)

  // Void modal & 3D print trigger state
  const [isVoidModalOpen, setIsVoidModalOpen] = useState(false)
  const [voidReason, setVoidReason] = useState('')
  const [printTrigger, setPrintTrigger] = useState(0)

  // Handle Preset Changes
  function handlePresetChange(preset) {
    setDatePreset(preset)
    const now = new Date()
    const ymd = (d) => d.toISOString().slice(0, 10)

    if (preset === 'today') {
      setFilters((f) => ({ ...f, from: ymd(now), to: ymd(now) }))
    } else if (preset === 'yesterday') {
      const y = new Date(now)
      y.setDate(y.getDate() - 1)
      setFilters((f) => ({ ...f, from: ymd(y), to: ymd(y) }))
    } else if (preset === 'week') {
      const w = new Date(now)
      w.setDate(w.getDate() - 6)
      setFilters((f) => ({ ...f, from: ymd(w), to: ymd(now) }))
    } else if (preset === 'month') {
      const m = new Date(now.getFullYear(), now.getMonth(), 1)
      setFilters((f) => ({ ...f, from: ymd(m), to: ymd(now) }))
    } else if (preset === 'all') {
      setFilters((f) => ({ ...f, from: '', to: '' }))
    }
  }

  const query = useMemo(() => {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v)
    })
    params.set('limit', '200')
    return params.toString()
  }, [filters])

  async function load() {
    try {
      const data = await api(`/sales?${query}`)
      setSales(data.sales || [])
      // Auto-select first item if none selected or if selected was updated
      if (data.sales?.length > 0 && !selected) {
        openSale(data.sales[0].id)
      }
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    load()
  }, [query])

  useEffect(() => {
    if (!isManagerOrAdmin) return
    api('/users')
      .then((data) =>
        setCashiers(
          data.users.filter((u) => ['CASHIER', 'MANAGER', 'ADMIN'].includes(u.role))
        )
      )
      .catch(() => {})
  }, [user])

  async function openSale(id) {
    setError('')
    try {
      const data = await api(`/sales/${id}`)
      setSelected(data.sale)
      setStore(data.store)
    } catch (e) {
      setError(e.message)
    }
  }

  // Filter sales with client search query
  const filteredSales = useMemo(() => {
    if (!searchQuery.trim()) return sales
    const q = searchQuery.toLowerCase().trim()
    return sales.filter(
      (s) =>
        s.receipt_no.toLowerCase().includes(q) ||
        (s.cashier_name && s.cashier_name.toLowerCase().includes(q)) ||
        (s.customer_phone && s.customer_phone.includes(q))
    )
  }, [sales, searchQuery])

  // Computed Sales Summary KPIs
  const kpis = useMemo(() => {
    const paidSales = filteredSales.filter((s) => ['PAID', 'FULFILLED'].includes(s.status))
    const totalRev = paidSales.reduce((acc, s) => acc + Number(s.total || 0), 0)
    const txCount = paidSales.length
    const avgTicket = txCount > 0 ? totalRev / txCount : 0
    const momoSales = paidSales.filter((s) => s.payment_method === 'MOMO')
    const momoRev = momoSales.reduce((acc, s) => acc + Number(s.total || 0), 0)
    const voidCount = filteredSales.filter((s) => s.status === 'VOIDED').length
    return { totalRev, txCount, avgTicket, momoRev, voidCount }
  }, [filteredSales])

  // Void Sale Action
  async function handleVoidSale() {
    if (!selected || !voidReason.trim()) {
      setError('Please provide a reason for voiding this transaction.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = await api(`/sales/${selected.id}/void`, {
        method: 'POST',
        body: { reason: voidReason.trim() },
      })
      setSelected(data.sale)
      setSuccess(`Sale #${data.sale.receipt_no} has been voided and logged.`)
      setIsVoidModalOpen(false)
      setVoidReason('')
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  // Resend Receipt Action
  async function handleResendReceipt() {
    if (!selected) return
    try {
      await api(`/sales/${selected.id}/resend-receipt`, { method: 'POST' })
      setSuccess('Digital receipt dispatch queued in Communications.')
    } catch (e) {
      setError(e.message)
    }
  }

  // Print Receipt
  function handlePrintReceipt() {
    if (!selected) return
    setPrintTrigger((n) => n + 1)
    setTimeout(() => {
      printSaleReceipt(selected, store || settings || {}, currency)
    }, 650)
  }

  // Export Filtered Sales to CSV
  function exportCSV() {
    if (!filteredSales.length) {
      setError('No sales to export')
      return
    }
    const headers = ['Receipt No', 'Date', 'Time', 'Cashier', 'Payment Method', 'Subtotal', 'Tax', 'Discount', 'Total', 'Status']
    const rows = filteredSales.map((s) => [
      s.receipt_no,
      new Date(s.created_at).toLocaleDateString(),
      new Date(s.created_at).toLocaleTimeString(),
      `"${s.cashier_name || ''}"`,
      s.payment_method || 'CASH',
      s.subtotal,
      s.tax,
      s.discount,
      s.total,
      s.status,
    ])
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Sales_Export_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-line)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)]">
              Sales History & Transactions
            </h1>
            <span className="rounded-full bg-[var(--color-forest)]/10 px-2.5 py-0.5 text-xs font-bold text-[var(--color-forest)]">
              {filteredSales.length} Records
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-[var(--color-muted)]">
            Audit transactions, reprint receipts, issue manager voids, and export accounting records.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={exportCSV}
            className="flex items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-white px-4 py-2.5 text-xs font-bold text-[var(--color-ink)] shadow-2xs hover:bg-[var(--color-surface)] transition"
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Sales Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
            Filtered Gross Sales
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-[var(--color-forest-deep)]">
            {money(kpis.totalRev, currency)}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
            {kpis.txCount} Paid Orders
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
            Average Order Value
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-[var(--color-amber)]">
            {money(kpis.avgTicket, currency)}
          </div>
          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Per transaction</div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
            Mobile Money (MoMo)
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-blue-800">
            {money(kpis.momoRev, currency)}
          </div>
          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">
            {kpis.totalRev > 0 ? `${((kpis.momoRev / kpis.totalRev) * 100).toFixed(0)}% of revenue` : '0%'}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
            Voided Orders
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-rose-600">
            {kpis.voidCount}
          </div>
          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Cancelled transactions</div>
        </div>
      </div>

      {/* Global Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 animate-fade-up">
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-900 animate-fade-up">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Search & Filter Controls Bar */}
      <div className="rounded-3xl border border-[var(--color-line)] bg-white p-4.5 shadow-sm space-y-3">
        {/* Date Preset Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)]/60 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['all', 'All Time'],
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['week', 'Last 7 Days'],
              ['month', 'This Month'],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => handlePresetChange(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  datePreset === key
                    ? 'bg-[var(--color-forest)] text-white shadow-2xs'
                    : 'bg-[var(--color-surface)] text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={filters.from}
              onChange={(e) => {
                setDatePreset('custom')
                setFilters((f) => ({ ...f, from: e.target.value }))
              }}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-xs outline-none"
            />
            <span className="text-xs text-[var(--color-muted)]">to</span>
            <input
              type="date"
              value={filters.to}
              onChange={(e) => {
                setDatePreset('custom')
                setFilters((f) => ({ ...f, to: e.target.value }))
              }}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-xs outline-none"
            />
          </div>
        </div>

        {/* Secondary Filters (Search, Status, Method, Cashier) */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={15} />
            <input
              type="text"
              placeholder="Search receipt #, cashier, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] py-2 pl-9 pr-3 text-xs outline-none focus:bg-white focus:ring-1 focus:ring-[var(--color-forest)]"
            />
          </div>

          <select
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold"
          >
            <option value="">All Statuses</option>
            <option value="PAID">Paid / Completed</option>
            <option value="PAYMENT_PENDING">Pending MoMo</option>
            <option value="FAILED">Failed</option>
            <option value="VOIDED">Voided</option>
          </select>

          <select
            value={filters.method}
            onChange={(e) => setFilters((f) => ({ ...f, method: e.target.value }))}
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold"
          >
            <option value="">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="MOMO">Mobile Money (MoMo)</option>
            <option value="SPLIT">Split (Cash + MoMo)</option>
          </select>

          {isManagerOrAdmin && (
            <select
              value={filters.cashierId}
              onChange={(e) => setFilters((f) => ({ ...f, cashierId: e.target.value }))}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold"
            >
              <option value="">All Staff / Cashiers</option>
              {cashiers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.role})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Grid: Transactions List (Left) + Thermal Receipt Viewer (Right) */}
      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr] items-start">
        {/* ========================================================================= */}
        {/* 1. SALES TRANSACTIONS LIST                                                */}
        {/* ========================================================================= */}
        <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
              Transactions ({filteredSales.length})
            </h2>
            <span className="text-xs text-[var(--color-muted)]">Click a row to inspect receipt</span>
          </div>

          <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
            {!filteredSales.length && (
              <div className="py-16 text-center text-sm text-[var(--color-muted)]">
                No transactions found for the selected filters.
              </div>
            )}

            {filteredSales.map((s) => {
              const isSelected = selected?.id === s.id
              const isVoided = s.status === 'VOIDED'

              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openSale(s.id)}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/8 shadow-xs ring-1 ring-[var(--color-forest)]'
                      : isVoided
                      ? 'border-rose-200 bg-rose-50/40 opacity-75'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)]/50 hover:bg-white hover:border-[var(--color-forest)]/40 hover:shadow-2xs'
                  }`}
                >
                  {/* Left: Receipt # & Cashier */}
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-[var(--color-ink)]">
                        {s.receipt_no}
                      </span>
                      {s.payment_method && (
                        <span
                          className={`rounded px-1.5 py-0.2 text-[10px] font-bold uppercase ${
                            s.payment_method === 'MOMO'
                              ? 'bg-amber-100 text-amber-900'
                              : s.payment_method === 'SPLIT'
                              ? 'bg-blue-100 text-blue-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {s.payment_method}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 text-xs text-[var(--color-muted)] flex items-center gap-1.5 truncate">
                      <span>{s.cashier_name || 'Cashier'}</span>
                      <span>·</span>
                      <span className="font-mono text-[11px]">
                        {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  {/* Right: Amount & Status Badge */}
                  <div className="text-right shrink-0">
                    <div className="font-display font-bold text-sm text-[var(--color-ink)]">
                      {money(s.total, currency)}
                    </div>
                    <span
                      className={`inline-block mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        isVoided
                          ? 'bg-rose-100 text-rose-700'
                          : s.status === 'PAID'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* ========================================================================= */}
        {/* 2. RECEIPT DETAIL & ACTIONS DRAWER                                        */}
        {/* ========================================================================= */}
        <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)] pb-4">
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
              Receipt Inspection
            </h2>

            {selected && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition"
                >
                  <Printer size={14} />
                  <span>Print</span>
                </button>

                {['PAID', 'FULFILLED'].includes(selected.status) && (
                  <button
                    type="button"
                    onClick={handleResendReceipt}
                    className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition"
                  >
                    <Send size={14} />
                    <span>Resend</span>
                  </button>
                )}

                {isManagerOrAdmin && ['PAID', 'FULFILLED'].includes(selected.status) && (
                  <button
                    type="button"
                    onClick={() => setIsVoidModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white transition"
                  >
                    <AlertTriangle size={14} />
                    <span>Void Sale</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {!selected ? (
            <div className="py-20 text-center text-sm text-[var(--color-muted)]">
              Select a transaction on the left to view receipt details.
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--color-line)] bg-gradient-to-b from-[#f5faff] to-[#e8f4fc]/70 p-4 sm:p-5">
              <Receipt3DStage
                sale={selected}
                store={store || settings || {}}
                currency={currency}
                printTrigger={printTrigger}
              />
            </div>
          )}
        </section>
      </div>

      {/* ========================================================================= */}
      {/* 3. VOID SALE MODAL DIALOG                                                 */}
      {/* ========================================================================= */}
      {isVoidModalOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-line)]">
              <div className="flex items-center gap-2 text-rose-600 font-display text-lg font-bold">
                <AlertTriangle className="h-5 w-5" />
                <span>Void Sale #{selected.receipt_no}</span>
              </div>
              <button
                onClick={() => setIsVoidModalOpen(false)}
                className="rounded-full p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-[var(--color-ink)] leading-relaxed">
              Voiding this transaction will mark it as cancelled, reverse its revenue from reports, and log an immutable audit event under your name.
            </p>

            <div>
              <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                Required Reason for Void <span className="text-rose-500">*</span>
              </label>
              <textarea
                required
                rows={3}
                placeholder="e.g. Customer returned items immediately / duplicate entry / wrong payment tender"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--color-line)]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setIsVoidModalOpen(false)}
                className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-2 text-xs font-semibold hover:bg-[var(--color-surface)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !voidReason.trim()}
                onClick={handleVoidSale}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-rose-700 transition disabled:opacity-50"
              >
                {busy ? 'Processing Void…' : 'Confirm Void'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
