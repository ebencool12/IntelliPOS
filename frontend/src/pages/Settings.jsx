import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  Store,
  Printer,
  CreditCard,
  Package,
  Save,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Banknote,
  Receipt,
  FileText,
  Shield,
  Eye,
  Sliders,
  ShieldCheck,
  KeyRound,
  QrCode,
  Lock,
  Copy,
  Check,
  RefreshCw,
  User,
  Building2,
  MapPin,
  Phone,
  Mail,
  Palette,
  Sun,
  Moon,
  Upload,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Clock,
  RotateCcw,
  Laptop,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { useStore } from '../context/StoreContext'
import { useAuth } from '../context/AuthContext'
import { RETAIL_PRESETS, extractColorsFromLogo, getAutoScheduleStatus, formatTime12h, getContrastTextColor, getReadableColor } from '../lib/theme'
import { RECEIPT_FONTS, printSaleReceipt } from '../lib/print'
import Receipt3DStage from '../components/Receipt3DStage'

const SCHEDULE_PRESETS = [
  { label: '7:00 PM – 6:00 AM', start: '19:00', end: '06:00', name: 'Standard Retail' },
  { label: '8:30 PM – 7:00 AM', start: '20:30', end: '07:00', name: 'Late Evening' },
  { label: '6:00 PM – 6:00 AM', start: '18:00', end: '06:00', name: 'Early Sunset' },
  { label: '10:00 PM – 5:30 AM', start: '22:00', end: '05:30', name: 'Night Shift' },
]

const initialForm = {
  // Store Profile
  store_name: '',
  branch_name: '',
  branch_location: '',
  branch_address: '',
  branch_phone: '',
  branch_email: '',
  store_phone: '',
  store_email: '',
  store_address: '',
  tin_number: '',

  // Receipt & Print
  receipt_footer: '',
  receipt_policy: '',
  paper_width: '80mm',
  print_cashier_name: 'true',
  print_tax_breakdown: 'true',
  print_qr_code: 'true',
  auto_print_receipt: 'false',
  receipt_color: '#006994',
  receipt_accent_color: '#0ea5e9',
  receipt_font: 'sans',
  receipt_show_logo: 'true',

  // Payments & Tax
  currency: 'GHS',
  tax_rate: '0',
  tax_mode: 'INCLUSIVE',
  max_cashier_discount: '15',
  enable_cash: 'true',
  enable_momo: 'true',
  enable_split: 'true',
  momo_phone: '',
  momo_provider: 'MTN',
  momo_env: 'SANDBOX',

  // Inventory Rules
  default_reorder_level: '5',
  allow_negative_stock: 'false',
  sku_prefix: 'IFM-',

  // Colors & Store Branding (Options 1, 2, 3)
  brand_theme: 'SEA_BLUE',
  brand_primary: '#006994',
  brand_accent: '#0ea5e9',
  brand_mode: 'LIGHT',
  brand_auto_start: '19:00',
  brand_auto_end: '06:00',
  store_logo: '',
}

export default function Settings() {
  const { settings, refreshSettings, previewTheme, resetThemePreview, saveTheme } = useStore()
  const { user, updateUser } = useAuth()
  const location = useLocation()
  const [activeTab, setActiveTab] = useState('profile')
  const [form, setForm] = useState(initialForm)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [saving, setSaving] = useState(false)
  const [themeSaving, setThemeSaving] = useState(false)
  const [themeNotice, setThemeNotice] = useState('')
  const [logoExtracting, setLogoExtracting] = useState(false)
  const [logoPalette, setLogoPalette] = useState([])
  const [extractNotice, setExtractNotice] = useState('')
  const [simulateNight, setSimulateNight] = useState(false)
  const [formInitialized, setFormInitialized] = useState(false)
  const [testPrintTrigger, setTestPrintTrigger] = useState(0)

  const scheduleStatus = getAutoScheduleStatus(
    { brand_auto_start: form.brand_auto_start, brand_auto_end: form.brand_auto_end },
    simulateNight
  )

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const tab = params.get('tab') || location.hash.replace('#', '')
    if (tab && ['profile', 'branding', 'admin', 'receipt', 'payments', 'inventory', 'security'].includes(tab)) {
      setActiveTab(tab)
    }
  }, [location])

  // Admin Personal Details state
  const [adminName, setAdminName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPhone, setAdminPhone] = useState('')
  const [adminSaving, setAdminSaving] = useState(false)
  const [adminMsg, setAdminMsg] = useState({ type: '', text: '' })

  useEffect(() => {
    if (user) {
      setAdminName(user.name || '')
      setAdminEmail(user.email || '')
      setAdminPhone(user.phone || '')
    }
  }, [user])

  async function handleAdminProfileSubmit(e) {
    e.preventDefault()
    setAdminSaving(true)
    setAdminMsg({ type: '', text: '' })
    try {
      const res = await api('/auth/profile', {
        method: 'PUT',
        body: {
          name: adminName.trim(),
          email: adminEmail.trim(),
          phone: adminPhone.trim(),
        },
      })
      if (res?.user) {
        updateUser?.(res.user)
      }
      setAdminMsg({ type: 'success', text: 'Admin profile details saved successfully!' })
    } catch (err) {
      setAdminMsg({ type: 'error', text: err.message || 'Failed to update admin profile.' })
    } finally {
      setAdminSaving(false)
    }
  }

  async function handleSaveThemeOnly() {
    setThemeSaving(true)
    setError('')
    setThemeNotice('')
    try {
      await saveTheme({
        brand_theme: form.brand_theme,
        brand_primary: form.brand_primary,
        brand_accent: form.brand_accent,
        brand_mode: form.brand_mode,
        brand_auto_start: form.brand_auto_start || '19:00',
        brand_auto_end: form.brand_auto_end || '06:00',
        store_logo: form.store_logo,
      })
      setThemeNotice('Store theme customized and applied across all terminals!')
      setFormInitialized(false)
      setTimeout(() => setThemeNotice(''), 6000)
    } catch (err) {
      setError(err.message || 'Failed to save store theme.')
    } finally {
      setThemeSaving(false)
    }
  }

  // 2FA Security states
  const [twoFaLoading, setTwoFaLoading] = useState(false)
  const [twoFaQr, setTwoFaQr] = useState('')
  const [twoFaSecret, setTwoFaSecret] = useState('')
  const [twoFaCode, setTwoFaCode] = useState('')
  const [twoFaDisablePass, setTwoFaDisablePass] = useState('')
  const [twoFaMsg, setTwoFaMsg] = useState({ type: '', text: '' })
  const [copiedSecret, setCopiedSecret] = useState(false)

  async function handleStart2FASetup() {
    setTwoFaLoading(true)
    setTwoFaMsg({ type: '', text: '' })
    try {
      const res = await api('/auth/2fa/setup', { method: 'POST' })
      setTwoFaQr(res.qrCode)
      setTwoFaSecret(res.secret)
    } catch (err) {
      setTwoFaMsg({ type: 'error', text: err.message || 'Failed to initialize 2FA setup' })
    } finally {
      setTwoFaLoading(false)
    }
  }

  async function handleVerify2FA(e) {
    e?.preventDefault()
    if (!twoFaCode || twoFaCode.trim().length < 6) {
      setTwoFaMsg({ type: 'error', text: 'Please enter the 6-digit code from your authenticator app.' })
      return
    }
    setTwoFaLoading(true)
    setTwoFaMsg({ type: '', text: '' })
    try {
      await api('/auth/2fa/verify', {
        method: 'POST',
        body: { token: twoFaCode.trim() },
      })
      updateUser?.({ two_fa_enabled: true })
      setTwoFaQr('')
      setTwoFaSecret('')
      setTwoFaCode('')
      setTwoFaMsg({ type: 'success', text: 'Two-factor authentication is now enabled on your account!' })
    } catch (err) {
      setTwoFaMsg({ type: 'error', text: err.message || 'Invalid code. Check your app and try again.' })
    } finally {
      setTwoFaLoading(false)
    }
  }

  async function handleDisable2FA(e) {
    e?.preventDefault()
    if (!twoFaDisablePass) {
      setTwoFaMsg({ type: 'error', text: 'Please enter your current account password to confirm.' })
      return
    }
    setTwoFaLoading(true)
    setTwoFaMsg({ type: '', text: '' })
    try {
      await api('/auth/2fa/disable', {
        method: 'POST',
        body: { password: twoFaDisablePass },
      })
      updateUser?.({ two_fa_enabled: false })
      setTwoFaDisablePass('')
      setTwoFaMsg({ type: 'success', text: 'Two-factor authentication has been disabled.' })
    } catch (err) {
      setTwoFaMsg({ type: 'error', text: err.message || 'Failed to disable 2FA. Verify your password.' })
    } finally {
      setTwoFaLoading(false)
    }
  }

  function handleCopySecret() {
    if (!twoFaSecret) return
    navigator.clipboard?.writeText(twoFaSecret)
    setCopiedSecret(true)
    setTimeout(() => setCopiedSecret(false), 2000)
  }

  useEffect(() => {
    if (!settings || formInitialized) return
    setForm({
      store_name: settings.store_name || '',
      branch_name: settings.branch_name || 'Main Branch',
      store_phone: settings.store_phone || '',
      store_email: settings.store_email || '',
      store_address: settings.store_address || '',
      tin_number: settings.tin_number || '',

      receipt_footer: settings.receipt_footer || 'Thank you for your purchase!',
      receipt_policy:
        settings.receipt_policy ||
        'Items returned within 7 days in original condition are eligible for exchange with receipt.',
      paper_width: settings.paper_width || '80mm',
      print_cashier_name: settings.print_cashier_name ?? 'true',
      print_tax_breakdown: settings.print_tax_breakdown ?? 'true',
      print_qr_code: settings.print_qr_code ?? 'true',
      auto_print_receipt: settings.auto_print_receipt ?? 'false',
      receipt_color: settings.receipt_color || settings.brand_primary || '#006994',
      receipt_accent_color: settings.receipt_accent_color || settings.brand_accent || '#0ea5e9',
      receipt_font: settings.receipt_font || 'sans',
      receipt_show_logo: settings.receipt_show_logo ?? 'true',

      currency: settings.currency || 'GHS',
      tax_rate: settings.tax_rate != null ? String(Number(settings.tax_rate) * 100) : '0',
      tax_mode: settings.tax_mode || 'INCLUSIVE',
      max_cashier_discount: settings.max_cashier_discount || '15',
      enable_cash: settings.enable_cash ?? 'true',
      enable_momo: settings.enable_momo ?? 'true',
      enable_split: settings.enable_split ?? 'true',
      momo_phone: settings.momo_phone || '',
      momo_provider: settings.momo_provider || 'MTN',
      momo_env: settings.momo_env || 'SANDBOX',

      default_reorder_level: settings.default_reorder_level || '5',
      allow_negative_stock: settings.allow_negative_stock ?? 'false',
      sku_prefix: settings.sku_prefix || 'IFM-',

      brand_theme: settings.brand_theme || 'SEA_BLUE',
      brand_primary: settings.brand_primary || '#006994',
      brand_accent: settings.brand_accent || '#0ea5e9',
      brand_mode: settings.brand_mode || 'LIGHT',
      brand_auto_start: settings.brand_auto_start || '19:00',
      brand_auto_end: settings.brand_auto_end || '06:00',
      store_logo: settings.store_logo || '',
    })
    if (settings.store_logo) {
      extractColorsFromLogo(settings.store_logo).then((extracted) => {
        if (extracted?.palette?.length) {
          setLogoPalette(extracted.palette)
        }
      }).catch(() => {})
    }
    setFormInitialized(true)
  }, [settings, formInitialized])

  // Reset theme preview when unmounting if changes were not saved
  useEffect(() => {
    return () => {
      resetThemePreview?.()
    }
  }, [resetThemePreview])

  function handleSelectPreset(preset) {
    setForm((prev) => ({
      ...prev,
      brand_theme: preset.id,
      brand_primary: preset.primary,
      brand_accent: preset.accent,
    }))
    previewTheme?.({
      brand_theme: preset.id,
      brand_primary: preset.primary,
      brand_accent: preset.accent,
      brand_mode: form.brand_mode,
      brand_auto_start: form.brand_auto_start,
      brand_auto_end: form.brand_auto_end,
    })
  }

  function handleColorChange(key, value) {
    setForm((prev) => {
      const updated = { ...prev, [key]: value, brand_theme: 'CUSTOM' }
      previewTheme?.({
        brand_theme: 'CUSTOM',
        brand_primary: updated.brand_primary,
        brand_accent: updated.brand_accent,
        brand_mode: updated.brand_mode,
        brand_auto_start: updated.brand_auto_start,
        brand_auto_end: updated.brand_auto_end,
      })
      return updated
    })
  }

  function handleModeChange(mode) {
    setSimulateNight(false)
    setForm((prev) => {
      const updated = { ...prev, brand_mode: mode }
      previewTheme?.({
        brand_theme: updated.brand_theme,
        brand_primary: updated.brand_primary,
        brand_accent: updated.brand_accent,
        brand_mode: mode,
        brand_auto_start: updated.brand_auto_start,
        brand_auto_end: updated.brand_auto_end,
        simulate_night: false,
      })
      return updated
    })
  }

  function handleScheduleTimeChange(field, val) {
    const key = field === 'start' ? 'brand_auto_start' : 'brand_auto_end'
    setForm((prev) => {
      const updated = { ...prev, [key]: val }
      previewTheme?.({
        brand_theme: updated.brand_theme,
        brand_primary: updated.brand_primary,
        brand_accent: updated.brand_accent,
        brand_mode: updated.brand_mode,
        brand_auto_start: updated.brand_auto_start,
        brand_auto_end: updated.brand_auto_end,
      })
      return updated
    })
  }

  function handleApplyPresetSchedule(start, end) {
    setForm((prev) => {
      const updated = { ...prev, brand_auto_start: start, brand_auto_end: end }
      previewTheme?.({
        brand_theme: updated.brand_theme,
        brand_primary: updated.brand_primary,
        brand_accent: updated.brand_accent,
        brand_mode: updated.brand_mode,
        brand_auto_start: start,
        brand_auto_end: end,
      })
      return updated
    })
    setThemeNotice(`Auto schedule updated: Night Lounge from ${formatTime12h(start)} to ${formatTime12h(end)}`)
  }

  async function handleLogoUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 2 * 1024 * 1024) {
      setError('Store logo image must be under 2MB')
      return
    }

    const reader = new FileReader()
    reader.onload = async (evt) => {
      const dataUrl = evt.target.result
      updateField('store_logo', dataUrl)
      setLogoExtracting(true)
      try {
        const extracted = await extractColorsFromLogo(dataUrl)
        if (extracted?.primary) {
          const palette = extracted.palette?.length ? extracted.palette : [extracted.primary, extracted.accent || '#0ea5e9']
          setLogoPalette(palette)
          setForm((prev) => ({
            ...prev,
            store_logo: dataUrl,
            brand_theme: 'LOGO',
            brand_primary: extracted.primary,
            brand_accent: extracted.accent || '#0ea5e9',
          }))
          previewTheme?.({
            brand_theme: 'LOGO',
            brand_primary: extracted.primary,
            brand_accent: extracted.accent || '#0ea5e9',
            brand_mode: form.brand_mode,
          })
          setExtractNotice(
            `Extracted dominant colors from storefront logo: Primary ${extracted.primary}, Accent ${extracted.accent}`
          )
          setTimeout(() => setExtractNotice(''), 6000)
        }
      } catch (err) {
        console.warn('Could not extract colors from logo:', err)
      } finally {
        setLogoExtracting(false)
      }
    }
    reader.readAsDataURL(file)
  }

  function handleRemoveLogo() {
    updateField('store_logo', '')
    setLogoPalette([])
  }

  async function handleReExtractLogo() {
    if (!form.store_logo) return
    setLogoExtracting(true)
    try {
      const extracted = await extractColorsFromLogo(form.store_logo)
      if (extracted?.primary) {
        const palette = extracted.palette?.length ? extracted.palette : [extracted.primary, extracted.accent || '#0ea5e9']
        setLogoPalette(palette)
        setForm((prev) => ({
          ...prev,
          brand_theme: 'LOGO',
          brand_primary: extracted.primary,
          brand_accent: extracted.accent || '#0ea5e9',
        }))
        previewTheme?.({
          brand_theme: 'LOGO',
          brand_primary: extracted.primary,
          brand_accent: extracted.accent || '#0ea5e9',
          brand_mode: form.brand_mode,
        })
        setExtractNotice(
          `Re-extracted colors: Primary ${extracted.primary}, Accent ${extracted.accent}`
        )
        setTimeout(() => setExtractNotice(''), 6000)
      }
    } catch (err) {
      console.warn('Re-extract error:', err)
    } finally {
      setLogoExtracting(false)
    }
  }

  function handleSelectLogoColor(hex, type) {
    if (type === 'primary') {
      setForm((prev) => ({
        ...prev,
        brand_theme: 'LOGO',
        brand_primary: hex,
      }))
      previewTheme?.({
        brand_theme: 'LOGO',
        brand_primary: hex,
        brand_accent: form.brand_accent,
        brand_mode: form.brand_mode,
      })
      setThemeNotice(`Assigned logo color ${hex} as Primary brand color`)
    } else {
      setForm((prev) => ({
        ...prev,
        brand_theme: 'LOGO',
        brand_accent: hex,
      }))
      previewTheme?.({
        brand_theme: 'LOGO',
        brand_primary: form.brand_primary,
        brand_accent: hex,
        brand_mode: form.brand_mode,
      })
      setThemeNotice(`Assigned logo color ${hex} as Accent highlight`)
    }
    setTimeout(() => setThemeNotice(''), 4000)
  }

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await api('/settings', {
        method: 'PUT',
        body: {
          ...form,
          tax_rate: Number(form.tax_rate || 0),
          max_cashier_discount: Number(form.max_cashier_discount || 0),
          default_reorder_level: Number(form.default_reorder_level || 5),
        },
      })
      await refreshSettings()
      setFormInitialized(false)
      setSuccess('All store settings have been saved and applied across the system.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-line)] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)]">
            Store & System Settings
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--color-muted)]">
            Configure store profile, thermal receipt printing, tax & payment policies, and inventory controls.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50"
        >
          <Save size={16} />
          <span>{saving ? 'Saving Changes…' : 'Save All Settings'}</span>
        </button>
      </div>

      {/* Global Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 animate-fade-up">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-900 animate-fade-up">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Settings Navigation Tabs */}
      <div className="flex rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1 overflow-x-auto no-scrollbar">
        {[
          { id: 'profile', label: '1. Branch & Store Profile', icon: Store },
          { id: 'branding', label: '2. Colors & Store Branding', icon: Palette },
          { id: 'admin', label: '3. My Admin Details', icon: User },
          { id: 'receipt', label: '4. Receipt & Printing', icon: Printer },
          { id: 'payments', label: '5. Payments & Tax', icon: CreditCard },
          { id: 'inventory', label: '6. Inventory Rules', icon: Package },
          { id: 'security', label: '7. Security & 2FA', icon: Shield },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
              activeTab === id
                ? 'bg-white text-[var(--color-forest-deep)] shadow-xs border border-[var(--color-line)]'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* ========================================================================= */}
        {/* TAB 1: STORE & BRANCH PROFILE & IDENTITY                                   */}
        {/* ========================================================================= */}
        {activeTab === 'profile' && (
          <div className="animate-fade-up space-y-6">
            {/* Active Branch Identity Card */}
            <div className="rounded-3xl border border-emerald-500/30 bg-emerald-50/50 p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                    <Building2 size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-emerald-950">
                        {form.branch_name || 'Active Branch'}
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/15 text-emerald-800 px-2.5 py-0.5 text-[10px] font-bold border border-emerald-600/30">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                        Branch Specific Settings
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800/80 mt-0.5">
                      This branch location and physical address will print on customer receipts and reports issued from this branch.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 pt-2 border-t border-emerald-600/20">
                <div>
                  <label className="block text-xs font-bold text-emerald-950 mb-1.5">
                    Branch Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.branch_name}
                    onChange={(e) => updateField('branch_name', e.target.value)}
                    placeholder="e.g. Accra Main Hub Branch"
                    className="w-full rounded-xl border border-emerald-600/30 bg-white px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-emerald-950 mb-1.5 flex items-center gap-1.5">
                    <MapPin size={13} className="text-emerald-700" />
                    <span>Branch District / City Location *</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={form.branch_location}
                    onChange={(e) => updateField('branch_location', e.target.value)}
                    placeholder="e.g. Osu Oxford Street, Accra"
                    className="w-full rounded-xl border border-emerald-600/30 bg-white px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-emerald-950 mb-1.5 flex items-center gap-1.5">
                    <MapPin size={13} className="text-emerald-700" />
                    <span>Branch Physical Street Address *</span>
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={form.branch_address}
                    onChange={(e) => updateField('branch_address', e.target.value)}
                    placeholder="e.g. Plot 14, Ring Road Central, Near Danquah Circle, Accra, Ghana"
                    className="w-full rounded-xl border border-emerald-600/30 bg-white px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-emerald-950 mb-1.5 flex items-center gap-1.5">
                    <Phone size={13} className="text-emerald-700" />
                    <span>Branch Contact Phone</span>
                  </label>
                  <input
                    type="text"
                    value={form.branch_phone}
                    onChange={(e) => updateField('branch_phone', e.target.value)}
                    placeholder="e.g. +233 24 123 4567"
                    className="w-full rounded-xl border border-emerald-600/30 bg-white px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-emerald-950 mb-1.5 flex items-center gap-1.5">
                    <Mail size={13} className="text-emerald-700" />
                    <span>Branch Contact Email</span>
                  </label>
                  <input
                    type="email"
                    value={form.branch_email}
                    onChange={(e) => updateField('branch_email', e.target.value)}
                    placeholder="e.g. osu-branch@bcssupermarket.com"
                    className="w-full rounded-xl border border-emerald-600/30 bg-white px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
              </div>
            </div>

            {/* Corporate / Company Identity Card */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  Company / Organization Profile
                </h2>
                <p className="text-xs text-[var(--color-muted)] mt-0.5">
                  General business profile, headquarters address, and tax identification for receipts and corporate reports.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Store / Company Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.store_name}
                    onChange={(e) => updateField('store_name', e.target.value)}
                    placeholder="e.g. BCS SUPER MARKET"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Tax Registration / TIN Number
                  </label>
                  <input
                    type="text"
                    value={form.tin_number}
                    onChange={(e) => updateField('tin_number', e.target.value)}
                    placeholder="e.g. C0012345678"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-mono text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Headquarters Phone *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.store_phone}
                    onChange={(e) => updateField('store_phone', e.target.value)}
                    placeholder="e.g. +233 24 123 4567"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Headquarters Support Email
                  </label>
                  <input
                    type="email"
                    value={form.store_email}
                    onChange={(e) => updateField('store_email', e.target.value)}
                    placeholder="e.g. support@bcssupermarket.com"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Headquarters Physical Address *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={form.store_address}
                    onChange={(e) => updateField('store_address', e.target.value)}
                    placeholder="e.g. Plot 14, Ring Road Central, Accra, Ghana"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: STORE BRANDING, COLORS & TERMINAL DISPLAY MODES (OPTIONS 1, 2, 3) */}
        {/* ========================================================================= */}
        {activeTab === 'branding' && (
          <div className="animate-fade-up space-y-6">
            {/* Header / Tenant Context Banner */}
            <div className="rounded-3xl border border-[var(--color-forest)]/30 bg-[var(--color-forest)]/5 p-6 sm:p-7 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 rounded-2xl bg-[var(--color-forest)] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Palette size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                      Multi-Tenant Store Theming & Visual Identity
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-forest)]/15 text-[var(--color-forest-deep)] px-2.5 py-0.5 text-[10px] font-bold border border-[var(--color-forest)]/30">
                      Scoped per Shop
                    </span>
                  </div>
                  <p className="text-xs text-[var(--color-muted)] mt-1 max-w-2xl">
                    Every physical shop can independently customize its brand colors, terminal display mode, and storefront logo. Changes are saved for your shop, cached for offline operation, and take effect instantly across all cashier POS terminals.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => {
                    resetThemePreview?.()
                    if (settings) {
                      setForm((prev) => ({
                        ...prev,
                        brand_theme: settings.brand_theme || 'SEA_BLUE',
                        brand_primary: settings.brand_primary || '#006994',
                        brand_accent: settings.brand_accent || '#0ea5e9',
                        brand_mode: settings.brand_mode || 'LIGHT',
                        store_logo: settings.store_logo || '',
                      }))
                    }
                    setThemeNotice('Preview discarded. Reverted to your saved store theme.')
                    setTimeout(() => setThemeNotice(''), 3500)
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-white text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-xs transition cursor-pointer"
                  title="Discard unsaved preview changes"
                >
                  <RotateCcw size={13} />
                  <span>Reset Preview</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveThemeOnly}
                  disabled={themeSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] shadow-sm transition cursor-pointer disabled:opacity-50"
                  title="Save theme changes immediately"
                >
                  {themeSaving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
                  <span>{themeSaving ? 'Saving…' : 'Save Theme'}</span>
                </button>
              </div>
            </div>

            {/* Theme Saved Banner */}
            {themeNotice && (
              <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-400 p-4 text-xs font-bold text-emerald-900 animate-fade-up">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <span>{themeNotice}</span>
              </div>
            )}

            {/* Extraction or Notification Banner */}
            {extractNotice && (
              <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-300 p-4 text-xs font-semibold text-emerald-900 animate-fade-up">
                <Sparkles className="h-5 w-5 shrink-0 text-emerald-600 animate-bounce" />
                <span>{extractNotice}</span>
              </div>
            )}

            {/* OPTION 1: CURATED RETAIL PRESETS & CUSTOM HEX PICKER */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
              <div className="border-b border-[var(--color-line)] pb-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-forest)] text-[11px] font-bold text-white">
                    1
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                    Option 1: Curated Retail Presets & Custom Hex Color Pickers
                  </h3>
                </div>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  Select a pre-tuned retail colorway optimized for contrast and readability, or customize exact primary and accent hex codes.
                </p>
              </div>

              {/* Retail Presets Grid */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-3 uppercase tracking-wider">
                  Select a Retail Theme Preset
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {RETAIL_PRESETS.map((preset) => {
                    const isSelected = form.brand_theme === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={`group relative text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/5 shadow-md ring-2 ring-[var(--color-forest)]'
                            : 'border-[var(--color-line)] bg-[var(--color-surface)]/40 hover:bg-white hover:border-[var(--color-forest)]/50 hover:shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-5 w-5 rounded-full shadow-xs border border-white"
                              style={{ backgroundColor: preset.primary }}
                            />
                            <span
                              className="h-4 w-4 rounded-full shadow-xs border border-white"
                              style={{ backgroundColor: preset.accent }}
                            />
                          </div>
                          {isSelected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-forest)] text-white">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                          {preset.name}
                        </div>
                        <div className="inline-block mt-0.5 rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-muted)] border border-[var(--color-line)]">
                          {preset.niche}
                        </div>
                        <p className="mt-2 text-[11px] text-[var(--color-muted)] leading-relaxed">
                          {preset.description}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Custom Hex Color Pickers */}
              <div className="pt-4 border-t border-[var(--color-line)]">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="text-xs font-bold text-[var(--color-ink)] uppercase tracking-wider">
                      Or Fine-Tune Custom Hex Brand Colors
                    </div>
                    <div className="text-[11px] text-[var(--color-muted)] mt-0.5">
                      Enter your brand's official primary and accent color codes.
                    </div>
                  </div>
                  {form.brand_theme === 'CUSTOM' && (
                    <span className="text-[11px] font-bold text-[var(--color-forest)] bg-[var(--color-forest)]/10 px-2 py-0.5 rounded-full border border-[var(--color-forest)]/30">
                      Custom Palette Active
                    </span>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Primary Color Picker */}
                  <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-4 space-y-2">
                    <label className="block text-xs font-bold text-[var(--color-ink)]">
                      Primary Brand Color (Buttons, Headers & Accents)
                    </label>
                    <div className="flex items-center gap-3">
                      <div className="relative h-11 w-11 shrink-0 rounded-xl overflow-hidden border border-[var(--color-line)] shadow-inner">
                        <input
                          type="color"
                          value={form.brand_primary || '#006994'}
                          onChange={(e) => handleColorChange('brand_primary', e.target.value)}
                          className="absolute -top-3 -left-3 h-16 w-16 cursor-pointer border-0 p-0"
                        />
                      </div>
                      <input
                        type="text"
                        value={form.brand_primary}
                        onChange={(e) => handleColorChange('brand_primary', e.target.value)}
                        placeholder="#006994"
                        maxLength={7}
                        className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 font-mono text-xs font-bold text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                      />
                    </div>
                    <p className="text-[10px] text-[var(--color-muted)]">
                      Used for primary checkout buttons, sidebar accents, active badges, and receipt headers.
                    </p>
                  </div>

                  {/* Accent Highlight Picker */}
                  <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-4 space-y-2">
                    <label className="block text-xs font-bold text-[var(--color-ink)]">
                      Accent Highlight Color (Tags, Badges, MoMo Highlights)
                    </label>
                    <div className="flex items-center gap-3">
                      <div className="relative h-11 w-11 shrink-0 rounded-xl overflow-hidden border border-[var(--color-line)] shadow-inner">
                        <input
                          type="color"
                          value={form.brand_accent || '#0ea5e9'}
                          onChange={(e) => handleColorChange('brand_accent', e.target.value)}
                          className="absolute -top-3 -left-3 h-16 w-16 cursor-pointer border-0 p-0"
                        />
                      </div>
                      <input
                        type="text"
                        value={form.brand_accent}
                        onChange={(e) => handleColorChange('brand_accent', e.target.value)}
                        placeholder="#0ea5e9"
                        maxLength={7}
                        className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 font-mono text-xs font-bold text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                      />
                    </div>
                    <p className="text-[10px] text-[var(--color-muted)]">
                      Used for promotional tags, active navigation pills, payment buttons, and alert highlights.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* OPTION 2: AUTOMATIC DOMINANT COLOR EXTRACTION FROM STORE LOGO */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
              <div className="border-b border-[var(--color-line)] pb-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-forest)] text-[11px] font-bold text-white">
                    2
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                    Option 2: Automatic Dominant Color Extraction from Store Logo
                  </h3>
                </div>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  Upload your storefront logo (.PNG or .JPG). The system uses HTML5 Canvas pixel quantization to automatically scan your logo, extract dominant brand and accent colors, and configure your POS palette.
                </p>
              </div>

              <div className="grid gap-6 md:grid-cols-[1fr_1.3fr] items-center">
                {/* Logo Preview Container */}
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--color-line)] bg-[var(--color-surface)]/40 p-6 text-center">
                  {form.store_logo ? (
                    <div className="space-y-3 w-full flex flex-col items-center">
                      <div className="relative rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-sm max-w-[200px]">
                        <img
                          src={form.store_logo}
                          alt="Store Logo"
                          className="max-h-24 max-w-full object-contain mx-auto"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleReExtractLogo}
                          disabled={logoExtracting}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 shadow-xs cursor-pointer"
                        >
                          {logoExtracting ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} />}
                          <span>Re-extract Colors</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                          title="Remove Store Logo"
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-forest)]/10 text-[var(--color-forest)]">
                        <ImageIcon size={28} />
                      </div>
                      <div className="text-xs font-bold text-[var(--color-ink)]">
                        No Store Logo Uploaded Yet
                      </div>
                      <p className="text-[11px] text-[var(--color-muted)] max-w-xs">
                        Upload your shop's official badge or crest to auto-generate matching POS colors.
                      </p>
                    </div>
                  )}
                </div>

                {/* Upload & Extraction Controls */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                      Upload Logo Image File (.PNG, .JPG, .WEBP)
                    </label>
                    <label className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--color-forest)]/40 bg-[var(--color-forest)]/5 px-5 py-4 text-xs font-bold text-[var(--color-forest-deep)] hover:bg-[var(--color-forest)]/10 transition cursor-pointer">
                      <Upload size={16} />
                      <span>{form.store_logo ? 'Upload Different Logo' : 'Choose Logo File'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    <div className="text-[10px] text-[var(--color-muted)] mt-1.5">
                      Max file size: 2MB. Transparent PNG recommended for best receipt and dark mode display.
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/60 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]">
                      <Sparkles size={14} className="text-[var(--color-amber)]" />
                      <span>Smart HTML5 Canvas Analyzer</span>
                    </div>
                    <p className="text-[11px] text-[var(--color-muted)] leading-relaxed">
                      When uploaded, an in-memory 96×96 off-screen canvas evaluates saturation and brightness histograms, suppresses background margins, and isolates brand pigments with complete interactive control.
                    </p>
                  </div>
                </div>

                {/* Extracted Color Palette from Logo */}
                {logoPalette && logoPalette.length > 0 && (
                  <div className="md:col-span-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles size={16} className="text-[var(--color-forest)]" />
                        <h4 className="text-xs font-bold text-[var(--color-ink)]">
                          Colors Detected in Logo ({logoPalette.length})
                        </h4>
                      </div>
                      <span className="text-[11px] text-[var(--color-muted)]">
                        Click swatch buttons to assign as Primary brand color or Accent highlight
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {logoPalette.map((hex) => {
                        const isPrimary = form.brand_primary?.toLowerCase() === hex.toLowerCase()
                        const isAccent = form.brand_accent?.toLowerCase() === hex.toLowerCase()
                        return (
                          <div
                            key={hex}
                            className={`flex items-center gap-2 rounded-xl border p-2 transition ${
                              isPrimary
                                ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)]/20'
                                : isAccent
                                ? 'border-[var(--color-amber)] bg-[var(--color-amber)]/10 ring-2 ring-[var(--color-amber)]/20'
                                : 'border-[var(--color-line)] bg-white hover:border-[var(--color-muted)] shadow-xs'
                            }`}
                          >
                            <div
                              className="h-7 w-7 rounded-lg border border-black/15 shadow-inner shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                            <span className="font-mono text-xs font-bold uppercase text-[var(--color-ink)]">
                              {hex}
                            </span>
                            <div className="flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => handleSelectLogoColor(hex, 'primary')}
                                className={`rounded-lg px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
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
                                onClick={() => handleSelectLogoColor(hex, 'accent')}
                                className={`rounded-lg px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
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
            </div>

            {/* OPTION 3: TERMINAL DISPLAY & LIGHTING MODES */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
              <div className="border-b border-[var(--color-line)] pb-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-forest)] text-[11px] font-bold text-white">
                    3
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                    Option 3: Terminal Display & Ambient Lighting Modes
                  </h3>
                </div>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  Tune cashier display brightness to match physical store lighting conditions (sunlit storefronts vs. dim bars/lounges).
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                {/* Mode: LIGHT */}
                <button
                  type="button"
                  onClick={() => handleModeChange('LIGHT')}
                  className={`group text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                    form.brand_mode === 'LIGHT'
                      ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/5 shadow-md ring-2 ring-[var(--color-forest)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)]/40 hover:bg-white hover:border-[var(--color-forest)]/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                      <Sun size={20} />
                    </div>
                    {form.brand_mode === 'LIGHT' && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-forest)] text-white">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                    Daylight High-Contrast
                  </div>
                  <div className="text-[10px] font-bold text-amber-700 mt-0.5">
                    Mode: LIGHT
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--color-muted)] leading-relaxed">
                    Crisp, bright white interface with deep contrast ink. Ideal for daylight retail shops, supermarkets, and pharmacies.
                  </p>
                </button>

                {/* Mode: DARK */}
                <button
                  type="button"
                  onClick={() => handleModeChange('DARK')}
                  className={`group text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                    form.brand_mode === 'DARK'
                      ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/5 shadow-md ring-2 ring-[var(--color-forest)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)]/40 hover:bg-white hover:border-[var(--color-forest)]/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-900 text-indigo-200">
                      <Moon size={20} />
                    </div>
                    {form.brand_mode === 'DARK' && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-forest)] text-white">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                    Night Lounge Dark Mode
                  </div>
                  <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                    Mode: DARK
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--color-muted)] leading-relaxed">
                    Sleek dark obsidian slate surfaces. Reduces eye fatigue during late shifts in cafes, bars, clubs, and evening venues.
                  </p>
                </button>

                {/* Mode: AUTO (Device Default System Settings) */}
                <button
                  type="button"
                  onClick={() => handleModeChange('AUTO')}
                  className={`group text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                    form.brand_mode === 'AUTO'
                      ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/5 shadow-md ring-2 ring-[var(--color-forest)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)]/40 hover:bg-white hover:border-[var(--color-forest)]/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
                      <Laptop size={20} />
                    </div>
                    {form.brand_mode === 'AUTO' && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-forest)] text-white">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                    Device Default (Auto)
                  </div>
                  <div className="text-[10px] font-bold text-teal-700 mt-0.5">
                    Mode: AUTO (System & Device Match)
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--color-muted)] leading-relaxed">
                    Automatically matches your computer, tablet, or phone's system appearance (macOS, Windows, iOS, Android).
                  </p>
                </button>
              </div>

              {/* Device System Appearance Status Card */}
              {form.brand_mode === 'AUTO' && (
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/80 p-5 space-y-4 animate-fade-up">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-xs font-bold text-[var(--color-ink)]">
                        {typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
                          ? '🌙 Device OS is currently in Dark Mode'
                          : '☀️ Device OS is currently in Light Mode'}
                      </span>
                      <span className="rounded-md bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-500/20">
                        Device System Sync Active
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-[var(--color-muted)]">
                      Syncs with macOS / Windows / iOS / Android
                    </span>
                  </div>

                  <div className="rounded-xl bg-white border border-[var(--color-line)] p-4 space-y-3">
                    <div className="text-xs font-bold text-[var(--color-ink)] flex items-center gap-2">
                      <Laptop size={16} className="text-[var(--color-forest)]" />
                      <span>Automatic Operating System Adaptation</span>
                    </div>
                    <p className="text-xs text-[var(--color-muted)] leading-relaxed">
                      Your cashier POS terminals and back-office dashboards continuously adapt to your hardware device's display setting. When your device switches between Light and Dark mode, IntelliPOS instantly matches without requiring any manual schedules.
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--color-line)]">
                      <div className="text-[11px] text-[var(--color-muted)]">
                        Want to test how the Night Lounge dark mode will look?
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !simulateNight
                          setSimulateNight(next)
                          previewTheme?.({
                            brand_theme: form.brand_theme,
                            brand_primary: form.brand_primary,
                            brand_accent: form.brand_accent,
                            brand_mode: form.brand_mode,
                            simulate_night: next,
                          })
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

            {/* LIVE POS & RECEIPT INTERACTIVE PREVIEW */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--color-line)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Eye size={18} className="text-[var(--color-forest)]" />
                    <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                      Live Store POS & Component Preview
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5">
                    Interactive simulation of your active theme ({form.brand_mode} mode, {form.brand_theme} colorway).
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono font-bold">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-line)]">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: form.brand_primary }} />
                    {form.brand_primary}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-line)]">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: form.brand_accent }} />
                    {form.brand_accent}
                  </span>
                </div>
              </div>

              {/* Mockup Preview Grid */}
              <div className="grid gap-6 md:grid-cols-2 items-start">
                {/* Simulated POS Quick Register UI */}
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-3">
                    <div className="flex items-center gap-2.5">
                      {form.store_logo ? (
                        <img src={form.store_logo} alt="Logo" className="h-7 w-7 rounded-lg object-contain bg-white p-0.5" />
                      ) : (
                        <div
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-white text-xs font-bold"
                          style={{ backgroundColor: form.brand_primary }}
                        >
                          {(form.store_name || 'IP').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="text-xs font-bold text-[var(--color-ink)]">
                          {form.store_name || 'BCS SUPER MARKET'}
                        </div>
                        <div className="text-[10px] text-[var(--color-muted)]">
                          {form.branch_name || 'Main Branch'}
                        </div>
                      </div>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow-xs"
                      style={{ backgroundColor: form.brand_accent }}
                    >
                      REGISTER ONLINE
                    </span>
                  </div>

                  {/* Sample POS Cart Item */}
                  <div className="rounded-xl bg-white p-3 border border-[var(--color-line)] flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-[var(--color-ink)]">Whole Milk 1L</div>
                      <div className="text-[10px] text-[var(--color-muted)]">Qty: 2 × {money(15, form.currency)}</div>
                    </div>
                    <div className="text-xs font-bold text-[var(--color-ink)]">
                      {money(30, form.currency)}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      className="rounded-xl py-2.5 text-xs font-bold text-white shadow-sm transition"
                      style={{ backgroundColor: form.brand_primary }}
                    >
                      Checkout ({money(30, form.currency)})
                    </button>
                    <button
                      type="button"
                      className="rounded-xl py-2.5 text-xs font-bold text-white shadow-sm transition"
                      style={{ backgroundColor: form.brand_accent }}
                    >
                      MoMo Express Pay
                    </button>
                  </div>
                </div>

                {/* Simulated Thermal Receipt Preview */}
                <div
                  className="rounded-2xl border border-[var(--color-line)] bg-white p-5 space-y-3 shadow-sm max-w-sm mx-auto w-full transition-all"
                  style={{ fontFamily: RECEIPT_FONTS[form.receipt_font || 'sans']?.stack }}
                >
                  <div className="text-center space-y-0.5">
                    {form.receipt_show_logo !== 'false' && form.store_logo && (
                      <img src={form.store_logo} alt="Receipt Logo" className="h-8 max-w-[120px] object-contain mx-auto mb-1" />
                    )}
                    <div
                      className="font-bold text-sm tracking-tight"
                      style={{ color: getReadableColor(form.receipt_color || form.brand_primary, false) }}
                    >
                      {form.store_name || 'BCS SUPER MARKET'}
                    </div>
                    <div className="text-[10px] text-[var(--color-muted)]">
                      {form.branch_address || 'Accra, Ghana'}
                    </div>
                  </div>

                  <div
                    className="rounded-xl p-2.5 text-center shadow-xs transition-colors"
                    style={{
                      backgroundColor: form.receipt_color || form.brand_primary,
                      color: getContrastTextColor(form.receipt_color || form.brand_primary),
                    }}
                  >
                    <div className="flex items-center justify-center gap-1.5 mb-0.5">
                      <span
                        className="text-[9px] uppercase font-bold px-2 py-0.5 rounded-full shadow-xs"
                        style={{
                          backgroundColor: form.receipt_accent_color || form.brand_accent,
                          color: getContrastTextColor(form.receipt_accent_color || form.brand_accent),
                        }}
                      >
                        PAID IN FULL
                      </span>
                    </div>
                    <div className="font-display text-lg font-extrabold">{money(30, form.currency)}</div>
                  </div>

                  <div className="text-center text-[10px] font-semibold text-[var(--color-muted)] pt-2 border-t border-dashed border-[var(--color-line)]">
                    {form.receipt_footer || 'Thank you for your purchase!'}
                  </div>
                </div>
              </div>

              {/* Bottom Save Theme Bar */}
              <div className="pt-4 border-t border-[var(--color-line)] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[var(--color-muted)]">
                  Applies directly to your store space and syncs with all registers.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetThemePreview?.()
                      if (settings) {
                        setForm((prev) => ({
                          ...prev,
                          brand_theme: settings.brand_theme || 'SEA_BLUE',
                          brand_primary: settings.brand_primary || '#006994',
                          brand_accent: settings.brand_accent || '#0ea5e9',
                          brand_mode: settings.brand_mode || 'LIGHT',
                          store_logo: settings.store_logo || '',
                        }))
                      }
                      setThemeNotice('Preview discarded. Reverted to your saved store theme.')
                      setTimeout(() => setThemeNotice(''), 3500)
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[var(--color-line)] bg-white text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] shadow-xs transition cursor-pointer"
                    title="Discard unsaved preview changes"
                  >
                    <RotateCcw size={13} />
                    <span>Reset Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveThemeOnly}
                    disabled={themeSaving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] shadow-md transition cursor-pointer disabled:opacity-50"
                  >
                    {themeSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                    <span>{themeSaving ? 'Saving Theme…' : 'Save Theme & Brand Changes'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: MY ADMIN PROFILE & DETAILS                                         */}
        {/* ========================================================================= */}
        {activeTab === 'admin' && (
          <div className="animate-fade-up rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--color-line)] pb-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-forest)] text-white shadow-sm font-bold text-lg">
                  {adminName ? adminName.charAt(0).toUpperCase() : 'A'}
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                    My Administrator Profile
                  </h2>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5">
                    Edit your personal name, contact phone number, and official email address.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                  Role: {user?.role || 'ADMIN'}
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-900 border border-blue-200">
                  {user?.branch_name ? `Branch: ${user.branch_name}` : 'Global Administrator'}
                </span>
              </div>
            </div>

            {adminMsg.text && (
              <div
                className={`flex items-center gap-2 rounded-2xl p-3.5 text-xs font-semibold ${
                  adminMsg.type === 'success'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border border-rose-200 text-rose-800'
                }`}
              >
                {adminMsg.type === 'success' ? (
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={16} className="text-rose-600 shrink-0" />
                )}
                <span>{adminMsg.text}</span>
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5 flex items-center gap-1.5">
                  <User size={14} className="text-[var(--color-forest)]" />
                  <span>Full Legal / Display Name *</span>
                </label>
                <input
                  required
                  type="text"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="e.g. Kwame Mensah"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5 flex items-center gap-1.5">
                  <Mail size={14} className="text-[var(--color-forest)]" />
                  <span>Official Email Address *</span>
                </label>
                <input
                  required
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="e.g. admin@intellipos.com"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5 flex items-center gap-1.5">
                  <Phone size={14} className="text-[var(--color-forest)]" />
                  <span>Direct Mobile / Contact Phone *</span>
                </label>
                <input
                  required
                  type="text"
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                  placeholder="e.g. +233 24 123 4567"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Assigned Branch Scope
                </label>
                <input
                  disabled
                  type="text"
                  value={user?.branch_name || 'All Branches (Central Master Administrator)'}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-neutral-100 px-3.5 py-2.5 text-sm text-[var(--color-muted)] font-semibold cursor-not-allowed"
                />
              </div>
            </div>

            <div className="pt-4 flex justify-end">
              <button
                type="button"
                onClick={handleAdminProfileSubmit}
                disabled={adminSaving || !adminName.trim() || !adminEmail.trim()}
                className="inline-flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-6 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 cursor-pointer"
              >
                <Save size={16} />
                <span>{adminSaving ? 'Saving Profile…' : 'Save My Admin Details'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: RECEIPT & THERMAL PRINTING                                         */}
        {/* ========================================================================= */}
        {activeTab === 'receipt' && (
          <div className="animate-fade-up grid gap-6 lg:grid-cols-[1.3fr_1fr] items-start">
            {/* Form Options */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  Receipt & Printing Preferences
                </h2>
                <p className="text-xs text-[var(--color-muted)] mt-0.5">
                  Customize thermal print width, header/footer branding, and automated checkout printing.
                </p>
              </div>

              <div className="space-y-5">
                {/* Paper Width Selection */}
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5 uppercase tracking-wider">
                    Thermal Paper Roll Width
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => updateField('paper_width', '80mm')}
                      className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                        form.paper_width === '80mm'
                          ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-1 ring-[var(--color-forest)]'
                          : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-white'
                      }`}
                    >
                      <div className="font-bold text-xs text-[var(--color-ink)]">80mm Standard</div>
                      <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Standard desktop thermal printer</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateField('paper_width', '58mm')}
                      className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                        form.paper_width === '58mm'
                          ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-1 ring-[var(--color-forest)]'
                          : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-white'
                      }`}
                    >
                      <div className="font-bold text-xs text-[var(--color-ink)]">58mm Compact</div>
                      <div className="text-[11px] text-[var(--color-muted)] mt-0.5">Compact mobile/handheld printer</div>
                    </button>
                  </div>
                </div>

                {/* Receipt Typography & Font Family */}
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5 uppercase tracking-wider">
                    Receipt Typography & Font Family
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {Object.values(RECEIPT_FONTS).map((font) => {
                      const isSelected = (form.receipt_font || 'sans') === font.id
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => updateField('receipt_font', font.id)}
                          className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                            isSelected
                              ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-2 ring-[var(--color-forest)]/30'
                              : 'border-[var(--color-line)] bg-[var(--color-surface)]/60 hover:bg-white'
                          }`}
                        >
                          <div
                            className="font-bold text-xs text-[var(--color-ink)] flex items-center justify-between"
                            style={{ fontFamily: font.stack }}
                          >
                            <span>{font.name}</span>
                            {isSelected && <span className="text-[10px] text-[var(--color-forest)] font-sans font-bold">✓ Active</span>}
                          </div>
                          <div className="text-[10px] text-[var(--color-muted)] mt-1 line-clamp-1">{font.sample}</div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Receipt Colors & Banner Styling */}
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[var(--color-ink)] uppercase tracking-wider">
                      Receipt Colors & Banner
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        updateField('receipt_color', form.brand_primary)
                        updateField('receipt_accent_color', form.brand_accent)
                      }}
                      className="text-[10px] font-bold text-[var(--color-forest)] hover:underline cursor-pointer"
                    >
                      Sync with Store Theme
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[var(--color-ink)] mb-1">
                        Header Banner Color
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="relative h-8 w-8 shrink-0 rounded-lg overflow-hidden border border-[var(--color-line)]">
                          <input
                            type="color"
                            value={form.receipt_color || form.brand_primary || '#006994'}
                            onChange={(e) => updateField('receipt_color', e.target.value)}
                            className="absolute -top-2 -left-2 h-12 w-12 cursor-pointer border-0 p-0"
                          />
                        </div>
                        <input
                          type="text"
                          value={form.receipt_color || form.brand_primary || '#006994'}
                          onChange={(e) => updateField('receipt_color', e.target.value)}
                          maxLength={7}
                          className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 font-mono text-xs font-bold text-[var(--color-ink)] uppercase"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[var(--color-ink)] mb-1">
                        Accent Badge Color
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="relative h-8 w-8 shrink-0 rounded-lg overflow-hidden border border-[var(--color-line)]">
                          <input
                            type="color"
                            value={form.receipt_accent_color || form.brand_accent || '#0ea5e9'}
                            onChange={(e) => updateField('receipt_accent_color', e.target.value)}
                            className="absolute -top-2 -left-2 h-12 w-12 cursor-pointer border-0 p-0"
                          />
                        </div>
                        <input
                          type="text"
                          value={form.receipt_accent_color || form.brand_accent || '#0ea5e9'}
                          onChange={(e) => updateField('receipt_accent_color', e.target.value)}
                          maxLength={7}
                          className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 font-mono text-xs font-bold text-[var(--color-ink)] uppercase"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Print Content Toggles */}
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-2">
                    Print Content Options
                  </div>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="text-xs font-semibold text-[var(--color-ink)] block">Print Store Logo on receipt</span>
                      <span className="text-[10px] text-[var(--color-muted)]">Includes official store crest at the head of every receipt</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.receipt_show_logo !== 'false'}
                      onChange={(e) => updateField('receipt_show_logo', e.target.checked ? 'true' : 'false')}
                      className="h-4 w-4 rounded accent-[var(--color-forest)] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-semibold text-[var(--color-ink)]">Print Cashier Name on receipt</span>
                    <input
                      type="checkbox"
                      checked={form.print_cashier_name === 'true'}
                      onChange={(e) => updateField('print_cashier_name', e.target.checked ? 'true' : 'false')}
                      className="h-4 w-4 rounded accent-[var(--color-forest)] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-semibold text-[var(--color-ink)]">Print Tax / VAT breakdown line</span>
                    <input
                      type="checkbox"
                      checked={form.print_tax_breakdown === 'true'}
                      onChange={(e) => updateField('print_tax_breakdown', e.target.checked ? 'true' : 'false')}
                      className="h-4 w-4 rounded accent-[var(--color-forest)] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-semibold text-[var(--color-ink)]">Auto-print receipt immediately upon payment</span>
                    <input
                      type="checkbox"
                      checked={form.auto_print_receipt === 'true'}
                      onChange={(e) => updateField('auto_print_receipt', e.target.checked ? 'true' : 'false')}
                      className="h-4 w-4 rounded accent-[var(--color-forest)] cursor-pointer"
                    />
                  </label>
                </div>

                {/* Custom Return Policy */}
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Return Policy / Terms Notice
                  </label>
                  <textarea
                    rows={2}
                    value={form.receipt_policy}
                    onChange={(e) => updateField('receipt_policy', e.target.value)}
                    placeholder="e.g. Items returned within 7 days in original condition are eligible for exchange with receipt."
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                {/* Receipt Footer Promo Message */}
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Receipt Promo Footer Message
                  </label>
                  <textarea
                    rows={2}
                    value={form.receipt_footer}
                    onChange={(e) => updateField('receipt_footer', e.target.value)}
                    placeholder="e.g. Thank you for shopping at BCS SUPER MARKET! Follow us on Instagram @bcssupermarket"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
              </div>
            </div>

            {/* Live Interactive Receipt Preview */}
            <div className="rounded-3xl border border-[var(--color-line)] bg-white p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[var(--color-forest)]" />
                    <h3 className="font-display text-sm font-bold text-[var(--color-ink)]">
                      Live Thermal Receipt Preview ({form.paper_width})
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-[var(--color-muted)] uppercase">
                    Font: {RECEIPT_FONTS[form.receipt_font || 'sans']?.name}
                  </span>
                </div>

                {/* 3D Animated Thermal Paper Container */}
                <div className="rounded-2xl border border-[var(--color-line)] bg-gradient-to-b from-[#f5faff] to-[#e8f4fc]/70 p-4">
                  <Receipt3DStage
                    sale={{
                      receipt_no: 'REC-2026-0089',
                      status: 'PAID',
                      cashier_name: 'Kwame',
                      created_at: new Date().toISOString(),
                      items: [
                        { product_name: 'Fresh Milk 1L', qty: 2, line_total: 24.0 },
                        { product_name: 'Whole Wheat Bread', qty: 1, line_total: 21.5 },
                      ],
                      subtotal: 45.5,
                      discount: 0,
                      tax: 0,
                      total: 45.5,
                      payments: [{ method: 'CASH', amount: 45.5, status: 'SUCCESS' }],
                    }}
                    store={form}
                    currency={form.currency}
                    printTrigger={testPrintTrigger}
                  />
                </div>
              </div>

              {/* Test Print Receipt Button */}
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
                      { product_name: 'Whole Wheat Bread', qty: 1, line_total: 21.5 },
                    ],
                    subtotal: 45.5,
                    discount: 0,
                    tax: 0,
                    total: 45.5,
                    payments: [{ method: 'CASH', amount: 45.5, status: 'SUCCESS' }],
                  }
                  setTimeout(() => {
                    printSaleReceipt(sampleSale, form, form.currency)
                  }, 650)
                }}
                className="mt-6 flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-forest)] px-5 py-3 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition shadow-sm cursor-pointer"
              >
                <Printer size={15} />
                <span>Test Print Thermal Receipt</span>
              </button>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: PAYMENTS, TAX & DISCOUNT GOVERNANCE                                */}
        {/* ========================================================================= */}
        {activeTab === 'payments' && (
          <div className="animate-fade-up rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                Payments, Currency & Tax Governance
              </h2>
              <p className="text-xs text-[var(--color-muted)] mt-0.5">
                Set active payment gateways, tax calculation models, and cashier discount limits.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              {/* Currency Selector */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Operating Currency Code
                </label>
                <select
                  value={form.currency}
                  onChange={(e) => updateField('currency', e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                >
                  <option value="GHS">GHS (Ghana Cedi - GH₵)</option>
                  <option value="USD">USD (US Dollar - $)</option>
                  <option value="EUR">EUR (Euro - €)</option>
                  <option value="GBP">GBP (British Pound - £)</option>
                  <option value="NGN">NGN (Nigerian Naira - ₦)</option>
                  <option value="KES">KES (Kenyan Shilling - KSh)</option>
                </select>
              </div>

              {/* Max Cashier Discount % */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Max Allowed Cashier Discount (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={form.max_cashier_discount}
                  onChange={(e) => updateField('max_cashier_discount', e.target.value)}
                  placeholder="e.g. 15"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
                <p className="text-[11px] text-[var(--color-muted)] mt-1">
                  Cashiers cannot apply discounts greater than this percentage without admin override.
                </p>
              </div>

              {/* Tax Rate % */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Standard Tax / VAT Rate (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={form.tax_rate}
                  onChange={(e) => updateField('tax_rate', e.target.value)}
                  placeholder="e.g. 15"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              {/* Tax Mode */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Tax Calculation Mode
                </label>
                <select
                  value={form.tax_mode}
                  onChange={(e) => updateField('tax_mode', e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                >
                  <option value="INCLUSIVE">Tax Inclusive (Included in product shelf price)</option>
                  <option value="EXCLUSIVE">Tax Exclusive (Calculated on top at checkout)</option>
                </select>
              </div>
            </div>

            {/* Payment Method Channels */}
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/50 p-5 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                Accepted Payment Channels at POS
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex items-center justify-between p-3 rounded-xl border bg-white cursor-pointer hover:border-[var(--color-forest)]/50">
                  <div className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-[var(--color-forest)]" />
                    <span className="text-xs font-bold text-[var(--color-ink)]">Cash</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.enable_cash === 'true'}
                    onChange={(e) => updateField('enable_cash', e.target.checked ? 'true' : 'false')}
                    className="h-4 w-4 rounded accent-[var(--color-forest)]"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border bg-white cursor-pointer hover:border-[var(--color-forest)]/50">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-[var(--color-amber)]" />
                    <span className="text-xs font-bold text-[var(--color-ink)]">Mobile Money</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.enable_momo === 'true'}
                    onChange={(e) => updateField('enable_momo', e.target.checked ? 'true' : 'false')}
                    className="h-4 w-4 rounded accent-[var(--color-forest)]"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border bg-white cursor-pointer hover:border-[var(--color-forest)]/50">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-blue-600" />
                    <span className="text-xs font-bold text-[var(--color-ink)]">Split Payment</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.enable_split === 'true'}
                    onChange={(e) => updateField('enable_split', e.target.checked ? 'true' : 'false')}
                    className="h-4 w-4 rounded accent-[var(--color-forest)]"
                  />
                </label>
              </div>
            </div>

            {/* Mobile Money Gateway Settings */}
            <div className="rounded-2xl border border-[var(--color-line)] bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-[var(--color-forest)]" />
                <h3 className="font-display text-sm font-bold text-[var(--color-ink)]">
                  Mobile Money (MoMo) Gateway Configuration
                </h3>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                    Default Network Provider
                  </label>
                  <select
                    value={form.momo_provider}
                    onChange={(e) => updateField('momo_provider', e.target.value)}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-bold text-[var(--color-ink)] outline-none"
                  >
                    <option value="MTN">MTN Mobile Money</option>
                    <option value="TELECEL">Telecel Cash (Vodafone)</option>
                    <option value="AT">AT Money (AirtelTigo)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                    Merchant Receiving Phone
                  </label>
                  <input
                    type="text"
                    value={form.momo_phone}
                    onChange={(e) => updateField('momo_phone', e.target.value)}
                    placeholder="e.g. 233241234567"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-mono text-[var(--color-ink)] outline-none placeholder:font-sans placeholder:text-[var(--color-muted)] placeholder:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                    Gateway Environment
                  </label>
                  <select
                    value={form.momo_env}
                    onChange={(e) => updateField('momo_env', e.target.value)}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-bold text-[var(--color-ink)] outline-none"
                  >
                    <option value="SANDBOX">Sandbox / Simulated Testing</option>
                    <option value="LIVE">Live Production API</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: INVENTORY RULES & STOCK POLICIES                                   */}
        {/* ========================================================================= */}
        {activeTab === 'inventory' && (
          <div className="animate-fade-up rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                Inventory & Stock Management Rules
              </h2>
              <p className="text-xs text-[var(--color-muted)] mt-0.5">
                Govern automated stock replenishment thresholds, SKU generation, and out-of-stock policies.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Global Default Reorder Alert Threshold (Units)
                </label>
                <input
                  type="number"
                  min="1"
                  value={form.default_reorder_level}
                  onChange={(e) => updateField('default_reorder_level', e.target.value)}
                  placeholder="5"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
                <p className="text-[11px] text-[var(--color-muted)] mt-1">
                  Default quantity threshold that triggers low-stock warnings across the catalogue.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Automatic SKU Prefix Format
                </label>
                <input
                  type="text"
                  value={form.sku_prefix}
                  onChange={(e) => updateField('sku_prefix', e.target.value)}
                  placeholder="e.g. IFM-"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-mono text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
                <p className="text-[11px] text-[var(--color-muted)] mt-1">
                  Prefix applied when generating new random SKU codes in Inventory.
                </p>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Out-of-Stock Selling Policy
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => updateField('allow_negative_stock', 'false')}
                    className={`rounded-2xl border p-4 text-left transition ${
                      form.allow_negative_stock === 'false'
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-1 ring-[var(--color-forest)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-white'
                    }`}
                  >
                    <div className="font-bold text-xs text-[var(--color-ink)]">
                      Strict Mode (Recommended)
                    </div>
                    <div className="text-[11px] text-[var(--color-muted)] mt-0.5">
                      Block items with 0 stock from being added to the POS cart to prevent overselling.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateField('allow_negative_stock', 'true')}
                    className={`rounded-2xl border p-4 text-left transition ${
                      form.allow_negative_stock === 'true'
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 ring-1 ring-[var(--color-forest)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-white'
                    }`}
                  >
                    <div className="font-bold text-xs text-[var(--color-ink)]">
                      Permissive Mode
                    </div>
                    <div className="text-[11px] text-[var(--color-muted)] mt-0.5">
                      Allow cashiers to sell out-of-stock items for backorders and pre-orders.
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: SECURITY & TWO-FACTOR AUTHENTICATION                               */}
        {/* ========================================================================= */}
        {activeTab === 'security' && (
          <div className="animate-fade-up rounded-3xl border border-[var(--color-line)] bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-2xl bg-[var(--color-forest)]/10 text-[var(--color-forest)] flex items-center justify-center">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                    Two-Factor Authentication (2FA)
                  </h2>
                  <p className="text-xs text-[var(--color-muted)]">
                    Protect your administrative login with Time-based One-Time Passwords (TOTP).
                  </p>
                </div>
              </div>
            </div>

            {/* 2FA Status Banner / Alert */}
            {twoFaMsg.text && (
              <div
                className={`flex items-center gap-2 rounded-2xl p-4 text-xs font-semibold ${
                  twoFaMsg.type === 'success'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border border-rose-200 text-rose-800'
                }`}
              >
                {twoFaMsg.type === 'success' ? (
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={16} className="text-rose-600 shrink-0" />
                )}
                <span>{twoFaMsg.text}</span>
              </div>
            )}

            {user?.two_fa_enabled ? (
              /* ACTIVE 2FA STATE */
              <div className="space-y-6">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="h-10 w-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <ShieldCheck size={22} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-emerald-950">
                          2FA Protection is Active
                        </h3>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 uppercase tracking-wide">
                          Enabled
                        </span>
                      </div>
                      <p className="text-xs text-emerald-800 mt-1">
                        Your account ({user?.email}) requires a 6-digit TOTP code generated by your authenticator app each time you sign in.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Disable 2FA Form */}
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
                  <h4 className="font-display text-sm font-bold text-[var(--color-ink)] mb-1">
                    Disable Two-Factor Authentication
                  </h4>
                  <p className="text-xs text-[var(--color-muted)] mb-4">
                    Enter your account password below to turn off two-factor authentication. This will lower your account security.
                  </p>

                  <div className="max-w-md space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                        Current Account Password
                      </label>
                      <input
                        type="password"
                        value={twoFaDisablePass}
                        onChange={(e) => setTwoFaDisablePass(e.target.value)}
                        placeholder="Enter your password to verify"
                        className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2.5 text-xs text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleDisable2FA}
                      disabled={twoFaLoading || !twoFaDisablePass}
                      className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700 transition disabled:opacity-50"
                    >
                      {twoFaLoading ? <RefreshCw size={13} className="animate-spin" /> : <Lock size={13} />}
                      <span>Disable 2FA</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* INACTIVE 2FA STATE */
              <div className="space-y-6">
                {!twoFaQr ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="h-10 w-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Lock size={20} />
                      </div>
                      <div>
                        <h3 className="font-display text-base font-bold text-amber-950">
                          Two-Factor Authentication is Not Configured
                        </h3>
                        <p className="text-xs text-amber-800 mt-1 max-w-xl">
                          Add a second layer of defense. Whenever you or any manager signs into IntelliPOS, you will be prompted for both your password and a temporary verification code generated on your phone.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleStart2FASetup}
                      disabled={twoFaLoading}
                      className="inline-flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition shrink-0 disabled:opacity-50"
                    >
                      {twoFaLoading ? <RefreshCw size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                      <span>Set Up 2FA</span>
                    </button>
                  </div>
                ) : (
                  /* SETUP WORKFLOW IN PROGRESS */
                  <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-7 space-y-6">
                    <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4">
                      <div>
                        <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                          Set Up Authenticator App
                        </h3>
                        <p className="text-xs text-[var(--color-muted)]">
                          Follow the 2 steps below using Google Authenticator, Microsoft Authenticator, or Authy.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTwoFaQr('')
                          setTwoFaSecret('')
                          setTwoFaCode('')
                        }}
                        className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] font-semibold"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                      {/* Step 1: Scan QR Code */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-forest)] text-[11px] font-bold text-white">
                            1
                          </span>
                          <span className="text-xs font-bold text-[var(--color-ink)]">
                            Scan this QR code with your phone
                          </span>
                        </div>
                        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 inline-block shadow-sm">
                          <img
                            src={twoFaQr}
                            alt="2FA QR Code"
                            className="h-44 w-44 object-contain mx-auto"
                          />
                        </div>
                        <div>
                          <div className="text-[11px] text-[var(--color-muted)] mb-1">
                            Or enter this secret key manually:
                          </div>
                          <div className="flex items-center gap-2 max-w-xs">
                            <input
                              readOnly
                              value={twoFaSecret}
                              className="w-full font-mono text-[11px] bg-white border border-[var(--color-line)] rounded-xl px-2.5 py-1.5 text-[var(--color-ink)]"
                            />
                            <button
                              type="button"
                              onClick={handleCopySecret}
                              className="p-1.5 rounded-xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition text-xs shrink-0"
                              title="Copy Secret"
                            >
                              {copiedSecret ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Step 2: Enter Verification Code */}
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-forest)] text-[11px] font-bold text-white">
                            2
                          </span>
                          <span className="text-xs font-bold text-[var(--color-ink)]">
                            Enter the 6-digit verification code
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-muted)]">
                          Look at your authenticator app and type the 6-digit code shown for IntelliPOS.
                        </p>

                        <div className="space-y-3">
                          <input
                            type="text"
                            maxLength={6}
                            value={twoFaCode}
                            onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="000000"
                            className="w-48 text-center font-mono text-2xl tracking-[0.3em] font-extrabold rounded-2xl border border-[var(--color-line)] bg-white py-3 text-[var(--color-forest-deep)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] shadow-xs"
                          />
                          <div>
                            <button
                              type="button"
                              onClick={handleVerify2FA}
                              disabled={twoFaLoading || twoFaCode.length < 6}
                              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-6 py-3 text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50"
                            >
                              {twoFaLoading ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : (
                                <CheckCircle2 size={14} />
                              )}
                              <span>Verify & Activate 2FA</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Bottom Save Bar */}
        <div className="flex items-center justify-end gap-3 pt-5 border-t border-[var(--color-line)] mt-6">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-2xl bg-[var(--color-forest)] px-6 py-3 text-sm font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50"
          >
            <Save size={16} />
            <span>{saving ? 'Saving Changes…' : 'Save All Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
