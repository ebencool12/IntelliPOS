import { useEffect, useRef, useState } from 'react'
import { Printer, RotateCw, ShieldCheck, Sparkles } from 'lucide-react'
import { RECEIPT_FONTS } from '../lib/print'
import { getContrastTextColor, getReadableColor } from '../lib/theme'
import { playPrintSound } from '../lib/sound'

function formatMoney(n, currency = 'GHS') {
  const sym = currency === 'GHS' || currency === 'USD' || currency === 'GH₵' ? 'GH₵' : currency
  return `${sym} ${Number(n || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

const BARCODE_WEIGHTS = [2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 2, 1, 3, 1, 2, 1, 2, 1, 3, 1, 2]

/**
 * Interactive 3D Thermal Printer & Receipt Stage.
 * Renders an extruded 3D thermal receipt with live pointer tilt, specular glare,
 * front/back 3D flip, and replayable thermal print-head animation.
 */
export default function Receipt3DStage({
  sale,
  store = {},
  currency = 'GHS',
  printTrigger = 0,
  compact = false,
  showControls = true,
}) {
  const [isPrinting, setIsPrinting] = useState(true)
  const [isFlipped, setIsFlipped] = useState(false)
  const [isFloating, setIsFloating] = useState(true)
  const [animKey, setAnimKey] = useState(1)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30, hovering: false })
  const prevPrintTriggerRef = useRef(printTrigger)

  const saleKey = sale?.id || sale?.receipt_no || 'preview'

  useEffect(() => {
    const triggeredByPrint = printTrigger !== prevPrintTriggerRef.current && printTrigger > 0
    prevPrintTriggerRef.current = printTrigger

    setIsFlipped(false)
    setIsPrinting(true)
    setAnimKey((k) => k + 1)

    if (triggeredByPrint) {
      playPrintSound()
    }

    const timer = setTimeout(() => {
      setIsPrinting(false)
    }, 1300)

    return () => clearTimeout(timer)
  }, [saleKey, printTrigger])

  if (!sale) return null

  const storeName = store.store_name || 'IntelliPOS Retail'
  const is58mm = store.paper_width === '58mm'
  const showCashier = store.print_cashier_name !== 'false'
  const showTax = store.print_tax_breakdown !== 'false'
  const showLogo = store.receipt_show_logo !== 'false' && Boolean(store.store_logo)

  const fontKey = store.receipt_font || 'sans'
  const fontObj = RECEIPT_FONTS[fontKey] || RECEIPT_FONTS.sans
  const primaryColor = store.receipt_color || store.brand_primary || '#006994'
  const accentColor = store.receipt_accent_color || store.brand_accent || '#0ea5e9'
  const heroTextColor = getContrastTextColor(primaryColor)
  const badgeTextColor = getContrastTextColor(accentColor)
  const readableStoreColor = getReadableColor(primaryColor, false)

  const maxPaperWidth = compact
    ? is58mm ? '235px' : '270px'
    : is58mm ? '265px' : '320px'

  function handleMouseMove(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
    const rx = Number((-ny * 13).toFixed(2))
    const ry = Number((nx * 15).toFixed(2))
    const gx = Math.round(((e.clientX - rect.left) / rect.width) * 100)
    const gy = Math.round(((e.clientY - rect.top) / rect.height) * 100)
    setTilt({ rx, ry, gx, gy, hovering: true })
  }

  function handleMouseLeave() {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30, hovering: false })
  }

  function handleReplayPrint() {
    setIsFlipped(false)
    setIsPrinting(true)
    setAnimKey((k) => k + 1)
    playPrintSound()
    setTimeout(() => {
      setIsPrinting(false)
    }, 1300)
  }

  const dynamicShadow = tilt.hovering
    ? `${(-tilt.ry * 1.4).toFixed(1)}px ${(18 + tilt.rx * 1.1).toFixed(1)}px 36px rgba(0, 75, 107, 0.24)`
    : '0 20px 36px -12px rgba(0, 75, 107, 0.22)'

  const cardTransform = tilt.hovering
    ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(14px)`
    : undefined

  const customerContact = [sale.customer_phone, sale.customer_email].filter(Boolean).join(' · ')

  return (
    <div className="receipt-3d-scene w-full flex flex-col items-center select-none">
      {/* 3D Thermal Printer Head Unit */}
      <div
        className="receipt-3d-printer w-full px-4 pt-3 pb-2.5"
        style={{ maxWidth: compact ? '305px' : '360px' }}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#006994] text-white shadow-2xs">
              <Printer size={11} />
            </span>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#06283d]">
              IntelliPOS Thermal {is58mm ? '58mm' : '80mm'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-full bg-white/85 px-2 py-0.5 border border-[#b8d8eb]">
            <span
              className={`h-2 w-2 rounded-full ${isPrinting ? 'bg-sky-500 animate-ping' : 'bg-emerald-500'
                }`}
            />
            <span className="text-[9px] font-bold uppercase tracking-wide text-[#004b6b]">
              {isPrinting ? 'Printing…' : 'Ready'}
            </span>
          </div>
        </div>

        {/* Recessed Paper Slot + Sweeping Thermal Laser */}
        <div className="receipt-3d-slot">
          {isPrinting && <div className="receipt-printhead-beam" />}
        </div>
      </div>

      {/* Extrusion Clip Wrapper (prevents left/right/bottom clipping during 3D tilt & flip) */}
      <div className={`receipt-3d-extrude-wrapper w-full flex justify-center ${isPrinting ? 'is-printing' : ''}`}>
        <div
          key={animKey}
          className={`receipt-3d-card-stage w-full flex justify-center ${isPrinting ? 'receipt-3d-extruding' : ''}`}
          style={{ maxWidth: maxPaperWidth }}
        >
          <div
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onClick={() => setIsFlipped((f) => !f)}
            title="Move mouse to tilt in 3D • Click to flip front/back"
            className={`receipt-3d-card w-full cursor-pointer ${!isPrinting && isFloating && !tilt.hovering ? 'receipt-3d-floating' : ''
              }`}
            style={{
              transform: cardTransform,
              '--glare-x': `${tilt.gx}%`,
              '--glare-y': `${tilt.gy}%`,
            }}
          >
            <div className={`receipt-3d-flipper w-full ${isFlipped ? 'is-flipped' : ''}`}>
              {/* FRONT FACE: Thermal Paper Receipt */}
              <div
                className={`receipt-3d-face receipt-paper-surface receipt-serrated-bottom rounded-t-md rounded-b-xs p-4 space-y-2.5 text-xs relative ${
                  isFlipped ? 'receipt-3d-face-hidden' : 'receipt-3d-face-visible z-10'
                }`}
                style={{
                  fontFamily: fontObj.stack,
                  boxShadow: dynamicShadow,
                }}
              >
                {/* Top Feed Shadow */}
                <div
                  className="pointer-events-none absolute top-0 left-0 right-0 h-3"
                  style={{
                    background: 'linear-gradient(180deg, rgba(6, 40, 61, 0.14) 0%, transparent 100%)',
                  }}
                />

                {/* Specular Glare Sheen */}
                <div className="receipt-3d-glare" />

                {/* Store Header */}
                <div className="text-center space-y-0.5 pt-0.5">
                  {showLogo && (
                    <img
                      src={store.store_logo}
                      alt="Store Logo"
                      className="max-h-10 max-w-[110px] object-contain mx-auto mb-1"
                    />
                  )}
                  <div
                    className="font-extrabold text-sm tracking-tight"
                    style={{ color: readableStoreColor }}
                  >
                    {storeName}
                  </div>
                  {store.branch_name && (
                    <div className="text-[10px] font-semibold text-[#4a6b82]">{store.branch_name}</div>
                  )}
                  <div className="text-[10px] text-[#4a6b82]">
                    {store.store_address || 'Accra, Ghana'}
                  </div>
                  <div className="text-[10px] text-[#4a6b82]">
                    {store.store_phone || '+233 24 123 4567'}
                  </div>
                  {store.tin_number && (
                    <div className="text-[9px] font-mono text-[#4a6b82]">TIN: {store.tin_number}</div>
                  )}
                </div>

                {/* Elevated 3D Hero Total Card */}
                <div
                  className="receipt-3d-pop rounded-xl p-2.5 text-center shadow-md"
                  style={{
                    backgroundColor: primaryColor,
                    color: heroTextColor,
                  }}
                >
                  <div className="text-[9px] font-mono opacity-90 tracking-wider">
                    {sale.receipt_no || 'REC-DEMO-001'}
                  </div>
                  <div className="font-display text-xl font-extrabold my-0.5">
                    {formatMoney(sale.total, currency)}
                  </div>
                  <div className="text-[9px] flex items-center justify-center gap-1.5 flex-wrap opacity-95 mt-0.5">
                    <span
                      className="px-2 py-0.5 rounded-full text-[8px] font-bold shadow-xs"
                      style={{
                        backgroundColor: accentColor,
                        color: badgeTextColor,
                      }}
                    >
                      {sale.status || 'PAID'}
                    </span>
                    {showCashier && sale.cashier_name && (
                      <span>· Cashier: {sale.cashier_name}</span>
                    )}
                  </div>
                  <div className="text-[9px] opacity-80 mt-0.5">
                    {sale.created_at ? new Date(sale.created_at).toLocaleString() : new Date().toLocaleString()}
                  </div>
                </div>

                {/* Void Warning Banner */}
                {sale.status === 'VOIDED' && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[10px] text-rose-800 font-semibold">
                    Void Reason: {sale.void_reason || 'Administrative void'}
                  </div>
                )}

                {/* Items List */}
                <div className="space-y-1 text-[10.5px] border-b border-dashed border-[#cfe4f2] pb-2">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#4a6b82] mb-1">
                    Items Purchased
                  </div>
                  {(sale.items || []).map((item, idx) => (
                    <div
                      key={item.id || `${item.product_name}-${idx}`}
                      className="flex justify-between gap-2 rounded-md bg-[#f5faff] px-2 py-1"
                    >
                      <span className="truncate">
                        {item.product_name} <span className="text-[#4a6b82]">× {item.qty}</span>
                      </span>
                      <span className="font-bold shrink-0">
                        {formatMoney(item.line_total, currency)}
                      </span>
                    </div>
                  ))}
                  {(!sale.items || sale.items.length === 0) && (
                    <div className="text-[10px] text-[#4a6b82]">No items</div>
                  )}
                </div>

                {/* Totals */}
                <div className="space-y-0.5 text-[10.5px] border-b border-dashed border-[#cfe4f2] pb-2">
                  <div className="flex justify-between text-[#4a6b82]">
                    <span>Subtotal</span>
                    <span>{formatMoney(sale.subtotal ?? sale.total, currency)}</span>
                  </div>
                  {Number(sale.discount) > 0 && (
                    <div className="flex justify-between text-rose-600 font-semibold">
                      <span>Discount</span>
                      <span>-{formatMoney(sale.discount, currency)}</span>
                    </div>
                  )}
                  {showTax && (
                    <div className="flex justify-between text-[#4a6b82]">
                      <span>Tax / VAT</span>
                      <span>{formatMoney(sale.tax || 0, currency)}</span>
                    </div>
                  )}
                  <div
                    className="receipt-3d-pop-sm flex justify-between font-extrabold text-xs pt-1"
                    style={{ color: readableStoreColor }}
                  >
                    <span>Total Paid</span>
                    <span>{formatMoney(sale.total, currency)}</span>
                  </div>
                </div>

                {/* Payment Breakdown */}
                {sale.payments && sale.payments.length > 0 && (
                  <div className="space-y-1 text-[10px]">
                    {sale.payments.map((p, idx) => {
                      const methodLabel =
                        p.method === 'MANUAL_MOMO'
                          ? 'Mobile Money (Direct)'
                          : p.method === 'MOMO'
                            ? 'Mobile Money (Paystack)'
                            : p.method === 'CASH'
                              ? 'Cash'
                              : p.method
                      return (
                        <div
                          key={p.id || idx}
                          className="flex justify-between items-center text-[#06283d] bg-[#f5faff] rounded-md px-2 py-1"
                        >
                          <span className="font-semibold">{methodLabel}</span>
                          <span className="font-mono font-bold">
                            {formatMoney(p.amount, currency)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}

                {customerContact && (
                  <div className="text-[9.5px] text-[#4a6b82] text-center">
                    Customer: {customerContact}
                  </div>
                )}

                {store.receipt_policy && (
                  <div className="text-[9px] text-[#4a6b82] text-center italic leading-tight">
                    {store.receipt_policy}
                  </div>
                )}

                {/* Footer & Decorative Thermal Barcode */}
                <div className="pt-1.5 border-t border-dashed border-[#cfe4f2] text-center space-y-1.5">
                  <div className="text-[10px] font-semibold text-[#4a6b82]">
                    {store.receipt_footer || 'Thank you for shopping with us!'}
                  </div>
                  <div className="flex items-end justify-center gap-[1.5px] h-6 opacity-75 px-3" aria-hidden="true">
                    {BARCODE_WEIGHTS.map((w, i) => (
                      <span
                        key={i}
                        className="bg-[#06283d] rounded-[0.5px]"
                        style={{
                          width: `${w}px`,
                          height: i % 4 === 0 ? '24px' : '18px',
                        }}
                      />
                    ))}
                  </div>
                  <div className="text-[8.5px] font-mono tracking-widest text-[#4a6b82]">
                    *{sale.receipt_no || 'REC-DEMO-001'}*
                  </div>
                  <div className="pt-1 flex flex-col items-center gap-1">
                    <div
                      className="receipt-3d-pop-sm mx-auto h-9 w-9 rounded-xl flex items-center justify-center shadow-sm ring-2 ring-[#e6f4fa]"
                      style={{
                        backgroundColor: primaryColor,
                        color: heroTextColor,
                      }}
                    >
                      <ShieldCheck size={18} />
                    </div>
                    <span
                      className="text-[8.5px] font-extrabold uppercase tracking-[0.14em]"
                      style={{ color: readableStoreColor }}
                    >
                      Verified Receipt
                    </span>
                  </div>
                </div>
              </div>

              {/* BACK FACE: Sea Blue & White Authenticity Seal */}
              <div
                className={`receipt-3d-back receipt-serrated-bottom rounded-t-md rounded-b-xs p-5 flex flex-col justify-between text-center border border-[#b8d8eb] ${
                  isFlipped ? 'receipt-3d-face-visible z-10' : 'receipt-3d-face-hidden'
                }`}
                style={{
                  background: 'linear-gradient(155deg, #ffffff 0%, #e8f4fc 48%, #d4ecf9 100%)',
                  color: '#06283d',
                  boxShadow: dynamicShadow,
                  fontFamily: fontObj.stack,
                }}
              >
                <div className="receipt-3d-glare" />

                <div className="space-y-2 pt-2">
                  <div className="receipt-3d-pop mx-auto h-12 w-12 rounded-2xl bg-[#006994] text-white flex items-center justify-center shadow-lg ring-4 ring-white/60">
                    <ShieldCheck size={24} />
                  </div>
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#006994]">
                    Verified Digital Receipt
                  </div>
                  <div className="font-display text-sm font-extrabold text-[#06283d]">
                    {storeName}
                  </div>
                  {store.branch_name && (
                    <div className="text-[10px] font-semibold text-[#4a6b82]">
                      {store.branch_name}
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-white/90 border border-[#cfe4f2] p-3 space-y-1.5 text-[10px] shadow-xs">
                  <div className="flex justify-between">
                    <span className="text-[#4a6b82]">Serial</span>
                    <span className="font-mono font-bold text-[#06283d]">
                      {sale.receipt_no || 'REC-DEMO-001'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4a6b82]">Issued</span>
                    <span className="font-semibold text-[#06283d]">
                      {sale.created_at
                        ? new Date(sale.created_at).toLocaleDateString()
                        : new Date().toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4a6b82]">Status</span>
                    <span className="font-bold text-[#006994]">{sale.status || 'PAID'}</span>
                  </div>
                </div>

                <div className="space-y-2 pb-1">
                  <p className="text-[9.5px] text-[#4a6b82] leading-relaxed italic">
                    {store.receipt_policy ||
                      'Items returned within 7 days in original condition are eligible for exchange with receipt.'}
                  </p>
                  <div className="inline-flex items-center gap-1 rounded-full bg-[#006994]/10 border border-[#006994]/20 px-2.5 py-1 text-[9.5px] font-bold text-[#006994]">
                    <RotateCw size={10} />
                    <span>Tap Flip 3D to view front</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3D Interactive Controls Toolbar */}
      {showControls && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={handleReplayPrint}
            className="inline-flex items-center gap-1 rounded-full border border-[#cfe4f2] bg-white px-3 py-1 text-[11px] font-bold text-[#006994] hover:bg-[#e8f4fc] shadow-2xs transition cursor-pointer"
          >
            <Printer size={12} />
            <span>Replay 3D Print</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFlipped((f) => !f)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold shadow-2xs transition cursor-pointer ${isFlipped
              ? 'border-[#006994] bg-[#006994] text-white'
              : 'border-[#cfe4f2] bg-white text-[#006994] hover:bg-[#e8f4fc]'
              }`}
          >
            <RotateCw size={12} />
            <span>{isFlipped ? 'Show Front' : 'Flip 3D'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFloating((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold shadow-2xs transition cursor-pointer ${isFloating
              ? 'border-[#0ea5e9] bg-[#e6f4fa] text-[#004b6b]'
              : 'border-[#cfe4f2] bg-white text-[#4a6b82] hover:bg-[#e8f4fc]'
              }`}
          >
            <Sparkles size={12} />
            <span>Float 3D: {isFloating ? 'On' : 'Off'}</span>
          </button>
        </div>
      )}
    </div>
  )
}
