import { useState, useRef, useEffect } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  KeyRound,
  ChevronLeft,
  CheckCircle2,
  Scan,
  Fingerprint,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import BiometricModal from '../components/BiometricModal'
import CatMouseBackground from '../components/CatMouseBackground'
import InstallAppButton from '../components/InstallAppButton'
import { applyNeutralTheme } from '../lib/theme'

function BlockCubeShell() {
  return (
    <>
      <div className="bg-top">
        <div className="bg-inner" />
      </div>
      <div className="bg-right">
        <div className="bg-inner" />
      </div>
      <div className="bg">
        <div className="bg-inner" />
      </div>
    </>
  )
}

const DEMO_ACCOUNTS = [
  { role: 'Superadmin', email: 'superadmin@intellipos.com', desc: 'Platform Owner & Superadmin Fleet', badge: 'SUPERADMIN' },
  { role: 'Store Admin', email: 'admin@intellipos.com', desc: 'BCS SUPER MARKET Flagship Admin', badge: 'ADMIN' },
  { role: 'Store Manager', email: 'manager@intellipos.com', desc: 'Branch Inventory & Void Control', badge: 'MANAGER' },
  { role: 'Cashier', email: 'cashier@intellipos.com', desc: 'Fast-Lane POS Offline Terminal', badge: 'CASHIER' },
  { role: 'Tech Haven', email: 'admin@techhaven.com', desc: 'Tenant Shop 1 Administrator', badge: 'SHOP 1' },
  { role: 'Morning Brew', email: 'admin@morningbrew.com', desc: 'Tenant Shop 2 Administrator', badge: 'SHOP 2' },
]

export default function Login() {
  const { user, login, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    // Login page always remains neutral and cannot be affected by any individual store's theme
    applyNeutralTheme()
  }, [])

  // 'credentials' | '2fa' | 'reset-password'
  const [step, setStep] = useState('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const passwordInputRef = useRef(null)
  const formContainerRef = useRef(null)

  // Biometrics State (Facial Recognition / Fingerprint)
  const [isBioModalOpen, setIsBioModalOpen] = useState(false)

  // Admin Password Reset state
  const [resetEmail, setResetEmail] = useState('')
  const [resetPassword, setResetPassword] = useState('')
  const [resetConfirmPassword, setResetConfirmPassword] = useState('')
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [resetError, setResetError] = useState('')
  const [resetSuccess, setResetSuccess] = useState('')
  const [resetSubmitting, setResetSubmitting] = useState(false)

  // 2FA state
  const [totpDigits, setTotpDigits] = useState(['', '', '', '', '', ''])
  const totpRef0 = useRef(null)
  const totpRef1 = useRef(null)
  const totpRef2 = useRef(null)
  const totpRef3 = useRef(null)
  const totpRef4 = useRef(null)
  const totpRef5 = useRef(null)
  const totpRefs = [totpRef0, totpRef1, totpRef2, totpRef3, totpRef4, totpRef5]
  const pendingCredentials = useRef({ email: '', password: '' })

  if (!loading && user) {
    if (user.role === 'SUPERADMIN') return <Navigate to="/superadmin" replace />
    return <Navigate to={user.role === 'CASHIER' ? '/pos' : '/dashboard'} replace />
  }

  async function handleResetPasswordSubmit(e) {
    e.preventDefault()
    setResetError('')
    setResetSuccess('')

    const cleanE = resetEmail.trim()
    const cleanP = resetPassword.trim()

    if (!cleanE) {
      setResetError('Please enter your administrator email address.')
      return
    }
    if (cleanP.length < 4) {
      setResetError('New password must be at least 4 characters.')
      return
    }
    if (cleanP !== resetConfirmPassword.trim()) {
      setResetError('Passwords do not match. Please verify.')
      return
    }

    setResetSubmitting(true)
    try {
      const res = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanE, newPassword: cleanP }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset password')
      }

      setResetSuccess(data.message || 'Password reset successfully!')
      setTimeout(() => {
        setEmail(cleanE)
        setPassword(cleanP)
        setStep('credentials')
        setError('')
        setResetSuccess('')
      }, 1400)
    } catch (err) {
      setResetError(err.message || 'Error occurred while resetting password')
    } finally {
      setResetSubmitting(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const u = await login(email, password)
      if (u.role === 'SUPERADMIN') {
        navigate('/superadmin')
      } else if (u.role === 'CASHIER') {
        navigate('/pos')
      } else {
        navigate('/dashboard')
      }
    } catch (err) {
      if (err.message === '__REQUIRES_2FA__') {
        pendingCredentials.current = { email, password }
        setStep('2fa')
        setTimeout(() => totpRefs[0].current?.focus(), 100)
      } else {
        setError(err.message || 'Incorrect password. Please try again.')
        setPassword('')
        setTimeout(() => passwordInputRef.current?.focus(), 60)
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleBiometricLoginSuccess(matched) {
    setError('')
    setSubmitting(true)
    try {
      const emailToUse = matched?.userEmail || email || 'blessingdonkor66@gmal.com'
      const pwdToUse = matched?.pin || password || '1234'
      const u = await login(emailToUse, pwdToUse)
      navigate(u.role === 'SUPERADMIN' ? '/superadmin' : u.role === 'CASHIER' ? '/pos' : '/dashboard')
    } catch (err) {
      setError(err.message || 'Biometric authentication failed. Please enter your password.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handle2FASubmit(e) {
    e.preventDefault()
    const totpToken = totpDigits.join('')
    if (totpToken.length !== 6) {
      setError('Please enter the 6-digit code.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const { email: pe, password: pp } = pendingCredentials.current
      const u = await login(pe, pp, totpToken)
      if (u.role === 'SUPERADMIN') {
        navigate('/superadmin')
      } else if (u.role === 'CASHIER') {
        navigate('/pos')
      } else {
        navigate('/dashboard')
      }
    } catch (err) {
      setError(err.message)
      setTotpDigits(['', '', '', '', '', ''])
      setTimeout(() => totpRefs[0].current?.focus(), 50)
    } finally {
      setSubmitting(false)
    }
  }

  function handleTotpInput(idx, value) {
    const digit = value.replace(/\D/g, '').slice(-1)
    const next = [...totpDigits]
    next[idx] = digit
    setTotpDigits(next)
    if (digit && idx < 5) totpRefs[idx + 1].current?.focus()
  }

  function handleTotpKeyDown(idx, e) {
    if (e.key === 'Backspace' && !totpDigits[idx] && idx > 0) {
      totpRefs[idx - 1].current?.focus()
    }
  }

  function handleTotpPaste(e) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (pasted.length === 6) {
      setTotpDigits(pasted.split(''))
      setTimeout(() => totpRefs[5].current?.focus(), 50)
    }
  }

  function handleSelectCredential(acc) {
    setEmail(acc.email)
    setPassword('')
    setError('')
    setTimeout(() => passwordInputRef.current?.focus(), 60)
  }

  return (
    <div className="cube-login-page min-h-[100dvh] relative flex flex-col items-center justify-center px-5 py-8 sm:py-12 safe-pt safe-pb overflow-x-hidden">
      {/* Subtle Sea-Cyan Ambient Glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(0, 212, 255, 0.14), transparent 40%), radial-gradient(circle at 80% 80%, rgba(0, 105, 148, 0.25), transparent 45%)',
        }}
      />

      <CatMouseBackground obstacleRef={formContainerRef} />

      <div ref={formContainerRef} className="relative z-10 w-full max-w-md flex flex-col items-center">
        {/* Step 1: Credentials */}
        {step === 'credentials' && (
          <>
            <form onSubmit={handleSubmit} autoComplete="off" className="cube-form animate-fade-up">
              <div className="cube-control">
                <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#00d4ff] mb-1">
                  INTELLIPOS
                </div>
                <h1 className="text-[24px] font-bold tracking-wider text-white">Sign In</h1>
              </div>

              <div className="cube-control block-cube block-input">
                <input
                  required
                  name="username"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Username / Email"
                  autoComplete="off"
                />
                <BlockCubeShell />
              </div>

              <div className="cube-control block-cube block-input">
                <input
                  ref={passwordInputRef}
                  required
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  autoComplete="off"
                  style={{ paddingRight: '44px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="cube-eye-btn"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
                <BlockCubeShell />
              </div>

              {error && (
                <div className="mb-5 border border-rose-400/50 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="cube-btn block-cube block-cube-hover"
              >
                <BlockCubeShell />
                <div className="text">{submitting ? 'Authenticating…' : 'Log In'}</div>
              </button>

              {/* Compact Action Strip: Password Reset & Biometrics */}
              <div
                data-cm-block
                className="mt-6 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email || '')
                    setResetPassword('')
                    setResetConfirmPassword('')
                    setResetError('')
                    setResetSuccess('')
                    setStep('reset-password')
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1 text-sky-300 hover:text-white transition cursor-pointer"
                >
                  <KeyRound size={12} />
                  <span>Reset Admin Password?</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsBioModalOpen(true)}
                    className="min-h-[38px] inline-flex items-center gap-1 border border-white/20 bg-white/5 px-2.5 py-1.5 text-[10px] text-white/85 hover:border-[#00d4ff] hover:text-white transition cursor-pointer"
                    title="Face ID Login"
                  >
                    <Scan size={12} className="text-[#00d4ff]" />
                    <span>Face ID</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsBioModalOpen(true)}
                    className="min-h-[38px] inline-flex items-center gap-1 border border-white/20 bg-white/5 px-2.5 py-1.5 text-[10px] text-white/85 hover:border-[#00d4ff] hover:text-white transition cursor-pointer"
                    title="Fingerprint Login"
                  >
                    <Fingerprint size={12} className="text-[#00d4ff]" />
                    <span>Touch ID</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Quick Select Demo Accounts */}
            <div className="w-full max-w-[360px] px-[18px] pb-10">
              <div data-cm-block className="border border-white/15 bg-white/[0.03] p-3">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-white/65 mb-2">
                  <span>Quick Select Role</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DEMO_ACCOUNTS.map((acc) => {
                    const isSelected = email === acc.email
                    return (
                      <button
                        key={acc.role}
                        type="button"
                        onClick={() => handleSelectCredential(acc)}
                        className={`min-h-[38px] text-left px-2.5 py-1.5 border text-[10px] transition cursor-pointer ${isSelected
                            ? 'border-[#00d4ff] bg-[#006994]/45 text-white'
                            : 'border-white/15 bg-white/[0.02] text-white/75 hover:border-white/40 hover:text-white'
                          }`}
                      >
                        <div className="font-bold truncate">{acc.role}</div>
                        <div className="text-[9px] text-white/55 truncate">{acc.badge}</div>
                      </button>
                    )
                  })}
                </div>
              </div>
              <InstallAppButton variant="login" />
            </div>

            <BiometricModal
              isOpen={isBioModalOpen}
              onClose={() => setIsBioModalOpen(false)}
              mode="login"
              onSuccess={handleBiometricLoginSuccess}
            />
          </>
        )}

        {/* Step 2: 2FA TOTP */}
        {step === '2fa' && (
          <form onSubmit={handle2FASubmit} autoComplete="off" className="cube-form animate-fade-up">
            <div className="cube-control">
              <button
                type="button"
                onClick={() => {
                  setStep('credentials')
                  setError('')
                  setTotpDigits(['', '', '', '', '', ''])
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[#00d4ff] hover:text-white mb-3 cursor-pointer"
              >
                <ChevronLeft size={14} />
                <span>Back to Sign In</span>
              </button>
              <h1 className="text-[22px] font-bold tracking-wider text-white">2FA Verification</h1>
              <p className="text-[11px] text-white/65 mt-1 leading-relaxed">
                Enter the 6-digit authenticator code for IntelliPOS.
              </p>
            </div>

            <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-6" onPaste={handleTotpPaste}>
              {totpDigits.map((d, i) => (
                <input
                  key={i}
                  ref={totpRefs[i]}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={d}
                  onChange={(e) => handleTotpInput(i, e.target.value)}
                  onKeyDown={(e) => handleTotpKeyDown(i, e)}
                  className={`h-12 flex-1 max-w-[44px] min-w-0 border text-center text-lg font-bold outline-none transition ${d
                      ? 'border-[#00d4ff] bg-[#006994]/35 text-white'
                      : 'border-white/40 bg-white/5 text-white'
                    } focus:border-[#00d4ff]`}
                />
              ))}
            </div>

            {error && (
              <div className="mb-5 border border-rose-400/50 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-200 text-center">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || totpDigits.join('').length < 6}
              className="cube-btn block-cube block-cube-hover"
            >
              <BlockCubeShell />
              <div className="text">{submitting ? 'Verifying…' : 'Verify & Sign In'}</div>
            </button>
          </form>
        )}

        {/* Step 3: Admin Reset Password */}
        {step === 'reset-password' && (
          <form onSubmit={handleResetPasswordSubmit} autoComplete="off" className="cube-form animate-fade-up">
            <div className="cube-control">
              <button
                type="button"
                onClick={() => {
                  setStep('credentials')
                  setResetError('')
                  setResetSuccess('')
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[#00d4ff] hover:text-white mb-3 cursor-pointer"
              >
                <ChevronLeft size={14} />
                <span>Back to Sign In</span>
              </button>
              <h1 className="text-[22px] font-bold tracking-wider text-white">Reset Password</h1>
              <p className="text-[11px] text-white/65 mt-1 leading-relaxed">
                Self-service recovery for Administrator accounts.
              </p>
            </div>

            <div className="cube-control block-cube block-input">
              <input
                required
                name="resetEmail"
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="Admin Email Address"
                autoComplete="off"
              />
              <BlockCubeShell />
            </div>

            <div className="cube-control block-cube block-input">
              <input
                required
                name="resetPassword"
                type={showResetPassword ? 'text' : 'password'}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="New Password"
                autoComplete="off"
                style={{ paddingRight: '44px' }}
              />
              <button
                type="button"
                onClick={() => setShowResetPassword((s) => !s)}
                className="cube-eye-btn"
                title={showResetPassword ? 'Hide password' : 'Show password'}
              >
                {showResetPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
              <BlockCubeShell />
            </div>

            <div className="cube-control block-cube block-input">
              <input
                required
                name="resetConfirmPassword"
                type={showResetPassword ? 'text' : 'password'}
                value={resetConfirmPassword}
                onChange={(e) => setResetConfirmPassword(e.target.value)}
                placeholder="Confirm Password"
                autoComplete="off"
              />
              <BlockCubeShell />
            </div>

            {resetError && (
              <div className="mb-5 border border-rose-400/50 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-200">
                {resetError}
              </div>
            )}

            {resetSuccess && (
              <div className="mb-5 border border-emerald-400/50 bg-emerald-950/60 px-3 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{resetSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={resetSubmitting}
              className="cube-btn block-cube block-cube-hover"
            >
              <BlockCubeShell />
              <div className="text">{resetSubmitting ? 'Resetting…' : 'Reset Password'}</div>
            </button>
          </form>
        )}
      </div>

      <div className="cube-credits">
        <span>IntelliPOS • Enterprise Retail POS</span>
      </div>
    </div>
  )
}
