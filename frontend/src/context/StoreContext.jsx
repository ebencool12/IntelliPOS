import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { api } from '../lib/api'
import { useAuth } from './AuthContext'
import { applyTheme, applyNeutralTheme, initCachedTheme, startAutoScheduleWatcher } from '../lib/theme'

// Apply cached theme on initial JS boot immediately
initCachedTheme()

const StoreContext = createContext({
  settings: null,
  refreshSettings: async () => {},
  previewTheme: () => {},
  resetThemePreview: () => {},
  saveTheme: async () => {},
})

export function StoreProvider({ children }) {
  const { user } = useAuth()
  const [settings, setSettings] = useState(() => {
    try {
      const cached = localStorage.getItem('intellipos_settings_cache')
      return cached ? JSON.parse(cached) : null
    } catch {
      return null
    }
  })

  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const previewTheme = useCallback((themeSettings) => {
    if (typeof window !== 'undefined') {
      window.__intellipos_previewing_theme = true
    }
    applyTheme({ ...themeSettings, isPreview: true })
  }, [])

  const resetThemePreview = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.__intellipos_previewing_theme = false
    }
    const shopKey =
      user?.shop_id ||
      (typeof localStorage !== 'undefined' &&
        (localStorage.getItem('intellipos_active_shop_id') ||
          localStorage.getItem('intellipos_inspect_tenant_id') ||
          '')) ||
      'default'
    let baseline = settingsRef.current
    if (!baseline) {
      try {
        const raw =
          localStorage.getItem(`intellipos_settings_${shopKey}`) ||
          localStorage.getItem('intellipos_settings_cache')
        if (raw) baseline = JSON.parse(raw)
      } catch {}
    }
    if (baseline) {
      applyTheme(baseline)
    } else {
      applyNeutralTheme()
    }
  }, [user?.shop_id])

  async function refreshSettings() {
    if (!user) {
      setSettings(null)
      applyNeutralTheme()
      return
    }
    const shopKey =
      user.shop_id ||
      (typeof localStorage !== 'undefined' &&
        (localStorage.getItem('intellipos_active_shop_id') ||
          localStorage.getItem('intellipos_inspect_tenant_id') ||
          '')) ||
      'default'

    try {
      const data = await api('/settings')
      setSettings(data.settings)
      if (data.settings) {
        try {
          localStorage.setItem('intellipos_settings_cache', JSON.stringify(data.settings))
          localStorage.setItem(`intellipos_settings_${shopKey}`, JSON.stringify(data.settings))
        } catch {}
        if (!window?.__intellipos_previewing_theme) {
          applyTheme({ ...data.settings, shop_id: shopKey })
        }
      }
    } catch (err) {
      // In offline mode, use cached store settings
      const cached =
        localStorage.getItem(`intellipos_settings_${shopKey}`) ||
        localStorage.getItem('intellipos_settings_cache')
      if (cached) {
        try {
          const parsed = JSON.parse(cached)
          setSettings(parsed)
          if (!window?.__intellipos_previewing_theme) {
            applyTheme({ ...parsed, shop_id: shopKey })
          }
        } catch {}
      }
    }
  }

  useEffect(() => {
    if (!user) {
      setSettings(null)
      applyNeutralTheme()
      return
    }
    refreshSettings().catch(() => {})

    function handleShopChanged() {
      refreshSettings().catch(() => {})
    }

    const stopWatcher = startAutoScheduleWatcher(() => settingsRef.current)

    window.addEventListener('intellipos_shop_changed', handleShopChanged)
    window.addEventListener('storage', handleShopChanged)
    return () => {
      stopWatcher()
      window.removeEventListener('intellipos_shop_changed', handleShopChanged)
      window.removeEventListener('storage', handleShopChanged)
    }
  }, [user?.id, user?.shop_id])

  const saveTheme = useCallback(async (themeData) => {
    if (typeof window !== 'undefined') {
      window.__intellipos_previewing_theme = false
    }
    const shopKey =
      user?.shop_id ||
      (typeof localStorage !== 'undefined' &&
        (localStorage.getItem('intellipos_active_shop_id') ||
          localStorage.getItem('intellipos_inspect_tenant_id') ||
          '')) ||
      'default'

    // 1. Immediately apply visual theme to document
    applyTheme({ ...themeData, shop_id: shopKey })

    // 2. Prepare merged local settings
    const updatedSettings = {
      ...(settingsRef.current || {}),
      ...themeData,
    }
    setSettings(updatedSettings)
    try {
      localStorage.setItem('intellipos_settings_cache', JSON.stringify(updatedSettings))
      localStorage.setItem(`intellipos_settings_${shopKey}`, JSON.stringify(updatedSettings))
    } catch {}

    // 3. Persist to backend
    try {
      const res = await api('/settings/theme', {
        method: 'PUT',
        body: themeData,
      })
      if (res?.settings) {
        setSettings(res.settings)
        try {
          localStorage.setItem('intellipos_settings_cache', JSON.stringify(res.settings))
          localStorage.setItem(`intellipos_settings_${shopKey}`, JSON.stringify(res.settings))
        } catch {}
        applyTheme({ ...res.settings, shop_id: shopKey })
      }
      window.dispatchEvent(new Event('intellipos_theme_changed'))
      return { success: true }
    } catch (err) {
      // In offline mode, the local cache was already updated
      console.warn('Theme saved locally (offline mode):', err)
      window.dispatchEvent(new Event('intellipos_theme_changed'))
      return { success: true, offline: true }
    }
  }, [settings, user?.shop_id])

  return (
    <StoreContext.Provider value={{ settings, refreshSettings, previewTheme, resetThemePreview, saveTheme }}>
      {children}
    </StoreContext.Provider>
  )
}

export function useStore() {
  return useContext(StoreContext)
}

