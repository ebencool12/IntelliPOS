import { useEffect, useRef } from 'react'

const TAU = Math.PI * 2
const BLOCK_SELECTOR = '.cube-control, .cube-btn, .cube-credits span, [data-cm-block]'
const MOUSE_R = 9
const CAT_R = 16
const MOUSE_CLIMB_H = 6
const CAT_CLIMB_H = 8

function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val
}

function rand(min, max) {
  return min + Math.random() * (max - min)
}

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)]
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= TAU
  while (a < -Math.PI) a += TAU
  return a
}

function lerpAngle(a, b, t) {
  return a + normalizeAngle(b - a) * t
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay)
}

function rectContains(r, x, y, pad = 0) {
  return (
    x >= r.left - pad &&
    x <= r.right + pad &&
    y >= r.top - pad &&
    y <= r.bottom + pad
  )
}

function sameRect(a, b) {
  if (!a || !b) return false
  return (
    Math.abs(a.left - b.left) < 4 &&
    Math.abs(a.top - b.top) < 4 &&
    Math.abs(a.right - b.right) < 4 &&
    Math.abs(a.bottom - b.bottom) < 4
  )
}

function expandRect(r, p) {
  return {
    left: r.left - p,
    top: r.top - p,
    right: r.right + p,
    bottom: r.bottom + p,
    width: r.width + 2 * p,
    height: r.height + 2 * p,
  }
}

function rayExit(rect, px, py, dx, dy) {
  const tx = dx > 0 ? (rect.right - px) / dx : dx < 0 ? (rect.left - px) / dx : Infinity
  const ty = dy > 0 ? (rect.bottom - py) / dy : dy < 0 ? (rect.top - py) / dy : Infinity
  return Math.max(0, Math.min(tx, ty))
}

function entryNormal(rect, prevX, prevY) {
  if (prevX < rect.left) return { x: 1, y: 0 }
  if (prevX > rect.right) return { x: -1, y: 0 }
  if (prevY < rect.top) return { x: 0, y: 1 }
  return { x: 0, y: -1 }
}

function isLockedCross(e) {
  if (!e.cross) return false
  const m = e.cross.mode
  return m === 'climb_up' || m === 'squeeze_in' || m === 'under' || m === 'squeeze_out'
}

function computeCorners(width, height) {
  const inset = clamp(Math.min(width, height) * 0.04, 24, 34)
  const raw = [
    { id: 'TL', isTop: true, x: inset, y: inset, holeX: 0, holeY: 0, peekAngle: Math.PI * 0.25 },
    { id: 'TR', isTop: true, x: width - inset, y: inset, holeX: width, holeY: 0, peekAngle: Math.PI * 0.75 },
    { id: 'BL', isTop: false, x: inset, y: height - inset, holeX: 0, holeY: height, peekAngle: -Math.PI * 0.25 },
    { id: 'BR', isTop: false, x: width - inset, y: height - inset, holeX: width, holeY: height, peekAngle: -Math.PI * 0.75 },
  ]
  return raw.map((c) => ({
    ...c,
    kind: 'corner',
    tuckX: lerp(c.x, c.holeX, 0.36),
    tuckY: lerp(c.y, c.holeY, 0.36),
    rect: null,
  }))
}

function buildBlockHideSpots(blocks, width, height, inset, minH = 18, minW = 60) {
  const spots = []
  for (let i = 0; i < blocks.length; i++) {
    const r = blocks[i]
    const candidates = []

    if (r.height >= minH) {
      const ly = clamp(r.top + r.height * rand(0.35, 0.65), r.top + 8, r.bottom - 8)
      const ry = clamp(r.top + r.height * rand(0.35, 0.65), r.top + 8, r.bottom - 8)
      candidates.push(
        {
          kind: 'block',
          id: `B${i}L`,
          side: 'left',
          x: r.left - 22,
          y: ly,
          tuckX: r.left + inset,
          tuckY: ly,
          peekAngle: Math.PI,
          rect: r,
        },
        {
          kind: 'block',
          id: `B${i}R`,
          side: 'right',
          x: r.right + 22,
          y: ry,
          tuckX: r.right - inset,
          tuckY: ry,
          peekAngle: 0,
          rect: r,
        },
      )
    }

    if (r.width >= minW) {
      const tx = clamp(r.left + r.width * rand(0.3, 0.7), r.left + 12, r.right - 12)
      const bx = clamp(r.left + r.width * rand(0.3, 0.7), r.left + 12, r.right - 12)
      candidates.push(
        {
          kind: 'block',
          id: `B${i}T`,
          side: 'top',
          x: tx,
          y: r.top - 22,
          tuckX: tx,
          tuckY: r.top + inset,
          peekAngle: -Math.PI * 0.5,
          rect: r,
        },
        {
          kind: 'block',
          id: `B${i}B`,
          side: 'bottom',
          x: bx,
          y: r.bottom + 22,
          tuckX: bx,
          tuckY: r.bottom - inset,
          peekAngle: Math.PI * 0.5,
          rect: r,
        },
      )
    }

    for (const s of candidates) {
      if (s.x >= 22 && s.x <= width - 22 && s.y >= 22 && s.y <= height - 22) {
        spots.push(s)
      }
    }
  }
  return spots
}

function buildDoors(blocks, width, height) {
  const doors = []
  for (const r of blocks) {
    if (r.width < 80 || r.height < 18) continue
    const midY = (r.top + r.bottom) * 0.5
    const baseKey = `${Math.round(r.left)}:${Math.round(r.top)}`
    const pair = [
      {
        rect: r,
        side: 'left',
        x: r.left,
        y: midY,
        outAngle: Math.PI,
        ax: r.left - 20,
        ay: midY,
        key: `${baseKey}:L`,
      },
      {
        rect: r,
        side: 'right',
        x: r.right,
        y: midY,
        outAngle: 0,
        ax: r.right + 20,
        ay: midY,
        key: `${baseKey}:R`,
      },
    ]
    for (const d of pair) {
      if (d.ax >= 22 && d.ax <= width - 22 && d.ay >= 22 && d.ay <= height - 22) {
        doors.push(d)
      }
    }
  }
  return doors
}

function pickHideSpot(spots, catX, catY, currentId, topOnly) {
  const pool = topOnly ? spots.filter((c) => c.kind === 'corner' && c.isTop) : spots
  if (pool.length === 0) return spots[0]
  const weighted = pool.map((spot) => {
    const sx = spot.tuckX ?? spot.x
    const sy = spot.tuckY ?? spot.y
    const dCat = dist(sx, sy, catX, catY)
    const repeatPenalty = spot.id === currentId ? 0.45 : 1
    const blockBonus = spot.kind === 'block' ? 1.4 : 1
    return {
      spot,
      weight: (dCat + 120) * repeatPenalty * blockBonus * rand(0.75, 1.35),
    }
  })
  weighted.sort((a, b) => b.weight - a.weight)
  const topChoices = weighted.slice(0, Math.min(3, weighted.length))
  return pickRandom(topChoices).spot
}

function pickTopCornerOnLeave(corners, mouseX, mouseY) {
  const topCorners = corners.filter((c) => c.isTop)
  if (topCorners.length < 2) return corners[0]
  const [tl, tr] = topCorners
  const dTL = dist(mouseX, mouseY, tl.x, tl.y)
  const dTR = dist(mouseX, mouseY, tr.x, tr.y)
  if (Math.abs(dTL - dTR) < 90) {
    return Math.random() < 0.5 ? tl : tr
  }
  return dTL <= dTR ? tl : tr
}

function pickCatAmbushSpot(width, height, mouseX, mouseY, obstacleRect) {
  const margin = 52
  const candidates = [
    { x: margin, y: height * 0.5 },
    { x: width - margin, y: height * 0.5 },
    { x: width * 0.5, y: margin },
    { x: width * 0.5, y: height - margin },
    { x: margin + 28, y: margin + 28 },
    { x: width - margin - 28, y: margin + 28 },
    { x: margin + 28, y: height - margin - 28 },
    { x: width - margin - 28, y: height - margin - 28 },
  ]

  if (obstacleRect && width > 560) {
    const pad = 26
    const leftX = clamp(obstacleRect.left - pad, margin, width - margin)
    const rightX = clamp(obstacleRect.right + pad, margin, width - margin)
    const midY = clamp(obstacleRect.top + obstacleRect.height * rand(0.28, 0.72), margin, height - margin)
    const topY = clamp(obstacleRect.top - pad, margin, height - margin)
    const botY = clamp(obstacleRect.bottom + pad, margin, height - margin)
    const midX = clamp(obstacleRect.left + obstacleRect.width * rand(0.25, 0.75), margin, width - margin)
    candidates.push(
      { x: leftX, y: midY },
      { x: rightX, y: midY },
      { x: midX, y: topY },
      { x: midX, y: botY },
    )
  }

  let best = candidates[0]
  let bestScore = -Infinity
  for (const pt of candidates) {
    const d = dist(pt.x, pt.y, mouseX, mouseY)
    const sweetSpot = 1 - Math.min(1, Math.abs(d - 240) / 360)
    const score = sweetSpot + rand(0, 0.55)
    if (score > bestScore) {
      bestScore = score
      best = pt
    }
  }
  return { ...best, kind: 'open', rect: null }
}

function pickCatBlockAmbushSpot(blockSpots, mouseX, mouseY) {
  let best = blockSpots[0]
  let bestScore = -Infinity
  for (const s of blockSpots) {
    const d = dist(s.tuckX, s.tuckY, mouseX, mouseY)
    const sweetSpot = 1 - Math.min(1, Math.abs(d - 240) / 360)
    const score = sweetSpot + rand(0, 0.55)
    if (score > bestScore) {
      bestScore = score
      best = s
    }
  }
  return best
}

function drawCastShadow(ctx, x, y, z, rx, ry, angle, baseAlpha) {
  const offsetX = 5 + z * 0.55
  const offsetY = 7 + z * 0.65
  const spread = 1 + z * 0.0085
  const alpha = clamp(baseAlpha * (1 - z * 0.009), 0.12, baseAlpha)

  ctx.save()
  ctx.translate(x + offsetX, y + offsetY)
  ctx.rotate(angle)
  ctx.scale(spread, spread * 0.92)
  const grad = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx * 1.15)
  grad.addColorStop(0, `rgba(2, 10, 18, ${alpha.toFixed(3)})`)
  grad.addColorStop(0.65, `rgba(2, 10, 18, ${(alpha * 0.55).toFixed(3)})`)
  grad.addColorStop(1, 'rgba(2, 10, 18, 0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.ellipse(0, 0, rx * 1.15, ry * 1.15, 0, 0, TAU)
  ctx.fill()
  ctx.restore()

  if (z < 12) {
    const contactAlpha = clamp((1 - z / 12) * 0.34, 0, 0.34)
    ctx.save()
    ctx.translate(x + 1.5, y + 2.5)
    ctx.rotate(angle)
    ctx.fillStyle = `rgba(1, 8, 15, ${contactAlpha.toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(0, 0, rx * 0.78, ry * 0.72, 0, 0, TAU)
    ctx.fill()
    ctx.restore()
  }
}

function drawCornerBurrows(ctx, corners, time, activeCornerId) {
  for (const c of corners) {
    const isActive = c.id === activeCornerId
    const pulse = isActive ? 0.5 + 0.5 * Math.sin(time * 6) : 0

    ctx.save()
    ctx.translate(c.holeX, c.holeY)
    ctx.rotate(c.peekAngle)

    const outerGrad = ctx.createRadialGradient(14, 0, 6, 14, 0, 44)
    outerGrad.addColorStop(0, 'rgba(2, 10, 18, 0.72)')
    outerGrad.addColorStop(0.6, 'rgba(2, 10, 18, 0.34)')
    outerGrad.addColorStop(1, 'rgba(2, 10, 18, 0)')
    ctx.fillStyle = outerGrad
    ctx.beginPath()
    ctx.arc(12, 0, 44, -Math.PI * 0.55, Math.PI * 0.55)
    ctx.fill()

    ctx.fillStyle = '#030d15'
    ctx.beginPath()
    ctx.ellipse(6, 0, 26, 19, 0, 0, TAU)
    ctx.fill()

    const depthGrad = ctx.createRadialGradient(2, 0, 2, 8, 0, 24)
    depthGrad.addColorStop(0, '#01060b')
    depthGrad.addColorStop(0.75, '#041421')
    depthGrad.addColorStop(1, 'rgba(14, 165, 233, 0.14)')
    ctx.fillStyle = depthGrad
    ctx.beginPath()
    ctx.ellipse(7, 0, 23, 16.5, 0, 0, TAU)
    ctx.fill()

    ctx.strokeStyle = isActive
      ? `rgba(249, 115, 22, ${(0.42 + pulse * 0.25).toFixed(3)})`
      : 'rgba(148, 163, 184, 0.24)'
    ctx.lineWidth = isActive ? 1.6 : 1.1
    ctx.beginPath()
    ctx.ellipse(6, 0, 25.5, 18.5, 0, -Math.PI * 0.48, Math.PI * 0.48)
    ctx.stroke()

    ctx.restore()
  }
}

function drawActiveBlockEdge(ctx, spot, time) {
  if (!spot || spot.kind !== 'block' || !spot.rect) return
  const r = spot.rect
  const pulse = 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(time * 6))
  ctx.save()
  ctx.strokeStyle = `rgba(249, 115, 22, ${pulse.toFixed(3)})`
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (spot.side === 'left') {
    ctx.moveTo(r.left, r.top)
    ctx.lineTo(r.left, r.bottom)
  } else if (spot.side === 'right') {
    ctx.moveTo(r.right, r.top)
    ctx.lineTo(r.right, r.bottom)
  } else if (spot.side === 'top') {
    ctx.moveTo(r.left, r.top)
    ctx.lineTo(r.right, r.top)
  } else {
    ctx.moveTo(r.left, r.bottom)
    ctx.lineTo(r.right, r.bottom)
  }
  ctx.stroke()
  ctx.restore()
}

function drawDoor(ctx, door, open) {
  if (open <= 0.01) return
  ctx.save()
  ctx.translate(door.x, door.y)

  // Recessed dark doorway opening inside the block
  ctx.save()
  ctx.rotate(door.outAngle + Math.PI)
  ctx.fillStyle = '#020a12'
  ctx.beginPath()
  ctx.ellipse(0, 0, Math.max(0.5, 10 * open), 9, 0, -Math.PI * 0.5, Math.PI * 0.5)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = 'rgba(249, 115, 22, 0.6)'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.ellipse(0, 0, Math.max(0.5, 10 * open), 9, 0, -Math.PI * 0.5, Math.PI * 0.5)
  ctx.stroke()
  ctx.restore()

  // Swinging hinged door flap
  ctx.save()
  ctx.translate(0, -9)
  ctx.rotate(door.side === 'left' ? open * 1.2 : -open * 1.2)
  ctx.fillStyle = '#94a3b8'
  ctx.fillRect(-1, 0, 2, 18)
  ctx.restore()

  ctx.restore()
}

function drawDoorHint(ctx, door, dwell, time) {
  if (!door) return
  const pulse = 0.4 + 0.3 * Math.sin(time * 8)
  ctx.save()
  ctx.translate(door.x, door.y)

  ctx.save()
  ctx.setLineDash([3, 3])
  ctx.strokeStyle = `rgba(56, 189, 248, ${(0.45 + pulse * 0.25).toFixed(3)})`
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.arc(0, 0, 11, 0, TAU)
  ctx.stroke()
  ctx.restore()

  if (dwell > 0) {
    const progress = clamp(dwell / 0.5, 0, 1)
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 2.0
    ctx.beginPath()
    ctx.arc(0, 0, 13.5, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * progress)
    ctx.stroke()
  }

  ctx.restore()
}

function drawRustle(ctx, x, y, time) {
  ctx.save()
  ctx.translate(x, y)
  const pulse = 0.5 + 0.5 * Math.sin(time * 22)
  ctx.fillStyle = 'rgba(2, 10, 18, 0.45)'
  ctx.beginPath()
  ctx.ellipse(0, 0, 10, 6, 0, 0, TAU)
  ctx.fill()

  ctx.strokeStyle = `rgba(249, 115, 22, ${(0.35 + pulse * 0.35).toFixed(3)})`
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.ellipse(0, 0, 10.5, 6.2, 0, 0, TAU)
  ctx.stroke()
  ctx.restore()
}

function drawOccluded(ctx, rect, width, height, fn) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.rect(rect.left, rect.top, rect.width, rect.height)
  ctx.clip('evenodd')
  fn()
  ctx.restore()
}

function drawMouse(ctx, mouse, cat, time) {
  const { x, y, angle, state, stridePhase, caughtAt, aggroSeed, perchZ, cross } = mouse
  const isCornerPeek = state === 'HIDING_IN_CORNER'
  const isCaught = state === 'CAUGHT'
  const isLunging = state === 'COUNTER_LUNGE'
  const crossMode = cross?.mode
  const isSqueezing = crossMode === 'squeeze_in' || crossMode === 'under'
  const isSqueezeOut = crossMode === 'squeeze_out'
  const isClimbing = crossMode === 'climb_up'
  const speed = Math.hypot(mouse.vx, mouse.vy)
  const catDist = dist(x, y, cat.x, cat.y)
  const isFierceClose = isLunging || isCornerPeek || isCaught || catDist < 140

  const struggleX = isCaught ? Math.sin(time * 16 + aggroSeed) * 1.1 : 0
  const struggleY = isCaught ? Math.cos(time * 14 + aggroSeed) * 0.9 : 0
  const drawX = x + struggleX
  const drawY = y + struggleY
  const visualY = drawY - perchZ

  drawCastShadow(ctx, drawX, drawY, perchZ, 14, 9, angle, isCornerPeek ? 0.46 : 0.56)

  ctx.save()
  ctx.translate(drawX, visualY)
  ctx.rotate(angle)

  if (isSqueezing) {
    ctx.globalAlpha = 0.92
  }

  let squashX = isCaught ? 0.92 : isLunging ? 1.18 : 1 + Math.min(0.22, speed * 0.00022)
  let squashY = isCaught ? 1.1 : isLunging ? 0.88 : 1 - Math.min(0.11, speed * 0.00011)
  if (isSqueezing) {
    squashX *= 1.12
    squashY *= 0.62
  } else if (isSqueezeOut) {
    squashX *= 1.2
    squashY *= 0.8
  } else if (isClimbing) {
    squashX *= 0.86
    squashY *= 1.05
  }
  ctx.scale(squashX, squashY)

  const tailFreq = isCaught || isLunging ? 16 : speed > 25 ? 6 + Math.min(10, speed * 0.02) : 3.2
  const tailAmp = isLunging ? 5 : isCaught ? 4 : speed > 25 ? 3.8 : 1.6
  const w1 = Math.sin(time * tailFreq) * tailAmp
  const w2 = Math.cos(time * tailFreq * 0.85 + 1.1) * (tailAmp * 1.35)
  ctx.strokeStyle = '#c496a8'
  ctx.lineWidth = 2.1
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-10, 0)
  ctx.bezierCurveTo(-18, w1, -24, w2, -31, w1 * 0.7)
  ctx.stroke()

  const legSwing = isCaught || isCornerPeek || (speed < 20 && !isClimbing && !isSqueezing && !isSqueezeOut) ? 0 : Math.sin(stridePhase) * 4.0
  ctx.fillStyle = '#e5a4b8'
  const paws = [
    [-6 + legSwing, -6.5],
    [-6 - legSwing, 6.5],
    [5 - legSwing, -5.5],
    [5 + legSwing, 5.5],
  ]
  for (let i = 0; i < paws.length; i++) {
    const [px, py] = paws[i]
    ctx.beginPath()
    ctx.ellipse(px, py, 2.3, 1.4, 0, 0, TAU)
    ctx.fill()
    if (isFierceClose && i >= 2) {
      ctx.strokeStyle = '#fef08a'
      ctx.lineWidth = 0.85
      ctx.beginPath()
      ctx.moveTo(px + 2, py)
      ctx.lineTo(px + 4.8, py + (i === 2 ? -1 : 1))
      ctx.stroke()
    }
  }

  const bodyGrad = ctx.createRadialGradient(3, -2, 2, -1, 0, 13)
  bodyGrad.addColorStop(0, '#f8fafc')
  bodyGrad.addColorStop(0.65, '#dbe7f3')
  bodyGrad.addColorStop(1, '#9fb6ca')
  ctx.fillStyle = bodyGrad
  ctx.beginPath()
  ctx.ellipse(-1, 0, 11.5, 7.2, 0, 0, TAU)
  ctx.fill()

  ctx.strokeStyle = isLunging ? 'rgba(249, 115, 22, 0.75)' : 'rgba(186, 230, 253, 0.5)'
  ctx.lineWidth = isLunging ? 1.15 : 0.9
  ctx.stroke()

  ctx.fillStyle = '#eef5fb'
  ctx.beginPath()
  ctx.ellipse(9, 0, 6.8, 5.1, 0, 0, TAU)
  ctx.fill()

  const earPinned = isLunging || isCaught || catDist < 110
  const earBack = earPinned ? -1.8 : 0.4
  const earSpread = earPinned ? 4.8 : 5.4
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(4.5 + earBack, side * earSpread)
    ctx.rotate(side * (earPinned ? -0.25 : 0.34))
    ctx.fillStyle = '#dce8f3'
    ctx.beginPath()
    ctx.ellipse(0, 0, 3.8, 3.2, 0, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#f49cb8'
    ctx.beginPath()
    ctx.ellipse(0.3, 0, 2.2, 1.8, 0, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.6)'
  ctx.lineWidth = 0.75
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(13, side * 1.5)
    ctx.lineTo(17.5, side * 5.2)
    ctx.moveTo(12.2, side * 1.9)
    ctx.lineTo(15.6, side * 6.4)
    ctx.stroke()
  }

  for (const side of [-1, 1]) {
    ctx.fillStyle = '#0f172a'
    ctx.beginPath()
    ctx.arc(10.6, side * 2.4, 1.45, 0, TAU)
    ctx.fill()

    ctx.fillStyle = isFierceClose ? '#ef4444' : '#f97316'
    ctx.beginPath()
    ctx.arc(11.1, side * 2.1, 0.58, 0, TAU)
    ctx.fill()

    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = 1.25
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(8.8, side * 3.9)
    ctx.lineTo(12.2, side * 1.7)
    ctx.stroke()
  }

  if (isFierceClose) {
    ctx.strokeStyle = '#991b1b'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.moveTo(13.2, -1.5)
    ctx.lineTo(14.5, 0)
    ctx.lineTo(13.2, 1.5)
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(13.6, -1.2)
    ctx.lineTo(14.7, -0.5)
    ctx.lineTo(13.6, -0.1)
    ctx.moveTo(13.6, 1.2)
    ctx.lineTo(14.7, 0.5)
    ctx.lineTo(13.6, 0.1)
    ctx.fill()
  }

  ctx.fillStyle = '#f472b6'
  ctx.beginPath()
  ctx.arc(15.6, 0, 1.5, 0, TAU)
  ctx.fill()

  ctx.restore()

  if (isCaught) {
    const elapsed = time - caughtAt
    for (let i = 0; i < 3; i++) {
      const orbit = elapsed * 5.2 + (i * TAU) / 3
      const sx = drawX + Math.cos(orbit) * 12
      const sy = visualY - 14 + Math.sin(orbit) * 4.5
      ctx.save()
      ctx.translate(sx, sy)
      ctx.rotate(orbit * 1.5)
      ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#fde047'
      ctx.beginPath()
      for (let p = 0; p < 8; p++) {
        const r = p % 2 === 0 ? 3.2 : 1.3
        const a = (p * Math.PI) / 4
        if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }
}

function drawCat(ctx, cat, mouse, time) {
  const { x, y, z, perchZ, angle, state, stridePhase, crouchPhase, headOffsetAngle, swipePhase, isCrying, cross } = cat
  const speed = Math.hypot(cat.vx, cat.vy)
  const dMouse = dist(x, y, mouse.x, mouse.y)
  const crossMode = cross?.mode
  const isSqueezing = crossMode === 'squeeze_in' || crossMode === 'under'
  const isSqueezeOut = crossMode === 'squeeze_out'
  const isClimbing = crossMode === 'climb_up'
  const isHiding = state === 'HIDING'
  const isRaging = state === 'RAGE'
  const isGivingUp = state === 'GIVE_UP'
  const isCrouching = state === 'CROUCH' || state === 'STALK' || isHiding
  const isPouncing = state === 'POUNCE'
  const isStartled = state === 'STARTLED'
  const isRecoiling = state === 'RECOIL'
  const showClaws =
    !isGivingUp &&
    (isRaging || isPouncing || (state === 'BURROW_WATCH' && swipePhase > 0.1) || dMouse < 110 || isRecoiling || isClimbing)
  const fierceEye =
    !isGivingUp &&
    (isRaging || isPouncing || state === 'CROUCH' || isRecoiling || state === 'BURROW_WATCH' || dMouse < 150 || isSqueezing)

  const cryTrembleX = isRaging ? Math.sin(time * 55) * 2.2 : isCrying ? Math.sin(time * 28) * 1.3 : 0
  const cryTrembleY = isRaging ? Math.cos(time * 48) * 1.8 : isCrying ? Math.cos(time * 24) * 1.0 : 0
  const drawX = x + cryTrembleX
  const drawY = y + cryTrembleY

  if (isHiding) {
    ctx.save()
    ctx.translate(drawX, drawY)
    const poolGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 40)
    poolGrad.addColorStop(0, 'rgba(1, 7, 14, 0.72)')
    poolGrad.addColorStop(0.6, 'rgba(1, 7, 14, 0.36)')
    poolGrad.addColorStop(1, 'rgba(1, 7, 14, 0)')
    ctx.fillStyle = poolGrad
    ctx.beginPath()
    ctx.ellipse(0, 0, 42, 32, 0, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  const shadowRx = isPouncing ? 29 : isCrouching ? 24 : 26
  const shadowRy = isCrouching ? 15 : 13
  drawCastShadow(ctx, drawX, drawY, z + perchZ, shadowRx, shadowRy, angle, isHiding ? 0.65 : 0.58)

  const visualY = drawY - z - perchZ
  const haunchWiggle = state === 'CROUCH' ? Math.sin(crouchPhase * 38) * 3.0 : 0

  ctx.save()
  ctx.translate(drawX, visualY)
  ctx.rotate(angle)

  if (isSqueezing) {
    ctx.translate(0, Math.sin(time * 45) * 1.2)
    ctx.globalAlpha = 0.92
  }

  let stretchX = isPouncing
    ? 1.24
    : isRaging
      ? 0.94
      : isGivingUp
        ? 1.08
        : isCrouching
          ? 0.88
          : isStartled || isRecoiling
            ? 0.91
            : 1 + Math.min(0.18, speed * 0.00018)
  let stretchY = isPouncing
    ? 0.85
    : isRaging
      ? 1.15
      : isGivingUp
        ? 0.9
        : isCrouching
          ? 1.12
          : isStartled || isRecoiling
            ? 1.12
            : 1 - Math.min(0.1, speed * 0.0001)

  if (isSqueezing) {
    stretchX *= 1.12
    stretchY *= 0.62
  } else if (isSqueezeOut) {
    stretchX *= 1.2
    stretchY *= 0.8
  } else if (isClimbing) {
    stretchX *= 0.86
    stretchY *= 1.05
  }

  ctx.scale(stretchX, stretchY)

  const tailSpeed = isRaging ? 24 : isGivingUp ? 1.8 : isHiding ? 3.2 : isStartled || isRecoiling ? 20 : state === 'CAUGHT_HOLD' ? 4.2 : 8.5
  const tailAmp = isRaging ? 6.5 : isGivingUp ? 3.2 : isStartled || isRecoiling ? 4.5 : isHiding ? 6 : 9.2
  const t1 = Math.sin(time * tailSpeed) * tailAmp + haunchWiggle * 0.7
  const t2 = Math.cos(time * tailSpeed * 0.85 + 0.9) * (tailAmp * 1.4)
  ctx.strokeStyle = '#18374d'
  ctx.lineWidth = isRaging ? 7.4 : isStartled || isRecoiling ? 7.0 : 4.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-18, haunchWiggle * 0.4)
  ctx.bezierCurveTo(-29, t1, -37, t2, -45, t1 * 0.6)
  ctx.stroke()

  ctx.strokeStyle = isRaging ? 'rgba(239, 68, 68, 0.75)' : fierceEye ? 'rgba(249, 115, 22, 0.45)' : 'rgba(56, 189, 248, 0.35)'
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(-19, haunchWiggle * 0.4)
  ctx.bezierCurveTo(-29, t1 - 1.2, -37, t2 - 1.2, -45, t1 * 0.6 - 1)
  ctx.stroke()

  const legStride = isClimbing
    ? Math.sin(stridePhase) * 9
    : isPouncing
      ? 10
      : isHiding || state === 'CAUGHT_HOLD'
        ? 0
        : isSqueezing || isSqueezeOut
          ? Math.sin(stridePhase) * 6.5
          : Math.sin(stridePhase) * clamp(speed * 0.025, 0, 9.2)
  const swipeReach = state === 'BURROW_WATCH' && swipePhase > 0 ? Math.sin(swipePhase) * 11.5 : 0

  const legs = [
    { bx: -12, by: -9.5, ox: -legStride * 0.85, oy: -2.2, front: false },
    { bx: -12, by: 9.5, ox: legStride * 0.85, oy: 2.2, front: false },
    { bx: 11, by: -8.5, ox: legStride + swipeReach, oy: -2.4, front: true, side: -1 },
    { bx: 11, by: 8.5, ox: -legStride, oy: 2.4, front: true, side: 1 },
  ]

  for (const leg of legs) {
    const px = leg.bx + leg.ox
    const py = leg.by + leg.oy
    ctx.strokeStyle = '#132c3e'
    ctx.lineWidth = 4.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(leg.bx, leg.by * 0.65)
    ctx.lineTo(px, py)
    ctx.stroke()

    ctx.fillStyle = '#25506d'
    ctx.beginPath()
    ctx.arc(px, py, 2.5, 0, TAU)
    ctx.fill()

    if (showClaws && leg.front) {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.92)'
      ctx.lineWidth = 1.05
      for (const cOff of [-1.4, 0, 1.4]) {
        ctx.beginPath()
        ctx.moveTo(px + 1.5, py + cOff)
        ctx.lineTo(px + 6.2, py + cOff * 1.4)
        ctx.stroke()
      }
    }
  }

  const torsoGrad = ctx.createLinearGradient(-20, -11, 18, 11)
  torsoGrad.addColorStop(0, '#132b3d')
  torsoGrad.addColorStop(0.55, '#1d4059')
  torsoGrad.addColorStop(1, '#265373')
  ctx.fillStyle = torsoGrad
  ctx.beginPath()
  ctx.ellipse(-1, haunchWiggle * 0.35, 19.5, 10.6, 0, 0, TAU)
  ctx.fill()

  ctx.strokeStyle = isRaging
    ? 'rgba(239, 68, 68, 0.8)'
    : fierceEye
      ? 'rgba(249, 115, 22, 0.55)'
      : isHiding || isGivingUp
        ? 'rgba(56, 189, 248, 0.25)'
        : 'rgba(56, 189, 248, 0.45)'
  ctx.lineWidth = isRaging ? 1.65 : 1.25
  ctx.stroke()

  ctx.strokeStyle = 'rgba(7, 22, 34, 0.48)'
  ctx.lineWidth = 2.1
  for (const sx of [-11, -5, 1]) {
    ctx.beginPath()
    ctx.moveTo(sx, -7.2 + haunchWiggle * 0.2)
    ctx.quadraticCurveTo(sx + 1.5, haunchWiggle * 0.2, sx, 7.2 + haunchWiggle * 0.2)
    ctx.stroke()
  }

  ctx.save()
  ctx.translate(16.5, 0)
  ctx.rotate(headOffsetAngle)

  const headGrad = ctx.createRadialGradient(2, -2, 2, 0, 0, 12)
  headGrad.addColorStop(0, '#275777')
  headGrad.addColorStop(1, '#163347')
  ctx.fillStyle = headGrad
  ctx.beginPath()
  ctx.ellipse(1, 0, 9.8, 9.2, 0, 0, TAU)
  ctx.fill()

  ctx.strokeStyle = isRaging ? 'rgba(239, 68, 68, 0.8)' : fierceEye ? 'rgba(249, 115, 22, 0.5)' : 'rgba(56, 189, 248, 0.45)'
  ctx.lineWidth = isRaging ? 1.5 : 1.1
  ctx.stroke()

  const earTilt = isGivingUp ? -0.58 : isRaging || isHiding || state === 'CROUCH' || isPouncing || isRecoiling ? -0.46 : -0.18
  const earTwitch = Math.sin(time * 4.5) * 0.06
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(-2.2, side * 6.2)
    ctx.rotate(side * (0.28 + earTilt + earTwitch))
    ctx.fillStyle = '#17374d'
    ctx.beginPath()
    ctx.moveTo(-4, -2.6)
    ctx.lineTo(5.8, side * 2.8)
    ctx.lineTo(-2.5, 3.2)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)'
    ctx.lineWidth = 0.8
    ctx.stroke()

    ctx.fillStyle = 'rgba(244, 114, 182, 0.42)'
    ctx.beginPath()
    ctx.moveTo(-2.2, -1.2)
    ctx.lineTo(3.4, side * 1.7)
    ctx.lineTo(-1.4, 1.8)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  const aimAngle = Math.atan2(mouse.y - y, mouse.x - x)
  const relAim = normalizeAngle(aimAngle - (angle + headOffsetAngle))
  const gazeX = clamp(Math.cos(relAim), -0.6, 0.8) * 0.9
  const gazeY = clamp(Math.sin(relAim), -0.8, 0.8) * 0.9
  const isDilated = state === 'CROUCH' || isPouncing || isHiding || isStartled || isRecoiling
  const pupilW = isDilated ? 1.55 : 0.72

  for (const side of [-1, 1]) {
    const ex = 4.8
    const ey = side * 3.8

    if (isCrying) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.7)'
      ctx.beginPath()
      ctx.ellipse(ex + 0.3, ey, 3.0, 2.6, 0, 0, TAU)
      ctx.fill()
    }

    ctx.fillStyle = isRaging ? '#ef4444' : isGivingUp ? '#d97706' : fierceEye ? '#f97316' : '#fbbf24'
    ctx.shadowColor = isRaging ? 'rgba(239, 68, 68, 0.9)' : fierceEye ? 'rgba(249, 115, 22, 0.8)' : 'rgba(251, 191, 36, 0.65)'
    ctx.shadowBlur = isRaging ? 12 : isGivingUp ? 1 : isHiding || fierceEye ? 9 : 4
    ctx.beginPath()
    ctx.ellipse(ex, ey, 2.3, 2.0, 0, 0, TAU)
    ctx.fill()
    ctx.shadowBlur = 0

    ctx.fillStyle = '#07131d'
    ctx.beginPath()
    ctx.ellipse(ex + gazeX * 0.7, ey + gazeY * 0.7, pupilW, 1.55, 0, 0, TAU)
    ctx.fill()

    if (isGivingUp) {
      // Half-lidded tired eyelid
      ctx.fillStyle = '#163347'
      ctx.beginPath()
      ctx.ellipse(ex - 0.5, ey, 2.4, 2.1, 0, Math.PI * 0.55, Math.PI * 1.45)
      ctx.fill()
    }

    if (isCrying) {
      ctx.fillStyle = '#7dd3fc'
      ctx.beginPath()
      ctx.arc(ex + 0.7, ey + side * 1.1, 0.8, 0, TAU)
      ctx.fill()
    }

    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(ex + 0.8, ey - 0.6, 0.55, 0, TAU)
    ctx.fill()

    ctx.strokeStyle = '#07131d'
    ctx.lineWidth = isRaging ? 1.9 : 1.65
    ctx.lineCap = 'round'
    ctx.beginPath()
    if (isGivingUp) {
      ctx.moveTo(3.4, side * 5.2)
      ctx.lineTo(6.6, side * 3.4)
    } else {
      ctx.moveTo(2.7, side * 5.8)
      ctx.lineTo(6.9, side * 2.4)
    }
    ctx.stroke()
  }

  if (!isGivingUp && (showClaws || state === 'CROUCH')) {
    ctx.strokeStyle = '#091520'
    ctx.lineWidth = 1.0
    ctx.beginPath()
    ctx.moveTo(7.4, -2.2)
    ctx.lineTo(8.5, 0)
    ctx.lineTo(7.4, 2.2)
    ctx.stroke()
    ctx.fillStyle = '#f8fafc'
    ctx.beginPath()
    ctx.moveTo(7.6, -1.9)
    ctx.lineTo(9.1, -1.1)
    ctx.lineTo(7.6, -0.5)
    ctx.moveTo(7.6, 1.9)
    ctx.lineTo(9.1, 1.1)
    ctx.lineTo(7.6, 0.5)
    ctx.fill()
  }

  ctx.fillStyle = '#f472b6'
  ctx.beginPath()
  ctx.moveTo(9.8, 0)
  ctx.lineTo(8.1, -1.5)
  ctx.lineTo(8.1, 1.5)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)'
  ctx.lineWidth = 0.85
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(7.4, side * 2.5)
    ctx.lineTo(10.5, side * 10.5)
    ctx.moveTo(6.2, side * 3.1)
    ctx.lineTo(6.8, side * 12)
    ctx.stroke()
  }

  ctx.restore() // head
  ctx.restore() // body
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const lifeRatio = clamp(1 - p.age / p.maxAge, 0, 1)
    if (lifeRatio <= 0) continue

    if (p.type === 'paw') {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      ctx.fillStyle = `rgba(0, 212, 255, ${(lifeRatio * 0.14).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(0, 0, 2.2, 0, TAU)
      ctx.arc(2.5, -1.8, 1.1, 0, TAU)
      ctx.arc(3.0, 0, 1.1, 0, TAU)
      ctx.arc(2.5, 1.8, 1.1, 0, TAU)
      ctx.fill()
      ctx.restore()
    } else if (p.type === 'dust') {
      const r = p.radius * (1 + (1 - lifeRatio) * 1.15)
      ctx.fillStyle = `rgba(186, 230, 253, ${(lifeRatio * 0.24).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, TAU)
      ctx.fill()
    } else if (p.type === 'tear') {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(Math.atan2(p.vy, p.vx) + Math.PI * 0.5)
      ctx.fillStyle = `rgba(56, 189, 248, ${(lifeRatio * 0.92).toFixed(3)})`
      ctx.beginPath()
      ctx.moveTo(0, -4.2)
      ctx.quadraticCurveTo(2.7, 0.9, 0, 3.6)
      ctx.quadraticCurveTo(-2.7, 0.9, 0, -4.2)
      ctx.fill()
      ctx.restore()
    } else if (p.type === 'ripple') {
      const r = 2 + (1 - lifeRatio) * 12
      ctx.strokeStyle = `rgba(56, 189, 248, ${(lifeRatio * 0.58).toFixed(3)})`
      ctx.lineWidth = 1.25
      ctx.beginPath()
      ctx.ellipse(p.x, p.y, r, r * 0.55, 0, 0, TAU)
      ctx.stroke()
    } else if (p.type === 'slash') {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      ctx.strokeStyle = p.color || `rgba(249, 115, 22, ${(lifeRatio * 0.9).toFixed(3)})`
      ctx.globalAlpha = lifeRatio
      ctx.lineWidth = 2.0
      ctx.lineCap = 'round'
      for (const offset of [-4, 0, 4]) {
        ctx.beginPath()
        ctx.arc(0, offset, p.radius || 15, -0.55, 0.55)
        ctx.stroke()
      }
      ctx.restore()
    } else if (p.type === 'streak') {
      ctx.save()
      ctx.strokeStyle = p.color || `rgba(56, 189, 248, ${(lifeRatio * 0.35).toFixed(3)})`
      ctx.globalAlpha = lifeRatio * 0.45
      ctx.lineWidth = p.width || 1.6
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x - Math.cos(p.angle) * p.length, p.y - Math.sin(p.angle) * p.length)
      ctx.stroke()
      ctx.restore()
    } else if (p.type === 'spark') {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.fillStyle = p.color || `rgba(249, 115, 22, ${(lifeRatio * 0.95).toFixed(3)})`
      ctx.globalAlpha = lifeRatio
      ctx.font = 'bold 15px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(p.text || '!', 0, 0)
      ctx.restore()
    } else if (p.type === 'glint') {
      ctx.fillStyle = `rgba(56, 189, 248, ${(lifeRatio * 0.85).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius * lifeRatio, 0, TAU)
      ctx.fill()
    }
  }
}

/**
 * Interactive full-viewport Canvas background for the Login page.
 * Renders an aggressive articulated cat chasing an aggressive articulated mouse
 * across solid UI text and blocks (climbing over or squeezing underneath),
 * with block-end tunnel doors (manual hover or every 60s, 4s inside),
 * 4-corner & block-edge hides (5-7s where the cat cries), mutual combat,
 * device-mouse-matched speed, hover-revive, cursor-following, and TL/TR hide on leave.
 */
export default function CatMouseBackground({ obstacleRef }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = window.innerWidth || 1280
    let height = window.innerHeight || 720
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let corners = computeCorners(width, height)
    let blocks = []
    let blockRefreshTimer = 0
    const doorAnims = new Map()

    function setDoor(door, target) {
      if (!door) return
      const existing = doorAnims.get(door.key)
      if (existing) {
        existing.door = door
        existing.target = target
      } else {
        doorAnims.set(door.key, { door, open: 0, target })
      }
    }

    function refreshBlocks() {
      const root = canvas.parentElement || document.body
      const nodes = root.querySelectorAll(BLOCK_SELECTOR)
      const raw = []
      for (const el of nodes) {
        const r = el.getBoundingClientRect()
        if (r.width < 30 || r.height < 14) continue
        if (r.right <= 0 || r.bottom <= 0 || r.left >= width || r.top >= height) continue
        raw.push({
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        })
      }

      const kept = []
      for (let i = 0; i < raw.length; i++) {
        const a = raw[i]
        let contained = false
        for (let j = 0; j < raw.length; j++) {
          if (i === j) continue
          const b = raw[j]
          if (
            a.left >= b.left &&
            a.top >= b.top &&
            a.right <= b.right &&
            a.bottom <= b.bottom &&
            (a.width < b.width || a.height < b.height || j < i)
          ) {
            contained = true
            break
          }
        }
        if (!contained) kept.push(a)
      }
      blocks = kept
    }

    function blockAt(x, y) {
      for (let i = 0; i < blocks.length; i++) {
        if (rectContains(blocks[i], x, y, 0)) return blocks[i]
      }
      return null
    }

    function resizeCanvas() {
      width = window.innerWidth || document.documentElement.clientWidth || 1280
      height = window.innerHeight || document.documentElement.clientHeight || 720
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      corners = computeCorners(width, height)
      refreshBlocks()

      mouse.x = clamp(mouse.x, 22, width - 22)
      mouse.y = clamp(mouse.y, 22, height - 22)
      cat.x = clamp(cat.x, 34, width - 34)
      cat.y = clamp(cat.y, 34, height - 34)
      if (mouse.targetCorner && mouse.targetCorner.kind === 'corner') {
        mouse.targetCorner = corners.find((c) => c.id === mouse.targetCorner.id) || corners[0]
      }
    }

    const pointer = {
      active: false,
      x: width * 0.5,
      y: height * 0.5,
      vx: 0,
      vy: 0,
      speed: 0,
      speedEnvelope: 0,
      lastMoveAt: 0,
    }

    const caughtPointerSnap = { x: 0, y: 0, armed: false }

    const mouse = {
      x: width * 0.25,
      y: height * 0.3,
      vx: 220,
      vy: 60,
      angle: 0,
      stridePhase: 0,
      perchZ: 0,
      occluder: null,
      cross: null,
      lastExitRect: null,
      lastExitCooldown: 0,
      state: 'ROAM_FLEE', // 'ROAM_FLEE' | 'DASH_TO_CORNER' | 'HIDING_IN_CORNER' | 'FOLLOW_CURSOR' | 'COUNTER_LUNGE' | 'GO_TO_DOOR' | 'OPENING_DOOR' | 'IN_BLOCK' | 'EXITING_DOOR' | 'CAUGHT'
      targetCorner: null,
      forcedTopCorner: false,
      hideTimer: 0,
      hideDuration: 0,
      hideDesireTimer: rand(5.5, 10.5),
      counterCooldown: rand(2.0, 4.2),
      lungeTimer: 0,
      jukeTimer: rand(0.65, 1.6),
      jukeAngle: rand(-0.9, 0.9),
      burstTimer: 0,
      immuneTimer: 0,
      aggroSeed: rand(0, TAU),
      caughtAt: 0,
      orbitAngle: rand(0, TAU),
      streakTimer: 0,
      tunnelTimer: 60,
      tunnel: null,
      dwell: 0,
      dwellX: 0,
      dwellY: 0,
      hintDoor: null,
      doorCloseTimer: 0,
      doorToClose: null,
      rustleTimer: 0,
    }

    const cat = {
      x: width * 0.78,
      y: height * 0.72,
      z: 0,
      perchZ: 0,
      occluder: null,
      cross: null,
      lastExitRect: null,
      lastExitCooldown: 0,
      vx: -180,
      vy: -90,
      angle: Math.PI,
      stridePhase: 0,
      state: 'CHASE', // 'CHASE' | 'TO_HIDE' | 'HIDING' | 'STALK' | 'CROUCH' | 'POUNCE' | 'CAUGHT_HOLD' | 'BURROW_WATCH' | 'SKID_RECOVER' | 'LOOK_AROUND' | 'STARTLED' | 'RECOIL' | 'RAGE' | 'GIVE_UP'
      tactic: 'direct',
      tacticTimer: rand(1.6, 3.2),
      stateTimer: 0,
      hideCooldown: rand(3.5, 7.5),
      ambushSpot: { x: width * 0.2, y: height * 0.5, kind: 'open', rect: null },
      crouchPhase: 0,
      headOffsetAngle: 0,
      swipePhase: 0,
      burrowMode: 'peer_swipe',
      pawTimer: 0,
      isCrying: false,
      tearCooldown: 0.15,
      streakTimer: 0,
      missCount: 0,
      failChaseTimer: 0,
      ragePhase: 0,
      rageSparkAccum: 0,
      giveUpSpot: { x: width * 0.8, y: height * 0.8 },
      giveUpArrived: false,
      giveUpWalkTime: 0,
      giveUpSulkTime: 0,
      sighTimer: 0.6,
      pounceStart: { x: 0, y: 0 },
      pounceTarget: { x: 0, y: 0 },
      pounceDuration: 0.36,
      pounceElapsed: 0,
      pouncePeak: 46,
    }

    const particles = []

    function pushParticle(p) {
      if (particles.length > 180) particles.shift()
      particles.push(p)
    }

    function spawnDustBurst(bx, by, count, baseSpeed = 48) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + rand(-0.25, 0.25)
        const sp = rand(baseSpeed * 0.4, baseSpeed)
        pushParticle({
          type: 'dust',
          x: bx + Math.cos(a) * 4,
          y: by + Math.sin(a) * 4,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          radius: rand(2.5, 5.2),
          age: 0,
          maxAge: rand(0.32, 0.6),
        })
      }
    }

    function spawnSpark(sx, sy, text = '!', color = '#f97316') {
      pushParticle({
        type: 'spark',
        x: sx,
        y: sy - 16,
        vx: rand(-14, 14),
        vy: -42,
        text,
        color,
        age: 0,
        maxAge: 0.58,
      })
    }

    function spawnSlash(sx, sy, angle, radius = 15, color = '#f97316') {
      pushParticle({
        type: 'slash',
        x: sx,
        y: sy,
        angle,
        radius,
        color,
        age: 0,
        maxAge: 0.26,
      })
    }

    function spawnGlintBurst(gx, gy, count = 10) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + rand(-0.2, 0.2)
        const sp = rand(65, 155)
        pushParticle({
          type: 'glint',
          x: gx,
          y: gy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          radius: rand(2.2, 4.0),
          age: 0,
          maxAge: rand(0.32, 0.55),
        })
      }
    }

    function isMouseHidden() {
      return mouse.state === 'HIDING_IN_CORNER' || mouse.state === 'IN_BLOCK'
    }

    function mouseHideSpot() {
      if (mouse.state === 'HIDING_IN_CORNER') return mouse.targetCorner
      if (mouse.state === 'IN_BLOCK' && mouse.tunnel) {
        return {
          tuckX: mouse.x,
          tuckY: mouse.y,
          peekAngle: mouse.tunnel.rect.top > 90 ? -Math.PI * 0.5 : Math.PI * 0.5,
          kind: 'tunnel',
        }
      }
      return null
    }

    function getIntentTarget(e, isCat) {
      if (isCat) return null
      if (e.state === 'FOLLOW_CURSOR') return { x: pointer.x, y: pointer.y }
      if (e.state === 'DASH_TO_CORNER' && e.targetCorner) {
        return { x: e.targetCorner.x, y: e.targetCorner.y }
      }
      if (e.state === 'GO_TO_DOOR' && e.tunnel) {
        return { x: e.tunnel.entry.ax, y: e.tunnel.entry.ay }
      }
      return null
    }

    function startCrossing(e, b, r, isCat) {
      const er = expandRect(b, r)
      const dir = entryNormal(b, e.x, e.y)
      if (dir.x === 1) e.x = Math.max(e.x, er.left - 1)
      else if (dir.x === -1) e.x = Math.min(e.x, er.right + 1)
      else if (dir.y === 1) e.y = Math.max(e.y, er.top - 1)
      else e.y = Math.min(e.y, er.bottom + 1)

      const thickness = rayExit(er, e.x, e.y, dir.x, dir.y)
      const exitX = e.x + dir.x * (thickness + 6)
      const exitY = e.y + dir.y * (thickness + 6)
      const pad = isCat ? 34 : 22
      const exitInside = exitX >= pad && exitX <= width - pad && exitY >= pad && exitY <= height - pad
      const intent = getIntentTarget(e, isCat)
      const canSqueeze = thickness <= 160 && exitInside && !(intent && rectContains(b, intent.x, intent.y))
      const squeezeProb = isCat ? 0.3 : 0.6

      if (canSqueeze && Math.random() < squeezeProb) {
        e.cross = {
          mode: 'squeeze_in',
          rect: b,
          t: 0,
          dur: isCat ? rand(0.45, 0.7) : rand(0.3, 0.5),
          dir,
          sx: e.x,
          sy: e.y,
          ex: exitX,
          ey: exitY,
          len: 0,
          slipAt: null,
          slipped: false,
          H: isCat ? CAT_CLIMB_H : MOUSE_CLIMB_H,
          dustAccum: 0,
          dropletAccum: 0,
        }
      } else {
        const climbEndX = dir.x !== 0
          ? clamp(dir.x > 0 ? b.left + 6 : b.right - 6, b.left + 4, b.right - 4)
          : clamp(e.x, b.left + 4, b.right - 4)
        const climbEndY = dir.y !== 0
          ? clamp(dir.y > 0 ? b.top + 6 : b.bottom - 6, b.top + 4, b.bottom - 4)
          : clamp(e.y, b.top + 4, b.bottom - 4)
        e.cross = {
          mode: 'climb_up',
          rect: b,
          t: 0,
          dur: isCat ? rand(0.32, 0.5) : rand(0.38, 0.6),
          dir,
          sx: e.x,
          sy: e.y,
          ex: climbEndX,
          ey: climbEndY,
          len: 0,
          slipAt: Math.random() < 0.5 ? rand(0.45, 0.7) : null,
          slipped: false,
          H: isCat ? CAT_CLIMB_H : MOUSE_CLIMB_H,
          dustAccum: 0,
          dropletAccum: 0,
        }
      }
      e.vx = 0
      e.vy = 0
    }

    function updateCrossing(e, dt, r, isCat) {
      const c = e.cross
      if (!c) return false
      const pad = isCat ? 34 : 22

      if (c.mode === 'climb_up') {
        c.t += dt
        let p = c.t / c.dur
        if (c.slipAt !== null && !c.slipped && p >= c.slipAt) {
          c.t = Math.max(0, c.t - c.dur * 0.3)
          c.slipped = true
          p = c.t / c.dur
          spawnDustBurst(e.x, e.y, 4, 48)
          spawnSpark(e.x, e.y - 6, '!', '#fde047')
        }
        const cp = clamp(p, 0, 1)
        e.x = clamp(lerp(c.sx, c.ex, cp), pad, width - pad)
        e.y = clamp(lerp(c.sy, c.ey, cp), pad, height - pad)
        e.angle = lerpAngle(e.angle, Math.atan2(c.dir.y, c.dir.x), 0.3)
        e.stridePhase += dt * 45
        c.dustAccum += dt
        if (c.dustAccum >= 0.1) {
          c.dustAccum = 0
          spawnDustBurst(e.x, e.y, 1, 24)
        }
        if (p >= 1) {
          e.cross = { mode: 'perched', rect: c.rect, H: c.H, t: 0, dur: 0 }
          e.vx = c.dir.x * 120
          e.vy = c.dir.y * 120
        }
        return true
      }

      if (c.mode === 'squeeze_in') {
        c.t += dt
        const cp = clamp(c.t / c.dur, 0, 1)
        e.x = clamp(lerp(c.sx, c.sx + c.dir.x * 6, cp), pad, width - pad)
        e.y = clamp(lerp(c.sy, c.sy + c.dir.y * 6, cp), pad, height - pad)
        e.angle = lerpAngle(e.angle, Math.atan2(c.dir.y, c.dir.x), 0.3)
        e.stridePhase += dt * 32

        c.dustAccum += dt
        if (c.dustAccum >= 0.14) {
          c.dustAccum = 0
          spawnDustBurst(e.x, e.y, 1, 22)
        }
        c.dropletAccum += dt
        if (c.dropletAccum >= 0.2) {
          c.dropletAccum = 0
          const outA = Math.atan2(-c.dir.y, -c.dir.x) + rand(-0.7, 0.7)
          pushParticle({
            type: 'glint',
            x: e.x,
            y: e.y - 4,
            vx: Math.cos(outA) * 60,
            vy: Math.sin(outA) * 60 - 25,
            radius: 1.6,
            age: 0,
            maxAge: 0.35,
          })
        }

        if (c.t >= c.dur) {
          c.mode = 'under'
          c.sx = e.x
          c.sy = e.y
          c.len = Math.max(1, dist(c.sx, c.sy, c.ex, c.ey))
          c.t = 0
        }
        return true
      }

      if (c.mode === 'under') {
        const speed = isCat ? 90 : 125
        c.t += dt
        const p = clamp((c.t * speed) / c.len, 0, 1)
        e.x = clamp(lerp(c.sx, c.ex, p), pad, width - pad)
        e.y = clamp(lerp(c.sy, c.ey, p), pad, height - pad)
        e.angle = Math.atan2(c.dir.y, c.dir.x)
        e.stridePhase += dt * 24
        if (p >= 1) {
          c.mode = 'squeeze_out'
          c.t = 0
          c.dur = 0.22
        }
        return true
      }

      if (c.mode === 'squeeze_out') {
        c.t += dt
        e.x = clamp(e.x + c.dir.x * 40 * dt, pad, width - pad)
        e.y = clamp(e.y + c.dir.y * 40 * dt, pad, height - pad)
        e.angle = Math.atan2(c.dir.y, c.dir.x)
        e.stridePhase += dt * 26
        if (c.t >= c.dur) {
          e.lastExitRect = c.rect
          e.lastExitCooldown = 0.55
          e.cross = null
          const popSpeed = isCat ? 200 : 230
          e.vx = c.dir.x * popSpeed
          e.vy = c.dir.y * popSpeed
          spawnDustBurst(e.x, e.y, 1, 35)
        }
        return true
      }

      return false
    }

    function updatePerchZ(e, dt, time) {
      const c = e.cross
      if (c?.mode === 'climb_up') {
        const p = clamp(c.t / c.dur, 0, 1)
        e.perchZ = c.H * p + Math.sin(time * 14) * 0.5
      } else if (c?.mode === 'perched') {
        e.perchZ = lerp(e.perchZ, c.H, 1 - Math.exp(-14 * dt))
      } else if (c?.mode === 'hop_down') {
        c.t += dt
        const p = clamp(c.t / c.dur, 0, 1)
        e.perchZ = c.H * (1 - p) + Math.sin(p * Math.PI) * 4
        if (p >= 1) {
          e.cross = null
          e.perchZ = 0
        }
      } else {
        e.perchZ = lerp(e.perchZ, 0, 1 - Math.exp(-14 * dt))
      }
    }

    function moveWithBlocks(e, dt, r, isCat) {
      const pad = isCat ? 34 : 22
      e.lastExitCooldown = Math.max(0, (e.lastExitCooldown || 0) - dt)

      if (e.cross?.mode === 'perched') {
        e.x = clamp(e.x + e.vx * 0.8 * dt, pad, width - pad)
        e.y = clamp(e.y + e.vy * 0.8 * dt, pad, height - pad)
        if (!rectContains(expandRect(e.cross.rect, 4), e.x, e.y)) {
          e.lastExitRect = e.cross.rect
          e.lastExitCooldown = 0.55
          e.cross = { mode: 'hop_down', rect: e.cross.rect, t: 0, dur: 0.22, H: e.cross.H }
          spawnDustBurst(e.x, e.y, 3, 40)
        }
        return
      }

      const nx = clamp(e.x + e.vx * dt, pad, width - pad)
      const ny = clamp(e.y + e.vy * dt, pad, height - pad)
      const stepDx = nx - e.x
      const stepDy = ny - e.y

      // If not moving, stay put without triggering block crossings
      if (Math.hypot(stepDx, stepDy) < 0.05) {
        return
      }

      let hit = null
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i]
        if (e.cross?.mode === 'hop_down' && sameRect(e.cross.rect, b)) continue
        if (e.lastExitCooldown > 0 && sameRect(e.lastExitRect, b)) continue
        if (rectContains(expandRect(b, r), nx, ny)) {
          hit = b
          break
        }
      }

      if (!hit) {
        e.x = nx
        e.y = ny
        return
      }

      // Already genuinely inside the block rect -> perch smoothly on top
      if (rectContains(hit, e.x, e.y)) {
        e.cross = { mode: 'perched', rect: hit, H: isCat ? CAT_CLIMB_H : MOUSE_CLIMB_H, t: 0, dur: 0 }
        e.x = nx
        e.y = ny
        return
      }

      // Only trigger crossing when moving INWARD toward the block face
      const dir = entryNormal(hit, e.x, e.y)
      if (stepDx * dir.x + stepDy * dir.y <= 0) {
        e.x = nx
        e.y = ny
        return
      }

      if (isCat && (e.state === 'RECOIL' || e.state === 'SKID_RECOVER')) {
        e.vx = 0
        e.vy = 0
        spawnDustBurst(e.x, e.y, 2, 32)
        return
      }

      startCrossing(e, hit, r, isCat)
    }

    function startTunnel(door) {
      mouse.tunnel = { rect: door.rect, entry: door, exit: null, t: 0 }
      mouse.state = 'GO_TO_DOOR'
      mouse.tunnelTimer = 60
      mouse.dwell = 0
      mouse.hintDoor = null
    }

    function triggerMouseCounterHit() {
      const clashX = lerp(mouse.x, cat.x, 0.5)
      const clashY = lerp(mouse.y, cat.y, 0.5)
      const hitAngle = Math.atan2(cat.y - mouse.y, cat.x - mouse.x)
      spawnSlash(clashX, clashY, hitAngle, 16, '#fb923c')
      spawnSpark(cat.x, cat.y - 10, '⚡', '#f97316')
      spawnDustBurst(clashX, clashY, 5, 70)

      mouse.counterCooldown = rand(2.4, 4.8)
      mouse.immuneTimer = Math.max(mouse.immuneTimer, 0.55)

      cat.occluder = null
      if (cat.cross?.mode !== 'perched') cat.cross = null
      cat.missCount += 1
      cat.state = 'RECOIL'
      cat.stateTimer = rand(0.32, 0.45)
      cat.vx = Math.cos(hitAngle) * 210
      cat.vy = Math.sin(hitAngle) * 210
      cat.swipePhase = Math.PI

      if (mouse.state === 'COUNTER_LUNGE') {
        mouse.state = pointer.active ? 'FOLLOW_CURSOR' : 'ROAM_FLEE'
        mouse.vx = -Math.cos(hitAngle) * 270
        mouse.vy = -Math.sin(hitAngle) * 270
        mouse.burstTimer = 0.45
      }
    }

    function enterCatRage() {
      cat.occluder = null
      if (isLockedCross(cat)) cat.cross = null
      cat.state = 'RAGE'
      cat.stateTimer = rand(1.4, 2.0)
      cat.ragePhase = 0
      cat.rageSparkAccum = 0
      cat.missCount = 0
      cat.failChaseTimer = 0
      cat.vx = 0
      cat.vy = 0
      spawnSpark(cat.x, cat.y - 14, '💢', '#ef4444')
      spawnDustBurst(cat.x, cat.y, 8, 72)
    }

    function enterCatGiveUp() {
      const awayA = Math.atan2(cat.y - mouse.y, cat.x - mouse.x) + rand(-0.65, 0.65)
      const awayDist = rand(150, 230)
      cat.giveUpSpot = {
        x: clamp(cat.x + Math.cos(awayA) * awayDist, 48, width - 48),
        y: clamp(cat.y + Math.sin(awayA) * awayDist, 48, height - 48),
      }
      cat.z = 0
      cat.state = 'GIVE_UP'
      cat.stateTimer = rand(4.0, 6.0)
      cat.giveUpArrived = false
      cat.giveUpWalkTime = 0
      cat.giveUpSulkTime = 0
      cat.sighTimer = 0.6
    }

    function enterCatHide() {
      const blockSpots = buildBlockHideSpots(blocks, width, height, 16, 30, 30)
      if (blockSpots.length > 0 && Math.random() < 0.6) {
        cat.ambushSpot = pickCatBlockAmbushSpot(blockSpots, mouse.x, mouse.y)
      } else {
        const obsRect = obstacleRef?.current ? obstacleRef.current.getBoundingClientRect() : null
        cat.ambushSpot = pickCatAmbushSpot(width, height, mouse.x, mouse.y, obsRect)
      }
      cat.state = 'TO_HIDE'
      cat.stateTimer = rand(1.6, 2.8)
    }

    function reviveMouseFromHover() {
      if (mouse.state !== 'CAUGHT') return
      spawnGlintBurst(mouse.x, mouse.y, 12)
      spawnSpark(cat.x, cat.y - 8, '!', '#f97316')
      mouse.immuneTimer = 1.4
      mouse.occluder = null
      mouse.cross = null
      caughtPointerSnap.armed = false
      mouse.state = pointer.active ? 'FOLLOW_CURSOR' : 'ROAM_FLEE'
      mouse.vx = Math.cos(mouse.angle) * 250
      mouse.vy = Math.sin(mouse.angle) * 250

      const awayAngle = Math.atan2(cat.y - mouse.y, cat.x - mouse.x)
      cat.occluder = null
      cat.cross = null
      cat.state = 'STARTLED'
      cat.stateTimer = 0.45
      cat.pounceElapsed = 0
      cat.pounceDuration = 0.45
      cat.pouncePeak = 30
      cat.vx = Math.cos(awayAngle) * 185
      cat.vy = Math.sin(awayAngle) * 185
      cat.hideCooldown = rand(3.5, 7.0)
    }

    function sendMouseToTopCorner() {
      const chosen = pickTopCornerOnLeave(corners, mouse.x, mouse.y)
      mouse.targetCorner = chosen
      mouse.forcedTopCorner = true
      mouse.state = 'DASH_TO_CORNER'
    }

    function handlePointerMove(clientX, clientY) {
      const now = performance.now()
      const dt = Math.max(0.004, (now - pointer.lastMoveAt) / 1000)
      if (pointer.lastMoveAt > 0) {
        pointer.vx = clamp((clientX - pointer.x) / dt, -1200, 1200)
        pointer.vy = clamp((clientY - pointer.y) / dt, -1200, 1200)
        pointer.speed = Math.hypot(pointer.vx, pointer.vy)
        pointer.speedEnvelope = clamp(Math.max(pointer.speed, pointer.speedEnvelope), 0, 950)
      }
      const wasInactive = !pointer.active
      pointer.x = clamp(clientX, 0, width)
      pointer.y = clamp(clientY, 0, height)
      pointer.lastMoveAt = now
      pointer.active = true

      if (mouse.state === 'CAUGHT') {
        const moved = dist(clientX, clientY, caughtPointerSnap.x, caughtPointerSnap.y)
        if (wasInactive || !caughtPointerSnap.armed || moved > 6) {
          reviveMouseFromHover()
        }
        return
      }

      if (
        mouse.state === 'HIDING_IN_CORNER' ||
        mouse.state === 'DASH_TO_CORNER' ||
        mouse.state === 'ROAM_FLEE' ||
        mouse.state === 'COUNTER_LUNGE'
      ) {
        mouse.forcedTopCorner = false
        mouse.state = 'FOLLOW_CURSOR'
      }
    }

    function handlePointerLeave() {
      if (!pointer.active) return
      pointer.active = false
      pointer.vx = 0
      pointer.vy = 0
      pointer.speed = 0
      mouse.hintDoor = null
      mouse.dwell = 0
      if (mouse.state === 'FOLLOW_CURSOR') {
        sendMouseToTopCorner()
      }
    }

    const onPointerMove = (e) => handlePointerMove(e.clientX, e.clientY)
    const onMouseMove = (e) => handlePointerMove(e.clientX, e.clientY)
    const onDocMouseLeave = () => handlePointerLeave()
    const onWindowMouseOut = (e) => {
      if (!e.relatedTarget && !e.toElement) {
        handlePointerLeave()
      }
    }
    const onWindowBlur = () => handlePointerLeave()
    const onTouchStart = (e) => {
      if (e.touches && e.touches[0]) {
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY)
      }
    }
    const onTouchMove = (e) => {
      if (e.touches && e.touches[0]) {
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY)
      }
    }
    const onTouchEnd = () => handlePointerLeave()

    resizeCanvas()
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => resizeCanvas())
      : null
    resizeObserver?.observe(document.documentElement)

    window.addEventListener('resize', resizeCanvas)
    window.addEventListener('orientationchange', resizeCanvas)
    window.visualViewport?.addEventListener('resize', resizeCanvas)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', onDocMouseLeave)
    window.addEventListener('mouseout', onWindowMouseOut)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })

    function updateMouse(dt, time) {
      mouse.immuneTimer = Math.max(0, mouse.immuneTimer - dt)
      mouse.counterCooldown = Math.max(0, mouse.counterCooldown - dt)

      if (mouse.doorCloseTimer > 0) {
        mouse.doorCloseTimer -= dt
        if (mouse.doorCloseTimer <= 0 && mouse.doorToClose) {
          setDoor(mouse.doorToClose, 0)
          mouse.doorToClose = null
        }
      }

      if (mouse.occluder && mouse.state !== 'HIDING_IN_CORNER' && !rectContains(mouse.occluder, mouse.x, mouse.y, 6)) {
        mouse.occluder = null
      }

      const inTunnelState =
        mouse.state === 'GO_TO_DOOR' ||
        mouse.state === 'OPENING_DOOR' ||
        mouse.state === 'IN_BLOCK' ||
        mouse.state === 'EXITING_DOOR'

      if (!inTunnelState) {
        mouse.tunnelTimer -= dt
        if (
          mouse.tunnelTimer <= 0 &&
          (mouse.state === 'ROAM_FLEE' || mouse.state === 'FOLLOW_CURSOR') &&
          !isLockedCross(mouse)
        ) {
          const doors = buildDoors(blocks, width, height)
          if (doors.length === 0) {
            mouse.tunnelTimer = 5
          } else {
            const sorted = [...doors].sort(
              (a, b) => dist(b.x, b.y, cat.x, cat.y) - dist(a.x, a.y, cat.x, cat.y),
            )
            const pool = sorted.slice(0, Math.min(3, sorted.length))
            startTunnel(pickRandom(pool))
            updatePerchZ(mouse, dt, time)
            return
          }
        }
      }

      if (isLockedCross(mouse)) {
        updateCrossing(mouse, dt, MOUSE_R, false)
        updatePerchZ(mouse, dt, time)
        return
      }

      if (mouse.state === 'CAUGHT') {
        mouse.cross = null
        mouse.perchZ = cat.perchZ
        const pinX = cat.x + Math.cos(cat.angle) * 18
        const pinY = cat.y + Math.sin(cat.angle) * 18
        mouse.x = lerp(mouse.x, pinX, 0.35)
        mouse.y = lerp(mouse.y, pinY, 0.35)
        mouse.vx = 0
        mouse.vy = 0
        mouse.angle = lerpAngle(mouse.angle, cat.angle + Math.PI * 0.85, 0.16)
        return
      }

      if (mouse.state === 'HIDING_IN_CORNER') {
        mouse.cross = null
        const spot = mouse.targetCorner || corners[0]
        const tuckX = spot.tuckX ?? lerp(spot.x, spot.holeX, 0.36)
        const tuckY = spot.tuckY ?? lerp(spot.y, spot.holeY, 0.36)
        mouse.x = lerp(mouse.x, tuckX, 0.24)
        mouse.y = lerp(mouse.y, tuckY, 0.24)
        mouse.vx = 0
        mouse.vy = 0
        mouse.angle = lerpAngle(mouse.angle, spot.peekAngle, 0.2)
        updatePerchZ(mouse, dt, time)

        mouse.hideTimer += dt
        if (mouse.hideTimer >= mouse.hideDuration) {
          mouse.forcedTopCorner = false
          mouse.state = pointer.active ? 'FOLLOW_CURSOR' : 'ROAM_FLEE'
          mouse.hideDesireTimer = rand(6.0, 11.5)
          const burstAngle = spot.peekAngle + rand(-0.45, 0.45)
          mouse.vx = Math.cos(burstAngle) * 260
          mouse.vy = Math.sin(burstAngle) * 260
          mouse.burstTimer = 0.55
          spawnDustBurst(mouse.x, mouse.y, 6, 65)
        }
        return
      }

      if (mouse.state === 'OPENING_DOOR' && mouse.tunnel) {
        mouse.cross = null
        mouse.tunnel.t += dt
        const entry = mouse.tunnel.entry
        const p = clamp(mouse.tunnel.t / 0.5, 0, 1)
        const jitter = Math.sin(mouse.tunnel.t * 40) * 1.3
        mouse.x = lerp(entry.ax, entry.x, p)
        mouse.y = lerp(entry.ay, entry.y, p) + jitter
        mouse.vx = 0
        mouse.vy = 0
        mouse.angle = lerpAngle(mouse.angle, entry.outAngle + Math.PI, 0.3)
        mouse.stridePhase += dt * 40
        updatePerchZ(mouse, dt, time)

        if (mouse.tunnel.t >= 0.5) {
          mouse.state = 'IN_BLOCK'
          mouse.tunnel.t = 0
          mouse.x = entry.x
          mouse.y = entry.y
          mouse.rustleTimer = 0
          const oppDoors = buildDoors([mouse.tunnel.rect], width, height).filter(
            (d) => d.side !== entry.side,
          )
          mouse.tunnel.exit = oppDoors.length > 0 && Math.random() < 0.65 ? oppDoors[0] : entry
        }
        return
      }

      if (mouse.state === 'IN_BLOCK' && mouse.tunnel) {
        mouse.cross = null
        mouse.tunnel.t += dt
        const t = mouse.tunnel.t
        const { rect, entry, exit } = mouse.tunnel

        if (t >= 0.35) {
          setDoor(entry, 0)
        }

        const p = clamp(t / 4.0, 0, 1)
        let rx
        let ry
        if (exit.side !== entry.side) {
          rx = lerp(entry.x, exit.x, p)
          ry = lerp(entry.y, exit.y, p)
        } else {
          const cx = (rect.left + rect.right) * 0.5
          const cy = (rect.top + rect.bottom) * 0.5
          const tri = p < 0.5 ? p * 2 : (1 - p) * 2
          rx = lerp(entry.x, cx, tri)
          ry = lerp(entry.y, cy, tri)
        }
        mouse.x = clamp(rx, rect.left + 4, rect.right - 4)
        mouse.y = clamp(ry + Math.sin(t * 9) * 2, rect.top + 3, rect.bottom - 3)
        mouse.vx = 0
        mouse.vy = 0

        mouse.rustleTimer += dt
        if (mouse.rustleTimer >= 0.25) {
          mouse.rustleTimer = 0
          spawnDustBurst(mouse.x, mouse.y, 1, 20)
          spawnSpark(mouse.x + rand(-6, 6), mouse.y + 4, '·', '#fb923c')
        }

        if (t >= 3.6) {
          setDoor(exit, 1)
        }
        if (t >= 4.0) {
          mouse.state = 'EXITING_DOOR'
          mouse.tunnel.t = 0
          mouse.x = exit.x
          mouse.y = exit.y
        }
        updatePerchZ(mouse, dt, time)
        return
      }

      if (mouse.state === 'EXITING_DOOR' && mouse.tunnel) {
        mouse.cross = null
        mouse.tunnel.t += dt
        const exit = mouse.tunnel.exit
        const p = clamp(mouse.tunnel.t / 0.3, 0, 1)
        mouse.x = lerp(exit.x, exit.ax, p)
        mouse.y = lerp(exit.y, exit.ay, p)
        mouse.angle = exit.outAngle
        mouse.stridePhase += dt * 36
        updatePerchZ(mouse, dt, time)

        if (mouse.tunnel.t >= 0.3) {
          mouse.state = pointer.active ? 'FOLLOW_CURSOR' : 'ROAM_FLEE'
          mouse.vx = Math.cos(exit.outAngle) * 250
          mouse.vy = Math.sin(exit.outAngle) * 250
          mouse.burstTimer = 0.4
          spawnDustBurst(mouse.x, mouse.y, 6, 60)
          spawnSpark(mouse.x, mouse.y - 6, '!', '#ef4444')
          mouse.doorToClose = exit
          mouse.doorCloseTimer = 0.3
          mouse.tunnel = null
        }
        return
      }

      if (mouse.state === 'GO_TO_DOOR' && mouse.tunnel) {
        const entry = mouse.tunnel.entry
        const dx = entry.ax - mouse.x
        const dy = entry.ay - mouse.y
        const d = Math.hypot(dx, dy)
        if (d < 14) {
          mouse.state = 'OPENING_DOOR'
          mouse.tunnel.t = 0
          mouse.cross = null
          setDoor(entry, 1)
          updatePerchZ(mouse, dt, time)
          return
        }
        const goSpeed = clamp(Math.max(260, pointer.speedEnvelope * 0.65), 260, 520)
        mouse.vx = lerp(mouse.vx, (dx / d) * goSpeed, 1 - Math.exp(-10 * dt))
        mouse.vy = lerp(mouse.vy, (dy / d) * goSpeed, 1 - Math.exp(-10 * dt))
      } else if (mouse.state === 'FOLLOW_CURSOR') {
        if (!pointer.active) {
          sendMouseToTopCorner()
          return
        }

        // Check if device cursor is dwelling on a block end door for 0.5s
        const doors = buildDoors(blocks, width, height)
        let nearDoor = null
        let bestDoorDist = 28
        for (const dr of doors) {
          const dd = dist(pointer.x, pointer.y, dr.x, dr.y)
          if (dd <= bestDoorDist) {
            bestDoorDist = dd
            nearDoor = dr
          }
        }
        if (nearDoor) {
          mouse.hintDoor = nearDoor
          if (dist(pointer.x, pointer.y, mouse.dwellX, mouse.dwellY) <= 10) {
            mouse.dwell += dt
          } else {
            mouse.dwell = 0
            mouse.dwellX = pointer.x
            mouse.dwellY = pointer.y
          }
          if (mouse.dwell >= 0.5) {
            startTunnel(nearDoor)
            updatePerchZ(mouse, dt, time)
            return
          }
        } else {
          mouse.hintDoor = null
          mouse.dwell = 0
        }

        const dxRaw = pointer.x - mouse.x
        const dyRaw = pointer.y - mouse.y
        const distToCursor = Math.hypot(dxRaw, dyRaw)
        const stopRadius = 20
        const d = Math.max(0, distToCursor - stopRadius)

        let steerX = 0
        let steerY = 0
        if (d > 5) {
          const baseFollow = clamp(d * 6.5, 45, 780)
          const targetSpeed = clamp(Math.min(d * 8.5, Math.max(baseFollow, pointer.speedEnvelope * 0.82)), 0, 920)
          steerX = (dxRaw / distToCursor) * targetSpeed
          steerY = (dyRaw / distToCursor) * targetSpeed
        }

        const catDist = dist(mouse.x, mouse.y, cat.x, cat.y)
        if (
          catDist < 68 &&
          cat.state !== 'CAUGHT_HOLD' &&
          cat.state !== 'RECOIL' &&
          cat.state !== 'RAGE' &&
          cat.state !== 'GIVE_UP' &&
          mouse.counterCooldown <= 0
        ) {
          triggerMouseCounterHit()
        }

        const followLerp = 1 - Math.exp(-11 * dt)
        mouse.vx = lerp(mouse.vx, steerX, followLerp)
        mouse.vy = lerp(mouse.vy, steerY, followLerp)
        if (d <= 5 && Math.hypot(mouse.vx, mouse.vy) < 18) {
          mouse.vx = 0
          mouse.vy = 0
        }
      } else if (mouse.state === 'COUNTER_LUNGE') {
        mouse.lungeTimer -= dt
        const dx = cat.x - mouse.x
        const dy = cat.y - mouse.y
        const d = Math.hypot(dx, dy) || 1
        mouse.vx = lerp(mouse.vx, (dx / d) * 380, 1 - Math.exp(-12 * dt))
        mouse.vy = lerp(mouse.vy, (dy / d) * 380, 1 - Math.exp(-12 * dt))

        if (d < 44) {
          triggerMouseCounterHit()
        } else if (mouse.lungeTimer <= 0 || cat.state === 'POUNCE' || cat.state === 'CAUGHT_HOLD') {
          mouse.state = 'ROAM_FLEE'
          mouse.counterCooldown = rand(1.8, 3.6)
        }
      } else if (mouse.state === 'DASH_TO_CORNER') {
        const spot = mouse.targetCorner || corners[0]
        const dx = spot.x - mouse.x
        const dy = spot.y - mouse.y
        const d = Math.hypot(dx, dy)
        if (d < 20) {
          mouse.state = 'HIDING_IN_CORNER'
          mouse.hideTimer = 0
          // Strictly 5–7 seconds (5000 + Math.random() * 2000 ms)
          mouse.hideDuration = (5000 + Math.random() * 2000) / 1000
          mouse.vx = 0
          mouse.vy = 0
          mouse.cross = null
          mouse.occluder = spot.kind === 'block' ? spot.rect : null
          updatePerchZ(mouse, dt, time)
          return
        }

        let dirX = dx / d
        let dirY = dy / d
        const catDist = dist(mouse.x, mouse.y, cat.x, cat.y)
        if (d > 65 && catDist < 120) {
          const ax = (mouse.x - cat.x) / Math.max(1, catDist)
          const ay = (mouse.y - cat.y) / Math.max(1, catDist)
          dirX += ax * 0.75
          dirY += ay * 0.75
          const len = Math.hypot(dirX, dirY) || 1
          dirX /= len
          dirY /= len
        }

        const dashSpeed = mouse.forcedTopCorner ? 340 : 300
        mouse.vx = lerp(mouse.vx, dirX * dashSpeed, 1 - Math.exp(-10 * dt))
        mouse.vy = lerp(mouse.vy, dirY * dashSpeed, 1 - Math.exp(-10 * dt))
      } else {
        mouse.jukeTimer -= dt
        if (mouse.jukeTimer <= 0) {
          mouse.jukeTimer = rand(0.5, 1.45)
          mouse.jukeAngle = rand(-1.05, 1.05)
          if (Math.random() < 0.4) mouse.burstTimer = rand(0.25, 0.5)
        }
        mouse.burstTimer = Math.max(0, mouse.burstTimer - dt)

        const catDx = mouse.x - cat.x
        const catDy = mouse.y - cat.y
        const catDist = Math.hypot(catDx, catDy) || 1

        if (
          catDist < 180 &&
          mouse.counterCooldown <= 0 &&
          cat.state !== 'POUNCE' &&
          cat.state !== 'CAUGHT_HOLD' &&
          cat.state !== 'RECOIL' &&
          cat.state !== 'RAGE' &&
          cat.state !== 'GIVE_UP' &&
          Math.random() < dt * 2.2
        ) {
          mouse.state = 'COUNTER_LUNGE'
          mouse.lungeTimer = rand(0.28, 0.4)
          spawnSpark(mouse.x, mouse.y - 8, '!', '#ef4444')
          return
        }

        const awayAngle = Math.atan2(catDy, catDx)
        const evadeWeight = catDist < 280 ? 1.55 : 0.75
        const roamAngle = awayAngle + mouse.jukeAngle * (catDist > 160 ? 0.9 : 0.45)

        let steerX = Math.cos(roamAngle) * evadeWeight
        let steerY = Math.sin(roamAngle) * evadeWeight

        const edgePad = 85
        if (mouse.x < edgePad) steerX += ((edgePad - mouse.x) / edgePad) * 1.9
        if (mouse.x > width - edgePad) steerX -= ((mouse.x - (width - edgePad)) / edgePad) * 1.9
        if (mouse.y < edgePad) steerY += ((edgePad - mouse.y) / edgePad) * 1.9
        if (mouse.y > height - edgePad) steerY -= ((mouse.y - (height - edgePad)) / edgePad) * 1.9

        if (catDist > 260) {
          steerX += Math.cos(time * 1.5) * 0.5
          steerY += Math.sin(time * 1.2) * 0.5
        }

        const len = Math.hypot(steerX, steerY) || 1
        const baseSpeed = catDist < 160 ? 300 : 210
        const targetSpeed = mouse.burstTimer > 0 ? 360 : baseSpeed
        mouse.vx = lerp(mouse.vx, (steerX / len) * targetSpeed, 1 - Math.exp(-8.5 * dt))
        mouse.vy = lerp(mouse.vy, (steerY / len) * targetSpeed, 1 - Math.exp(-8.5 * dt))

        mouse.hideDesireTimer -= dt * (catDist < 140 ? 2.1 : 1)
        if (mouse.hideDesireTimer <= 0) {
          const allSpots = [...corners, ...buildBlockHideSpots(blocks, width, height, 10, 18, 60)]
          mouse.targetCorner = pickHideSpot(allSpots, cat.x, cat.y, mouse.targetCorner?.id, false)
          mouse.forcedTopCorner = false
          mouse.state = 'DASH_TO_CORNER'
        }
      }

      if (mouse.occluder) {
        mouse.x = clamp(mouse.x + mouse.vx * dt, 22, width - 22)
        mouse.y = clamp(mouse.y + mouse.vy * dt, 22, height - 22)
      } else {
        moveWithBlocks(mouse, dt, MOUSE_R, false)
      }
      updatePerchZ(mouse, dt, time)

      const spd = Math.hypot(mouse.vx, mouse.vy)
      if (spd > 28) {
        mouse.angle = lerpAngle(mouse.angle, Math.atan2(mouse.vy, mouse.vx), 1 - Math.exp(-10 * dt))
        mouse.stridePhase += Math.min(spd, 900) * dt * 0.085
      }

      if (spd > 420) {
        mouse.streakTimer += dt
        if (mouse.streakTimer >= 0.025) {
          mouse.streakTimer = 0
          pushParticle({
            type: 'streak',
            x: mouse.x,
            y: mouse.y - mouse.perchZ + rand(-4, 4),
            angle: mouse.angle,
            length: clamp(spd * 0.032, 18, 65),
            width: 1.4,
            color: 'rgba(226, 232, 240, 0.55)',
            age: 0,
            maxAge: 0.16,
          })
        }
      }
    }

    function launchCatPounce() {
      cat.occluder = null
      if (isLockedCross(cat)) cat.cross = null
      const mouseSpeed = Math.hypot(mouse.vx, mouse.vy)
      const lead = clamp(0.16 - mouseSpeed * 0.00004, 0.08, 0.16)
      const aimX = clamp(mouse.x + mouse.vx * lead, 34, width - 34)
      const aimY = clamp(mouse.y + mouse.vy * lead, 34, height - 34)
      const dx = aimX - cat.x
      const dy = aimY - cat.y
      const d = Math.hypot(dx, dy)
      const maxLeap = clamp(170 + mouseSpeed * 0.18, 170, 260)
      const scale = d > maxLeap ? maxLeap / d : 1
      cat.pounceStart = { x: cat.x, y: cat.y }
      cat.pounceTarget = {
        x: clamp(cat.x + dx * scale, 34, width - 34),
        y: clamp(cat.y + dy * scale, 34, height - 34),
      }
      cat.pounceElapsed = 0
      cat.pounceDuration = clamp(0.46 - mouseSpeed * 0.00014, 0.34, 0.48)
      cat.pouncePeak = rand(40, 56)
      cat.state = 'POUNCE'
      cat.angle = Math.atan2(cat.pounceTarget.y - cat.y, cat.pounceTarget.x - cat.x)
      spawnDustBurst(cat.x, cat.y, 6, 60)
    }

    function resolvePounceLanding() {
      cat.z = 0
      spawnDustBurst(cat.x, cat.y, 9, 76)
      spawnSlash(cat.x + Math.cos(cat.angle) * 16, cat.y + Math.sin(cat.angle) * 16, cat.angle, 16, '#fb923c')

      const landedBlock = blockAt(cat.x, cat.y)
      if (landedBlock) {
        cat.cross = { mode: 'perched', rect: landedBlock, H: CAT_CLIMB_H, t: 0, dur: 0 }
      }

      const landDist = dist(cat.x, cat.y, mouse.x, mouse.y)
      const catchChance = !pointer.active
        ? 0.46
        : pointer.speedEnvelope > 380
          ? 0
          : 0.24

      if (
        !isMouseHidden() &&
        mouse.state !== 'CAUGHT' &&
        mouse.immuneTimer <= 0 &&
        landDist < 48 &&
        Math.random() < catchChance
      ) {
        mouse.state = 'CAUGHT'
        mouse.caughtAt = performance.now() / 1000
        cat.state = 'CAUGHT_HOLD'
        cat.missCount = 0
        cat.failChaseTimer = 0
        cat.vx = 0
        cat.vy = 0
        caughtPointerSnap.x = pointer.x
        caughtPointerSnap.y = pointer.y
        caughtPointerSnap.armed = pointer.active
        spawnGlintBurst(mouse.x, mouse.y, 10)
        return
      }

      cat.missCount += 1

      if (landDist < 95 && !isMouseHidden()) {
        spawnSpark(mouse.x, mouse.y - 6, '!', '#ef4444')
        const dodgeAngle = Math.atan2(mouse.y - cat.y, mouse.x - cat.x) + rand(-0.6, 0.6)
        mouse.vx = Math.cos(dodgeAngle) * 320
        mouse.vy = Math.sin(dodgeAngle) * 320
        mouse.burstTimer = 0.4
      }

      if (Math.random() < 0.3) {
        cat.state = 'LOOK_AROUND'
        cat.stateTimer = rand(0.32, 0.6)
      } else {
        cat.state = 'SKID_RECOVER'
        cat.stateTimer = rand(0.28, 0.52)
        cat.vx = Math.cos(cat.angle) * 140
        cat.vy = Math.sin(cat.angle) * 140
      }
    }

    function updateCat(dt, time) {
      cat.hideCooldown = Math.max(0, cat.hideCooldown - dt)
      cat.headOffsetAngle = lerp(cat.headOffsetAngle, 0, 1 - Math.exp(-10 * dt))
      cat.swipePhase = Math.max(0, cat.swipePhase - dt * 7)

      if (cat.occluder && cat.state !== 'HIDING' && !rectContains(cat.occluder, cat.x, cat.y, 6)) {
        cat.occluder = null
      }

      const shouldCry =
        isMouseHidden() &&
        (cat.state === 'BURROW_WATCH' || cat.state === 'TO_HIDE' || cat.state === 'HIDING')
      cat.isCrying = shouldCry

      if (cat.isCrying) {
        cat.tearCooldown -= dt
        if (cat.tearCooldown <= 0) {
          cat.tearCooldown = rand(0.22, 0.36)
          const headX = cat.x + Math.cos(cat.angle) * 19
          const headY = cat.y - cat.perchZ + Math.sin(cat.angle) * 19
          for (const side of [-1, 1]) {
            const eyeX = headX - Math.sin(cat.angle) * side * 4.2
            const eyeY = headY + Math.cos(cat.angle) * side * 4.2
            pushParticle({
              type: 'tear',
              x: eyeX,
              y: eyeY,
              vx: Math.cos(cat.angle) * rand(14, 30) + side * rand(5, 16),
              vy: rand(-22, 6),
              floorY: eyeY + rand(14, 24),
              age: 0,
              maxAge: 0.72,
            })
          }
        }
      }

      if (isLockedCross(cat)) {
        updateCrossing(cat, dt, CAT_R, true)
        updatePerchZ(cat, dt, time)
        return
      }

      if (cat.state === 'CAUGHT_HOLD') {
        cat.z = 0
        cat.vx = 0
        cat.vy = 0
        const lookA = Math.atan2(mouse.y - cat.y, mouse.x - cat.x)
        cat.angle = lerpAngle(cat.angle, lookA, 0.16)
        updatePerchZ(cat, dt, time)
        return
      }

      if (cat.state === 'STARTLED') {
        cat.pounceElapsed += dt
        const prog = clamp(cat.pounceElapsed / cat.pounceDuration, 0, 1)
        cat.z = Math.sin(prog * Math.PI) * cat.pouncePeak
        cat.x = clamp(cat.x + cat.vx * dt, 34, width - 34)
        cat.y = clamp(cat.y + cat.vy * dt, 34, height - 34)
        cat.vx *= Math.exp(-4.5 * dt)
        cat.vy *= Math.exp(-4.5 * dt)
        cat.angle = lerpAngle(cat.angle, Math.atan2(mouse.y - cat.y, mouse.x - cat.x), 0.18)
        updatePerchZ(cat, dt, time)
        if (prog >= 1) {
          cat.z = 0
          const landedBlock = blockAt(cat.x, cat.y)
          if (landedBlock) {
            cat.cross = { mode: 'perched', rect: landedBlock, H: CAT_CLIMB_H, t: 0, dur: 0 }
          }
          cat.state = 'CHASE'
          cat.tactic = pickRandom(['direct', 'intercept', 'flank_left', 'flank_right'])
          cat.tacticTimer = rand(1.6, 3.0)
        }
        return
      }

      if (cat.state === 'RECOIL') {
        cat.z = 0
        cat.stateTimer -= dt
        moveWithBlocks(cat, dt, CAT_R, true)
        cat.vx *= Math.exp(-6.5 * dt)
        cat.vy *= Math.exp(-6.5 * dt)
        cat.angle = lerpAngle(cat.angle, Math.atan2(mouse.y - cat.y, mouse.x - cat.x), 0.25)
        updatePerchZ(cat, dt, time)
        if (cat.stateTimer <= 0) {
          if (dist(cat.x, cat.y, mouse.x, mouse.y) < 190 && !isMouseHidden()) {
            cat.state = 'CROUCH'
            cat.stateTimer = rand(0.24, 0.38)
            cat.crouchPhase = 0
          } else {
            cat.state = 'CHASE'
          }
        }
        return
      }

      if (cat.state === 'RAGE') {
        cat.ragePhase += dt
        cat.stateTimer -= dt
        cat.vx = 0
        cat.vy = 0
        cat.z = Math.abs(Math.sin(cat.ragePhase * 14)) * 12
        cat.angle = lerpAngle(cat.angle, Math.atan2(mouse.y - cat.y, mouse.x - cat.x), 0.25)
        cat.rageSparkAccum += dt
        if (cat.rageSparkAccum >= 0.26) {
          cat.rageSparkAccum = 0
          spawnSlash(cat.x + Math.cos(cat.angle) * 18, cat.y + Math.sin(cat.angle) * 18, cat.angle + rand(-0.4, 0.4), 16, '#ef4444')
          spawnDustBurst(cat.x, cat.y, 4, 58)
          spawnSpark(cat.x + rand(-10, 10), cat.y - 12, pickRandom(['!', '💢', '#']), '#ef4444')
        }
        updatePerchZ(cat, dt, time)
        if (cat.stateTimer <= 0) {
          enterCatGiveUp()
        }
        return
      }

      if (cat.state === 'GIVE_UP') {
        cat.z = 0
        cat.stateTimer -= dt
        const dMouseNow = dist(cat.x, cat.y, mouse.x, mouse.y)

        if (!cat.giveUpArrived) {
          cat.giveUpWalkTime += dt
          const dx = cat.giveUpSpot.x - cat.x
          const dy = cat.giveUpSpot.y - cat.y
          const d = Math.hypot(dx, dy)
          if (d < 24 || cat.giveUpWalkTime >= 1.6) {
            cat.giveUpArrived = true
            cat.vx = 0
            cat.vy = 0
          } else {
            cat.vx = lerp(cat.vx, (dx / d) * 135, 1 - Math.exp(-8 * dt))
            cat.vy = lerp(cat.vy, (dy / d) * 135, 1 - Math.exp(-8 * dt))
            moveWithBlocks(cat, dt, CAT_R, true)
            cat.angle = lerpAngle(cat.angle, Math.atan2(cat.vy, cat.vx), 0.14)
            cat.stridePhase += Math.hypot(cat.vx, cat.vy) * dt * 0.06
          }
        } else {
          cat.giveUpSulkTime += dt
          cat.vx *= 0.8
          cat.vy *= 0.8
          // Turn slightly away from the mouse while sulking
          const awayAngle = Math.atan2(cat.y - mouse.y, cat.x - mouse.x)
          cat.angle = lerpAngle(cat.angle, awayAngle, 0.06)

          cat.sighTimer -= dt
          if (cat.sighTimer <= 0) {
            cat.sighTimer = rand(1.0, 1.35)
            spawnSpark(cat.x, cat.y - 8, '...', '#94a3b8')
            spawnDustBurst(cat.x + Math.cos(cat.angle) * 14, cat.y + Math.sin(cat.angle) * 14, 1, 18)
          }

          // Provocation wake-up if mouse gets right up in the sulking cat's face
          if (cat.giveUpSulkTime >= 1.2 && dMouseNow < 52 && !isMouseHidden()) {
            spawnSpark(cat.x, cat.y - 12, '!', '#f97316')
            cat.state = 'CHASE'
            cat.missCount = 0
            cat.failChaseTimer = 0
            cat.tactic = pickRandom(['direct', 'intercept', 'flank_left', 'flank_right'])
            cat.tacticTimer = rand(1.6, 3.0)
            updatePerchZ(cat, dt, time)
            return
          }
        }

        updatePerchZ(cat, dt, time)
        if (cat.stateTimer <= 0) {
          spawnSpark(cat.x, cat.y - 10, '!', '#fbbf24')
          cat.state = 'CHASE'
          cat.missCount = 0
          cat.failChaseTimer = 0
          cat.tactic = pickRandom(['direct', 'intercept', 'flank_left', 'flank_right'])
          cat.tacticTimer = rand(1.6, 3.0)
        }
        return
      }

      if (
        cat.state === 'CHASE' ||
        cat.state === 'STALK' ||
        cat.state === 'CROUCH' ||
        cat.state === 'POUNCE' ||
        cat.state === 'SKID_RECOVER' ||
        cat.state === 'LOOK_AROUND' ||
        cat.state === 'BURROW_WATCH' ||
        cat.state === 'TO_HIDE' ||
        cat.state === 'HIDING'
      ) {
        cat.failChaseTimer += dt
      }

      if (
        (cat.state === 'CHASE' || cat.state === 'SKID_RECOVER' || cat.state === 'LOOK_AROUND') &&
        cat.failChaseTimer >= 120
      ) {
        enterCatRage()
        updatePerchZ(cat, dt, time)
        return
      }

      if (
        isMouseHidden() &&
        cat.state !== 'BURROW_WATCH' &&
        cat.state !== 'HIDING' &&
        cat.state !== 'TO_HIDE' &&
        cat.state !== 'POUNCE'
      ) {
        cat.state = 'BURROW_WATCH'
        cat.burrowMode = pickRandom(['peer_swipe', 'ambush_back_off', 'pace'])
        cat.stateTimer = rand(0.6, 1.3)
        cat.swipePhase = 0
      }

      const dMouse = dist(cat.x, cat.y, mouse.x, mouse.y)
      const angleToMouse = Math.atan2(mouse.y - cat.y, mouse.x - cat.x)

      if (cat.state === 'BURROW_WATCH') {
        cat.z = 0
        if (!isMouseHidden()) {
          cat.isCrying = false
          cat.state = 'CHASE'
          updatePerchZ(cat, dt, time)
          return
        }

        const spot = mouseHideSpot() || corners[0]
        const anchorX = spot.tuckX ?? spot.x
        const anchorY = spot.tuckY ?? spot.y
        const watchSpotX = clamp(anchorX + Math.cos(spot.peekAngle) * 58, 36, width - 36)
        const watchSpotY = clamp(anchorY + Math.sin(spot.peekAngle) * 58, 36, height - 36)

        if (cat.burrowMode === 'ambush_back_off') {
          const backX = clamp(anchorX + Math.cos(spot.peekAngle) * rand(150, 220), 48, width - 48)
          const backY = clamp(anchorY + Math.sin(spot.peekAngle) * rand(150, 220), 48, height - 48)
          cat.ambushSpot = { x: backX, y: backY, kind: 'open', rect: null }
          cat.state = 'TO_HIDE'
          cat.stateTimer = 2.4
          updatePerchZ(cat, dt, time)
          return
        }

        if (cat.burrowMode === 'pace') {
          const perp = spot.peekAngle + Math.PI * 0.5
          const paceOffset = Math.sin(time * 3.4) * 48
          const tx = watchSpotX + Math.cos(perp) * paceOffset
          const ty = watchSpotY + Math.sin(perp) * paceOffset
          const dx = tx - cat.x
          const dy = ty - cat.y
          cat.vx = lerp(cat.vx, clamp(dx * 4.5, -240, 240), 1 - Math.exp(-10 * dt))
          cat.vy = lerp(cat.vy, clamp(dy * 4.5, -240, 240), 1 - Math.exp(-10 * dt))
          cat.angle = lerpAngle(cat.angle, Math.atan2(anchorY - cat.y, anchorX - cat.x), 0.18)
          cat.stateTimer -= dt
          if (cat.stateTimer <= 0) {
            cat.swipePhase = Math.PI
            spawnSlash(anchorX, anchorY, cat.angle, 14, '#f97316')
            cat.stateTimer = rand(0.9, 1.6)
          }
        } else {
          const dx = watchSpotX - cat.x
          const dy = watchSpotY - cat.y
          const d = Math.hypot(dx, dy)
          if (d > 14) {
            cat.vx = lerp(cat.vx, (dx / d) * 320, 1 - Math.exp(-12 * dt))
            cat.vy = lerp(cat.vy, (dy / d) * 320, 1 - Math.exp(-12 * dt))
            cat.angle = lerpAngle(cat.angle, Math.atan2(dy, dx), 0.2)
          } else {
            cat.vx *= 0.78
            cat.vy *= 0.78
            cat.angle = lerpAngle(cat.angle, Math.atan2(anchorY - cat.y, anchorX - cat.x), 0.22)
            cat.stateTimer -= dt
            if (cat.stateTimer <= 0) {
              cat.swipePhase = Math.PI
              spawnSlash(anchorX, anchorY, cat.angle, 15, '#fb923c')
              cat.stateTimer = rand(0.75, 1.35)
            }
          }
        }
      } else if (cat.state === 'TO_HIDE') {
        cat.z = 0
        const dx = cat.ambushSpot.x - cat.x
        const dy = cat.ambushSpot.y - cat.y
        const d = Math.hypot(dx, dy)
        cat.stateTimer -= dt
        if (d < 18 || cat.stateTimer <= 0) {
          cat.state = 'HIDING'
          cat.stateTimer = rand(1.6, 3.6)
          cat.vx = 0
          cat.vy = 0
          cat.occluder = cat.ambushSpot.kind === 'block' ? cat.ambushSpot.rect : null
          if (cat.occluder) cat.cross = null
        } else {
          const slinkSpeed = clamp(Math.max(220, pointer.speedEnvelope * 0.5), 220, 460)
          cat.vx = lerp(cat.vx, (dx / d) * slinkSpeed, 1 - Math.exp(-9 * dt))
          cat.vy = lerp(cat.vy, (dy / d) * slinkSpeed, 1 - Math.exp(-9 * dt))
          cat.angle = lerpAngle(cat.angle, Math.atan2(dy, dx), 1 - Math.exp(-10 * dt))
        }
      } else if (cat.state === 'HIDING') {
        cat.z = 0
        cat.vx *= 0.8
        cat.vy *= 0.8
        if (cat.ambushSpot?.kind === 'block') {
          cat.x = lerp(cat.x, cat.ambushSpot.tuckX, 0.2)
          cat.y = lerp(cat.y, cat.ambushSpot.tuckY, 0.2)
          cat.angle = lerpAngle(cat.angle, cat.ambushSpot.peekAngle, 0.2)
        } else {
          cat.angle = lerpAngle(cat.angle, angleToMouse, 0.16)
        }
        cat.stateTimer -= dt
        const ambushReady = dMouse < 250 && !isMouseHidden() && cat.stateTimer < 3.2
        if (ambushReady || cat.stateTimer <= 0) {
          cat.hideCooldown = rand(4.5, 8.5)
          if (dMouse < 260 && !isMouseHidden()) {
            cat.state = 'CROUCH'
            cat.stateTimer = rand(0.24, 0.38)
            cat.crouchPhase = 0
          } else {
            cat.state = Math.random() < 0.35 ? 'STALK' : 'CHASE'
            cat.stateTimer = rand(0.8, 1.4)
          }
        }
        updatePerchZ(cat, dt, time)
        return
      } else if (cat.state === 'STALK') {
        cat.z = 0
        cat.stateTimer -= dt
        const stalkSpeed = 110
        cat.vx = lerp(cat.vx, Math.cos(angleToMouse) * stalkSpeed, 1 - Math.exp(-9 * dt))
        cat.vy = lerp(cat.vy, Math.sin(angleToMouse) * stalkSpeed, 1 - Math.exp(-9 * dt))
        cat.angle = lerpAngle(cat.angle, angleToMouse, 0.18)
        if ((dMouse < 200 && !isMouseHidden()) || cat.stateTimer <= 0) {
          if (dMouse < 245 && !isMouseHidden()) {
            cat.state = 'CROUCH'
            cat.stateTimer = rand(0.26, 0.42)
            cat.crouchPhase = 0
          } else {
            cat.state = 'CHASE'
          }
        }
      } else if (cat.state === 'CROUCH') {
        cat.z = 0
        cat.vx *= 0.75
        cat.vy *= 0.75
        cat.crouchPhase += dt
        cat.stateTimer -= dt
        cat.angle = lerpAngle(cat.angle, angleToMouse, 0.28)
        if (cat.stateTimer <= 0) {
          if (isMouseHidden()) {
            cat.state = 'BURROW_WATCH'
          } else {
            launchCatPounce()
          }
        }
      } else if (cat.state === 'POUNCE') {
        cat.pounceElapsed += dt
        const prog = clamp(cat.pounceElapsed / cat.pounceDuration, 0, 1)
        const ease = 1 - Math.pow(1 - prog, 1.45)
        cat.x = lerp(cat.pounceStart.x, cat.pounceTarget.x, ease)
        cat.y = lerp(cat.pounceStart.y, cat.pounceTarget.y, ease)
        cat.z = Math.sin(prog * Math.PI) * cat.pouncePeak
        cat.vx = (cat.pounceTarget.x - cat.pounceStart.x) / cat.pounceDuration
        cat.vy = (cat.pounceTarget.y - cat.pounceStart.y) / cat.pounceDuration
        updatePerchZ(cat, dt, time)
        if (prog >= 1) {
          resolvePounceLanding()
        }
        return
      } else if (cat.state === 'SKID_RECOVER') {
        cat.z = 0
        cat.stateTimer -= dt
        cat.vx *= Math.exp(-5.0 * dt)
        cat.vy *= Math.exp(-5.0 * dt)
        if (Math.random() < 0.35) {
          spawnDustBurst(cat.x, cat.y, 1, 32)
        }
        if (cat.stateTimer <= 0) {
          const roll = Math.random()
          if (roll < 0.24 && cat.hideCooldown <= 0) {
            enterCatHide()
          } else if (roll < 0.42) {
            cat.state = 'STALK'
            cat.stateTimer = rand(0.7, 1.3)
          } else {
            cat.state = 'CHASE'
            cat.tactic = pickRandom(['direct', 'intercept', 'flank_left', 'flank_right'])
            cat.tacticTimer = rand(1.6, 3.2)
          }
        }
      } else if (cat.state === 'LOOK_AROUND') {
        cat.z = 0
        cat.vx *= 0.8
        cat.vy *= 0.8
        cat.stateTimer -= dt
        cat.headOffsetAngle = Math.sin(time * 10) * 0.65
        if (cat.stateTimer <= 0) {
          if (Math.random() < 0.32 && cat.hideCooldown <= 0) {
            enterCatHide()
          } else {
            cat.state = 'CHASE'
            cat.tactic = pickRandom(['direct', 'intercept', 'flank_left', 'flank_right'])
            cat.tacticTimer = rand(1.6, 3.2)
          }
        }
      } else {
        cat.z = 0
        cat.tacticTimer -= dt
        if (cat.tacticTimer <= 0) {
          cat.tactic = pickRandom(['direct', 'intercept', 'flank_left', 'flank_right'])
          cat.tacticTimer = rand(1.6, 3.2)
          const roll = Math.random()
          if (roll < 0.2 && cat.hideCooldown <= 0 && pointer.speedEnvelope < 480) {
            enterCatHide()
            updatePerchZ(cat, dt, time)
            return
          }
          if (roll < 0.34 && pointer.speedEnvelope < 420) {
            cat.state = 'STALK'
            cat.stateTimer = rand(0.7, 1.3)
            updatePerchZ(cat, dt, time)
            return
          }
        }

        if (dMouse > 90 && dMouse < 235 && !isMouseHidden() && mouse.immuneTimer <= 0 && Math.random() < dt * 1.75) {
          cat.state = 'CROUCH'
          cat.stateTimer = rand(0.24, 0.38)
          cat.crouchPhase = 0
          updatePerchZ(cat, dt, time)
          return
        }

        let targetX = mouse.x
        let targetY = mouse.y
        if (cat.tactic === 'intercept') {
          targetX = clamp(mouse.x + mouse.vx * 0.22, 30, width - 30)
          targetY = clamp(mouse.y + mouse.vy * 0.22, 30, height - 30)
        } else if (cat.tactic === 'flank_left' || cat.tactic === 'flank_right') {
          const sign = cat.tactic === 'flank_left' ? -1 : 1
          const flankDist = clamp(dMouse * 0.4, 20, 95)
          const perp = angleToMouse + sign * Math.PI * 0.4
          targetX = clamp(mouse.x + Math.cos(perp) * flankDist, 30, width - 30)
          targetY = clamp(mouse.y + Math.sin(perp) * flankDist, 30, height - 30)
        }

        const dx = targetX - cat.x
        const dy = targetY - cat.y
        const d = Math.hypot(dx, dy) || 1
        const mouseSpeed = Math.hypot(mouse.vx, mouse.vy)
        const chaseSpeed = pointer.active
          ? clamp(Math.max(250, pointer.speedEnvelope * 0.78, mouseSpeed * 1.04), 250, 820)
          : clamp(Math.max(235, mouseSpeed * 1.05), 235, 420)
        const chaseLerp = 1 - Math.exp(-9 * dt)
        cat.vx = lerp(cat.vx, (dx / d) * chaseSpeed, chaseLerp)
        cat.vy = lerp(cat.vy, (dy / d) * chaseSpeed, chaseLerp)
      }

      if (cat.occluder) {
        cat.x = clamp(cat.x + cat.vx * dt, 34, width - 34)
        cat.y = clamp(cat.y + cat.vy * dt, 34, height - 34)
      } else {
        moveWithBlocks(cat, dt, CAT_R, true)
      }
      updatePerchZ(cat, dt, time)

      const spd = Math.hypot(cat.vx, cat.vy)
      if (spd > 20 && cat.state !== 'BURROW_WATCH' && cat.state !== 'SKID_RECOVER') {
        cat.angle = lerpAngle(cat.angle, Math.atan2(cat.vy, cat.vx), 1 - Math.exp(-10 * dt))
        cat.stridePhase += Math.min(spd, 900) * dt * 0.06
      }

      if (spd > 140 && (cat.state === 'CHASE' || cat.state === 'TO_HIDE')) {
        cat.pawTimer += dt
        if (cat.pawTimer >= 0.1) {
          cat.pawTimer = 0
          const side = Math.random() < 0.5 ? -6 : 6
          pushParticle({
            type: 'paw',
            x: cat.x - Math.sin(cat.angle) * side,
            y: cat.y - cat.perchZ + Math.cos(cat.angle) * side,
            angle: cat.angle,
            age: 0,
            maxAge: 1.3,
          })
        }
      }

      if (spd > 540) {
        cat.streakTimer += dt
        if (cat.streakTimer >= 0.025) {
          cat.streakTimer = 0
          pushParticle({
            type: 'streak',
            x: cat.x,
            y: cat.y - cat.perchZ + rand(-6, 6),
            angle: cat.angle,
            length: clamp(spd * 0.036, 22, 75),
            width: 1.9,
            color: 'rgba(56, 189, 248, 0.5)',
            age: 0,
            maxAge: 0.16,
          })
        }
      }
    }

    function updateDoors(dt) {
      const k = 1 - Math.exp(-12 * dt)
      for (const [key, anim] of doorAnims) {
        anim.open = lerp(anim.open, anim.target, k)
        if (anim.target === 0 && anim.open < 0.02) {
          doorAnims.delete(key)
        }
      }
    }

    function updateParticles(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.age += dt
        if (p.age >= p.maxAge) {
          particles.splice(i, 1)
          continue
        }
        if (p.type === 'tear') {
          p.vy += 170 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          if (p.y >= p.floorY) {
            p.type = 'ripple'
            p.y = p.floorY
            p.vx = 0
            p.vy = 0
            p.age = 0
            p.maxAge = 0.48
          }
        } else if (p.vx !== undefined && p.vy !== undefined) {
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vx *= Math.exp(-3.5 * dt)
          p.vy *= Math.exp(-3.5 * dt)
        }
      }
    }

    let rafId = 0
    let lastTimestamp = performance.now()

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000))
      lastTimestamp = now
      const time = now / 1000

      blockRefreshTimer += dt
      if (blockRefreshTimer >= 0.3) {
        blockRefreshTimer = 0
        refreshBlocks()
      }

      if (now - pointer.lastMoveAt > 35) {
        pointer.vx *= Math.exp(-14 * dt)
        pointer.vy *= Math.exp(-14 * dt)
        pointer.speed = Math.hypot(pointer.vx, pointer.vy)
      }
      pointer.speedEnvelope = Math.max(pointer.speed, pointer.speedEnvelope * Math.exp(-5.5 * dt))

      updateMouse(dt, time)
      updateCat(dt, time)
      updateDoors(dt)
      updateParticles(dt)

      ctx.clearRect(0, 0, width, height)

      const isCornerHide = mouse.state === 'HIDING_IN_CORNER' && mouse.targetCorner?.kind === 'corner'
      drawCornerBurrows(ctx, corners, time, isCornerHide ? mouse.targetCorner.id : null)
      if (mouse.state === 'HIDING_IN_CORNER' && mouse.targetCorner?.kind === 'block') {
        drawActiveBlockEdge(ctx, mouse.targetCorner, time)
      }

      for (const anim of doorAnims.values()) {
        drawDoor(ctx, anim.door, anim.open)
      }
      drawDoorHint(ctx, mouse.hintDoor, mouse.dwell, time)
      if (mouse.state === 'IN_BLOCK') {
        drawRustle(ctx, mouse.x, mouse.y, time)
      }

      drawParticles(ctx, particles)

      const renderMouse = () => {
        if (mouse.state === 'IN_BLOCK') return
        const crossMode = mouse.cross?.mode
        const squeezeOcc =
          crossMode === 'squeeze_in' || crossMode === 'under' || crossMode === 'squeeze_out'
            ? mouse.cross.rect
            : null
        const tunnelOcc =
          (mouse.state === 'OPENING_DOOR' || mouse.state === 'EXITING_DOOR') && mouse.tunnel
            ? mouse.tunnel.rect
            : null
        const occ = mouse.occluder || squeezeOcc || tunnelOcc
        if (occ) {
          drawOccluded(ctx, occ, width, height, () => drawMouse(ctx, mouse, cat, time))
        } else {
          drawMouse(ctx, mouse, cat, time)
        }
      }

      const renderCat = () => {
        const crossMode = cat.cross?.mode
        const squeezeOcc =
          crossMode === 'squeeze_in' || crossMode === 'under' || crossMode === 'squeeze_out'
            ? cat.cross.rect
            : null
        const occ = cat.occluder || squeezeOcc
        if (occ) {
          drawOccluded(ctx, occ, width, height, () => drawCat(ctx, cat, mouse, time))
        } else {
          drawCat(ctx, cat, mouse, time)
        }
      }

      if (mouse.state === 'CAUGHT' || cat.state === 'POUNCE' || mouse.y < cat.y) {
        renderMouse()
        renderCat()
      } else {
        renderCat()
        renderMouse()
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', resizeCanvas)
      window.removeEventListener('orientationchange', resizeCanvas)
      window.visualViewport?.removeEventListener('resize', resizeCanvas)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('mousemove', onMouseMove)
      document.documentElement.removeEventListener('mouseleave', onDocMouseLeave)
      window.removeEventListener('mouseout', onWindowMouseOut)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [obstacleRef])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[15] pointer-events-none w-full h-full"
      aria-hidden="true"
    />
  )
}
