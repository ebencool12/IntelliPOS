import { useEffect, useState, useRef } from 'react'
import {
  X,
  Printer,
  ShieldCheck,
  Building2,
  Camera,
} from 'lucide-react'
import QRCode from 'qrcode'
import { useAuth } from '../context/AuthContext'
import StaffAvatarModal from './StaffAvatarModal'

export default function StaffCardModal({
  staff,
  user: legacyUser,
  branch,
  onClose,
  onStaffUpdate,
}) {
  const { user: currentUser } = useAuth()
  const [activeStaff, setActiveStaff] = useState(staff || legacyUser)
  const [showAvatarModal, setShowAvatarModal] = useState(false)
  const [qrUrl, setQrUrl] = useState('')
  const cardRef = useRef(null)

  // Keep activeStaff in sync if parent prop changes
  useEffect(() => {
    setActiveStaff(staff || legacyUser)
  }, [staff, legacyUser])

  const staffIdCode = activeStaff?.id
    ? `STF-${activeStaff.id.slice(0, 8).toUpperCase()}`
    : 'STF-00000000'
  const branchName = branch?.name || activeStaff?.branch_name || 'Main Branch'
  const staffRole = activeStaff?.role || 'STAFF'
  const staffName = activeStaff?.name || 'Staff Member'
  const staffEmail = activeStaff?.email || ''
  const staffAvatar = activeStaff?.avatar || ''

  // Can the current user edit avatars?
  const isSuperAdmin = currentUser?.role === 'ADMIN' && !currentUser?.branch_id
  const isBranchAdmin = currentUser?.role === 'ADMIN' && Boolean(currentUser?.branch_id)
  const isManager = currentUser?.role === 'MANAGER'
  const canEditAvatar =
    isSuperAdmin ||
    (isBranchAdmin && (!activeStaff?.branch_id || activeStaff?.branch_id === currentUser?.branch_id)) ||
    (isManager && activeStaff?.role === 'CASHIER' && activeStaff?.branch_id === currentUser?.branch_id) ||
    currentUser?.id === activeStaff?.id

  useEffect(() => {
    // Generate QR code for staff badge (encodes JSON with staff ID, role, and branch)
    const payload = JSON.stringify({
      type: 'INTELLIPOS_STAFF_BADGE',
      id: activeStaff?.id,
      code: staffIdCode,
      name: staffName,
      role: staffRole,
      branch: branchName,
    })

    QRCode.toDataURL(payload, {
      width: 180,
      margin: 1,
      color: {
        dark: '#0c1f17',
        light: '#ffffff',
      },
    })
      .then((url) => setQrUrl(url))
      .catch((err) => console.error('Error generating QR:', err))
  }, [activeStaff, branchName, staffIdCode, staffName, staffRole])

  function handlePrint() {
    window.print()
  }

  function handleAvatarSuccess(updatedUser) {
    if (updatedUser) {
      setActiveStaff(updatedUser)
      if (onStaffUpdate) {
        onStaffUpdate(updatedUser)
      }
    }
  }

  const roleTheme = {
    ADMIN: {
      badge: 'bg-amber-100 text-amber-900 border-amber-300',
      avatar: 'bg-gradient-to-br from-amber-500 to-amber-700 text-white',
      accent: 'border-amber-500',
      ribbon: 'from-amber-600 to-amber-800',
      title: activeStaff?.branch_id ? 'Branch Administrator' : 'Global Super Admin',
    },
    MANAGER: {
      badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      avatar: 'bg-gradient-to-br from-[var(--color-forest)] to-emerald-800 text-white',
      accent: 'border-emerald-600',
      ribbon: 'from-emerald-700 to-emerald-900',
      title: 'Operations Manager',
    },
    CASHIER: {
      badge: 'bg-blue-100 text-blue-900 border-blue-300',
      avatar: 'bg-gradient-to-br from-blue-600 to-indigo-800 text-white',
      accent: 'border-blue-500',
      ribbon: 'from-blue-700 to-indigo-900',
      title: 'Point of Sale Cashier',
    },
  }[staffRole] || {
    badge: 'bg-gray-100 text-gray-800 border-gray-300',
    avatar: 'bg-gray-700 text-white',
    accent: 'border-gray-500',
    ribbon: 'from-gray-700 to-gray-900',
    title: 'Staff Associate',
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm animate-fade-in overflow-y-auto print:p-0 print:bg-white">
        <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl animate-scale-up print:border-none print:shadow-none print:p-0 print:max-h-none print:overflow-visible">
          {/* Header with actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--color-line)] print:hidden">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-[var(--color-forest)]/10 text-[var(--color-forest)] flex items-center justify-center font-bold">
                <ShieldCheck size={16} />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--color-ink)]">Staff Identity Card</h3>
                <p className="text-[11px] text-[var(--color-muted)]">Official employee badge & scannable QR</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canEditAvatar && (
                <button
                  type="button"
                  onClick={() => setShowAvatarModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition shadow-2xs"
                  title="Upload image or choose avatar for this card"
                >
                  <Camera size={13} className="text-[var(--color-forest)]" />
                  <span className="hidden sm:inline">{staffAvatar ? 'Change Photo' : 'Add Photo'}</span>
                  <span className="sm:hidden">Photo</span>
                </button>
              )}
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition shadow-xs"
              >
                <Printer size={13} /> Print Card
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl text-[var(--color-muted)] hover:bg-[var(--color-surface)] transition"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Printable Physical ID Card Container */}
          <div className="my-5 flex justify-center">
            <div
              ref={cardRef}
              className="w-full max-w-[360px] rounded-3xl border-2 border-slate-300 bg-gradient-to-b from-white via-slate-50 to-slate-100 p-5 shadow-xl relative overflow-hidden print:shadow-none print:border-slate-800"
            >
              {/* Top Security Banner */}
              <div className={`absolute top-0 left-0 right-0 h-3 bg-gradient-to-r ${roleTheme.ribbon}`} />

              {/* Brand Header */}
              <div className="flex items-center justify-between pt-1 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-[var(--color-ink)] text-white font-display font-extrabold text-xs flex items-center justify-center shadow-xs">
                    IP
                  </div>
                  <div>
                    <div className="font-display text-xs font-extrabold tracking-tight text-[var(--color-ink)]">
                      IntelliPOS Systems
                    </div>
                    <div className="text-[9px] uppercase tracking-wider text-[var(--color-muted)] font-semibold">
                      Official Staff Credential
                    </div>
                  </div>
                </div>
                <span className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${roleTheme.badge}`}>
                  {staffRole}
                </span>
              </div>

              {/* Branch Banner */}
              <div className="mt-3 rounded-xl bg-[var(--color-ink)] text-white px-3 py-1.5 flex items-center gap-2 shadow-xs">
                <Building2 size={13} className="text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[8px] uppercase tracking-wider text-emerald-300 font-bold">Assigned Location</div>
                  <div className="text-xs font-bold truncate">{branchName}</div>
                </div>
              </div>

              {/* Staff Photo Avatar & Name */}
              <div className="mt-4 flex items-center gap-4">
                <div className="relative group shrink-0">
                  {staffAvatar ? (
                    <img
                      src={staffAvatar}
                      alt={staffName}
                      className="h-16 w-16 rounded-2xl object-cover shadow-md border-2 border-white bg-white"
                    />
                  ) : (
                    <div
                      className={`h-16 w-16 rounded-2xl flex items-center justify-center font-display text-xl font-extrabold shadow-md border-2 border-white ${roleTheme.avatar}`}
                    >
                      {staffName.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  {/* Interactive Camera Button on Card for Super Admin */}
                  {canEditAvatar && (
                    <button
                      type="button"
                      onClick={() => setShowAvatarModal(true)}
                      title="Upload staff image or change avatar"
                      className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-white text-[var(--color-ink)] border border-slate-300 shadow-sm flex items-center justify-center hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition print:hidden cursor-pointer"
                    >
                      <Camera size={11} className="text-slate-700" />
                    </button>
                  )}
                </div>

                <div className="min-w-0">
                  <h4 className="font-display text-base font-extrabold text-[var(--color-ink)] truncate leading-tight">
                    {staffName}
                  </h4>
                  <div className="text-xs font-bold text-[var(--color-forest)]">{roleTheme.title}</div>
                  <div className="text-[10px] text-[var(--color-muted)] truncate mt-0.5">{staffEmail}</div>
                </div>
              </div>

              {/* Details & Scannable QR Code */}
              <div className="mt-4 grid grid-cols-2 gap-3 items-center rounded-2xl bg-white border border-slate-200 p-3 shadow-2xs">
                <div className="space-y-1.5">
                  <div>
                    <div className="text-[9px] uppercase font-bold text-[var(--color-muted)]">Staff ID Code</div>
                    <div className="font-mono text-xs font-extrabold text-[var(--color-ink)] tracking-wider">
                      {staffIdCode}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase font-bold text-[var(--color-muted)]">Issue Date</div>
                    <div className="text-[11px] font-semibold text-[var(--color-ink)]">
                      {activeStaff?.created_at
                        ? new Date(activeStaff.created_at).toLocaleDateString()
                        : new Date().toLocaleDateString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase font-bold text-[var(--color-muted)]">Status</div>
                    <div className="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> ACTIVE
                    </div>
                  </div>
                </div>

                {/* QR Code */}
                <div className="flex flex-col items-center justify-center">
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt="Staff QR"
                      className="h-20 w-20 rounded-lg border border-slate-200 p-0.5 bg-white shadow-2xs"
                    />
                  ) : (
                    <div className="h-20 w-20 rounded-lg bg-slate-100 animate-pulse flex items-center justify-center text-[10px] text-slate-400">
                      Generating…
                    </div>
                  )}
                  <span className="text-[8px] uppercase tracking-wider text-[var(--color-muted)] font-bold mt-1">
                    Scan for Verification
                  </span>
                </div>
              </div>

              {/* Bottom Barcode Style Strip & Auth Notice */}
              <div className="mt-3 pt-2 border-t border-slate-200 text-center">
                <div className="font-mono text-[9px] tracking-[0.25em] text-slate-400 uppercase font-bold">
                  * {staffIdCode} *
                </div>
                <div className="text-[8px] text-[var(--color-muted)] mt-0.5">
                  Property of IntelliPOS. If found, please return to management.
                </div>
              </div>
            </div>
          </div>

          {/* Footer print tip */}
          <div className="text-center print:hidden">
            <p className="text-[11px] text-[var(--color-muted)]">
              Use with external handheld barcode scanners or the device camera scanner for instant verification.
            </p>
          </div>
        </div>
      </div>

      {/* Embedded Avatar / Photo Modal */}
      {showAvatarModal && (
        <StaffAvatarModal
          staff={activeStaff}
          onClose={() => setShowAvatarModal(false)}
          onSuccess={handleAvatarSuccess}
        />
      )}
    </>
  )
}
