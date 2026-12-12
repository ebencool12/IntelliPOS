// Audio and haptic feedback for POS barcode and QR scanning using Web Audio API
let audioCtx = null

function getAudioContext() {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (AudioContextClass) {
      audioCtx = new AudioContextClass()
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

export function playScanSound(type = 'success') {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime

    if (type === 'success') {
      // Classic retail scanner high-pitched chime (1800Hz -> 2400Hz)
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(1900, now)
      osc.frequency.exponentialRampToValueAtTime(2400, now + 0.08)

      gain.gain.setValueAtTime(0.18, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now)
      osc.stop(now + 0.09)

      // Haptic feedback for mobile devices
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(50)
      }
    } else if (type === 'error') {
      // Dual low-buzz error tone
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(220, now)
      osc.frequency.setValueAtTime(180, now + 0.1)

      gain.gain.setValueAtTime(0.15, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now)
      osc.stop(now + 0.22)

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([70, 40, 70])
      }
    }
  } catch {
    // Audio contexts may be blocked by browser autoplay policies until user interacts
  }
}

/**
 * Plays a gentle thermal-feed micro-click sequence followed by a soft rising ocean chime
 * when a 3D receipt extrudes from the thermal printer stage.
 */
export function playPrintSound() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime

    // 5 soft mechanical thermal paper-feed micro-clicks spaced ~120ms apart
    for (let i = 0; i < 5; i++) {
      const t = now + i * 0.12
      const clickOsc = ctx.createOscillator()
      const clickGain = ctx.createGain()

      clickOsc.type = 'triangle'
      clickOsc.frequency.setValueAtTime(920 + i * 45, t)
      clickOsc.frequency.exponentialRampToValueAtTime(340, t + 0.032)

      clickGain.gain.setValueAtTime(0.045, t)
      clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.035)

      clickOsc.connect(clickGain)
      clickGain.connect(ctx.destination)
      clickOsc.start(t)
      clickOsc.stop(t + 0.038)
    }

    // Gentle rising two-tone ocean chime (587Hz -> 880Hz) as extrusion finishes
    const chimeStart = now + 0.65
    const chimeOsc = ctx.createOscillator()
    const chimeGain = ctx.createGain()

    chimeOsc.type = 'sine'
    chimeOsc.frequency.setValueAtTime(587.33, chimeStart)
    chimeOsc.frequency.setValueAtTime(880, chimeStart + 0.11)

    chimeGain.gain.setValueAtTime(0.001, chimeStart)
    chimeGain.gain.linearRampToValueAtTime(0.11, chimeStart + 0.02)
    chimeGain.gain.exponentialRampToValueAtTime(0.001, chimeStart + 0.34)

    chimeOsc.connect(chimeGain)
    chimeGain.connect(ctx.destination)
    chimeOsc.start(chimeStart)
    chimeOsc.stop(chimeStart + 0.36)
  } catch {
    // Audio contexts may be blocked by browser autoplay policies until user interacts
  }
}
