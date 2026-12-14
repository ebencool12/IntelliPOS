import { useEffect, useRef, useState, useCallback } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import {
  Camera,
  X,
  Flashlight,
  Volume2,
  VolumeX,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Keyboard,
  Layers,
  Sparkles,
} from 'lucide-react'
import { BarcodeDetector as WasmBarcodeDetector, setZXingModuleOverrides } from 'barcode-detector/ponyfill'
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { playScanSound } from '../lib/sound'
import { parseScannedCode } from '../lib/barcodeParser'

// Serve the WASM decoder from our own bundle (no CDN dependency, works offline)
setZXingModuleOverrides({
  locateFile: (path, prefix) => (path.endsWith('.wasm') ? zxingWasmUrl : prefix + path),
})

// All standard retail barcode & 2D QR symbologies
const ALL_SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
  Html5QrcodeSupportedFormats.AZTEC,
]

export default function CameraBarcodeScanner({
  isOpen,
  onClose,
  onScan,
  products = [],
  currency = 'GHS',
}) {
  const [cameras, setCameras] = useState([])
  const [selectedCameraId, setSelectedCameraId] = useState('')
  const [isScanning, setIsScanning] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [torchOn, setTorchOn] = useState(false)
  const [hasTorch, setHasTorch] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [continuousMode, setContinuousMode] = useState(true)
  const [manualCode, setManualCode] = useState('')
  const [recentScans, setRecentScans] = useState([])
  const [feedback, setFeedback] = useState(null) // { type: 'success'|'error', text: '' }
  const [justScanned, setJustScanned] = useState(false)

  const html5QrCodeRef = useRef(null)
  const nativeDetectorRef = useRef(null)
  const nativeLoopIdRef = useRef(null)
  const isScanningRef = useRef(false)
  const lastScannedCodeRef = useRef('')
  const lastScannedTimeRef = useRef(0)
  const [scannerContainerId] = useState(() => `pos-camera-qr-${Math.random().toString(36).slice(2, 9)}`)

  // Clear feedback after delay
  const showFeedback = useCallback((type, text) => {
    setFeedback({ type, text })
    setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr))
    }, 2800)
  }, [])

  // Process decoded code
  const handleDecodedText = useCallback(
    async (decodedText) => {
      const code = parseScannedCode(decodedText)
      if (!code) return

      const now = Date.now()
      // Prevent repeated trigger for identical barcode within 1.5s
      if (
        code === lastScannedCodeRef.current &&
        now - lastScannedTimeRef.current < 1500
      ) {
        return
      }

      lastScannedCodeRef.current = code
      lastScannedTimeRef.current = now

      // Trigger visual flash
      setJustScanned(true)
      setTimeout(() => setJustScanned(false), 600)

      try {
        const result = await onScan(code)
        if (soundEnabled) playScanSound('success')

        const itemLabel = result?.name
          ? `${result.name} (${result.sku || code})`
          : code

        showFeedback('success', `Scanned: ${itemLabel}`)
        setRecentScans((prev) => [
          {
            id: Date.now(),
            code,
            name: result?.name || code,
            price: result?.price,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          },
          ...prev.slice(0, 4),
        ])

        if (!continuousMode) {
          onClose()
        }
      } catch (err) {
        if (soundEnabled) playScanSound('error')
        showFeedback('error', err?.message || `Not found: ${code}`)
      }
    },
    [continuousMode, soundEnabled, onScan, onClose, showFeedback]
  )

  // Native BarcodeDetector loop for sub-10ms hardware decoding
  const startNativeDetectionLoop = useCallback(() => {
    if (typeof window === 'undefined') return

    try {
      if (!nativeDetectorRef.current) {
        // Native hardware detector when available (Android/ChromeOS), else fast WASM ZXing (laptops)
        const Detector = 'BarcodeDetector' in window ? window.BarcodeDetector : WasmBarcodeDetector
        nativeDetectorRef.current = new Detector({
          formats: [
            'qr_code',
            'ean_13',
            'ean_8',
            'code_128',
            'code_39',
            'code_93',
            'upc_a',
            'upc_e',
            'itf',
            'codabar',
            'data_matrix',
            'aztec',
          ],
        })
      }

      let isRunning = true
      const checkFrame = async () => {
        if (!isRunning || !isScanningRef.current) return
        const container = document.getElementById(scannerContainerId)
        const videoEl = container?.querySelector('video')

        if (videoEl && videoEl.readyState >= 2 && !videoEl.paused && !videoEl.ended) {
          try {
            const detected = await nativeDetectorRef.current.detect(videoEl)
            if (detected && detected.length > 0) {
              const raw = detected[0].rawValue
              if (raw) {
                handleDecodedText(raw)
              }
            }
          } catch {
            // Ignore frame decode errors
          }
        }

        nativeLoopIdRef.current = setTimeout(checkFrame, 90)
      }

      nativeLoopIdRef.current = setTimeout(checkFrame, 100)
    } catch (e) {
      console.warn('Native BarcodeDetector loop setup skipped:', e)
    }
  }, [scannerContainerId, handleDecodedText])

  const stopNativeDetectionLoop = useCallback(() => {
    if (nativeLoopIdRef.current) {
      clearTimeout(nativeLoopIdRef.current)
      nativeLoopIdRef.current = null
    }
  }, [])

  // Start Scanner
  const startScanner = useCallback(
    async (cameraId) => {
      setErrorMsg('')
      stopNativeDetectionLoop()

      try {
        if (!html5QrCodeRef.current) {
          html5QrCodeRef.current = new Html5Qrcode(scannerContainerId, {
            formatsToSupport: ALL_SUPPORTED_FORMATS,
            useBarCodeDetectorIfSupported: true,
            verbose: false,
          })
        }

        const scanner = html5QrCodeRef.current
        if (scanner.isScanning) {
          await scanner.stop()
        }

        const cameraConfig = cameraId
          ? { deviceId: { exact: cameraId } }
          : { facingMode: 'environment' }

        // Omitting qrbox enables full-view scanning so wide 1D barcodes and
        // off-center codes are immediately detected without being cropped out!
        const qrConfig = {
          fps: 10, // html5-qrcode is only a fallback; the fast detector loop does the main work
          videoConstraints: {
            facingMode: cameraId ? undefined : { ideal: 'environment' },
            deviceId: cameraId ? { exact: cameraId } : undefined,
            width: { ideal: 1920, min: 640 },
            height: { ideal: 1080, min: 480 },
            focusMode: 'continuous',
          },
        }

        await scanner.start(
          cameraConfig,
          qrConfig,
          (decodedText) => {
            handleDecodedText(decodedText)
          },
          () => {
            // Ongoing frame decode callback
          }
        )

        isScanningRef.current = true
        setIsScanning(true)

        // Check if torch/flashlight is supported
        try {
          const capabilities = scanner.getRunningTrackCapabilities()
          setHasTorch(Boolean(capabilities?.torch))
        } catch {
          setHasTorch(false)
        }

        // Start complementary native BarcodeDetector loop
        startNativeDetectionLoop()
      } catch (err) {
        console.error('Failed to start camera scanner:', err)
        setErrorMsg(
          err?.message ||
            'Unable to access camera. Please allow camera permissions in your browser or select another device.'
        )
        isScanningRef.current = false
        setIsScanning(false)
      }
    },
    [scannerContainerId, handleDecodedText, startNativeDetectionLoop, stopNativeDetectionLoop]
  )

  // Stop Scanner
  const stopScanner = useCallback(async () => {
    isScanningRef.current = false
    stopNativeDetectionLoop()

    const scanner = html5QrCodeRef.current
    if (scanner) {
      try {
        if (scanner.isScanning) {
          await scanner.stop().catch(() => {})
        }
        await scanner.clear().catch(() => {})
      } catch {
        // Ignore transitional state changes
      }
    }
    setIsScanning(false)
    setTorchOn(false)
  }, [stopNativeDetectionLoop])

  // Toggle Torch/Flashlight
  const toggleTorch = async () => {
    if (!html5QrCodeRef.current || !hasTorch) return
    try {
      const nextState = !torchOn
      await html5QrCodeRef.current.applyVideoConstraints({
        advanced: [{ torch: nextState }],
      })
      setTorchOn(nextState)
    } catch (err) {
      console.warn('Torch control failed:', err)
    }
  }

  // Handle Manual Code Submission
  const handleManualSubmit = (e) => {
    e.preventDefault()
    const trimmed = manualCode.trim()
    if (!trimmed) return
    handleDecodedText(trimmed)
    setManualCode('')
  }

  // Initialize Cameras when Modal opens
  useEffect(() => {
    if (!isOpen) {
      stopScanner()
      return
    }

    let isMounted = true

    Html5Qrcode.getCameras()
      .then((devices) => {
        if (!isMounted) return
        if (devices && devices.length > 0) {
          setCameras(devices)
          // Prefer back/environment camera
          const backCam = devices.find(
            (d) =>
              /back|rear|environment/i.test(d.label) ||
              d.label.toLowerCase().includes('facing back')
          )
          const chosenId = backCam?.id || devices[0].id
          setSelectedCameraId(chosenId)
          startScanner(chosenId)
        } else {
          startScanner('')
        }
      })
      .catch((err) => {
        if (!isMounted) return
        console.warn('Error fetching cameras:', err)
        startScanner('')
      })

    return () => {
      isMounted = false
      stopScanner()
    }
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcut: ESC to close
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative my-auto w-full max-w-lg overflow-hidden rounded-3xl bg-neutral-900 border border-neutral-700/80 shadow-2xl text-white flex flex-col max-h-[92dvh]">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-900/90 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <Camera size={19} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
                Camera Barcode & QR Scanner
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Live
                </span>
              </h2>
              <p className="text-[11px] text-neutral-400">
                Hold product barcode, EAN-13, UPC, Code 128, or QR in view
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-700 transition"
            title="Close scanner (Esc)"
          >
            <X size={17} />
          </button>
        </div>

        {/* Viewport & Viewfinder */}
        <div className="relative bg-black flex-1 min-h-[320px] sm:min-h-[360px] flex items-center justify-center overflow-hidden">
          {/* HTML5 QR Container with object-contain for 1:1 coordinate accuracy */}
          <div
            id={scannerContainerId}
            className="w-full h-full flex items-center justify-center [&_video]:max-h-full [&_video]:max-w-full [&_video]:object-contain"
          />

          {/* Custom Overlay / Laser Animation & Wide Target Box */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            {/* Viewfinder Reticle */}
            <div
              className={`relative w-72 h-44 sm:w-80 sm:h-48 rounded-2xl border-2 transition-all duration-200 flex items-center justify-center overflow-hidden ${
                justScanned
                  ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_40px_rgba(16,185,129,0.6)] scale-105'
                  : 'border-emerald-400/70 shadow-[0_0_25px_rgba(16,185,129,0.2)]'
              }`}
            >
              {/* Corner crosshairs */}
              <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
              <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
              <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
              <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />

              {/* Animated Laser Beam */}
              {isScanning && !justScanned && (
                <div className="absolute left-2 right-2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#34d399] animate-laser" />
              )}

              {/* Center Target Marker */}
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/50" />
            </div>

            <p className="mt-3.5 text-[11px] font-medium tracking-wide text-neutral-200 drop-shadow-md bg-black/60 backdrop-blur-xs px-3.5 py-1.5 rounded-full border border-white/10 flex items-center gap-1.5">
              <Sparkles size={12} className="text-emerald-400" />
              Hold barcode or QR code anywhere in front of camera
            </p>
          </div>

          {/* Notification / Toast Banner Inside Viewfinder */}
          {feedback && (
            <div
              className={`absolute top-4 left-4 right-4 z-20 flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-semibold shadow-xl border backdrop-blur-md transition-all animate-bounce-short ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/60'
                  : 'bg-rose-950/95 text-rose-200 border-rose-500/60'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-rose-400 shrink-0" />
              )}
              <span className="truncate flex-1">{feedback.text}</span>
            </div>
          )}

          {/* Camera Error Message */}
          {errorMsg && (
            <div className="absolute inset-4 z-30 flex flex-col items-center justify-center rounded-2xl bg-neutral-900/95 p-6 text-center border border-rose-500/40">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 mb-3 border border-rose-500/30">
                <AlertCircle size={24} />
              </div>
              <h3 className="text-sm font-bold text-neutral-100 mb-1">
                Camera Access Issue
              </h3>
              <p className="text-xs text-neutral-400 max-w-xs mb-4">
                {errorMsg}
              </p>
              <button
                onClick={() => startScanner(selectedCameraId)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold transition shadow-lg shadow-emerald-900/40"
              >
                <RefreshCw size={14} /> Retry Camera
              </button>
            </div>
          )}
        </div>

        {/* Toolbar Controls */}
        <div className="px-4 py-3 bg-neutral-900 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {/* Camera Selector */}
          {cameras.length > 1 && (
            <select
              value={selectedCameraId}
              onChange={(e) => {
                const newId = e.target.value
                setSelectedCameraId(newId)
                startScanner(newId)
              }}
              className="rounded-xl bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs px-2.5 py-1.5 outline-none focus:border-emerald-500 max-w-[170px] truncate"
            >
              {cameras.map((c, i) => (
                <option key={c.id} value={c.id}>
                  {c.label || `Camera ${i + 1}`}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {/* Torch Toggle */}
            {hasTorch && (
              <button
                onClick={toggleTorch}
                className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition border ${
                  torchOn
                    ? 'bg-amber-400 text-neutral-950 border-amber-300'
                    : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'
                }`}
                title="Toggle Flashlight / Torch"
              >
                <Flashlight size={14} />
                <span className="hidden sm:inline">{torchOn ? 'Torch On' : 'Torch'}</span>
              </button>
            )}

            {/* Continuous Mode Toggle */}
            <button
              onClick={() => setContinuousMode((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition border ${
                continuousMode
                  ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/40'
                  : 'bg-neutral-800 text-neutral-400 border-neutral-700'
              }`}
              title="Continuous mode allows rapid scanning without closing the modal"
            >
              <Layers size={14} />
              <span>{continuousMode ? 'Multi-Scan' : 'Single Scan'}</span>
            </button>

            {/* Sound Toggle */}
            <button
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition ${
                soundEnabled
                  ? 'bg-neutral-800 text-emerald-400 border-neutral-700'
                  : 'bg-neutral-800 text-neutral-500 border-neutral-700'
              }`}
              title={soundEnabled ? 'Mute Beeper Sound' : 'Enable Beeper Sound'}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
          </div>
        </div>

        {/* Manual SKU / Barcode Fallback Field */}
        <div className="px-4 py-3 bg-neutral-950 border-t border-neutral-800 shrink-0">
          <form onSubmit={handleManualSubmit} className="flex gap-2 items-center">
            <div className="relative flex-1">
              <Keyboard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Can't scan? Type barcode or SKU here..."
                className="w-full rounded-xl bg-neutral-900 border border-neutral-800 pl-9 pr-3 py-2 text-xs text-neutral-200 outline-none focus:border-emerald-500 transition placeholder:text-neutral-500"
              />
            </div>
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:hover:bg-emerald-600 text-white px-3.5 py-2 text-xs font-bold transition shrink-0"
            >
              Lookup
            </button>
          </form>

          {/* Recent Scans Mini List */}
          {recentScans.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-neutral-800/80">
              <div className="flex items-center justify-between text-[10px] text-neutral-400 mb-1">
                <span>Recent Camera Scans ({recentScans.length})</span>
                <button
                  onClick={() => setRecentScans([])}
                  className="hover:text-neutral-200 transition"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-col gap-1 max-h-24 overflow-y-auto pr-1">
                {recentScans.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between text-xs px-2 py-1 rounded-lg bg-neutral-900/80 border border-neutral-800 text-neutral-300"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      <span className="font-medium truncate">{s.name}</span>
                      <span className="text-[10px] text-neutral-500 font-mono">[{s.code}]</span>
                    </div>
                    <span className="text-[11px] text-emerald-400 font-bold shrink-0 ml-2">
                      {s.price !== undefined ? `${currency} ${Number(s.price).toFixed(2)}` : '✓'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
