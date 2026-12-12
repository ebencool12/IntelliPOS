import { getContrastTextColor, getReadableColor, getHarmonizedInk, getHarmonizedMuted, getHarmonizedSurface } from './theme.js'

function money(n, currency = 'GHS') {
  const sym = (currency === 'GHS' || currency === 'USD' || currency === 'GH₵') ? 'GH₵' : currency
  return `${sym} ${Number(n || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export const RECEIPT_FONTS = {
  sans: {
    id: 'sans',
    name: 'Modern Sans',
    stack: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    sample: 'Crisp, contemporary digital POS style',
  },
  mono: {
    id: 'mono',
    name: 'Thermal Mono',
    stack: '"Courier New", Courier, "SF Mono", Monaco, Consolas, monospace',
    sample: 'Traditional POS register receipt feel',
  },
  serif: {
    id: 'serif',
    name: 'Executive Serif',
    stack: '"Georgia", "Times New Roman", Times, serif',
    sample: 'Luxury boutique & dining sophistication',
  },
  condensed: {
    id: 'condensed',
    name: 'Compact Condensed',
    stack: '"Arial Narrow", "Helvetica Neue Condensed", "Roboto Condensed", sans-serif',
    sample: 'Dense space-saving layout for long orders',
  },
}

function printHtmlDocument(title, bodyHtml, options = {}) {
  const {
    fontFamily = '"Segoe UI", Tahoma, sans-serif',
    primaryColor = '#006994',
    accentColor = '#0ea5e9',
    maxWidth = '380px',
  } = options

  const heroTextColor = getContrastTextColor(primaryColor)
  const badgeTextColor = getContrastTextColor(accentColor)
  const storeTextColor = getReadableColor(primaryColor, false)
  const bodyInk = getHarmonizedInk(primaryColor, 10)
  const mutedInk = getHarmonizedMuted(primaryColor, 40)
  const lineBorder = getHarmonizedSurface(primaryColor, 84)
  const rowBg = getHarmonizedSurface(primaryColor, 96)

  const existing = document.getElementById('intellipos-print-frame')
  if (existing) existing.remove()

  const iframe = document.createElement('iframe')
  iframe.id = 'intellipos-print-frame'
  iframe.setAttribute('title', title)
  Object.assign(iframe.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
  })
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc) {
    iframe.remove()
    return
  }

  doc.open()
  doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      @page { margin: 10mm; size: auto; }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #fff;
        color: ${bodyInk};
        font-family: ${fontFamily};
        font-size: 13px;
        line-height: 1.45;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .sheet { max-width: ${maxWidth}; margin: 0 auto; }
      .center { text-align: center; }
      .store-logo {
        max-height: 48px;
        max-width: 140px;
        object-fit: contain;
        margin: 0 auto 6px;
        display: block;
      }
      .store-name {
        font-size: 20px;
        font-weight: 800;
        margin: 0 0 4px;
        color: ${storeTextColor};
        letter-spacing: -0.02em;
      }
      .muted { color: ${mutedInk}; }
      .hero {
        background: ${primaryColor};
        color: ${heroTextColor};
        border-radius: 12px;
        padding: 12px 14px;
        margin: 12px 0;
        text-align: center;
      }
      .hero .label {
        font-family: monospace;
        font-size: 11px;
        opacity: 0.88;
        letter-spacing: 0.05em;
      }
      .hero .total {
        font-size: 26px;
        font-weight: 800;
        margin: 3px 0;
      }
      .hero .meta {
        font-size: 11px;
        opacity: 0.92;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .hero .badge {
        background: ${accentColor};
        color: ${badgeTextColor};
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        display: inline-block;
      }
      .void {
        background: #fef2f2;
        color: #b42318;
        border-radius: 10px;
        padding: 8px 10px;
        margin-bottom: 12px;
      }
      h3 {
        margin: 12px 0 6px;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: ${mutedInk};
      }
      .row {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        background: ${rowBg};
        border-radius: 8px;
        padding: 7px 9px;
        margin-bottom: 5px;
      }
      .totals { margin-top: 10px; }
      .totals .line {
        display: flex;
        justify-content: space-between;
        padding: 3px 0;
      }
      .totals .line.strong {
        font-weight: 800;
        font-size: 14px;
        border-top: 1px dashed ${lineBorder};
        padding-top: 5px;
        margin-top: 5px;
        color: ${storeTextColor};
      }
      .footer {
        border-top: 1px solid ${lineBorder};
        margin-top: 14px;
        padding-top: 10px;
        text-align: center;
        color: ${mutedInk};
        font-size: 11px;
      }
    </style>
  </head>
  <body>
    <div class="sheet">${bodyHtml}</div>
  </body>
</html>`)
  doc.close()

  const win = iframe.contentWindow
  setTimeout(() => {
    try {
      win.focus()
      win.print()
    } finally {
      setTimeout(() => iframe.remove(), 800)
    }
  }, 250)
}

/** Print a sale receipt only (respects store receipt settings). */
export function printSaleReceipt(sale, store = {}, currency = 'GHS') {
  if (!sale) return

  const storeName = store.store_name || 'IntelliPOS'
  const is58mm = store.paper_width === '58mm'
  const maxWidth = is58mm ? '280px' : '380px'
  const showCashier = store.print_cashier_name !== 'false'
  const showTax = store.print_tax_breakdown !== 'false'

  // Extract font, colors, and logo from store settings
  let cachedTheme = null
  try {
    const raw = localStorage.getItem('intellipos_cached_theme')
    if (raw) cachedTheme = JSON.parse(raw)
  } catch {}

  const fontKey = store.receipt_font || 'sans'
  const fontObj = RECEIPT_FONTS[fontKey] || RECEIPT_FONTS.sans
  const receiptColor = store.receipt_color || store.brand_primary || cachedTheme?.primary || '#006994'
  const receiptAccent = store.receipt_accent_color || store.brand_accent || cachedTheme?.accent || '#0ea5e9'
  const showLogo = store.receipt_show_logo !== 'false' && Boolean(store.store_logo || cachedTheme?.store_logo)

  const items = (sale.items || [])
    .map(
      (item) => `
      <div class="row">
        <span>${escapeHtml(item.product_name)} × ${item.qty}</span>
        <strong>${money(item.line_total, currency)}</strong>
      </div>`
    )
    .join('')

  const payments = (sale.payments || [])
    .map((p) => {
      const bits = [p.status]
      if (p.provider_ref) bits.push(p.provider_ref)
      if (p.phone) bits.push(p.phone)
      if (p.change_due != null) bits.push(`Change ${money(p.change_due, currency)}`)
      const methodLabel =
        p.method === 'MANUAL_MOMO'
          ? 'Mobile Money (Direct)'
          : p.method === 'MOMO'
          ? 'Mobile Money (Paystack)'
          : p.method === 'CASH'
          ? 'Cash'
          : p.method
      return `
      <div class="row" style="display:block">
        <div style="display:flex;justify-content:space-between;font-weight:700">
          <span>${escapeHtml(methodLabel)}</span>
          <span>${money(p.amount, currency)}</span>
        </div>
        <div class="muted" style="font-size:10px;margin-top:2px">${escapeHtml(bits.join(' · '))}</div>
      </div>`
    })
    .join('')

  const customer = [sale.customer_phone, sale.customer_email].filter(Boolean).join(' · ')

  const html = `
    <div class="center" style="margin-bottom:10px">
      ${showLogo ? `<img src="${store.store_logo}" class="store-logo" alt="Logo" />` : ''}
      <div class="store-name">${escapeHtml(storeName)}</div>
      ${store.branch_name ? `<div class="muted" style="font-weight:600;font-size:11px">${escapeHtml(store.branch_name)}</div>` : ''}
      <div class="muted" style="font-size:11px">${escapeHtml(store.store_address || '')}</div>
      <div class="muted" style="font-size:11px">${escapeHtml(store.store_phone || '')}</div>
      ${store.tin_number ? `<div class="muted" style="font-size:10px;font-family:monospace">TIN: ${escapeHtml(store.tin_number)}</div>` : ''}
    </div>

    <div class="hero" style="padding:10px 12px;margin:10px 0">
      <div class="label">${escapeHtml(sale.receipt_no)}</div>
      <div class="total" style="font-size:${is58mm ? '22px' : '26px'}">${money(sale.total, currency)}</div>
      <div class="meta">
        <span class="badge">${escapeHtml(sale.status)}</span>
        ${showCashier && sale.cashier_name ? `<span>Cashier: ${escapeHtml(sale.cashier_name)}</span>` : ''}
      </div>
      <div class="meta" style="font-size:10px;opacity:0.85;margin-top:2px">${escapeHtml(new Date(sale.created_at).toLocaleString())}</div>
    </div>

    ${
      sale.status === 'VOIDED'
        ? `<div class="void">Void reason: ${escapeHtml(sale.void_reason || '—')}</div>`
        : ''
    }

    <h3>Items Purchased</h3>
    ${items || '<div class="muted">No items</div>'}

    <div class="totals" style="margin-top:8px;font-size:12px">
      <div class="line"><span>Subtotal</span><span>${money(sale.subtotal, currency)}</span></div>
      ${sale.discount > 0 ? `<div class="line" style="color:#b42318"><span>Discount</span><span>-${money(sale.discount, currency)}</span></div>` : ''}
      ${showTax ? `<div class="line"><span>Tax / VAT</span><span>${money(sale.tax, currency)}</span></div>` : ''}
      <div class="line strong">
        <span>Total Paid</span>
        <span>${money(sale.total, currency)}</span>
      </div>
    </div>

    <h3>Payment Breakdown</h3>
    ${payments || '<div class="muted">No payments</div>'}

    ${customer ? `<div class="muted" style="margin-top:8px;font-size:11px">Customer: ${escapeHtml(customer)}</div>` : ''}

    ${store.receipt_policy ? `<div style="font-size:10px;color:#5b6b62;margin-top:10px;text-align:center;font-style:italic;line-height:1.3">${escapeHtml(store.receipt_policy)}</div>` : ''}

    <div class="footer" style="margin-top:10px;padding-top:8px;font-size:11px">
      ${escapeHtml(store.receipt_footer || 'Thank you for your purchase!')}
    </div>
  `

  printHtmlDocument(`${sale.receipt_no} — ${storeName}`, html, {
    fontFamily: fontObj.stack,
    primaryColor: receiptColor,
    accentColor: receiptAccent,
    maxWidth,
  })
}

/** Generic helper still used by End-of-day if needed. */
export function printElement(elementId, { title = 'Print', maxWidth = '720px' } = {}) {
  const el = document.getElementById(elementId)
  if (!el) return

  const existing = document.getElementById('intellipos-print-frame')
  if (existing) existing.remove()

  const iframe = document.createElement('iframe')
  iframe.id = 'intellipos-print-frame'
  Object.assign(iframe.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
  })
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc) {
    iframe.remove()
    return
  }

  doc.open()
  doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      @page { margin: 12mm; }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      body {
        margin: 0;
        font-family: "Segoe UI", Tahoma, sans-serif;
        color: #06283d;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .sheet { max-width: ${maxWidth}; margin: 0 auto; }
    </style>
  </head>
  <body><div class="sheet">${el.innerHTML}</div></body>
</html>`)
  doc.close()

  setTimeout(() => {
    try {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
    } finally {
      setTimeout(() => iframe.remove(), 800)
    }
  }, 250)
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
