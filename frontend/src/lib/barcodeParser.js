import { api } from './api'

/**
 * Normalizes scanned code from hardware scanners or camera QR decoders.
 * Handles AIM symobology prefixes (e.g., `]C1`, `]e0`), JSON payloads,
 * URL strings, and whitespace/control characters.
 */
export function parseScannedCode(raw) {
  if (!raw || typeof raw !== 'string') return ''

  let text = raw.trim()

  // Remove common AIM code identifier prefixes (e.g., ]C1, ]e0, ]d2, etc.)
  if (/^\][a-zA-Z0-9]{2}/.test(text)) {
    text = text.substring(3).trim()
  }

  // Attempt JSON parsing (e.g., QR code containing JSON data)
  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const parsed = JSON.parse(text)
      if (parsed.sku) return String(parsed.sku).trim()
      if (parsed.barcode) return String(parsed.barcode).trim()
      if (parsed.id) return String(parsed.id).trim()
      if (parsed.code) return String(parsed.code).trim()
    } catch {
      // Fallback to raw text
    }
  }

  // Attempt URL parameter or path extraction (e.g., https://pos.../products/RICE-5KG or ?sku=RICE-5KG)
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text)
      const skuParam = url.searchParams.get('sku') || url.searchParams.get('barcode') || url.searchParams.get('code')
      if (skuParam) return skuParam.trim()

      const segments = url.pathname.split('/').filter(Boolean)
      if (segments.length > 0) {
        return segments[segments.length - 1].trim()
      }
    } catch {
      // Fallback
    }
  }

  // Remove common prefix tags (e.g., SKU:RICE-5KG or BARCODE:12345)
  if (/^(sku|barcode|item|code):\s*/i.test(text)) {
    text = text.replace(/^(sku|barcode|item|code):\s*/i, '').trim()
  }

  return text
}

/**
 * Searches local products cache first, then calls the backend scan API.
 * Returns { product, foundInBranch, initialMatch }
 */
export async function lookupProductByScan(rawCode, localProducts = []) {
  const code = parseScannedCode(rawCode)
  if (!code) throw new Error('Empty barcode')

  const upperCode = code.toUpperCase()

  // 1. Check local products list first (super fast instantaneous match)
  if (Array.isArray(localProducts) && localProducts.length > 0) {
    const localMatch = localProducts.find((p) => {
      if (!p) return false
      const pSku = (p.sku || '').toUpperCase()
      const pBarcode = (p.barcode || '').trim()
      return pSku === upperCode || pBarcode === code || pBarcode.toUpperCase() === upperCode || p.id === code
    })

    if (localMatch) {
      return { product: localMatch, foundInBranch: true, initialMatch: null }
    }
  }

  // 2. Query backend scan endpoint
  try {
    const data = await api(`/products/scan/${encodeURIComponent(code)}`)
    return {
      product: data?.product || null,
      foundInBranch: Boolean(data?.foundInBranch),
      initialMatch: data?.initialMatch || null,
    }
  } catch (err) {
    // If 404 or not found, return nulls so callers can handle quick-add flow
    return { product: null, foundInBranch: false, initialMatch: null }
  }
}

/**
 * Looks up initial product metadata assigned to a barcode anywhere across
 * the company's catalog or global barcode databases.
 */
export async function lookupInitialBarcode(rawCode) {
  const code = parseScannedCode(rawCode)
  if (!code) return null
  try {
    const data = await api(`/products/scan/${encodeURIComponent(code)}`)
    return data?.initialMatch || (data?.product ? {
      name: data.product.name,
      sku: data.product.sku,
      barcode: data.product.barcode || code,
      price: data.product.price,
      cost: data.product.cost,
      categoryId: data.product.category_id,
      categoryName: data.product.category_name,
      source: 'STORE_CATALOG',
      sourceBranch: 'This Branch',
    } : null)
  } catch {
    return null
  }
}
