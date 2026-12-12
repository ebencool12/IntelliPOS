import { createContext, useContext, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { applyNeutralTheme } from '../lib/theme'

const AuthContext = createContext(null)
const USER_CACHE_KEY = 'intellipos_user_cache'

function readCachedUser() {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeCachedUser(user) {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_CACHE_KEY)
  } catch {}
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('intellipos_token')
    if (!token) {
      setLoading(false)
      return
    }
    api('/auth/me')
      .then((data) => {
        setUser(data.user)
        writeCachedUser(data.user)
      })
      .catch((err) => {
        // Only a genuine auth rejection ends the session. Network failures
        // (offline / backend unreachable) restore the last verified profile so the
        // app behaves identically — same role, same screens — in offline mode.
        const authRejected = err?.status === 401 || err?.status === 403
        const cached = readCachedUser()
        if (!authRejected && cached) {
          setUser(cached)
          return
        }
        localStorage.removeItem('intellipos_token')
        writeCachedUser(null)
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  async function login(email, password, totpToken) {
    const body = { email, password }
    if (totpToken) body.totpToken = totpToken

    // Use raw fetch so we can handle 200 responses with requires2FA
    const res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      throw new Error(data.error || 'Authentication failed')
    }

    // 2FA required — signal to Login page
    if (data.requires2FA) {
      const err = new Error('__REQUIRES_2FA__')
      err.requires2FA = true
      throw err
    }

    localStorage.setItem('intellipos_token', data.token)
    if (data.user?.role === 'SUPERADMIN') {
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
    }
    setUser(data.user)
    writeCachedUser(data.user)
    return data.user
  }

  function logout() {
    api('/auth/logout', { method: 'POST' }).catch(() => {})
    localStorage.removeItem('intellipos_token')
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
    writeCachedUser(null)
    setUser(null)
    applyNeutralTheme()
  }

  function updateUser(partial) {
    setUser((prev) => {
      const next = prev ? { ...prev, ...partial } : null
      // Offline shift switches are temporary; don't persist them as the verified profile
      if (next && !partial?.offlineSwitched) writeCachedUser(next)
      return next
    })
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
