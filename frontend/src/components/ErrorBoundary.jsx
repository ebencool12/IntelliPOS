import React from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
  }

  handleReload = async () => {
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k)))
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations()
        for (const reg of regs) {
          await reg.unregister()
        }
      }
    } catch {}
    window.location.reload()
  }

  handleReset = async () => {
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k)))
      }
    } catch {}
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--color-surface)] p-6">
          <div className="max-w-md w-full rounded-3xl bg-white border border-[var(--color-line)] p-7 shadow-xl text-center">
            <div className="h-12 w-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={24} />
            </div>
            <h2 className="font-display text-xl font-bold text-[var(--color-ink)] mb-2">
              Something went wrong
            </h2>
            <p className="text-xs text-[var(--color-muted)] mb-4">
              An unexpected error occurred while displaying this section.
            </p>
            {this.state.error?.message && (
              <div className="rounded-xl bg-neutral-50 p-3 text-left font-mono text-xs text-rose-700 border border-neutral-200 mb-5 break-words">
                {this.state.error.message}
              </div>
            )}
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="px-4 py-2.5 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition cursor-pointer"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-sm hover:bg-[var(--color-forest-deep)] transition cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reload Page</span>
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
