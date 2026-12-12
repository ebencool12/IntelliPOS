const API_BASE = '/api/v1'

function getToken() {
  return localStorage.getItem('intellipos_token')
}

export async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  const branchId = localStorage.getItem('intellipos_active_branch_id')
  if (branchId) {
    headers['X-Branch-Id'] = branchId
  }

  const activeShopId = localStorage.getItem('intellipos_active_shop_id') || localStorage.getItem('intellipos_inspect_tenant_id')
  if (activeShopId) {
    headers['X-Tenant-Id'] = activeShopId
    headers['X-Shop-Id'] = activeShopId
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed')
    err.status = res.status
    throw err
  }
  return data
}

export const money = (n, currency = 'GHS') => {
  const symbol = (currency === 'GHS' || currency === 'USD' || currency === 'GH₵') ? 'GH₵' : currency
  return `${symbol} ${Number(n || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function parseAuditMeta(metadata) {
  if (!metadata) return null
  if (typeof metadata === 'object') return metadata
  try {
    return JSON.parse(metadata)
  } catch {
    return null
  }
}
