let deferredPrompt = null
let appInstalled = false

function checkStandaloneMode() {
  if (typeof window === 'undefined') return false
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches ||
      window.navigator?.standalone === true
    )
  } catch {
    return false
  }
}

function notifyChange() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event('intellipos_pwa_changed'))
}

if (typeof window !== 'undefined') {
  appInstalled = checkStandaloneMode()

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e
    notifyChange()
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    appInstalled = true
    notifyChange()
  })
}

export function isAppInstalled() {
  return appInstalled || checkStandaloneMode()
}

export function canPromptNativeInstall() {
  return Boolean(deferredPrompt) && !isAppInstalled()
}

export async function triggerNativeInstall() {
  if (!deferredPrompt) return 'unavailable'
  const promptEvent = deferredPrompt
  deferredPrompt = null
  notifyChange()

  try {
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    if (choice?.outcome === 'accepted') {
      appInstalled = true
      notifyChange()
      return 'accepted'
    }
    return 'dismissed'
  } catch {
    return 'unavailable'
  }
}

export function detectInstallPlatform() {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent || ''
  const isTouchMac = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1
  if (/iPad|iPhone|iPod/i.test(ua) || isTouchMac) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua)
  if (/Macintosh/i.test(ua) && isSafari) return 'macos-safari'
  return 'desktop'
}

export function subscribePwaInstall(callback) {
  if (typeof window === 'undefined') return () => {}

  const handler = () => callback()
  window.addEventListener('intellipos_pwa_changed', handler)

  const standaloneMq = window.matchMedia?.('(display-mode: standalone)')
  const wcoMq = window.matchMedia?.('(display-mode: window-controls-overlay)')
  standaloneMq?.addEventListener?.('change', handler)
  wcoMq?.addEventListener?.('change', handler)

  return () => {
    window.removeEventListener('intellipos_pwa_changed', handler)
    standaloneMq?.removeEventListener?.('change', handler)
    wcoMq?.removeEventListener?.('change', handler)
  }
}
