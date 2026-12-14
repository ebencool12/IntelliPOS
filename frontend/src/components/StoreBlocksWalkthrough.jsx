import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Building2,
  Layers,
  X,
} from 'lucide-react'
import clsx from 'clsx'

const TAU = Math.PI * 2

// 16 vertices & 32 edges of a 4D hypercube (tesseract) in {-1, +1}^4
const TESSERACT_VERTICES = Array.from({ length: 16 }, (_, i) => [
  i & 1 ? 1 : -1,
  i & 2 ? 1 : -1,
  i & 4 ? 1 : -1,
  i & 8 ? 1 : -1,
])

const TESSERACT_EDGES = []
for (let i = 0; i < 16; i++) {
  for (let bit = 1; bit < 16; bit <<= 1) {
    const j = i ^ bit
    if (i < j) TESSERACT_EDGES.push([i, j, bit === 8])
  }
}

function rotate4D(v, aXW, aYW, aZW, aXY) {
  let [x, y, z, w] = v

  let c = Math.cos(aXW)
  let s = Math.sin(aXW)
  ;[x, w] = [x * c - w * s, x * s + w * c]

  c = Math.cos(aYW)
  s = Math.sin(aYW)
  ;[y, w] = [y * c - w * s, y * s + w * c]

  c = Math.cos(aZW)
  s = Math.sin(aZW)
  ;[z, w] = [z * c - w * s, z * s + w * c]

  c = Math.cos(aXY)
  s = Math.sin(aXY)
  ;[x, y] = [x * c - y * s, x * s + y * c]

  return [x, y, z, w]
}

/**
 * Live 60fps 4D animated baby-blue & white spatial backdrop:
 * Projects a rotating 4D tesseract toward the upper-right diagonal horizon,
 * pulses w-shifted diagonal portals, and streams baby-blue/white warp motes.
 */
export function FourDSpaceCanvas({ walkPulseRef }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = canvas.parentElement?.clientWidth || window.innerWidth || 1280
    let height = canvas.parentElement?.clientHeight || window.innerHeight || 720
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    function resize() {
      width = canvas.parentElement?.clientWidth || window.innerWidth || document.documentElement.clientWidth || 1280
      height = canvas.parentElement?.clientHeight || window.innerHeight || document.documentElement.clientHeight || 720
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const motes = Array.from({ length: 56 }, (_, i) => ({
      t: (i / 56 + Math.random() * 0.04) % 1,
      spread: (Math.random() - 0.5) * 2,
      speed: 0.065 + Math.random() * 0.11,
      size: 1.2 + Math.random() * 2.2,
      hueShift: i % 3,
    }))

    resize()
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (canvas.parentElement) resizeObs?.observe(canvas.parentElement)
    else resizeObs?.observe(document.documentElement)
    window.addEventListener('resize', resize)
    window.addEventListener('orientationchange', resize)
    window.visualViewport?.addEventListener('resize', resize)

    let rafId = 0
    let lastNow = performance.now()
    let phaseTime = 0

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000))
      lastNow = now

      const impulse = walkPulseRef.current || 0
      walkPulseRef.current = impulse * Math.exp(-5.5 * dt)
      phaseTime += dt * (1 + Math.abs(impulse) * 2.6)

      ctx.clearRect(0, 0, width, height)

      const startX = width * 0.18
      const startY = height * 0.82
      const vanishX = width * 0.72
      const vanishY = height * 0.28

      // 1. 4D Diagonal Space-Time Portals (Baby Blue & White)
      const portalCount = 8
      for (let i = 0; i < portalCount; i++) {
        const wProg = (i / portalCount + phaseTime * 0.14) % 1
        const depth = Math.pow(wProg, 1.35)
        const cx = startX + (vanishX - startX) * depth
        const cy = startY + (vanishY - startY) * depth
        const boxW = (1 - depth * 0.78) * Math.min(width * 0.56, 540)
        const boxH = (1 - depth * 0.78) * Math.min(height * 0.72, 620)
        const alpha = Math.sin(wProg * Math.PI) * 0.28
        const skew = -0.22 + Math.sin(phaseTime * 0.9 + wProg * TAU) * 0.06

        ctx.save()
        ctx.translate(cx, cy)
        ctx.transform(1, skew, 0, 1, 0, 0)
        ctx.strokeStyle =
          i % 2 === 0
            ? `rgba(96, 184, 248, ${alpha.toFixed(3)})`
            : `rgba(255, 255, 255, ${(alpha * 1.1).toFixed(3)})`
        ctx.lineWidth = 1.35 - depth * 0.6
        ctx.strokeRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH)
        ctx.restore()
      }

      // 2. Real-time 4D Tesseract (Hypercube) in Baby Blue & White
      const aXW = phaseTime * 0.52
      const aYW = phaseTime * 0.37
      const aZW = phaseTime * 0.29
      const aXY = phaseTime * 0.21
      const tessScale = Math.min(width, height) * 0.42

      const projected = TESSERACT_VERTICES.map((v) => {
        const [x, y, z, w] = rotate4D(v, aXW, aYW, aZW, aXY)
        const wFactor = 1 / (2.7 - w)
        const x3 = x * wFactor
        const y3 = y * wFactor
        const z3 = z * wFactor
        const zFactor = 1 / (3.1 - z3)
        return {
          px: vanishX + x3 * zFactor * tessScale,
          py: vanishY + y3 * zFactor * tessScale,
          depth: wFactor * zFactor,
        }
      })

      for (const [i, j, isWEdge] of TESSERACT_EDGES) {
        const a = projected[i]
        const b = projected[j]
        const avgDepth = (a.depth + b.depth) * 0.5
        const alpha = Math.min(0.55, Math.max(0.14, avgDepth * 1.45))

        ctx.strokeStyle = isWEdge
          ? `rgba(125, 211, 252, ${alpha.toFixed(3)})`
          : `rgba(56, 163, 241, ${alpha.toFixed(3)})`
        ctx.lineWidth = isWEdge ? 1.45 : 1.1
        ctx.beginPath()
        ctx.moveTo(a.px, a.py)
        ctx.lineTo(b.px, b.py)
        ctx.stroke()
      }

      for (const p of projected) {
        const r = Math.max(1.4, p.depth * 9)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
        ctx.beginPath()
        ctx.arc(p.px, p.py, r, 0, TAU)
        ctx.fill()
        ctx.strokeStyle = 'rgba(56, 163, 241, 0.55)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }

      // 3. Diagonal 4D Warp Motes (Baby Blue & White)
      const dirSign = impulse < -0.05 ? -1 : 1
      for (const m of motes) {
        m.t = (m.t + dt * m.speed * (1 + Math.abs(impulse) * 3.5) * dirSign + 1) % 1
        const depth = Math.pow(m.t, 1.25)
        const baseX = startX + (vanishX - startX) * depth
        const baseY = startY + (vanishY - startY) * depth
        const spreadAmp = (1 - depth * 0.72) * Math.min(width, height) * 0.34
        const px = baseX + m.spread * spreadAmp * 0.75
        const py = baseY + m.spread * spreadAmp * 0.55 + Math.sin(phaseTime * 2 + m.t * 10) * 6

        const alpha = Math.sin(m.t * Math.PI) * 0.65
        ctx.fillStyle =
          m.hueShift === 0
            ? `rgba(96, 184, 248, ${alpha.toFixed(3)})`
            : m.hueShift === 1
              ? `rgba(137, 207, 240, ${alpha.toFixed(3)})`
              : `rgba(255, 255, 255, ${(alpha * 1.2).toFixed(3)})`

        ctx.beginPath()
        ctx.arc(px, py, m.size * (1 - depth * 0.45), 0, TAU)
        ctx.fill()
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
      resizeObs?.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('orientationchange', resize)
      window.visualViewport?.removeEventListener('resize', resize)
    }
  }, [walkPulseRef])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 w-full h-full"
      aria-hidden="true"
    />
  )
}

/**
 * Pure Full-Screen Diagonal 4D Walkthrough Corridor of Monumental Store Pillars.
 * All store pillars share a consistent baby blue and white architectural palette.
 */
export default function StoreBlocksWalkthrough({
  items = [],
  mode = 'overlay', // 'flow' | 'overlay'
  transparentBg = false,
  externalWalkPulseRef,
  emptyTitle = 'No stores found',
  emptySubtitle = 'No stores match the current filter criteria.',
  getKey,
  getTitle,
  getSubtitle,
  getBadge,
  getPrimaryMetric,
  getSecondaryMetric,
  onOpenItem,
  openLabel = 'Enter Space',
  renderExtraActions,
  onExit,
}) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [cameraTilt, setCameraTilt] = useState({ rx: 0, ry: 0 })
  const [enteringId, setEnteringId] = useState(null)
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }))
  const wheelLockRef = useRef(0)
  const touchStartRef = useRef(null)
  const lastSwipeAtRef = useRef(0)
  const stageRef = useRef(null)
  const internalWalkPulseRef = useRef(0)
  const walkPulseRef = externalWalkPulseRef || internalWalkPulseRef
  const prevIndexRef = useRef(0)

  const count = items.length
  const safeIndex = count === 0 ? 0 : Math.min(activeIndex, count - 1)

  useEffect(() => {
    function onResize() {
      setViewport({
        w: window.innerWidth || 1280,
        h: window.innerHeight || 720,
      })
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [])

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(count - 1)
    }
  }, [activeIndex, count])

  useEffect(() => {
    if (safeIndex !== prevIndexRef.current) {
      walkPulseRef.current = safeIndex > prevIndexRef.current ? 1.4 : -1.4
      prevIndexRef.current = safeIndex
    }
  }, [safeIndex, walkPulseRef])

  const stepForward = useCallback(() => {
    setActiveIndex((prev) => (count === 0 ? 0 : Math.min(count - 1, prev + 1)))
  }, [count])

  const stepBackward = useCallback(() => {
    setActiveIndex((prev) => Math.max(0, prev - 1))
  }, [])

  const triggerOpen = useCallback(
    (item) => {
      if (!item || !onOpenItem) return
      const id = getKey(item)
      setEnteringId(id)
      walkPulseRef.current = 1.8
      setTimeout(() => {
        onOpenItem(item)
        setEnteringId(null)
      }, 180)
    },
    [getKey, onOpenItem, walkPulseRef],
  )

  useEffect(() => {
    if (mode !== 'overlay') return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [mode])

  useEffect(() => {
    const stageEl = stageRef.current
    if (!stageEl || count <= 1) return undefined

    function onWheel(e) {
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (Math.abs(delta) < 12) return

      const goingForward = delta > 0
      if (goingForward) {
        if (safeIndex >= count - 1) return
      } else {
        if (safeIndex <= 0) return
        if (mode === 'flow' && stageEl.getBoundingClientRect().top < -12) return
      }

      e.preventDefault()
      const now = Date.now()
      if (now - wheelLockRef.current < 210) return
      wheelLockRef.current = now

      if (goingForward) stepForward()
      else stepBackward()
    }

    stageEl.addEventListener('wheel', onWheel, { passive: false })
    return () => stageEl.removeEventListener('wheel', onWheel)
  }, [count, mode, safeIndex, stepBackward, stepForward])

  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return
      }
      if (e.key === 'Escape' && onExit) {
        e.preventDefault()
        onExit()
      } else if (count === 0) {
        return
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault()
        stepForward()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault()
        stepBackward()
      } else if (e.key === 'Enter' && document.activeElement === stageRef.current) {
        e.preventDefault()
        triggerOpen(items[safeIndex])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [count, items, onExit, safeIndex, stepBackward, stepForward, triggerOpen])

  function handleMouseMove(e) {
    if (typeof window !== 'undefined' && window.matchMedia?.('(hover: none)')?.matches) {
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
    setCameraTilt({
      rx: Number((-ny * 4.0).toFixed(2)),
      ry: Number((nx * 6.0).toFixed(2)),
    })
  }

  function handleMouseLeave() {
    setCameraTilt({ rx: 0, ry: 0 })
  }

  function handleTouchStart(e) {
    const touch = e.touches?.[0]
    if (!touch) return
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  function handleTouchEnd(e) {
    if (!touchStartRef.current || count <= 1) {
      touchStartRef.current = null
      return
    }
    const touch = e.changedTouches?.[0]
    if (!touch) {
      touchStartRef.current = null
      return
    }
    const dx = touch.clientX - touchStartRef.current.x
    const dy = touch.clientY - touchStartRef.current.y
    touchStartRef.current = null
    if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      lastSwipeAtRef.current = Date.now()
      if (dx < 0) stepForward()
      else stepBackward()
    }
  }

  function handleStageClick(e) {
    if (count <= 1) return
    if (Date.now() - lastSwipeAtRef.current < 320) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width) return
    if (e.clientX - rect.left < rect.width / 2) {
      setActiveIndex((prev) => (prev - 1 + count) % count)
    } else {
      setActiveIndex((prev) => (prev + 1) % count)
    }
  }

  const isNarrow = viewport.w < 640
  const isCompactHeight = viewport.h < 560
  const xScale = isNarrow ? 0.38 : viewport.w < 1024 ? 0.72 : 1

  return (
    <div
      className={clsx(
        'w-full h-[100dvh] overflow-hidden select-none',
        !transparentBg && 'bg-gradient-to-tr from-[#bfe6ff] via-[#e2f3ff] to-[#ffffff]',
        mode === 'overlay' ? 'fixed inset-0 z-40 w-full safe-px safe-pt safe-pb' : 'relative',
      )}
    >
      <style>{`
        @keyframes pillar4DFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-8px); }
        }
      `}</style>

      {/* Live 4D Baby Blue & White Tesseract, Portals & Warp Motes */}
      {!transparentBg && <FourDSpaceCanvas walkPulseRef={walkPulseRef} />}

      {/* Minimal Corner Exit Button when onExit is provided */}
      {onExit && (
        <button
          type="button"
          onClick={onExit}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 z-50 w-11 h-11 rounded-full border border-[#89cff0] bg-white/90 text-[#0369a1] hover:bg-white backdrop-blur-md flex items-center justify-center transition shadow-lg cursor-pointer"
          title="Close corridor (Esc)"
          aria-label="Close corridor"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      {count === 0 ? (
        <div className="relative z-10 w-full h-full flex flex-col items-center justify-center text-center px-6 text-[#466d8c]">
          <Building2 className="w-12 h-12 mb-3 opacity-45 text-[#38a3f1]" />
          <p className="font-bold text-lg text-[#0b3556]">{emptyTitle}</p>
          <p className="text-xs mt-1 opacity-80">{emptySubtitle}</p>
        </div>
      ) : (
        /* 3D/4D Diagonal Perspective Standing Pillars Corridor Stage */
        <div
          ref={stageRef}
          tabIndex={0}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={handleStageClick}
          className="relative z-10 w-full h-full overflow-hidden outline-none cursor-pointer"
        >
          {/* Diagonal Upper-Right Baby Blue & White Horizon Glow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 72% 28%, rgba(255, 255, 255, 0.72), transparent 46%), radial-gradient(circle at 22% 80%, rgba(137, 207, 240, 0.35), transparent 48%)',
            }}
          />

          {/* Diagonal Perspective Floor Grid & 6ft Runway Leading to Upper-Right */}
          <div
            className="pointer-events-none absolute inset-x-[-30%] bottom-[-48%] h-[88%]"
            style={{
              transform: 'rotateZ(-24deg) rotateX(74deg)',
              transformOrigin: '45% 25%',
              backgroundImage:
                'linear-gradient(to right, rgba(56, 163, 241, 0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 163, 241, 0.22) 1px, transparent 1px)',
              backgroundSize: '72px 72px',
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 32%, black 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 32%, black 100%)',
            }}
          />

          {/* Diagonal Illuminated Baby Blue & White Walkway Band */}
          <div
            className="pointer-events-none absolute left-[38%] bottom-[-8%] -translate-x-1/2 w-[360px] sm:w-[560px] h-[76%]"
            style={{
              transform: 'rotateZ(-24deg)',
              transformOrigin: 'center bottom',
              background:
                'linear-gradient(to top, rgba(137, 207, 240, 0.28), rgba(255, 255, 255, 0.22), transparent)',
              clipPath: 'polygon(30% 0%, 70% 0%, 100% 100%, 0% 100%)',
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(to top, rgba(255, 255, 255, 0.65) 0px, rgba(255, 255, 255, 0.65) 2px, transparent 2px, transparent 92px)',
              }}
            />
          </div>

          {/* 3D/4D Camera Rig Holding Uniform Baby Blue & White Store Pillars */}
          <div className="relative w-full h-full flex items-center justify-center">
            {items.map((item, idx) => {
              const offset = idx - safeIndex
              if (offset < -1 || offset > 5) return null

              const key = getKey(item)
              const title = getTitle(item)
              const subtitle = getSubtitle(item)
              const badge = getBadge ? getBadge(item) : null
              const primaryMetric = getPrimaryMetric ? getPrimaryMetric(item) : null
              const secondaryMetric = getSecondaryMetric ? getSecondaryMetric(item) : null

              const isFront = offset === 0
              const isPassed = offset < 0
              const isEntering = enteringId === key

              // Diagonal bottom-left -> upper-right arrangement at ~6ft intervals
              const translateX = isEntering
                ? -260 * xScale
                : isPassed
                  ? -480 * xScale
                  : (-130 + offset * 305) * xScale
              const translateY = isCompactHeight
                ? (isEntering ? 20 : isPassed ? 80 : 10 - offset * 36)
                : (isEntering ? 40 : isPassed ? 140 : 36 - offset * 78)
              const translateZ = isEntering ? 320 : isPassed ? 420 : -offset * 465
              const rotateY = isPassed ? -28 : -16 - offset * 2.5
              const rotateX = 2
              const scale = isPassed ? 1.15 : Math.max(0.36, 1 - offset * 0.13)
              const opacity = isEntering ? 0 : isPassed ? 0 : Math.max(0.32, 1 - offset * 0.12)
              const zIndex = 40 - offset

              return (
                <div
                  key={key}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (isFront) {
                      triggerOpen(item)
                    } else if (offset > 0) {
                      setActiveIndex(idx)
                    }
                  }}
                  style={{
                    position: 'absolute',
                    width: isCompactHeight ? 'min(84%, 420px)' : 'min(84%, 340px)',
                    zIndex,
                    opacity,
                    pointerEvents: isPassed ? 'none' : 'auto',
                    transform: `perspective(1350px) translate3d(${translateX}px, ${translateY}px, ${translateZ}px) rotateY(${rotateY + cameraTilt.ry}deg) rotateX(${rotateX + cameraTilt.rx}deg) scale(${scale})`,
                    transition:
                      'transform 500ms cubic-bezier(0.22, 1, 0.36, 1), opacity 360ms ease',
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }}
                  className={clsx(
                    'group cursor-pointer rounded-2xl',
                    isFront && 'ring-2 ring-[#5cb6f9]/70 ring-offset-0',
                  )}
                  title={isFront ? `Click to open ${title}` : `Walk to ${title}`}
                >
                  {/* Inner 4D Harmonic Floating Wrapper */}
                  <div
                    className="relative"
                    style={{
                      animation: `pillar4DFloat 4.8s ease-in-out ${idx * 0.55}s infinite`,
                    }}
                  >
                    {/* Soft Baby-Blue Cast Floor Shadow beneath the Pillar */}
                    <div
                      className="pointer-events-none absolute -bottom-8 left-2 right-[-14px] h-10 z-0"
                      style={{
                        background:
                          'radial-gradient(ellipse at center, rgba(14, 116, 184, 0.28) 0%, rgba(14, 116, 184, 0.1) 50%, transparent 75%)',
                      }}
                    />

                    {/* Thick 3D Extruded Baby-Blue Top Crown Slab */}
                    <div
                      className="pointer-events-none absolute z-[1] -top-[34px] sm:-top-[42px] left-[17px] sm:left-[21px] right-[-17px] sm:right-[-21px] h-[34px] sm:h-[42px] rounded-t-md border-t border-x bg-gradient-to-r from-[#a8dcff]/70 via-[#89cff0]/65 to-[#60b8f8]/65 border-white/75"
                      style={{ transform: 'skewX(-45deg)' }}
                    />

                    {/* Thick 3D Extruded Baby-Blue Right Side Wall */}
                    <div
                      className="pointer-events-none absolute z-[1] top-[-17px] sm:top-[-21px] bottom-[17px] sm:bottom-[21px] left-full w-[34px] sm:w-[42px] rounded-r-md border-y border-r overflow-hidden bg-gradient-to-b from-[#7cc4fa]/70 via-[#5cb6f9]/65 to-[#38a3f1]/65 border-white/60"
                      style={{ transform: 'skewY(-45deg)' }}
                    >
                      <div className="absolute inset-y-4 left-1/2 w-[1px] bg-white/40" />
                    </div>

                    {/* Tall Monumental Transparent Baby Blue & White Pillar Front Facade */}
                    <div
                      className={clsx(
                        'relative z-[2] flex flex-col justify-between rounded-2xl border border-[#89cff0]/80 text-[#0b3556] shadow-2xl overflow-hidden',
                        isCompactHeight
                          ? 'min-h-0 max-h-[calc(100dvh-52px)] p-3.5'
                          : 'min-h-[360px] sm:min-h-[480px] max-h-[calc(100dvh-64px)] p-4 sm:p-6',
                      )}
                      style={{
                        backgroundImage:
                          'linear-gradient(180deg, rgba(255, 255, 255, 0.58) 0%, rgba(245, 251, 255, 0.48) 55%, rgba(227, 243, 255, 0.40) 100%)',
                      }}
                    >
                      {/* Vertical Architectural Fluting Strips */}
                      <div className="pointer-events-none absolute inset-y-5 left-2.5 w-[2px] rounded-full bg-[#89cff0]/45" />
                      <div className="pointer-events-none absolute inset-y-5 right-2.5 w-[2px] rounded-full bg-[#89cff0]/45" />

                      {/* Top Crown: Pillar Plaque + Status */}
                      <div className={clsx('relative z-10', isCompactHeight ? 'space-y-2' : 'space-y-3 sm:space-y-4')}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="px-3 py-1.5 rounded-xl font-mono font-extrabold text-xs border border-[#89cff0] bg-[#dff1ff] text-[#0369a1] shadow-2xs">
                            PILLAR #{String(idx + 1).padStart(2, '0')}
                          </div>

                          {badge && (
                            <span
                              className={clsx(
                                'shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border',
                                badge.tone === 'emerald'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200',
                              )}
                            >
                              <span
                                className={clsx(
                                  'w-1.5 h-1.5 rounded-full',
                                  badge.tone === 'emerald' ? 'bg-emerald-500' : 'bg-rose-500',
                                  badge.pulse && 'animate-pulse',
                                )}
                              />
                              {badge.label}
                            </span>
                          )}
                        </div>

                        {/* Prominent Store Title & Slug/Location */}
                        <div className="px-1">
                          <h3 className={clsx('font-extrabold leading-snug line-clamp-2 text-[#0b3556]', isCompactHeight ? 'text-base' : 'text-lg sm:text-xl')}>
                            {title}
                          </h3>
                          <p className="text-[11px] font-mono truncate mt-0.5 text-[#3b729c]">
                            {subtitle}
                          </p>
                        </div>

                        {/* Stacked Vertical Metric Slabs (Side-by-Side in compact landscape height) */}
                        {(primaryMetric || secondaryMetric) && (
                          <div className={clsx(isCompactHeight ? 'grid grid-cols-2 gap-2 pt-0.5' : 'space-y-2.5 pt-1')}>
                            {primaryMetric && (
                              <div className={clsx('rounded-xl border border-[#cde6fe]/80 bg-white/55', isCompactHeight ? 'p-2.5' : 'p-3.5')}>
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3b729c]">
                                  {primaryMetric.label}
                                </div>
                                <div className={clsx('font-extrabold font-mono mt-0.5 truncate text-[#0284c7]', isCompactHeight ? 'text-sm' : 'text-base sm:text-lg')}>
                                  {primaryMetric.value}
                                </div>
                                {primaryMetric.sub && (
                                  <div className="text-[10px] mt-0.5 truncate text-[#5c819e]">
                                    {primaryMetric.sub}
                                  </div>
                                )}
                              </div>
                            )}

                            {secondaryMetric && (
                              <div className={clsx('rounded-xl border border-[#cde6fe]/80 bg-white/55', isCompactHeight ? 'p-2.5' : 'p-3.5')}>
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3b729c]">
                                  {secondaryMetric.label}
                                </div>
                                <div className={clsx('font-extrabold font-mono mt-0.5 truncate text-[#0b3556]', isCompactHeight ? 'text-sm' : 'text-base sm:text-lg')}>
                                  {secondaryMetric.value}
                                </div>
                                {secondaryMetric.sub && (
                                  <div className="text-[10px] mt-0.5 truncate text-[#5c819e]">
                                    {secondaryMetric.sub}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Pillar Pedestal Base / Portal Action Footer */}
                      <div className={clsx('relative z-10', isCompactHeight ? 'pt-2' : 'pt-3')}>
                        {isFront ? (
                          <div className={clsx('border-t border-[#cde6fe] flex flex-wrap items-center gap-2', isCompactHeight ? 'pt-2' : 'pt-3')}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                triggerOpen(item)
                              }}
                              className="flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition hover:scale-[1.01] cursor-pointer text-white bg-gradient-to-r from-[#5cb6f9] to-[#38a3f1] hover:from-[#38a3f1] hover:to-[#1e90e6]"
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              <span>{openLabel}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>

                            {renderExtraActions && renderExtraActions(item)}
                          </div>
                        ) : (
                          <div className={clsx('border-t border-[#cde6fe] flex items-center justify-between text-[11px] font-semibold text-[#0284c7]', isCompactHeight ? 'pt-2' : 'pt-3')}>
                            <span className="flex items-center gap-1.5">
                              <Layers className="w-3.5 h-3.5" />
                              {offset === 1 ? 'Next pillar · ~6ft ahead' : `${offset} pillars · ~${offset * 6}ft ahead`}
                            </span>
                            <span>Walk here →</span>
                          </div>
                        )}

                        {/* Heavy Baby-Blue Pillar Pedestal Plinth Lip */}
                        <div className={clsx('border-t border-[#89cff0]/80 bg-[#bfe3ff]/65', isCompactHeight ? 'mt-2 -mx-3.5 -mb-3.5 h-2' : 'mt-3 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 h-2.5')} />
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
