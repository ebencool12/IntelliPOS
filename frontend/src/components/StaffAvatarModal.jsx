import { useState, useRef, useEffect, useCallback } from 'react'
import {
  X,
  Upload,
  Camera,
  Sparkles,
  Check,
  Trash2,
  RefreshCw,
  Building2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import { api } from '../lib/api'

// Generate 18 crisp, diverse, modern SVG avatar presets (100% offline, zero network dependencies)
function createSvgAvatar(bg, face, hair, shirt, acc = null) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g_${bg.replace(/[^a-z0-9]/gi, '')}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg.split(' ')[0]}" />
        <stop offset="100%" stop-color="${bg.split(' ')[1] || bg.split(' ')[0]}" />
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="36" fill="url(#g_${bg.replace(/[^a-z0-9]/gi, '')})" />
    <!-- Shoulders / Body -->
    <path d="M22 120 C22 96 40 84 60 84 C80 84 98 96 98 120 Z" fill="${shirt}" />
    <!-- Collar / Neck -->
    <path d="M50 82 L70 82 L65 92 L55 92 Z" fill="#ffffff" opacity="0.3" />
    <path d="M52 68 L68 68 L68 84 L52 84 Z" fill="${face}" />
    <!-- Head -->
    <ellipse cx="60" cy="56" rx="22" ry="25" fill="${face}" />
    <!-- Ears -->
    <circle cx="38" cy="58" r="4.5" fill="${face}" />
    <circle cx="82" cy="58" r="4.5" fill="${face}" />
    <!-- Eyes -->
    <circle cx="52" cy="56" r="2.8" fill="#1e293b" />
    <circle cx="68" cy="56" r="2.8" fill="#1e293b" />
    <circle cx="53" cy="55" r="0.9" fill="#ffffff" />
    <circle cx="69" cy="55" r="0.9" fill="#ffffff" />
    <!-- Eyebrows -->
    <path d="M48 50 Q52 48 56 50" stroke="${hair}" stroke-width="2" stroke-linecap="round" fill="none" />
    <path d="M64 50 Q68 48 72 50" stroke="${hair}" stroke-width="2" stroke-linecap="round" fill="none" />
    <!-- Smile -->
    <path d="M54 67 Q60 72 66 67" stroke="#991b1b" stroke-width="2" stroke-linecap="round" fill="none" />
    <!-- Hair -->
    ${hairStyle(hair)}
    <!-- Accessories -->
    ${acc === 'glasses' ? '<rect x="46" y="52" width="12" height="9" rx="3" fill="none" stroke="#0f172a" stroke-width="2" /><rect x="62" y="52" width="12" height="9" rx="3" fill="none" stroke="#0f172a" stroke-width="2" /><line x1="58" y1="56" x2="62" y2="56" stroke="#0f172a" stroke-width="2" />' : ''}
    ${acc === 'badge' ? '<rect x="68" y="98" width="12" height="8" rx="2" fill="#fbbf24" stroke="#d97706" stroke-width="1" /><circle cx="74" cy="95" r="2" fill="#64748b" />' : ''}
    ${acc === 'tie' ? '<polygon points="60,86 64,92 60,112 56,92" fill="#0284c7" />' : ''}
  </svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

function hairStyle(color) {
  return `<path d="M38 52 C38 32 50 28 60 28 C70 28 82 32 82 52 C82 46 76 38 60 38 C44 38 38 46 38 52 Z" fill="${color}" />`
}

const PRESET_AVATARS = [
  { id: 'av1', label: 'Executive Blue', url: createSvgAvatar('#2563eb #1e40af', '#fed7aa', '#1e293b', '#0f172a', 'tie') },
  { id: 'av2', label: 'Manager Emerald', url: createSvgAvatar('#059669 #047857', '#fcd34d', '#78350f', '#064e3b', 'badge') },
  { id: 'av3', label: 'Cashier Violet', url: createSvgAvatar('#7c3aed #6d28d9', '#ffedd5', '#172554', '#4c1d95', 'glasses') },
  { id: 'av4', label: 'Supervisor Amber', url: createSvgAvatar('#d97706 #b45309', '#fde68a', '#451a03', '#78350f', 'tie') },
  { id: 'av5', label: 'Tech Teal', url: createSvgAvatar('#0d9488 #0f766e', '#fed7aa', '#0f172a', '#134e4a', 'glasses') },
  { id: 'av6', label: 'Retail Rose', url: createSvgAvatar('#e11d48 #be123c', '#ffedd5', '#831843', '#881337', 'badge') },
  { id: 'av7', label: 'Staff Indigo', url: createSvgAvatar('#4f46e5 #4338ca', '#fde68a', '#1e1b4b', '#312e81', 'tie') },
  { id: 'av8', label: 'Operations Slate', url: createSvgAvatar('#475569 #334155', '#fcd34d', '#0f172a', '#1e293b', 'badge') },
  { id: 'av9', label: 'Friendly Forest', url: createSvgAvatar('#15803d #166534', '#ffedd5', '#713f12', '#14532d', null) },
  { id: 'av10', label: 'Specialist Cyan', url: createSvgAvatar('#0891b2 #0e7490', '#fed7aa', '#1e293b', '#155e75', 'glasses') },
  { id: 'av11', label: 'Lead Fuchsia', url: createSvgAvatar('#c026d3 #a21caf', '#fde68a', '#581c87', '#701a75', 'badge') },
  { id: 'av12', label: 'Cashier Sunset', url: createSvgAvatar('#ea580c #c2410c', '#ffedd5', '#1c1917', '#7c2d12', null) },
  { id: 'av13', label: 'Professional Dark', url: createSvgAvatar('#1e293b #0f172a', '#fcd34d', '#020617', '#334155', 'tie') },
  { id: 'av14', label: 'Store Associate', url: createSvgAvatar('#16a34a #15803d', '#fed7aa', '#3f3f46', '#166534', 'badge') },
  { id: 'av15', label: 'Auditor Purple', url: createSvgAvatar('#9333ea #7e22ce', '#ffedd5', '#3b0764', '#581c87', 'glasses') },
  { id: 'av16', label: 'Admin Gold', url: createSvgAvatar('#ca8a04 #a16207', '#fde68a', '#713f12', '#78350f', 'tie') },
]

export default function StaffAvatarModal({
  staff,
  onClose,
  onSuccess,
}) {
  const [activeTab, setActiveTab] = useState('upload') // 'upload' | 'camera' | 'presets'
  const [selectedAvatar, setSelectedAvatar] = useState(staff?.avatar || '')
  const [previewUrl, setPreviewUrl] = useState(staff?.avatar || '')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  // File Upload State
  const fileInputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)

  // Camera State
  const videoRef = useRef(null)
  const cameraStreamRef = useRef(null)
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [hasSnapped, setHasSnapped] = useState(false)

  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop())
      cameraStreamRef.current = null
    }
    setIsCameraActive(false)
  }, [])

  // Clean up camera stream on unmount
  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [stopCamera])

  // Stop camera if user switches away from camera tab
  useEffect(() => {
    if (activeTab !== 'camera') {
      stopCamera()
    }
  }, [activeTab, stopCamera])

  async function startCamera() {
    setCameraError('')
    setHasSnapped(false)
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported by your browser or environment.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 480 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      })
      cameraStreamRef.current = stream
      setIsCameraActive(true)
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.play()
      }
    } catch (err) {
      console.warn('Camera start error:', err)
      setCameraError(err.message || 'Could not access webcam. Please check permissions.')
      setIsCameraActive(false)
    }
  }

  function captureCameraSnapshot() {
    if (!videoRef.current) return
    const video = videoRef.current
    const canvas = document.createElement('canvas')
    const size = Math.min(video.videoWidth || 400, video.videoHeight || 400)
    canvas.width = 400
    canvas.height = 400
    const ctx = canvas.getContext('2d')

    // Center crop square
    const sx = ((video.videoWidth || 400) - size) / 2
    const sy = ((video.videoHeight || 400) - size) / 2
    ctx.drawImage(video, sx, sy, size, size, 0, 0, 400, 400)

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88)
    setSelectedAvatar(dataUrl)
    setPreviewUrl(dataUrl)
    setHasSnapped(true)
    stopCamera()
  }

  function handleFileSelect(e) {
    const file = e.target.files?.[0]
    if (file) processImageFile(file)
  }

  function handleDrop(e) {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) processImageFile(file)
  }

  function processImageFile(file) {
    setError('')
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (PNG, JPG, WebP, etc.)')
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      const img = new Image()
      img.onload = () => {
        // Resize and optimize to max 400x400 square for fast loading and crisp staff card rendering
        const canvas = document.createElement('canvas')
        const maxDim = 400
        let width = img.width
        let height = img.height

        // Square crop from center
        const minDim = Math.min(width, height)
        const sx = (width - minDim) / 2
        const sy = (height - minDim) / 2

        canvas.width = maxDim
        canvas.height = maxDim
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, maxDim, maxDim)

        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.88)
        setSelectedAvatar(compressedDataUrl)
        setPreviewUrl(compressedDataUrl)
      }
      img.onerror = () => {
        setError('Failed to process selected image.')
      }
      img.src = event.target.result
    }
    reader.onerror = () => {
      setError('Failed to read image file.')
    }
    reader.readAsDataURL(file)
  }

  async function handleSave() {
    if (!staff?.id) {
      setError('No staff member selected')
      return
    }
    setIsSubmitting(true)
    setError('')
    try {
      const res = await api(`/users/${staff.id}/avatar`, {
        method: 'PUT',
        body: { avatar: selectedAvatar || null },
      })
      setSuccessMsg('Staff card photo updated successfully!')
      try {
        if (onSuccess) {
          onSuccess(res.user)
        }
      } catch (cbErr) {
        console.warn('onSuccess error:', cbErr)
      }
      setTimeout(() => {
        onClose()
      }, 700)
    } catch (err) {
      setError(err.message || 'Failed to update avatar')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleRemoveAvatar() {
    setSelectedAvatar('')
    setPreviewUrl('')
    if (!staff?.id) return
    setIsSubmitting(true)
    setError('')
    try {
      const res = await api(`/users/${staff.id}/avatar`, {
        method: 'PUT',
        body: { avatar: null },
      })
      setSuccessMsg('Photo removed. Staff card reverted to initials.')
      try {
        if (onSuccess) {
          onSuccess(res.user)
        }
      } catch (cbErr) {
        console.warn('onSuccess error:', cbErr)
      }
      setTimeout(() => {
        onClose()
      }, 700)
    } catch (err) {
      setError(err.message || 'Failed to remove avatar')
    } finally {
      setIsSubmitting(false)
    }
  }

  const staffName = staff?.name || 'Staff Member'
  const staffRole = staff?.role || 'CASHIER'
  const staffBranch = staff?.branch_name || 'Assigned Branch'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="my-auto w-full max-w-xl rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl animate-scale-up max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--color-line)] shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-[var(--color-forest)]/10 text-[var(--color-forest)] flex items-center justify-center font-bold shadow-2xs">
              <Camera size={20} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                Staff Card Photo & Avatar
              </h3>
              <p className="text-xs text-[var(--color-muted)]">
                Assign a profile photo or avatar for <span className="font-semibold text-[var(--color-ink)]">{staffName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Scrollable Body */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
          {error && (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-medium">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-medium">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Live Staff Card Preview Card */}
          <div className="rounded-2xl border border-[var(--color-line)] bg-gradient-to-r from-slate-50 to-slate-100/60 p-4 flex items-center gap-4">
            <div className="relative shrink-0">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={staffName}
                  className="h-20 w-20 rounded-2xl object-cover shadow-md border-2 border-white bg-white"
                />
              ) : (
                <div className="h-20 w-20 rounded-2xl bg-[var(--color-forest)] text-white font-display text-2xl font-extrabold flex items-center justify-center shadow-md border-2 border-white">
                  {staffName.slice(0, 2).toUpperCase()}
                </div>
              )}
              {previewUrl && (
                <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                  <Check size={11} strokeWidth={3} />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[10px] uppercase tracking-wider text-[var(--color-muted)] font-bold">
                Staff Card Badge Preview
              </div>
              <h4 className="font-display text-base font-extrabold text-[var(--color-ink)] truncate mt-0.5">
                {staffName}
              </h4>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200">
                  {staffRole}
                </span>
                <span className="text-xs text-[var(--color-muted)] truncate flex items-center gap-1">
                  <Building2 size={12} className="text-emerald-600" />
                  {staffBranch}
                </span>
              </div>
            </div>

            {previewUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={isSubmitting}
                className="shrink-0 p-2 rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200 transition text-xs flex items-center gap-1 font-semibold"
                title="Remove photo and revert to initials"
              >
                <Trash2 size={14} />
                <span className="hidden sm:inline">Remove</span>
              </button>
            )}
          </div>

          {/* Tab Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-2xl border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`flex-1 py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 ${
                activeTab === 'upload'
                  ? 'bg-white text-[var(--color-ink)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Upload size={14} />
              <span>Upload Photo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('camera')
                if (!isCameraActive && !hasSnapped) startCamera()
              }}
              className={`flex-1 py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 ${
                activeTab === 'camera'
                  ? 'bg-white text-[var(--color-ink)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Camera size={14} />
              <span>Take Photo</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`flex-1 py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 ${
                activeTab === 'presets'
                  ? 'bg-white text-[var(--color-ink)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Sparkles size={14} />
              <span>Avatars</span>
            </button>
          </div>

          {/* TAB 1: UPLOAD PHOTO */}
          {activeTab === 'upload' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition flex flex-col items-center justify-center ${
                  isDragging
                    ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/5'
                    : 'border-slate-300 hover:border-slate-400 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  accept="image/png, image/jpeg, image/webp, image/gif"
                  className="hidden"
                />
                <div className="h-12 w-12 rounded-2xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center mb-3 shadow-xs">
                  <Upload size={22} className="text-[var(--color-forest)]" />
                </div>
                <div className="text-xs font-bold text-[var(--color-ink)]">
                  Click to browse image or drag and drop
                </div>
                <p className="text-[11px] text-[var(--color-muted)] mt-1">
                  Supports JPG, PNG, WebP • Auto-crops to staff badge format
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: TAKE PHOTO (WEBCAM) */}
          {activeTab === 'camera' && (
            <div className="space-y-3">
              {cameraError ? (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-center">
                  <AlertCircle size={24} className="mx-auto mb-2 text-rose-600" />
                  <p className="text-xs font-bold text-rose-800">{cameraError}</p>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="mt-3 px-3 py-1.5 rounded-xl bg-white border border-rose-300 text-xs font-bold text-rose-700 hover:bg-rose-100 transition shadow-2xs"
                  >
                    Try Camera Again
                  </button>
                </div>
              ) : isCameraActive ? (
                <div className="flex flex-col items-center space-y-3">
                  <div className="relative w-64 h-64 rounded-3xl overflow-hidden border-4 border-[var(--color-forest)] shadow-lg bg-black">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover mirror"
                    />
                    {/* Face alignment guideline overlay */}
                    <div className="absolute inset-4 rounded-full border-2 border-dashed border-white/60 pointer-events-none" />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={captureCameraSnapshot}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition cursor-pointer"
                    >
                      <Camera size={15} />
                      <span>Snap Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
                  <div className="h-12 w-12 rounded-2xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center mx-auto mb-3 shadow-xs">
                    <Camera size={22} className="text-[var(--color-forest)]" />
                  </div>
                  <h5 className="text-xs font-bold text-[var(--color-ink)]">
                    Take Staff Photo with Device Camera
                  </h5>
                  <p className="text-[11px] text-[var(--color-muted)] mt-1 mb-4">
                    Instantly capture a live photo for this staff member's official ID badge.
                  </p>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-xs hover:bg-[var(--color-forest-deep)] transition cursor-pointer"
                  >
                    <Camera size={14} />
                    <span>Open Camera</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: AVATAR PRESETS */}
          {activeTab === 'presets' && (
            <div>
              <div className="text-[11px] text-[var(--color-muted)] mb-2.5 font-medium">
                Choose a professional staff persona avatar:
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5 max-h-56 overflow-y-auto p-1">
                {PRESET_AVATARS.map((av) => {
                  const isSelected = selectedAvatar === av.url
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => {
                        setSelectedAvatar(av.url)
                        setPreviewUrl(av.url)
                      }}
                      className={`relative rounded-2xl p-1 transition flex flex-col items-center border-2 group ${
                        isSelected
                          ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 scale-105 shadow-sm'
                          : 'border-transparent hover:border-slate-300 hover:bg-slate-50'
                      }`}
                      title={av.label}
                    >
                      <img
                        src={av.url}
                        alt={av.label}
                        className="h-12 w-12 rounded-xl object-cover shadow-2xs group-hover:scale-105 transition"
                      />
                      <span className="text-[9px] font-semibold text-[var(--color-muted)] truncate w-full text-center mt-1">
                        {av.label.split(' ')[0]}
                      </span>
                      {isSelected && (
                        <div className="absolute top-1 right-1 h-4 w-4 rounded-full bg-[var(--color-forest)] text-white flex items-center justify-center shadow-xs">
                          <Check size={9} strokeWidth={3} />
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-[var(--color-line)] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSubmitting || !selectedAvatar}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-sm hover:bg-[var(--color-forest-deep)] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <Check size={14} />
                  <span>Apply to Staff Card</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
