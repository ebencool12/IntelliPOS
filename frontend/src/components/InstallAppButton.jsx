import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Monitor, Share, Smartphone, X, MoreVertical, PlusSquare } from 'lucide-react'
import clsx from 'clsx'
import {
  canPromptNativeInstall,
  detectInstallPlatform,
  isAppInstalled,
  subscribePwaInstall,
  triggerNativeInstall,
} from '../lib/pwaInstall'

function getInstallSteps(platform) {
  if (platform === 'ios') {
    return {
      title: 'Add IntelliPOS to iPhone / iPad',
      subtitle: 'Install IntelliPOS directly onto your home screen for full-screen POS access.',
      icon: Smartphone,
      steps: [
        {
          label: '1. Tap the Share button',
          detail: 'Open the Safari Share icon (square with an upward arrow) at the bottom or top bar.',
          Icon: Share,
        },
        {
          label: '2. Choose "Add to Home Screen"',
          detail: 'Scroll down the share sheet, tap Add to Home Screen, then tap Add.',
          Icon: PlusSquare,
        },
      ],
    }
  }

  if (platform === 'macos-safari') {
    return {
      title: 'Add IntelliPOS to Mac Dock',
      subtitle: 'Run IntelliPOS as a standalone desktop window directly from your macOS Dock.',
      icon: Monitor,
      steps: [
        {
          label: '1. Open the Safari File menu',
          detail: 'In Safari’s top menu bar, click File → Add to Dock… (or click Share → Add to Dock).',
          Icon: Share,
        },
        {
          label: '2. Click Add',
          detail: 'Confirm the name "IntelliPOS" to pin the app icon straight to your Mac Dock.',
          Icon: PlusSquare,
        },
      ],
    }
  }

  if (platform === 'android') {
    return {
      title: 'Install IntelliPOS on Android',
      subtitle: 'Launch IntelliPOS from your home screen with offline caching enabled.',
      icon: Smartphone,
      steps: [
        {
          label: '1. Open Browser Menu (⋮)',
          detail: 'Tap the three-dot menu icon in the top-right corner of Chrome or Edge.',
          Icon: MoreVertical,
        },
        {
          label: '2. Tap "Install app" or "Add to Home screen"',
          detail: 'Confirm Install to add the IntelliPOS app icon to your device.',
          Icon: Download,
        },
      ],
    }
  }

  return {
    title: 'Install IntelliPOS Desktop App',
    subtitle: 'Run IntelliPOS in its own fast desktop window without browser tabs.',
    icon: Monitor,
    steps: [
      {
        label: '1. Look for the Install icon in the address bar',
        detail: 'In Chrome or Edge, click the monitor/download Install icon on the right side of the URL bar.',
        Icon: Download,
      },
      {
        label: '2. Or use Browser Menu → Install IntelliPOS',
        detail: 'Open the browser menu (⋮ / ⋯) → Cast, save, and share (or Apps) → Install IntelliPOS.',
        Icon: PlusSquare,
      },
    ],
  }
}

export default function InstallAppButton({ variant = 'header', isSuperAdminFleet = false, onBeforeOpen }) {
  const [installed, setInstalled] = useState(() => isAppInstalled())
  const [nativeReady, setNativeReady] = useState(() => canPromptNativeInstall())
  const [showGuideModal, setShowGuideModal] = useState(false)
  const [platform] = useState(() => detectInstallPlatform())

  useEffect(() => {
    const sync = () => {
      setInstalled(isAppInstalled())
      setNativeReady(canPromptNativeInstall())
    }
    sync()
    return subscribePwaInstall(sync)
  }, [])

  useEffect(() => {
    if (!showGuideModal) return undefined
    function onKeyDown(e) {
      if (e.key === 'Escape') setShowGuideModal(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showGuideModal])

  if (installed) return null

  async function handleClick() {
    onBeforeOpen?.()
    if (canPromptNativeInstall()) {
      const outcome = await triggerNativeInstall()
      if (outcome === 'accepted') return
    }
    setShowGuideModal(true)
  }

  const guide = getInstallSteps(platform)
  const GuideHeroIcon = guide.icon

  let buttonEl = null
  if (variant === 'mobile-bar') {
    buttonEl = (
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install IntelliPOS App"
        title={nativeReady ? 'Install IntelliPOS App' : 'Add to Home Screen'}
        className={clsx(
          'min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border transition shadow-2xs shrink-0',
          nativeReady
            ? 'border-[var(--color-forest)] bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest-deep)]'
            : isSuperAdminFleet
            ? 'border-[#9fd2fb] bg-white/85 text-[#0369a1] hover:bg-white'
            : 'border-[var(--color-line)] bg-white text-[var(--color-forest)] hover:bg-[var(--color-surface)]'
        )}
      >
        <Download size={16} />
      </button>
    )
  } else if (variant === 'drawer') {
    buttonEl = (
      <button
        type="button"
        onClick={handleClick}
        className={clsx(
          'w-full min-h-[42px] mb-2.5 inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition',
          isSuperAdminFleet
            ? 'border-[#38a3f1]/50 bg-[#dff1ff] text-[#0369a1] hover:bg-white'
            : 'border-sky-300/35 bg-sky-400/20 text-white hover:bg-sky-400/30'
        )}
      >
        <Download size={15} />
        <span>{nativeReady ? 'Install App to Home Screen' : 'Add to Home Screen'}</span>
      </button>
    )
  } else if (variant === 'login') {
    buttonEl = (
      <button
        type="button"
        onClick={handleClick}
        className="mt-2.5 w-full min-h-[40px] flex items-center justify-center gap-2 border border-white/20 bg-white/[0.04] hover:border-[#00d4ff] hover:bg-[#006994]/35 px-3 py-2 text-[11px] font-semibold text-[#7dd3fc] hover:text-white transition cursor-pointer"
      >
        <Download size={14} className="text-[#00d4ff] shrink-0" />
        <span>{nativeReady ? 'Install IntelliPOS App' : 'Add IntelliPOS to Home Screen'}</span>
      </button>
    )
  } else {
    buttonEl = (
      <button
        type="button"
        onClick={handleClick}
        title={nativeReady ? 'Install IntelliPOS App' : 'How to Install IntelliPOS App'}
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer shadow-2xs',
          nativeReady
            ? 'border-[var(--color-forest)] bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest-deep)]'
            : 'border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
        )}
      >
        <Download size={15} className={nativeReady ? 'text-white' : 'text-[var(--color-forest)]'} />
        <span className="hidden sm:inline">Install App</span>
      </button>
    )
  }

  return (
    <>
      {buttonEl}
      {showGuideModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-sm animate-fade-in overflow-y-auto"
            onClick={() => setShowGuideModal(false)}
          >
            <div
              className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl animate-scale-up text-[var(--color-ink)]"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={guide.title}
            >
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--color-line)]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 rounded-2xl bg-[var(--color-forest)]/10 text-[var(--color-forest)] flex items-center justify-center shrink-0">
                    <GuideHeroIcon size={22} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold text-[var(--color-ink)]">
                      {guide.title}
                    </h3>
                    <p className="text-xs text-[var(--color-muted)] mt-0.5 leading-snug">
                      {guide.subtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="Close install instructions"
                  className="rounded-xl p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {guide.steps.map(({ label, detail, Icon }) => (
                  <div
                    key={label}
                    className="flex items-start gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/70 p-3.5"
                  >
                    <div className="h-8 w-8 rounded-xl bg-white border border-[var(--color-line)] text-[var(--color-forest)] flex items-center justify-center shrink-0">
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--color-ink)]">{label}</div>
                      <div className="text-[11px] text-[var(--color-muted)] mt-0.5 leading-relaxed">
                        {detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="w-full sm:w-auto min-h-[42px] rounded-xl bg-[var(--color-forest)] px-5 py-2.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition"
                >
                  Got It
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
