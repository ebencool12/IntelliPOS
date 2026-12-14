import { useState, useEffect } from 'react'
import {
  Palette,
  Sun,
  Moon,
  Clock,
  Sparkles,
  Check,
  RotateCcw,
  Upload,
  X,
  Image as ImageIcon,
  Save,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Eye,
  Sliders,
  Calendar,
  Printer,
  Receipt,
  Laptop,
} from 'lucide-react'
import { useStore } from '../context/StoreContext'
import { RETAIL_PRESETS, extractColorsFromLogo, applyTheme, getAutoScheduleStatus, formatTime12h, getContrastTextColor, getReadableColor } from '../lib/theme'
import { RECEIPT_FONTS, printSaleReceipt } from '../lib/print'
import Receipt3DStage from './Receipt3DStage'

const SCHEDULE_PRESETS = [
  { label: '7:00 PM – 6:00 AM', start: '19:00', end: '06:00', name: 'Standard Retail' },
  { label: '8:30 PM – 7:00 AM', start: '20:30', end: '07:00', name: 'Late Evening' },
  { label: '6:00 PM – 6:00 AM', start: '18:00', end: '06:00', name: 'Early Sunset' },
  { label: '10:00 PM – 5:30 AM', start: '22:00', end: '05:30', name: 'Night Shift' },
]

export default function ThemeCustomizerModal({ isOpen, onClose }) {
  const { settings, previewTheme, resetThemePreview, saveTheme } = useStore()

  const [themeMode, setThemeMode] = useState('LIGHT')
  const [selectedPreset, setSelectedPreset] = useState('SEA_BLUE')
  const [primaryColor, setPrimaryColor] = useState('#006994')
  const [accentColor, setAccentColor] = useState('#0ea5e9')
  const [storeLogo, setStoreLogo] = useState('')
  const [logoPalette, setLogoPalette] = useState([])
  const [autoStart, setAutoStart] = useState('19:00')
  const [autoEnd, setAutoEnd] = useState('06:00')
  const [receiptFont, setReceiptFont] = useState('sans')
  const [previewMode, setPreviewMode] = useState('register')
  const [logoExtracting, setLogoExtracting] = useState(false)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [error, setError] = useState('')
  const [simulateNight, setSimulateNight] = useState(false)
  const [testPrintTrigger, setTestPrintTrigger] = useState(0)

  const scheduleStatus = getAutoScheduleStatus(
    { brand_auto_start: autoStart, brand_auto_end: autoEnd },
    simulateNight
  )

  // Sync state with settings whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setThemeMode(settings?.brand_mode || 'LIGHT')
      setSelectedPreset(settings?.brand_theme || 'SEA_BLUE')
      setPrimaryColor(settings?.brand_primary || '#006994')
      setAccentColor(settings?.brand_accent || '#0ea5e9')
      const currentLogo = settings?.store_logo || ''
      setStoreLogo(currentLogo)
      setAutoStart(settings?.brand_auto_start || '19:00')
      setAutoEnd(settings?.brand_auto_end || '06:00')
      setReceiptFont(settings?.receipt_font || 'sans')
      setPreviewMode('register')
      setSimulateNight(false)
      setNotice('')
      setSaveSuccess(false)
      setError('')

      if (currentLogo) {
        extractColorsFromLogo(currentLogo).then((extracted) => {
          if (extracted?.palette?.length) {
            setLogoPalette(extracted.palette)
          }
        }).catch(() => {})
      } else {
        setLogoPalette([])
      }
    }
  }, [isOpen])

  if (!isOpen) return null

  function triggerPreview(updated = {}) {
    const isSimulated = updated.simulate_night !== undefined ? updated.simulate_night : simulateNight
    previewTheme?.({
      brand_theme: updated.preset ?? selectedPreset,
      brand_primary: updated.primary ?? primaryColor,
      brand_accent: updated.accent ?? accentColor,
      brand_mode: updated.mode ?? themeMode,
      brand_auto_start: updated.auto_start ?? autoStart,
      brand_auto_end: updated.auto_end ?? autoEnd,
      simulate_night: isSimulated,
    })
  }

  function handleScheduleTimeChange(field, val) {
    if (field === 'start') {
      setAutoStart(val)
      triggerPreview({ auto_start: val })
    } else {
      setAutoEnd(val)
      triggerPreview({ auto_end: val })
    }
  }

  function handleApplyPresetSchedule(start, end) {
    setAutoStart(start)
    setAutoEnd(end)
    triggerPreview({ auto_start: start, auto_end: end })
    setNotice(`Auto schedule updated: Night Lounge from ${formatTime12h(start)} to ${formatTime12h(end)}`)
  }

  function handleSelectPreset(preset) {
    setSelectedPreset(preset.id)
    setPrimaryColor(preset.primary)
    setAccentColor(preset.accent)
    triggerPreview({
      preset: preset.id,
      primary: preset.primary,
      accent: preset.accent,
    })
  }

  function handleModeChange(mode) {
    setThemeMode(mode)
    setSimulateNight(false)
    triggerPreview({ mode, simulate_night: false })
  }

  function handlePrimaryColorChange(val) {
    setPrimaryColor(val)
    setSelectedPreset('CUSTOM')
    triggerPreview({ preset: 'CUSTOM', primary: val })
  }

  function handleAccentColorChange(val) {
    setAccentColor(val)
    setSelectedPreset('CUSTOM')
    triggerPreview({ preset: 'CUSTOM', accent: val })
  }

  async function handleLogoUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 2 * 1024 * 1024) {
      setError('Logo image must be under 2MB')
      return
    }

    const reader = new FileReader()
    reader.onload = async (evt) => {
      const dataUrl = evt.target.result
      setStoreLogo(dataUrl)
      setLogoExtracting(true)
      try {
        const extracted = await extractColorsFromLogo(dataUrl)
        if (extracted?.primary) {
          const palette = extracted.palette?.length ? extracted.palette : [extracted.primary, extracted.accent || '#0ea5e9']
          setLogoPalette(palette)
          setSelectedPreset('LOGO')
          setPrimaryColor(extracted.primary)
          setAccentColor(extracted.accent || '#0ea5e9')
          triggerPreview({
            preset: 'LOGO',
            primary: extracted.primary,
            accent: extracted.accent || '#0ea5e9',
          })
          setNotice(`Extracted dominant colors from logo: ${extracted.primary} and ${extracted.accent}`)
        }
      } catch (err) {
        console.warn('Could not extract colors from logo:', err)
      } finally {
        setLogoExtracting(false)
      }
    }
    reader.readAsDataURL(file)
  }

  async function handleReExtractLogo() {
    if (!storeLogo) return
    setLogoExtracting(true)
    try {
      const extracted = await extractColorsFromLogo(storeLogo)
      if (extracted?.primary) {
        const palette = extracted.palette?.length ? extracted.palette : [extracted.primary, extracted.accent || '#0ea5e9']
        setLogoPalette(palette)
        setSelectedPreset('LOGO')
        setPrimaryColor(extracted.primary)
        setAccentColor(extracted.accent || '#0ea5e9')
        triggerPreview({
          preset: 'LOGO',
          primary: extracted.primary,
          accent: extracted.accent || '#0ea5e9',
        })
        setNotice(`Re-extracted colors: Primary ${extracted.primary}, Accent ${extracted.accent}`)
      }
    } catch (err) {
      console.warn('Re-extract error:', err)
    } finally {
      setLogoExtracting(false)
    }
  }

  function handleRemoveLogo() {
    setStoreLogo('')
    setLogoPalette([])
    setNotice('Store logo removed.')
  }

  function handleReset() {
    if (settings) {
      setThemeMode(settings.brand_mode || 'LIGHT')
      setSelectedPreset(settings.brand_theme || 'SEA_BLUE')
      setPrimaryColor(settings.brand_primary || '#006994')
      setAccentColor(settings.brand_accent || '#0ea5e9')
      setStoreLogo(settings.store_logo || '')
      setAutoStart(settings.brand_auto_start || '19:00')
      setAutoEnd(settings.brand_auto_end || '06:00')
      setReceiptFont(settings.receipt_font || 'sans')
      setSimulateNight(false)
      resetThemePreview?.()
      setNotice('Reset to currently saved store theme.')
    }
  }

  function handleClose() {
    resetThemePreview?.()
    onClose()
  }

  async function handleSave() {
    setSaving(true)
    setError('')
    setSaveSuccess(false)
    try {
      const themePayload = {
        brand_theme: selectedPreset,
        brand_primary: primaryColor,
        brand_accent: accentColor,
        brand_mode: themeMode,
        brand_auto_start: autoStart,
        brand_auto_end: autoEnd,
        store_logo: storeLogo,
        receipt_font: receiptFont,
      }
      await saveTheme(themePayload)
      setSaveSuccess(true)
      setTimeout(() => {
        onClose()
      }, 1200)
    } catch (err) {
      setError(err.message || 'Failed to save store theme.')
    } finally {
      setSaving(false)
    }
  }

  const storeName = settings?.store_name || 'IntelliPOS Retail'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative my-auto w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-3xl border border-[var(--color-line)] bg-white shadow-2xl overflow-hidden animate-scale-up">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-line)] px-6 py-4 bg-[var(--color-surface)] shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--color-forest)] text-white shadow-sm">
              <Palette size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                  Customize Store Theme & Visual Identity
                </h2>
                <span className="rounded-full bg-[var(--color-forest)]/15 px-2.5 py-0.5 text-[10px] font-bold text-[var(--color-forest-deep)] border border-[var(--color-forest)]/30">
                  Store Admin
                </span>
              </div>
              <p className="text-xs text-[var(--color-muted)]">
                Tune brand colors, terminal lighting mode, and register accents for {storeName}.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl p-2 text-[var(--color-muted)] hover:bg-[var(--color-line)]/50 hover:text-[var(--color-ink)] transition cursor-pointer"
            title="Close Customizer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body - Scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Notifications */}
          {notice && (
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-300 p-3.5 text-xs font-semibold text-emerald-900 animate-fade-up">
              <Sparkles size={16} className="text-emerald-600 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-300 p-3.5 text-xs font-semibold text-rose-900 animate-fade-up">
              <AlertCircle size={16} className="text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {saveSuccess && (
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-400 p-3.5 text-xs font-bold text-emerald-900 animate-fade-up">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              <span>Theme changes saved successfully! Applying across all terminals...</span>
            </div>
          )}

          {/* Section 1: Terminal Lighting & Mode */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)] flex items-center gap-1.5">
                <Sun size={14} className="text-[var(--color-forest)]" />
                <span>1. Terminal Display & Lighting Mode</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[var(--color-muted)]">
                  Active: <span className="text-[var(--color-forest)] font-bold">{themeMode}</span>
                </span>
                {themeMode === 'AUTO' && (
                  <span className="rounded-full bg-teal-500/10 px-2 py-0.5 text-[10px] font-bold text-teal-700 border border-teal-500/20">
                    Auto-Schedule Active
                  </span>
                )}
              </div>
            </div>

            {/* Mode Select Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => handleModeChange('LIGHT')}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  themeMode === 'LIGHT'
                    ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)] shadow-xs'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)]/50 hover:bg-[var(--color-surface)]'
                }`}
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 shrink-0">
                  <Sun size={18} />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs text-[var(--color-ink)]">Daylight Clean</div>
                  <div className="text-[10px] text-[var(--color-muted)]">Fixed daylight light mode</div>
                </div>
                {themeMode === 'LIGHT' && <Check size={14} className="ml-auto text-[var(--color-forest)]" />}
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('DARK')}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  themeMode === 'DARK'
                    ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)] shadow-xs'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)]/50 hover:bg-[var(--color-surface)]'
                }`}
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-900 text-indigo-200 shrink-0">
                  <Moon size={18} />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs text-[var(--color-ink)]">Night Lounge</div>
                  <div className="text-[10px] text-[var(--color-muted)]">Fixed obsidian dark mode</div>
                </div>
                {themeMode === 'DARK' && <Check size={14} className="ml-auto text-[var(--color-forest)]" />}
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('AUTO')}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  themeMode === 'AUTO'
                    ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)] shadow-xs'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)]/50 hover:bg-[var(--color-surface)]'
                }`}
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800 shrink-0">
                  <Laptop size={18} />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs text-[var(--color-ink)]">Device Default (Auto)</div>
                  <div className="text-[10px] text-[var(--color-muted)]">Auto-syncs with macOS / Windows / iOS / Android</div>
                </div>
                {themeMode === 'AUTO' && <Check size={14} className="ml-auto text-[var(--color-forest)]" />}
              </button>
            </div>

            {/* Device System Appearance Sync Card */}
            {themeMode === 'AUTO' && (
              <div className="mt-3.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/80 p-4 space-y-4 animate-fade-up">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-xs font-bold text-[var(--color-ink)]">
                      {typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
                        ? '🌙 Device OS is currently in Dark Mode'
                        : '☀️ Device OS is currently in Light Mode'}
                    </span>
                    <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-500/20">
                      Device System Sync Active
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[var(--color-muted)]">
                    Auto-adapts to device settings
                  </span>
                </div>

                <div className="rounded-xl bg-white border border-[var(--color-line)] p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                    <Laptop size={14} className="text-[var(--color-forest)]" />
                    <span>Hardware Display Appearance Synchronization</span>
                  </div>
                  <p className="text-xs text-[var(--color-muted)] leading-relaxed">
                    This terminal dynamically matches your device's operating system dark/light mode preference. Whenever the device appearance switches, IntelliPOS automatically changes in real-time.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--color-line)]">
                    <div className="text-[10px] text-[var(--color-muted)]">
                      Want to test how the Night Lounge dark mode will look?
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !simulateNight
                        setSimulateNight(next)
                        triggerPreview({ mode: 'AUTO', simulate_night: next })
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer ${
                        simulateNight
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                          : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)] hover:bg-white'
                      }`}
                    >
                      <Moon size={13} />
                      <span>{simulateNight ? 'Simulating Night Lounge (Active)' : 'Test Night Lounge Preview'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Retail Preset Colorways */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)] flex items-center gap-1.5">
                <Palette size={14} className="text-[var(--color-forest)]" />
                <span>2. Retail Theme Presets</span>
              </label>
              <span className="text-[11px] font-semibold text-[var(--color-muted)]">
                {selectedPreset === 'CUSTOM'
                  ? 'Custom Palette'
                  : selectedPreset === 'LOGO'
                  ? 'Logo Palette'
                  : RETAIL_PRESETS.find((p) => p.id === selectedPreset)?.name}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {RETAIL_PRESETS.map((preset) => {
                const isSelected = selectedPreset === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`flex flex-col text-left rounded-2xl border p-3 transition cursor-pointer ${
                      isSelected
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)] shadow-xs'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)]/40 hover:bg-white hover:border-[var(--color-line)]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-4 w-4 rounded-full shadow-xs border border-white"
                          style={{ backgroundColor: preset.primary }}
                        />
                        <span
                          className="h-3 w-3 rounded-full shadow-xs border border-white"
                          style={{ backgroundColor: preset.accent }}
                        />
                      </div>
                      {isSelected && <Check size={13} className="text-[var(--color-forest)]" />}
                    </div>
                    <div className="text-xs font-bold text-[var(--color-ink)] truncate">{preset.name}</div>
                    <div className="text-[10px] text-[var(--color-muted)] truncate">{preset.niche}</div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Section 3: Fine-Tune Hex Color Pickers */}
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/40 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)] flex items-center gap-1.5">
                <Sliders size={14} className="text-[var(--color-forest)]" />
                <span>3. Fine-Tune Custom Brand Colors</span>
              </label>
              {selectedPreset === 'CUSTOM' && (
                <span className="text-[10px] font-bold text-[var(--color-forest)] bg-[var(--color-forest)]/10 px-2 py-0.5 rounded-full border border-[var(--color-forest)]/30">
                  Custom Colors Active
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Primary Color Picker */}
              <div className="rounded-xl border border-[var(--color-line)] bg-white p-3 space-y-2">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Primary Brand Color
                </label>
                <div className="flex items-center gap-2.5">
                  <div className="relative h-9 w-9 shrink-0 rounded-lg overflow-hidden border border-[var(--color-line)] shadow-inner">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => handlePrimaryColorChange(e.target.value)}
                      className="absolute -top-3 -left-3 h-16 w-16 cursor-pointer border-0 p-0"
                    />
                  </div>
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => handlePrimaryColorChange(e.target.value)}
                    maxLength={7}
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 font-mono text-xs font-bold text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                  />
                </div>
                {/* Popular Swatches */}
                <div className="flex items-center gap-1.5 pt-1">
                  {['#006994', '#146c43', '#4f46e5', '#5c3d2e', '#0d9488', '#18181b', '#dc2626', '#2563eb'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handlePrimaryColorChange(hex)}
                      className="h-5 w-5 rounded-md border border-white shadow-xs transition hover:scale-110 cursor-pointer"
                      style={{ backgroundColor: hex }}
                      title={`Select ${hex}`}
                    />
                  ))}
                </div>
              </div>

              {/* Accent Color Picker */}
              <div className="rounded-xl border border-[var(--color-line)] bg-white p-3 space-y-2">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Accent Highlight Color
                </label>
                <div className="flex items-center gap-2.5">
                  <div className="relative h-9 w-9 shrink-0 rounded-lg overflow-hidden border border-[var(--color-line)] shadow-inner">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => handleAccentColorChange(e.target.value)}
                      className="absolute -top-3 -left-3 h-16 w-16 cursor-pointer border-0 p-0"
                    />
                  </div>
                  <input
                    type="text"
                    value={accentColor}
                    onChange={(e) => handleAccentColorChange(e.target.value)}
                    maxLength={7}
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 font-mono text-xs font-bold text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                  />
                </div>
                {/* Popular Swatches */}
                <div className="flex items-center gap-1.5 pt-1">
                  {['#0ea5e9', '#c8921a', '#06b6d4', '#d97706', '#0284c7', '#db2777', '#f59e0b', '#10b981'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleAccentColorChange(hex)}
                      className="h-5 w-5 rounded-md border border-white shadow-xs transition hover:scale-110 cursor-pointer"
                      style={{ backgroundColor: hex }}
                      title={`Select ${hex}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Store Logo & Auto-Extraction */}
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)] flex items-center gap-1.5">
                <Sparkles size={14} className="text-[var(--color-forest)]" />
                <span>4. Store Logo & Auto-Color Extraction</span>
              </label>
              {storeLogo && (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Logo Active
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-white p-2 shadow-xs shrink-0 overflow-hidden">
                {storeLogo ? (
                  <img src={storeLogo} alt="Logo" className="max-h-full max-w-full object-contain" />
                ) : (
                  <ImageIcon size={28} className="text-[var(--color-muted)]" />
                )}
              </div>

              <div className="flex-1 space-y-1.5 text-center sm:text-left">
                <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-xs transition cursor-pointer">
                    <Upload size={14} />
                    <span>{storeLogo ? 'Change Logo' : 'Upload Store Logo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>

                  {storeLogo && (
                    <>
                      <button
                        type="button"
                        onClick={handleReExtractLogo}
                        disabled={logoExtracting}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition cursor-pointer disabled:opacity-50"
                      >
                        {logoExtracting ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} />}
                        <span>Auto-Extract Colors</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    </>
                  )}
                </div>
                <p className="text-[10px] text-[var(--color-muted)]">
                  HTML5 Canvas scans your logo and isolates dominant brand and accent colors automatically.
                </p>
              </div>
            </div>

            {/* Interactive Palette Detected from Logo */}
            {logoPalette && logoPalette.length > 0 && (
              <div className="mt-3 rounded-2xl border border-[var(--color-line)] bg-white dark:bg-[var(--color-panel)] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                    <Sparkles size={13} className="text-[var(--color-forest)]" />
                    Colors Detected in Logo ({logoPalette.length})
                  </span>
                  <span className="text-[10px] text-[var(--color-muted)]">
                    Click swatch button to set Primary or Accent
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {logoPalette.map((hex) => {
                    const isPrimary = primaryColor.toLowerCase() === hex.toLowerCase()
                    const isAccent = accentColor.toLowerCase() === hex.toLowerCase()
                    return (
                      <div
                        key={hex}
                        className={`flex items-center gap-1.5 rounded-xl border p-1.5 transition ${
                          isPrimary
                            ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)]/20'
                            : isAccent
                            ? 'border-[var(--color-amber)] bg-[var(--color-amber)]/10 ring-2 ring-[var(--color-amber)]/20'
                            : 'border-[var(--color-line)] bg-[var(--color-surface)]/60 hover:bg-white hover:border-[var(--color-muted)]'
                        }`}
                      >
                        <div
                          className="h-6 w-6 rounded-lg border border-black/15 shadow-xs shrink-0"
                          style={{ backgroundColor: hex }}
                        />
                        <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink)]">
                          {hex}
                        </span>
                        <div className="flex items-center gap-1 ml-0.5">
                          <button
                            type="button"
                            onClick={() => handlePrimaryColorChange(hex)}
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold transition cursor-pointer ${
                              isPrimary
                                ? 'bg-[var(--color-forest)] text-white shadow-xs'
                                : 'bg-black/5 hover:bg-[var(--color-forest)] hover:text-white text-[var(--color-muted)]'
                            }`}
                            title={`Set ${hex} as Primary Color`}
                          >
                            {isPrimary ? '✓ Primary' : 'Primary'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAccentColorChange(hex)}
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold transition cursor-pointer ${
                              isAccent
                                ? 'bg-[var(--color-amber)] text-white shadow-xs'
                                : 'bg-black/5 hover:bg-[var(--color-amber)] hover:text-white text-[var(--color-muted)]'
                            }`}
                            title={`Set ${hex} as Accent Color`}
                          >
                            {isAccent ? '✓ Accent' : 'Accent'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Section 5: Live Interactive POS & Receipt Simulation */}
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]">
                <Eye size={14} className="text-[var(--color-forest)]" />
                <span>Live Interactive Preview</span>
              </div>

              {/* Segmented View Switch */}
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[var(--color-line)] shadow-2xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode('register')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    previewMode === 'register'
                      ? 'bg-[var(--color-forest)] text-white shadow-xs'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  POS Register
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('receipt')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    previewMode === 'receipt'
                      ? 'bg-[var(--color-forest)] text-white shadow-xs'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <Receipt size={13} />
                  <span>Thermal Receipt</span>
                </button>
              </div>
            </div>

            {previewMode === 'register' ? (
              <div className="rounded-xl border border-[var(--color-line)] bg-white p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
                  <div className="flex items-center gap-2">
                    {storeLogo ? (
                      <img src={storeLogo} alt="Logo" className="h-7 w-7 rounded-lg object-contain bg-white p-0.5 border border-[var(--color-line)]" />
                    ) : (
                      <div
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-xs font-bold"
                        style={{ backgroundColor: primaryColor, color: getContrastTextColor(primaryColor) }}
                      >
                        {storeName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-bold text-[var(--color-ink)]">{storeName}</div>
                      <div className="text-[10px] text-[var(--color-muted)]">Active POS Register</div>
                    </div>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs"
                    style={{ backgroundColor: accentColor, color: getContrastTextColor(accentColor) }}
                  >
                    ONLINE
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--color-muted)]">Sample Order Item</span>
                  <span className="font-bold text-[var(--color-ink)]">GHS 45.00</span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    className="flex-1 py-2 rounded-xl text-xs font-bold shadow-sm transition"
                    style={{ backgroundColor: primaryColor, color: getContrastTextColor(primaryColor) }}
                  >
                    Charge GHS 45.00
                  </button>
                  <button
                    type="button"
                    className="py-2 px-3 rounded-xl text-xs font-bold shadow-sm transition"
                    style={{ backgroundColor: accentColor, color: getContrastTextColor(accentColor) }}
                  >
                    MoMo Pay
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Font Selector Bar */}
                <div className="rounded-xl border border-[var(--color-line)] bg-white p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-[var(--color-muted)]">
                      Receipt Font Family:
                    </span>
                    <span className="text-[10px] font-mono font-bold text-[var(--color-forest)]">
                      {RECEIPT_FONTS[receiptFont]?.name}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {Object.values(RECEIPT_FONTS).map((font) => (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => setReceiptFont(font.id)}
                        className={`rounded-lg px-2 py-1.5 text-xs font-bold transition text-center cursor-pointer ${
                          receiptFont === font.id
                            ? 'bg-[var(--color-forest)] text-white shadow-xs'
                            : 'bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-line)]/50'
                        }`}
                        style={{ fontFamily: font.stack }}
                      >
                        {font.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3D Animated Thermal Receipt Container */}
                <div className="rounded-2xl border border-[var(--color-line)] bg-gradient-to-b from-[#f5faff] to-[#e8f4fc]/70 p-3">
                  <Receipt3DStage
                    compact
                    sale={{
                      receipt_no: 'REC-2026-0089',
                      status: 'PAID',
                      cashier_name: 'Kwame',
                      created_at: new Date().toISOString(),
                      items: [
                        { product_name: 'Fresh Milk 1L', qty: 2, line_total: 24.0 },
                        { product_name: 'Whole Wheat Bread', qty: 1, line_total: 21.0 },
                      ],
                      subtotal: 45.0,
                      discount: 0,
                      tax: 0,
                      total: 45.0,
                      payments: [{ method: 'CASH', amount: 45.0, status: 'SUCCESS' }],
                    }}
                    store={{
                      ...settings,
                      store_name: storeName,
                      store_logo: storeLogo,
                      brand_primary: primaryColor,
                      brand_accent: accentColor,
                      receipt_color: primaryColor,
                      receipt_accent_color: accentColor,
                      receipt_font: receiptFont,
                    }}
                    currency="GHS"
                    printTrigger={testPrintTrigger}
                  />
                </div>

                {/* Quick Print Test */}
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setTestPrintTrigger((n) => n + 1)
                      const sampleSale = {
                        receipt_no: 'REC-DEMO-001',
                        status: 'PAID',
                        cashier_name: 'Cashier Staff',
                        created_at: new Date().toISOString(),
                        items: [
                          { product_name: 'Fresh Milk 1L', qty: 2, line_total: 24.0 },
                          { product_name: 'Whole Wheat Bread', qty: 1, line_total: 21.0 },
                        ],
                        subtotal: 45.0,
                        discount: 0,
                        tax: 0,
                        total: 45.0,
                        payments: [{ method: 'CASH', amount: 45.0, status: 'SUCCESS' }],
                      }
                      setTimeout(() => {
                        printSaleReceipt(
                          sampleSale,
                          {
                            ...settings,
                            store_name: storeName,
                            store_logo: storeLogo,
                            brand_primary: primaryColor,
                            brand_accent: accentColor,
                            receipt_color: primaryColor,
                            receipt_accent_color: accentColor,
                            receipt_font: receiptFont,
                          },
                          'GHS'
                        )
                      }, 650)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-2xs transition cursor-pointer"
                  >
                    <Printer size={13} />
                    <span>Test Print Receipt</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-[var(--color-line)] px-6 py-4 bg-[var(--color-surface)] shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-white text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-xs transition cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-[var(--color-line)] bg-white text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] shadow-md transition cursor-pointer disabled:opacity-50"
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? 'Saving Theme...' : 'Save & Apply Theme'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
