import { useEffect, useMemo, useState } from 'react'
import {
  Bell,
  ShieldCheck,
  Search,
  Filter,
  RefreshCw,
  Smartphone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Clock,
  User,
  Layers,
  FileText,
  Send,
  Eye,
  X,
} from 'lucide-react'
import { api, parseAuditMeta } from '../lib/api'

export default function Notifications() {
  const [activeTab, setActiveTab] = useState('notifications') // 'notifications' | 'audit'
  const [logs, setLogs] = useState([])
  const [audit, setAudit] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedLog, setSelectedLog] = useState(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState('')

  async function loadData(showSpin = false) {
    if (showSpin) setIsRefreshing(true)
    try {
      const [n, a] = await Promise.all([api('/logs'), api('/audit')])
      setLogs(n.logs || [])
      setAudit(a.logs || [])
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      if (showSpin) setIsRefreshing(false)
    }
  }

  useEffect(() => {
    loadData()
    const id = setInterval(() => loadData(false).catch(() => {}), 5000)
    return () => clearInterval(id)
  }, [])

  // Filtered Notifications
  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        l.event_type.toLowerCase().includes(q) ||
        (l.recipient && l.recipient.toLowerCase().includes(q)) ||
        (l.channel && l.channel.toLowerCase().includes(q))
      const matchesStatus = statusFilter === 'ALL' || l.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [logs, searchQuery, statusFilter])

  // Filtered Audit Trail
  const filteredAudit = useMemo(() => {
    return audit.filter((a) => {
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        a.action.toLowerCase().includes(q) ||
        (a.actor_name && a.actor_name.toLowerCase().includes(q)) ||
        (a.entity && a.entity.toLowerCase().includes(q))
      return matchesSearch
    })
  }, [audit, searchQuery])

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-line)] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)]">
              Communications & Audit Trails
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800 border border-blue-200">
              <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
              Live Telemetry
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-[var(--color-muted)]">
            Inspect simulated digital receipts, SMS/WhatsApp delivery logs, and tamper-evident audit logs.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {/* Segmented Tab Selector */}
          <div className="flex rounded-2xl border border-[var(--color-line)] bg-white p-1 shadow-2xs">
            <button
              onClick={() => setActiveTab('notifications')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'notifications'
                  ? 'bg-[var(--color-forest)] text-white shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Send size={14} />
              <span>Dispatches ({logs.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('audit')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'audit'
                  ? 'bg-[var(--color-forest)] text-white shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <ShieldCheck size={14} />
              <span>Audit Trail ({audit.length})</span>
            </button>
          </div>

          <button
            onClick={() => loadData(true)}
            className="flex items-center justify-center p-2.5 rounded-2xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition"
            title="Refresh Logs"
          >
            <RefreshCw size={15} className={isRefreshing ? 'animate-spin text-[var(--color-forest)]' : ''} />
          </button>
        </div>
      </div>

      {/* Global Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-line)] bg-white p-3 shadow-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={15} />
          <input
            type="text"
            placeholder={
              activeTab === 'notifications'
                ? 'Search by recipient, event type, or channel...'
                : 'Search audit actions, user names, or entities...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] py-2 pl-9 pr-3 text-xs outline-none focus:bg-white focus:ring-1 focus:ring-[var(--color-forest)]"
          />
        </div>

        {activeTab === 'notifications' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">All Delivery Statuses</option>
            <option value="SENT">Delivered / Sent</option>
            <option value="FAILED">Failed</option>
            <option value="PENDING">Queued / Pending</option>
          </select>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 1. NOTIFICATIONS & DISPATCH LOGS TAB                                      */}
      {/* ========================================================================= */}
      {activeTab === 'notifications' && (
        <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm space-y-3">
          {!filteredLogs.length && (
            <div className="py-16 text-center text-sm text-[var(--color-muted)]">
              No notification dispatches match the search criteria.
            </div>
          )}

          <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
            {filteredLogs.map((log) => {
              const isDelivered = log.status === 'SENT' || log.status === 'SUCCESS'

              return (
                <div
                  key={log.id}
                  className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/40 p-4 transition hover:bg-white hover:border-[var(--color-forest)]/40 hover:shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold ${
                          log.channel === 'SMS'
                            ? 'bg-blue-50 text-blue-700'
                            : log.channel === 'WHATSAPP'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {log.channel === 'SMS' ? (
                          <Smartphone size={18} />
                        ) : (
                          <Mail size={18} />
                        )}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-[var(--color-ink)]">
                            {log.event_type}
                          </span>
                          <span className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[10px] font-bold font-mono text-[var(--color-muted)]">
                            {log.channel}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--color-muted)] mt-0.5">
                          Recipient: <span className="font-mono font-semibold text-[var(--color-ink)]">{log.recipient || 'N/A'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--color-line)]/50">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          isDelivered
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {log.status}
                      </span>
                      <div className="text-right text-[11px] text-[var(--color-muted)] font-mono">
                        {new Date(log.created_at).toLocaleString()}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="rounded-lg p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition"
                        title="View payload"
                      >
                        <Eye size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. SYSTEM AUDIT TRAILS TAB                                                */}
      {/* ========================================================================= */}
      {activeTab === 'audit' && (
        <div className="rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-sm space-y-3">
          {!filteredAudit.length && (
            <div className="py-16 text-center text-sm text-[var(--color-muted)]">
              No audit records match the search query.
            </div>
          )}

          <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
            {filteredAudit.map((item) => {
              const meta = parseAuditMeta(item.metadata)

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/40 p-4 space-y-2 hover:bg-white transition"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold font-mono uppercase ${
                          item.action === 'USER_LOGIN'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : item.action === 'USER_LOGOUT'
                            ? 'bg-slate-200 text-slate-800 border border-slate-300'
                            : item.action.includes('DELETED') || item.action.includes('VOID')
                            ? 'bg-rose-100 text-rose-800'
                            : item.action.includes('CREATED')
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {item.action === 'USER_LOGIN'
                          ? '🔑 User Login'
                          : item.action === 'USER_LOGOUT'
                          ? '🚪 User Logout'
                          : item.action}
                      </span>
                      <span className="text-xs text-[var(--color-muted)]">by</span>
                      <span className="text-xs font-bold text-[var(--color-ink)]">
                        {item.actor_name || meta?.name || 'Staff'} {meta?.role ? `(${meta.role})` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-[var(--color-muted)]">
                      <span className="font-semibold text-[var(--color-ink)]">
                        {item.actor_name || meta?.name || 'System'}
                      </span>
                      <span>·</span>
                      <span className="font-mono">{new Date(item.created_at).toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Audit Metadata Payload Banner */}
                  {meta?.reason && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-900">
                      <strong>Void Reason:</strong> {meta.reason}
                    </div>
                  )}

                  {meta && !meta.reason && Object.keys(meta).length > 0 && (
                    <div className="rounded-xl bg-[var(--color-surface)] p-2.5 text-[11px] font-mono text-[var(--color-muted)]">
                      {Object.entries(meta)
                        .slice(0, 5)
                        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                        .join(' | ')}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. LOG PAYLOAD INSPECTOR MODAL                                            */}
      {/* ========================================================================= */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-line)]">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--color-ink)]">
                  {selectedLog.event_type}
                </h3>
                <div className="text-xs text-[var(--color-muted)]">
                  Channel: {selectedLog.channel} · Recipient: {selectedLog.recipient}
                </div>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="rounded-full p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--color-muted)] uppercase mb-1">
                Raw Dispatch Payload:
              </label>
              <pre className="rounded-xl bg-[var(--color-ink)] p-4 text-xs font-mono text-emerald-400 overflow-x-auto max-h-60">
                {selectedLog.payload || 'No payload data'}
              </pre>
            </div>

            {selectedLog.provider_response && (
              <div>
                <label className="block text-xs font-bold text-[var(--color-muted)] uppercase mb-1">
                  Gateway Provider Response:
                </label>
                <pre className="rounded-xl bg-[var(--color-surface)] p-3 text-xs font-mono text-[var(--color-ink)] overflow-x-auto">
                  {selectedLog.provider_response}
                </pre>
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-[var(--color-line)]">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-xl bg-[var(--color-forest)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
