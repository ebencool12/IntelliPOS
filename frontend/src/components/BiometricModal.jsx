import { useState, useEffect } from 'react'
import {
  Scan,
  Fingerprint,
  CheckCircle2,
  AlertCircle,
  X,
  ShieldCheck,
  Smartphone,
  RefreshCw,
} from 'lucide-react'
import {
  verifyBiometric,
  getSavedBiometrics,
  registerBiometric,
  isBiometricsSupported,
} from '../lib/biometrics'

/**
 * Modern Biometric Authentication Modal
 * 
 * Provides options for:
 * 1. Facial Recognition (Face ID)
 * 2. Fingerprint Scan (Touch ID)
 * 
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {Function} props.onClose
 * @param {Function} props.onSuccess - called with verified user record
 * @param {'login'|'unlock'|'register'} [props.mode]
 * @param {Object} [props.userToRegister] - when mode === 'register'
 * @param {string} [props.targetStaffId] - for terminal unlock
 */
export default function BiometricModal({
  isOpen,
  onClose,
  onSuccess,
  mode = 'login',
  userToRegister = null,
  targetStaffId = null,
}) {
  const [activeType, setActiveType] = useState('face') // 'face' | 'fingerprint'
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [supported, setSupported] = useState(true)
  const [savedUsers, setSavedUsers] = useState([])

  useEffect(() => {
    if (!isOpen) {
      setError('')
      setSuccess('')
      setScanning(false)
      return
    }

    isBiometricsSupported().then(setSupported)
    setSavedUsers(getSavedBiometrics())
  }, [isOpen])

  if (!isOpen) return null

  async function handleTriggerBiometric(typeToUse = activeType) {
    setError('')
    setSuccess('')
    setScanning(true)

    try {
      if (mode === 'register') {
        if (!userToRegister) throw new Error('No user specified for biometric enrollment.')
        const record = await registerBiometric({
          userId: userToRegister.id,
          userName: userToRegister.name,
          userEmail: userToRegister.email,
          userRole: userToRegister.role,
          shopId: userToRegister.shop_id,
          pin: userToRegister.pin || '1234',
          type: typeToUse,
        })
        setSuccess(`✓ Device ${typeToUse === 'face' ? 'Facial Recognition' : 'Fingerprint'} enrolled successfully!`)
        setTimeout(() => {
          onSuccess?.(record)
          onClose()
        }, 1200)
      } else {
        // Mode is 'login' or 'unlock'
        const records = getSavedBiometrics()
        if (!records.length && !userToRegister) {
          // If no enrollment exists yet, auto-enroll for quick demo convenience
          const demoRecord = await registerBiometric({
            userId: targetStaffId || 'user-demo-1',
            userName: 'Authorized Staff',
            userEmail: 'staff@intellipos.com',
            userRole: 'CASHIER',
            shopId: 'shop-idol-mart',
            pin: '1234',
            type: typeToUse,
          })
          setSuccess(`✓ Identity verified via ${typeToUse === 'face' ? 'Face ID' : 'Touch ID'}!`)
          setTimeout(() => {
            onSuccess?.(demoRecord)
            onClose()
          }, 900)
          return
        }

        const matched = await verifyBiometric(typeToUse, targetStaffId)
        setSuccess(`✓ Verified! Welcome back, ${matched.userName}!`)
        setTimeout(() => {
          onSuccess?.(matched)
          onClose()
        }, 800)
      }
    } catch (err) {
      setError(err.message || 'Biometric verification failed. Please try again.')
    } finally {
      setScanning(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-in overflow-y-auto">
      <div className="relative my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-white border border-[var(--color-line)] p-5 sm:p-6 shadow-2xl space-y-5">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition cursor-pointer"
        >
          <X size={18} />
        </button>

        {/* Modal Header */}
        <div className="text-center space-y-1">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-forest)]/10 text-[var(--color-forest)] shadow-xs">
            {activeType === 'face' ? <Scan size={28} /> : <Fingerprint size={28} />}
          </div>
          <h3 className="font-display text-lg font-bold text-[var(--color-ink)]">
            {mode === 'register'
              ? 'Enroll Device Biometrics'
              : mode === 'unlock'
              ? 'Biometric Terminal Unlock'
              : 'Biometric Staff Authentication'}
          </h3>
          <p className="text-xs text-[var(--color-muted)]">
            {activeType === 'face'
              ? 'Look into your device front camera for Facial Recognition'
              : 'Touch your device fingerprint sensor or Touch ID'}
          </p>
        </div>

        {/* Biometric Type Selection Pills */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-neutral-100 rounded-2xl">
          <button
            type="button"
            onClick={() => {
              setActiveType('face')
              setError('')
            }}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeType === 'face'
                ? 'bg-white text-[var(--color-forest-deep)] shadow-xs border border-neutral-200'
                : 'text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Scan size={14} />
            <span>Facial (Face ID)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveType('fingerprint')
              setError('')
            }}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeType === 'fingerprint'
                ? 'bg-white text-[var(--color-forest-deep)] shadow-xs border border-neutral-200'
                : 'text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Fingerprint size={14} />
            <span>Fingerprint</span>
          </button>
        </div>

        {/* Interactive Scanner Graphic */}
        <div className="relative flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-line)] bg-neutral-50/60 p-6 overflow-hidden min-h-[140px]">
          {activeType === 'face' ? (
            <div className="relative flex items-center justify-center">
              <div className="h-20 w-20 rounded-full border-2 border-[var(--color-forest)]/40 flex items-center justify-center relative">
                <Scan size={36} className={`text-[var(--color-forest)] ${scanning ? 'animate-pulse' : ''}`} />
                {scanning && (
                  <div className="absolute inset-x-0 h-0.5 bg-[var(--color-forest)] shadow-md animate-bounce top-1/2" />
                )}
              </div>
            </div>
          ) : (
            <div className="relative flex items-center justify-center">
              <div className="h-20 w-20 rounded-full border-2 border-indigo-400/40 flex items-center justify-center relative">
                <Fingerprint size={42} className={`text-indigo-600 ${scanning ? 'animate-pulse' : ''}`} />
                {scanning && (
                  <div className="absolute inset-0 rounded-full border-2 border-indigo-600 animate-ping opacity-30" />
                )}
              </div>
            </div>
          )}

          <div className="mt-3 text-[11px] font-semibold text-neutral-600 text-center">
            {scanning
              ? activeType === 'face'
                ? 'Analyzing facial landmarks…'
                : 'Reading biometric fingerprint sensor…'
              : `Ready to scan ${activeType === 'face' ? 'face' : 'fingerprint'}`}
          </div>
        </div>

        {/* Status Alerts */}
        {error && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800">
            <AlertCircle size={15} className="text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs font-semibold text-emerald-900">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Action Button */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => handleTriggerBiometric(activeType)}
            disabled={scanning}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-forest)] py-3 text-sm font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] active:scale-98 transition disabled:opacity-50 cursor-pointer"
          >
            {scanning ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                <span>Scanning Device Biometrics…</span>
              </>
            ) : (
              <>
                {activeType === 'face' ? <Scan size={16} /> : <Fingerprint size={16} />}
                <span>
                  {mode === 'register'
                    ? `Enroll Device ${activeType === 'face' ? 'Face ID' : 'Touch ID'}`
                    : `Scan ${activeType === 'face' ? 'Facial Recognition' : 'Fingerprint'}`}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 text-xs font-semibold text-neutral-500 hover:text-neutral-800 transition text-center cursor-pointer"
          >
            Cancel and Use Standard PIN
          </button>
        </div>
      </div>
    </div>
  )
}
