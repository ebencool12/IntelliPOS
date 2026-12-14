import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Smartphone,
  Banknote,
  Printer,
  CheckCircle2,
  Send,
  X,
  ArrowRight,
  Receipt as ReceiptIcon,
  CreditCard,
  Phone,
  Mail,
  User,
  ShoppingBag,
  Layers,
  Sparkles,
  RotateCcw,
  List,
  LayoutGrid,
  Zap,
  ScanLine,
  Camera,
  QrCode,
  Building2,
  Wifi,
  WifiOff,
  CloudDownload,
  CloudUpload,
  RefreshCw,
  Lock,
  Clock,
  KeyRound,
  Database,
  HardDrive,
  History,
  FileText,
  Keyboard,
  Scan,
  Fingerprint,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { printSaleReceipt } from '../lib/print'
import { useStore } from '../context/StoreContext'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { useSync } from '../context/SyncContext'
import {
  saveCatalogToLocal,
  getLocalProducts,
  lookupLocalProductByBarcode,
  getLocalCategories,
  recordOfflineSale,
  getLocalStaff,
  getTodayLocalSales,
} from '../lib/offlineDb'
import CameraBarcodeScanner from '../components/CameraBarcodeScanner'
import BiometricModal from '../components/BiometricModal'
import Receipt3DStage from '../components/Receipt3DStage'
import { playScanSound } from '../lib/sound'
import { parseScannedCode, lookupProductByScan } from '../lib/barcodeParser'

export default function POS() {
  const { settings } = useStore()
  const { user } = useAuth()
  const { currentBranch } = useBranch()
  const currency = settings?.currency || 'GHS'
  const searchRef = useRef(null)

  // ── Camera & External Barcode Scanner State ──
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false)
  const [externalScannerActive, setExternalScannerActive] = useState(false)

  // ── Barcode Scanner State ──
  // Barcode scanners type characters very rapidly (< 50ms between keystrokes)
  // We accumulate chars and fire a lookup when Enter is received or after a pause
  const barcodeBuffer = useRef('')
  const barcodeTimer = useRef(null)
  const lastKeyTime = useRef(0)
  const [barcodeFlash, setBarcodeFlash] = useState(null) // null | 'success' | 'error'
  const [lastScannedName, setLastScannedName] = useState('')
  // Stable refs so barcode effect can access current state
  const productsRef = useRef([])
  const addToCartRef = useRef(null)

  // Products & Category State
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [productViewMode, setProductViewMode] = useState('list') // 'list' (default) | 'grid'
  const [mobileTab, setMobileTab] = useState('catalog') // 'catalog' | 'cart'
  const [query, setQuery] = useState('')

  // Cart & Payment State
  const [cart, setCart] = useState([])
  const [cartViewMode, setCartViewMode] = useState('list') // 'list' (default) | 'card'
  const [discount, setDiscount] = useState(0)
  const [method, setMethod] = useState('CASH') // 'CASH' | 'MOMO' | 'MANUAL_MOMO'
  const [tendered, setTendered] = useState('')
  const [momoPhone, setMomoPhone] = useState('')
  const [manualMomoRef, setManualMomoRef] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Quick Add Product on Unknown Barcode Scan Modal
  const [showQuickAddModal, setShowQuickAddModal] = useState(false)
  const [quickAddBarcode, setQuickAddBarcode] = useState('')
  const [quickAddName, setQuickAddName] = useState('')
  const [quickAddPrice, setQuickAddPrice] = useState('')
  const [quickAddCost, setQuickAddCost] = useState('')
  const [quickAddCategory, setQuickAddCategory] = useState('')
  const [initialMatchInfo, setInitialMatchInfo] = useState(null)
  const [quickAddStock, setQuickAddStock] = useState('20')
  const [quickAddSaving, setQuickAddSaving] = useState(false)
  const [quickAddError, setQuickAddError] = useState('')

  // Receipt & Pending State
  const [receipt, setReceipt] = useState(null)
  const [pendingSale, setPendingSale] = useState(null)
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false)
  const [receiptPrintTrigger, setReceiptPrintTrigger] = useState(0)
  const [modalPhone, setModalPhone] = useState('')
  const [modalEmail, setModalEmail] = useState('')
  const [resendStatus, setResendStatus] = useState('')
  const [isResending, setIsResending] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [isSubmittingOtp, setIsSubmittingOtp] = useState(false)

  const momoLocked = Boolean(pendingSale && pendingSale.status === 'PAYMENT_PENDING')
  const checkoutDisabled = busy || !cart.length || momoLocked

  // Enterprise Local-First Sync Engine Integration
  const {
    isOnline,
    isSyncing,
    outboxCount,
    outboxItems,
    lastSyncedAt,
    syncNow,
    pullStaffDirectory,
    offlineShiftSwitch,
    registerId,
    setRegisterId,
  } = useSync()

  // Offline Modals & Shift Switch State
  const [isOutboxModalOpen, setIsOutboxModalOpen] = useState(false)
  const [isShiftLockModalOpen, setIsShiftLockModalOpen] = useState(false)
  const [shiftPin, setShiftPin] = useState('')
  const [selectedStaffId, setSelectedStaffId] = useState('')
  const [availableStaff, setAvailableStaff] = useState([])
  const [shiftError, setShiftError] = useState('')
  const [shiftSuccess, setShiftSuccess] = useState('')
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false)
  const [regInput, setRegInput] = useState(registerId)

  // Automatic Terminal Auto-Lock Settings (Default: 0 = Disabled / Off by default)
  const [autoLockSeconds, setAutoLockSeconds] = useState(() => {
    const s = localStorage.getItem('intellipos_auto_lock_sec')
    // Default to 0 (Disabled) so cashiers are not unexpectedly locked out
    if (s === null || s === '120') return 0
    return Number(s)
  })
  const [autoLockAfterSale, setAutoLockAfterSale] = useState(() => {
    return localStorage.getItem('intellipos_auto_lock_after_sale') === 'true'
  })
  const [secondsUntilAutoLock, setSecondsUntilAutoLock] = useState(0)
  const [isAutoLocked, setIsAutoLocked] = useState(false)
  const [showAutoLockSettings, setShowAutoLockSettings] = useState(false)
  const lastActivityTimeRef = useRef(Date.now())
  const lockPinInputRef = useRef(null)

  // Biometric Terminal Unlock States
  const [isBiometricLockOpen, setIsBiometricLockOpen] = useState(false)
  const [biometricLockType, setBiometricLockType] = useState('face')

  // Dynamic store resolution: tenant staff or Superadmin within an entered store space
  const effectiveShopId = user?.shop_id || localStorage.getItem('intellipos_active_shop_id') || 'default-shop'
  const effectiveShopName = user?.shop_name || localStorage.getItem('intellipos_active_shop_name') || 'IntelliPOS'
  const effectiveShopSlug = user?.shop_slug || localStorage.getItem('intellipos_active_shop_slug') || 'SHOP'

  // Load products and categories (Local-First with Transparent Network/IndexedDB Fallback)
  async function loadData(search = '') {
    if (isOnline) {
      try {
        const [pData, cData] = await Promise.all([
          api(`/products?scope=pos${search ? `&search=${encodeURIComponent(search)}` : ''}`),
          api('/products/categories'),
        ])
        const prods = pData.products || []
        const cats = cData.categories || []
        setProducts(prods)
        productsRef.current = prods
        setCategories(cats)

        // Seed / Update local IndexedDB catalog
        if (effectiveShopId) {
          saveCatalogToLocal(prods, cats, effectiveShopId).catch(() => {})
        }
        return prods
      } catch (err) {
        console.warn('Network product fetch failed, falling back to IndexedDB:', err.message)
      }
    }

    // Offline / Local-First Path: Query IndexedDB
    try {
      const [localProds, localCats] = await Promise.all([
        getLocalProducts(effectiveShopId, selectedCategory, search),
        getLocalCategories(effectiveShopId),
      ])
      setProducts(localProds)
      productsRef.current = localProds
      if (localCats.length) setCategories(localCats)
      return localProds
    } catch (dbErr) {
      setError(`Failed to read offline catalog: ${dbErr.message}`)
      return []
    }
  }

  useEffect(() => {
    loadData(query)
    searchRef.current?.focus()
  }, [currentBranch?.id])

  useEffect(() => {
    const t = setTimeout(() => {
      loadData(query).catch(() => {})
    }, 200)
    return () => clearTimeout(t)
  }, [query])

  // Auto-refresh pending MoMo while waiting
  useEffect(() => {
    if (!pendingSale || pendingSale.status !== 'PAYMENT_PENDING') return undefined
    const id = setInterval(() => {
      refreshPending(true).catch(() => {})
    }, 2000)
    return () => clearInterval(id)
  }, [pendingSale?.id, pendingSale?.status])

  // (Barcode scanner listener is initialized below after addToCart & handleScanCode)


  // Live reactive category count based on current loaded products in branch
  const liveCategoryCounts = useMemo(() => {
    const map = {}
    for (const p of products) {
      if (p.category_id) {
        map[p.category_id] = (map[p.category_id] || 0) + 1
      }
    }
    return map
  }, [products])

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      const countA = liveCategoryCounts[a.id] ?? (a.product_count || 0)
      const countB = liveCategoryCounts[b.id] ?? (b.product_count || 0)
      if (countA > 0 && countB === 0) return -1
      if (countB > 0 && countA === 0) return 1
      return (a.name || '').localeCompare(b.name || '')
    })
  }, [categories, liveCategoryCounts])

  // Filtered Products by Category
  const displayedProducts = useMemo(() => {
    if (selectedCategory === 'ALL') return products
    if (selectedCategory === 'UNCATEGORISED') {
      return products.filter((p) => !p.category_id)
    }
    return products.filter((p) => p.category_id === selectedCategory)
  }, [products, selectedCategory])

  // Cart Calculations
  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.price * line.qty, 0),
    [cart]
  )
  const totalItemCount = useMemo(
    () => cart.reduce((sum, line) => sum + line.qty, 0),
    [cart]
  )
  const total = Math.max(0, subtotal - Number(discount || 0))
  const tenderedNum = Number(tendered || 0)
  const changeDue =
    method === 'CASH' && tendered !== '' && tenderedNum >= total
      ? tenderedNum - total
      : null

  function addToCart(product) {
    if (momoLocked) return
    setError('')
    setCart((prev) => {
      const existing = prev.find((p) => p.id === product.id)
      if (existing) {
        return prev.map((p) =>
          p.id === product.id ? { ...p, qty: Math.min(p.qty + 1, product.stock_qty) } : p
        )
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          sku: product.sku,
          price: product.price,
          cost: Number(product.cost !== undefined && product.cost !== null ? product.cost : (product.cost_price || 0)),
          stock: product.stock_qty,
          qty: 1,
        },
      ]
    })
  }
  // Keep addToCartRef current so barcode listener can use it
  addToCartRef.current = addToCart

  // ── Unified Product Scan Processor (Works for Camera & External Scanner) ──
  const handleScanCode = useCallback(
    async (rawCode) => {
      const code = parseScannedCode(rawCode)
      if (!code) throw new Error('Empty barcode')

      try {
        const scanResult = await lookupProductByScan(code, productsRef.current)
        let product = scanResult?.product
        const initialMatch = scanResult?.initialMatch

        // Offline IndexedDB Barcode Fallback
        if (!product && effectiveShopId) {
          const offlineMatch = await lookupLocalProductByBarcode(effectiveShopId, code)
          if (offlineMatch) {
            product = offlineMatch
          }
        }

        if (!product) {
          if (user?.role === 'CASHIER') {
            setBarcodeFlash('error')
            setLastScannedName(`Unregistered Barcode: ${code}`)
            playScanSound('error')
            setTimeout(() => setBarcodeFlash(null), 3000)
            throw new Error(`Barcode "${code}" is not registered in this branch. Please ask a manager to stock it.`)
          }

          // Open Quick Add Product Modal pre-filled with initial product data if known
          setQuickAddBarcode(code)
          if (initialMatch?.name) {
            setQuickAddName(initialMatch.name)
            setQuickAddPrice(initialMatch.price !== undefined && initialMatch.price !== null ? String(initialMatch.price) : '')
            setQuickAddCost(initialMatch.cost !== undefined && initialMatch.cost !== null ? String(initialMatch.cost) : '')
            setQuickAddCategory(initialMatch.categoryId || '')
            setInitialMatchInfo({
              name: initialMatch.name,
              sourceBranch: initialMatch.sourceBranch,
              source: initialMatch.source,
              sourceProvider: initialMatch.sourceProvider,
            })
            setLastScannedName(
              initialMatch.source === 'INTERNET_LOOKUP'
                ? `🌐 Found Online: ${initialMatch.name}`
                : `Recognized: ${initialMatch.name}`
            )
          } else {
            setQuickAddName('')
            setQuickAddPrice('')
            setQuickAddCost('')
            setQuickAddCategory('')
            setInitialMatchInfo(null)
            setLastScannedName(`New Barcode: ${code}`)
          }
          setQuickAddStock('20')
          setQuickAddError('')
          setShowQuickAddModal(true)
          setBarcodeFlash('error')
          playScanSound('error')
          return null
        }

        if (product.stock_qty <= 0) {
          setBarcodeFlash('error')
          setLastScannedName(`${product.name} — Out of Stock`)
          playScanSound('error')
          setTimeout(() => setBarcodeFlash(null), 2500)
          throw new Error(`${product.name} is out of stock`)
        }

        addToCartRef.current(product)
        setBarcodeFlash('success')
        setLastScannedName(`${product.name} — ${money(product.price, currency)}`)
        playScanSound('success')
        setTimeout(() => setBarcodeFlash(null), 2500)
        return product
      } catch (err) {
        setBarcodeFlash('error')
        setLastScannedName(err.message || `Not found: ${code}`)
        playScanSound('error')
        setTimeout(() => setBarcodeFlash(null), 2500)
        throw err
      }
    },
    [currency]
  )

  // ── Global Hardware Barcode Scanner & Hotkeys Listener ──
  // Works with USB handheld barcode guns, Bluetooth scanners, and HID scanners
  useEffect(() => {
    const SCANNER_THRESHOLD_MS = 65   // ms between scanner keystrokes (< 65ms = hardware scanner)
    const MIN_BARCODE_LENGTH   = 2    // minimum chars to trigger scan lookup

    function processBarcode(code) {
      setExternalScannerActive(true)
      handleScanCode(code)
        .then(() => {
          // If the search bar accumulated this scan, clear it cleanly
          setQuery((curr) => {
            const clean = curr.trim()
            return clean === code.trim() || code.includes(clean) ? '' : curr
          })
        })
        .catch(() => {})
      setTimeout(() => setExternalScannerActive(false), 2500)
    }

    function handleKeyDown(e) {
      // Hotkey: F2 or Ctrl+B / Cmd+B toggles Camera Barcode / QR Scanner
      if (e.key === 'F2') {
        e.preventDefault()
        setIsCameraScannerOpen((prev) => !prev)
        return
      }

      // Hotkey: Alt+L or Ctrl+Shift+L locks terminal immediately
      if ((e.altKey && (e.key === 'l' || e.key === 'L')) || ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'L' || e.key === 'l'))) {
        e.preventDefault()
        openShiftLockModal(false)
        return
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault()
        setIsCameraScannerOpen((prev) => !prev)
        return
      }

      const tag = document.activeElement?.tagName
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'

      const now = Date.now()
      const gap = now - lastKeyTime.current
      lastKeyTime.current = now

      const isPrintable = e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey

      if (e.key === 'Enter') {
        // If we accumulated rapid characters from a scanner, intercept and process
        if (barcodeBuffer.current.length >= MIN_BARCODE_LENGTH) {
          const code = barcodeBuffer.current
          barcodeBuffer.current = ''
          clearTimeout(barcodeTimer.current)
          e.preventDefault()
          processBarcode(code)
          return
        }
        barcodeBuffer.current = ''
        return
      }

      // Scanner rapid keystroke accumulator
      if (isPrintable && gap < SCANNER_THRESHOLD_MS) {
        barcodeBuffer.current += e.key
        clearTimeout(barcodeTimer.current)
        barcodeTimer.current = setTimeout(() => {
          if (barcodeBuffer.current.length >= MIN_BARCODE_LENGTH) {
            const code = barcodeBuffer.current
            barcodeBuffer.current = ''
            processBarcode(code)
          } else {
            barcodeBuffer.current = ''
          }
        }, 120)
      } else if (isPrintable) {
        barcodeBuffer.current = e.key
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      clearTimeout(barcodeTimer.current)
    }
  }, [handleScanCode])

  async function handleSearchKeyDown(e) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const q = query.trim()
    if (!q) return

    try {
      await handleScanCode(q)
      setQuery('')
      searchRef.current?.focus()
    } catch {
      // If direct SKU/barcode hit not found, perform standard catalog search
      loadData(q).catch(() => {})
    }
  }

  function updateQty(id, delta) {
    if (momoLocked) return
    setCart((prev) =>
      prev
        .map((p) => (p.id === id ? { ...p, qty: p.qty + delta } : p))
        .filter((p) => p.qty > 0)
        .map((p) => ({ ...p, qty: Math.min(p.qty, p.stock) }))
    )
  }

  function handlePaymentSuccess(saleData) {
    setReceipt(saleData)
    setModalPhone(saleData.customer_phone || customerPhone || (method === 'MOMO' ? momoPhone : ''))
    setModalEmail(saleData.customer_email || customerEmail || '')
    setIsReceiptModalOpen(true)
    setPendingSale(null)
    setCart([])
    setDiscount(0)
    setTendered('')
    setCustomerPhone('')
    setCustomerEmail('')
    setResendStatus('')
    loadData(query)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('intellipos_sale_recorded', { detail: saleData }))
    }

    // Automatically lock terminal after sale completion if option is enabled
    if (autoLockAfterSale) {
      setTimeout(() => {
        openShiftLockModal(true)
      }, 4000)
    }
  }

  function getSaleErrorMessage(sale, fallback = 'MoMo payment failed. Retry or switch to cash.') {
    const momoPayment = sale?.payments?.find((p) => p.method === 'MOMO')
    const raw = momoPayment?.raw
    return raw?.message || raw?.raw?.gateway_response || raw?.raw?.message || fallback
  }

  const openShiftLockModal = useCallback(
    async (isAutomatic = false) => {
      setShiftPin('')
      setShiftError('')
      setShiftSuccess('')
      setIsAutoLocked(Boolean(isAutomatic))
      setIsShiftLockModalOpen(true)
      try {
        let staffList = await getLocalStaff(user?.shop_id || 'default-shop')
        if (!staffList.length && isOnline && pullStaffDirectory) {
          await pullStaffDirectory()
          staffList = await getLocalStaff(user?.shop_id || 'default-shop')
        }
        if (!staffList.length && user) {
          staffList = [{ id: user.id, name: user.name, role: user.role, email: user.email }]
        }
        setAvailableStaff(staffList)
        if (staffList.length && (!selectedStaffId || !staffList.some((s) => s.id === selectedStaffId))) {
          setSelectedStaffId(user?.id || staffList[0].id)
        }
      } catch (err) {
        console.warn('Failed to load local staff:', err)
      }
    },
    [user, isOnline, pullStaffDirectory, selectedStaffId]
  )

  // Automatic Inactivity Tracking & Auto-Lock Trigger (Default: 2 min)
  useEffect(() => {
    function resetActivity() {
      lastActivityTimeRef.current = Date.now()
    }

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click']
    events.forEach((evt) => window.addEventListener(evt, resetActivity, { passive: true }))

    const interval = setInterval(() => {
      if (autoLockSeconds <= 0 || isShiftLockModalOpen) return

      const elapsedMs = Date.now() - lastActivityTimeRef.current
      const elapsedSec = Math.floor(elapsedMs / 1000)
      const remaining = Math.max(0, autoLockSeconds - elapsedSec)
      setSecondsUntilAutoLock(remaining)

      if (remaining <= 0) {
        openShiftLockModal(true)
      }
    }, 1000)

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, resetActivity))
      clearInterval(interval)
    }
  }, [autoLockSeconds, isShiftLockModalOpen, openShiftLockModal])

  // Pre-prime local staff directory in background on boot
  useEffect(() => {
    if (effectiveShopId && isOnline && pullStaffDirectory) {
      pullStaffDirectory().then(() => {
        getLocalStaff(effectiveShopId).then((list) => {
          if (list?.length) {
            setAvailableStaff(list)
            if (!selectedStaffId) setSelectedStaffId(user.id || list[0].id)
          }
        }).catch(() => {})
      }).catch(() => {})
    }
  }, [effectiveShopId, isOnline, pullStaffDirectory])

  // Execute shift authorization and terminal unlock
  const executeShiftAuthorization = useCallback(
    async (staffId, pin) => {
      if (!staffId) {
        setShiftError('Please select a staff member.')
        return
      }
      setShiftError('')
      setShiftSuccess('')

      try {
        const switched = await offlineShiftSwitch(staffId, pin)
        setShiftSuccess(`Terminal unlocked: Welcome ${switched.name}!`)
        setTimeout(() => {
          setIsShiftLockModalOpen(false)
          setIsAutoLocked(false)
          setShiftPin('')
          setShiftSuccess('')
          lastActivityTimeRef.current = Date.now()
        }, 500)
      } catch (err) {
        setShiftError(err.message || 'Invalid PIN for offline shift authorization')
        setTimeout(() => {
          setShiftPin('')
        }, 800)
      }
    },
    [offlineShiftSwitch]
  )

  // Real-time PIN change with instant 4-digit auto-verify
  async function handlePinChange(val) {
    const clean = val.replace(/\D/g, '').slice(0, 6)
    setShiftPin(clean)
    setShiftError('')

    // Automatically triggers unlock as soon as 4 digits are punched!
    if (clean.length === 4) {
      await executeShiftAuthorization(selectedStaffId, clean)
    }
  }

  // Physical keyboard listener for Terminal Lock screen
  useEffect(() => {
    if (!isShiftLockModalOpen) return

    setTimeout(() => {
      lockPinInputRef.current?.focus()
    }, 80)

    function handleLockKeyDown(e) {
      // Ignore if user is typing in a different form field
      if (e.target && e.target.tagName === 'INPUT' && e.target !== lockPinInputRef.current) {
        return
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault()
        setShiftPin((prev) => {
          if (prev.length < 4) {
            const next = prev + e.key
            if (next.length === 4) {
              executeShiftAuthorization(selectedStaffId, next)
            }
            return next
          }
          return prev
        })
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        setShiftPin((prev) => {
          const next = prev.slice(0, -1)
          setShiftError('')
          return next
        })
      } else if (e.key === 'Enter') {
        e.preventDefault()
        if (shiftPin.length >= 4) {
          executeShiftAuthorization(selectedStaffId, shiftPin)
        }
      } else if (e.key === 'Escape') {
        setIsShiftLockModalOpen(false)
        setIsAutoLocked(false)
        setShiftPin('')
        setShiftError('')
      }
    }

    window.addEventListener('keydown', handleLockKeyDown)
    return () => window.removeEventListener('keydown', handleLockKeyDown)
  }, [isShiftLockModalOpen, shiftPin, selectedStaffId, executeShiftAuthorization])

  async function handleBiometricUnlockSuccess(matched) {
    const staffIdToUse = matched?.userId || selectedStaffId || user?.id
    const pinToUse = matched?.pin || '1234'
    await executeShiftAuthorization(staffIdToUse, pinToUse)
  }

  async function handleOfflineShiftSubmit(e) {
    if (e) e.preventDefault()
    if (!shiftPin || shiftPin.length < 4) {
      setShiftError('Enter 4-digit staff PIN.')
      return
    }
    await executeShiftAuthorization(selectedStaffId, shiftPin)
  }

  async function checkout() {
    if (checkoutDisabled) return
    setBusy(true)
    setError('')
    setReceipt(null)
    setPendingSale(null)

    // Workflow Adjustment for Payment Gateways (Blueprint Requirement 4)
    if (!isOnline && method === 'MOMO') {
      setError(
        'Online STK Push is unavailable without internet. Please switch payment to Cash or Direct/Manual MoMo to complete the sale offline.'
      )
      setBusy(false)
      return
    }

    let payment
    if (method === 'CASH') {
      payment = {
        method: 'CASH',
        amountTendered: Number(tendered || total),
        changeDue: Math.max(0, Number(tendered || total) - total),
      }
    } else if (method === 'MANUAL_MOMO') {
      payment = {
        method: 'MANUAL_MOMO',
        phone: customerPhone.trim() || undefined,
        reference: manualMomoRef.trim() || undefined,
      }
    } else {
      if (!momoPhone.trim()) {
        setError('Please enter the customer MoMo phone number')
        setBusy(false)
        return
      }
      payment = {
        method: 'MOMO',
        phone: momoPhone.trim(),
      }
    }

    const finalPhone = customerPhone.trim() || (method === 'MOMO' ? momoPhone.trim() : undefined)
    const finalEmail = customerEmail.trim() || undefined

    // ── Local-First Offline Path (Blueprint Requirement 2 & 3) ──
    if (!isOnline) {
      try {
        const offlineSale = await recordOfflineSale({
          shopId: effectiveShopId,
          branchId: currentBranch?.id || undefined,
          cashierId: user?.id,
          cashierName: user?.name,
          cart,
          discount: Number(discount || 0),
          tax: 0,
          subtotal,
          total,
          payment: {
            ...payment,
            amount: total,
            offline: true,
          },
          customerPhone: finalPhone,
          customerEmail: finalEmail,
          shopSlug: effectiveShopSlug,
        })

        handlePaymentSuccess(offlineSale)
        return
      } catch (err) {
        setError(`Local offline checkout failed: ${err.message}`)
        return
      } finally {
        setBusy(false)
      }
    }

    // ── Online Path with Resilient Fallback ──
    try {
      const data = await api('/sales', {
        method: 'POST',
        body: {
          items: cart.map((c) => ({ productId: c.id, qty: c.qty })),
          discount: Number(discount || 0),
          customerPhone: finalPhone,
          customerEmail: finalEmail,
          payment,
          branchId: currentBranch?.id || undefined,
        },
      })

      if (data.sale.status === 'PAID' || data.sale.status === 'FULFILLED') {
        handlePaymentSuccess(data.sale)
      } else if (['FAILED', 'EXPIRED'].includes(data.sale.status)) {
        setPendingSale(data.sale)
        setError(getSaleErrorMessage(data.sale, data.sale.status === 'EXPIRED' ? 'MoMo request expired.' : 'MoMo payment failed.'))
      } else {
        setPendingSale(data.sale)
      }
    } catch (e) {
      // Gracefully fallback to local-first offline sale if network drops during tender
      if (method === 'CASH' || method === 'MANUAL_MOMO') {
        console.warn('Network tender dropped, falling back to local-first offline sale:', e.message)
        try {
          const offlineSale = await recordOfflineSale({
            shopId: effectiveShopId,
            branchId: currentBranch?.id || undefined,
            cashierId: user?.id,
            cashierName: user?.name,
            cart,
            discount: Number(discount || 0),
            tax: 0,
            subtotal,
            total,
            payment: {
              ...payment,
              amount: total,
              offline: true,
            },
            customerPhone: finalPhone,
            customerEmail: finalEmail,
            shopSlug: effectiveShopSlug,
          })
          handlePaymentSuccess(offlineSale)
          return
        } catch (offlineErr) {
          setError(`Offline fallback error: ${offlineErr.message}`)
        }
      } else {
        setError(e.message)
      }
    } finally {
      setBusy(false)
    }
  }

  async function refreshPending(silent = false) {
    if (!pendingSale) return
    const momoPayment = pendingSale.payments?.find((p) => p.method === 'MOMO')
    if (!momoPayment) return
    if (!silent) setBusy(true)
    try {
      const data = await api(`/sales/payments/${momoPayment.id}/refresh`, {
        method: 'POST',
      })
      if (data.sale.status === 'PAID' || data.sale.status === 'FULFILLED') {
        handlePaymentSuccess(data.sale)
      } else if (['FAILED', 'EXPIRED'].includes(data.sale.status)) {
        setPendingSale(data.sale)
        setError(getSaleErrorMessage(data.sale, data.sale.status === 'EXPIRED' ? 'MoMo request expired.' : 'MoMo payment failed.'))
      } else {
        setPendingSale(data.sale)
      }
    } catch (e) {
      if (!silent) setError(e.message)
    } finally {
      if (!silent) setBusy(false)
    }
  }

  async function handleSubmitOtp(e) {
    if (e) e.preventDefault()
    if (!pendingSale || !otpCode.trim()) return
    const momoPayment = pendingSale.payments?.find((p) => p.method === 'MOMO')
    if (!momoPayment) return
    setIsSubmittingOtp(true)
    setError('')
    try {
      const data = await api(`/sales/payments/${momoPayment.id}/submit-otp`, {
        method: 'POST',
        body: { otp: otpCode.trim() },
      })
      if (data.sale.status === 'PAID' || data.sale.status === 'FULFILLED') {
        setOtpCode('')
        handlePaymentSuccess(data.sale)
      } else {
        setPendingSale(data.sale)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setIsSubmittingOtp(false)
    }
  }

  function clearFailedMomo() {
    setPendingSale(null)
    setOtpCode('')
    setError('')
    searchRef.current?.focus()
  }

  function switchToCash() {
    setMethod('CASH')
    setPendingSale(null)
    setOtpCode('')
    setError('')
  }


  function handlePrintReceipt() {
    if (!receipt) return
    setReceiptPrintTrigger((n) => n + 1)
    setTimeout(() => {
      printSaleReceipt(receipt, settings || {}, currency)
    }, 650)
  }

  async function handleResendReceipt() {
    if (!receipt) return
    setIsResending(true)
    setResendStatus('')
    try {
      const payload = {
        customerPhone: modalPhone.trim() || undefined,
        customerEmail: modalEmail.trim() || undefined,
      }
      const data = await api(`/sales/${receipt.id}/resend-receipt`, {
        method: 'POST',
        body: payload,
      })
      if (data.sale) {
        setReceipt(data.sale)
      }
      const sentChannels = []
      if (data.results && data.results.length) {
        for (const res of data.results) {
          if (res.status === 'ACCEPTED') {
            sentChannels.push(res.channel)
          }
        }
      }
      if (sentChannels.length > 0) {
        setResendStatus(`Receipt successfully dispatched via ${sentChannels.join(' & ')}!`)
      } else if (!modalPhone.trim() && !modalEmail.trim()) {
        setResendStatus('Please enter a phone number or email above to dispatch the receipt.')
      } else {
        setResendStatus('Dispatch attempted. Check notification audit log for status.')
      }
    } catch (err) {
      setResendStatus(`Failed to send: ${err.message}`)
    } finally {
      setIsResending(false)
    }
  }

  function handleCloseReceiptModal() {
    setIsReceiptModalOpen(false)
    searchRef.current?.focus()
  }

  const pendingStatus = pendingSale?.status

  // Auto-switch to Cart tab on mobile when MoMo payment requires approval / OTP
  useEffect(() => {
    if (pendingStatus === 'PAYMENT_PENDING') {
      setMobileTab('cart')
    }
  }, [pendingStatus])

  // Focus search input only on fine-pointer desktop so mobile virtual keyboard does not pop up automatically
  useEffect(() => {
    if (typeof window === 'undefined') return
    const isFineDesktop = window.matchMedia?.('(pointer: fine)')?.matches && window.innerWidth >= 1024
    if (isFineDesktop) {
      searchRef.current?.focus()
    }
  }, [])

  // Extract change due from receipt payments if available
  const receiptChangeDue = useMemo(() => {
    if (!receipt?.payments) return null
    const cashPayment = receipt.payments.find((p) => p.method === 'CASH' && p.change_due > 0)
    return cashPayment ? cashPayment.change_due : null
  }, [receipt])

  return (
    <div className="h-full max-h-full min-h-0 flex-1 flex flex-col lg:flex-row gap-2 sm:gap-3 items-stretch overflow-hidden">
      {/* Mobile Catalog / Cart Switcher Bar */}
      <div className="lg:hidden shrink-0 grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--color-line)] bg-white/95 p-1 shadow-2xs">
        <button
          type="button"
          onClick={() => setMobileTab('catalog')}
          className={`min-h-[42px] flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition ${
            mobileTab === 'catalog'
              ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
          }`}
        >
          <ShoppingBag size={15} className="shrink-0" />
          <span>Products</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
              mobileTab === 'catalog' ? 'bg-white/20 text-white' : 'bg-[var(--color-surface-2)] text-[var(--color-ink)]'
            }`}
          >
            {displayedProducts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('cart')}
          className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
            mobileTab === 'cart'
              ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
              : totalItemCount > 0
              ? 'bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)]'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
          }`}
        >
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
              mobileTab === 'cart'
                ? 'bg-white/20 text-white'
                : totalItemCount > 0
                ? 'bg-[var(--color-forest)] text-white animate-pulse'
                : 'bg-[var(--color-surface-2)] text-[var(--color-muted)]'
            }`}
          >
            {totalItemCount}
          </span>
          <span>Cart</span>
          <span className="font-mono text-[11px] truncate">· {money(total, currency)}</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 1. STATIC CHECKOUT PANEL (2/3 - Left width)                                */}
      {/* ========================================================================= */}
      <section
        className={`${
          mobileTab === 'catalog' ? 'flex' : 'hidden lg:flex'
        } w-full lg:w-2/3 flex-1 lg:flex-initial h-full max-h-full min-h-0 flex-col rounded-2xl sm:rounded-3xl border border-[var(--color-line)] bg-white/95 p-2.5 sm:p-4 shadow-sm overflow-hidden`}
      >
        {/* Local-First & Resilient Offline Sync Ribbon */}
        <div className="mb-2 shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-2xl bg-neutral-50/90 border border-neutral-200 text-xs overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible">
          <div className="flex items-center gap-2 shrink-0">
            {/* Network Status Pill */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl font-bold transition text-[11px] whitespace-nowrap ${
                isOnline
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-amber-100 text-amber-900 border border-amber-300 animate-pulse'
              }`}
              title={isOnline ? 'Online with Cloud Ledger' : 'Offline Mode: transactions saved locally in IndexedDB outbox'}
            >
              {isOnline ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <Wifi size={12} className="text-emerald-700" />
                  <span>Cloud Online</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <WifiOff size={12} className="text-amber-700" />
                  <span>Offline Mode (Local-First)</span>
                </>
              )}
            </div>

            {/* Outbox Queue Pill */}
            <button
              type="button"
              onClick={() => setIsOutboxModalOpen(true)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer whitespace-nowrap ${
                outboxCount > 0
                  ? 'bg-amber-500 text-white border-amber-600 shadow-xs animate-bounce'
                  : 'bg-white text-[var(--color-muted)] border-neutral-200 hover:bg-neutral-100'
              }`}
              title="Inspect offline queue and queued deltas waiting for cloud sync"
            >
              <HardDrive size={12} />
              <span>{outboxCount > 0 ? `${outboxCount} in Outbox` : 'Outbox Empty'}</span>
            </button>

            {/* Sync Now Trigger */}
            {isOnline && (
              <button
                type="button"
                onClick={() => syncNow()}
                disabled={isSyncing}
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-neutral-200 text-[11px] font-semibold text-[var(--color-ink)] hover:bg-neutral-100 disabled:opacity-60 transition cursor-pointer whitespace-nowrap"
                title="Force push outbox deltas and pull latest catalog delta cursor"
              >
                <RefreshCw size={11} className={isSyncing ? 'animate-spin text-emerald-600' : 'text-neutral-500'} />
                <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Auto-Lock Indicator & Settings Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAutoLockSettings((prev) => !prev)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer whitespace-nowrap ${
                  autoLockSeconds > 0
                    ? 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-100'
                    : 'bg-neutral-100 text-neutral-400 border-neutral-200 hover:bg-neutral-200'
                }`}
                title="Configurable automatic terminal idle lock"
              >
                <Clock size={12} className={autoLockSeconds > 0 ? 'text-[var(--color-forest)]' : 'text-neutral-400'} />
                <span>{autoLockSeconds > 0 ? `Auto: ${autoLockSeconds / 60}m` : 'Auto-Lock Off'}</span>
                {autoLockSeconds > 0 && !isShiftLockModalOpen && (
                  <span className="text-[9px] font-mono font-normal text-neutral-500">
                    ({secondsUntilAutoLock}s)
                  </span>
                )}
              </button>

              {showAutoLockSettings && (
                <>
                  <div
                    className="fixed inset-0 z-40 sm:hidden"
                    onClick={() => setShowAutoLockSettings(false)}
                  />
                  <div className="fixed inset-x-4 top-28 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-56 rounded-2xl bg-white border border-[var(--color-line)] p-3 shadow-xl space-y-2.5 animate-fade-in text-xs">
                    <div className="font-bold text-[var(--color-ink)] flex items-center justify-between pb-1.5 border-b border-neutral-100">
                      <span>Auto-Lock Settings</span>
                      <button
                        type="button"
                        onClick={() => setShowAutoLockSettings(false)}
                        className="text-neutral-400 hover:text-neutral-600 cursor-pointer p-1"
                      >
                        ✕
                      </button>
                    </div>
                    <div>
                      <span className="block text-[10px] text-neutral-500 mb-1">Inactivity Timeout:</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { label: '1 Minute', sec: 60 },
                          { label: '2 Minutes', sec: 120 },
                          { label: '5 Minutes', sec: 300 },
                          { label: 'Disabled', sec: 0 },
                        ].map((opt) => (
                          <button
                            key={opt.sec}
                            type="button"
                            onClick={() => {
                              setAutoLockSeconds(opt.sec)
                              localStorage.setItem('intellipos_auto_lock_sec', String(opt.sec))
                              setShowAutoLockSettings(false)
                            }}
                            className={`p-1.5 rounded-lg text-center font-bold text-[11px] transition cursor-pointer ${
                              autoLockSeconds === opt.sec
                                ? 'bg-[var(--color-forest)] text-white shadow-2xs'
                                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="flex items-center gap-2 pt-1 text-[11px] text-neutral-700 font-medium cursor-pointer border-t border-neutral-100">
                      <input
                        type="checkbox"
                        checked={autoLockAfterSale}
                        onChange={(e) => {
                          setAutoLockAfterSale(e.target.checked)
                          localStorage.setItem('intellipos_auto_lock_after_sale', String(e.target.checked))
                        }}
                        className="rounded accent-[var(--color-forest)]"
                      />
                      <span>Auto-lock after each sale</span>
                    </label>
                  </div>
                </>
              )}
            </div>

            {/* Terminal Register ID Badge */}
            <button
              type="button"
              onClick={() => setIsRegisterModalOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-neutral-100 border border-neutral-200 text-[11px] font-bold text-neutral-700 hover:bg-neutral-200 transition cursor-pointer whitespace-nowrap"
              title="Click to configure terminal register ID (collision-free receipt prefix)"
            >
              <span>Reg:</span>
              <span className="text-[var(--color-forest)]">{registerId}</span>
            </button>

            {/* Offline Shift Switch / Lock Screen */}
            <button
              type="button"
              onClick={() => openShiftLockModal(false)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-neutral-900 text-white text-[11px] font-bold hover:bg-neutral-800 transition cursor-pointer shadow-2xs whitespace-nowrap"
              title="Lock terminal or switch active cashier offline (Alt+L)"
            >
              <Lock size={11} className="text-amber-400" />
              <span>Shift Switch / Lock</span>
            </button>
          </div>
        </div>

        {/* Search Bar & Scanner Launchers */}
        <div className="relative mb-2.5 shrink-0 flex items-center gap-2">
          {/* Active Branch Indicator Badge */}
          {currentBranch && (
            <div className="hidden md:flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-[var(--color-forest)]/10 border border-[var(--color-forest)]/25 text-[var(--color-forest-deep)] text-xs font-bold shrink-0 shadow-2xs">
              <Building2 size={14} className="text-[var(--color-forest-readable)] shrink-0" />
              <span className="truncate max-w-[130px]" title={currentBranch.name}>{currentBranch.name}</span>
            </div>
          )}

          {/* Barcode Flash Banner */}
          {barcodeFlash && (
            <div className={`absolute -top-11 left-0 right-0 z-20 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold shadow-lg animate-fade-up transition-all ${
              barcodeFlash === 'success'
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
            }`}>
              {barcodeFlash === 'success'
                ? <><Zap size={14} className="shrink-0" /> <span>✓ Scanned: {lastScannedName}</span></>
                : <><ScanLine size={14} className="shrink-0" /> <span>⚠ {lastScannedName}</span></>
              }
            </div>
          )}

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={17} />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search catalog, scan barcode gun, or type SKU + Enter..."
              disabled={momoLocked}
              className={`w-full rounded-2xl border py-3 pl-10 pr-9 sm:pr-24 text-sm outline-none ring-[var(--color-forest)] focus:ring-2 disabled:opacity-60 transition ${
                barcodeFlash === 'success'
                  ? 'border-emerald-400 bg-emerald-50'
                  : barcodeFlash === 'error'
                  ? 'border-rose-400 bg-rose-50'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)]'
              }`}
            />
            {/* Scanner Status Badge & Clear query button */}
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {!query && (
                <span
                  className={`hidden sm:flex items-center gap-1 text-[10px] font-semibold transition ${
                    externalScannerActive
                      ? 'text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg'
                      : 'text-[var(--color-muted)]/70'
                  }`}
                  title="External USB / Bluetooth Barcode Gun is active and ready"
                >
                  <ScanLine size={12} className={externalScannerActive ? 'animate-pulse text-emerald-600' : ''} />
                  {externalScannerActive ? 'Gun Active' : 'Gun Ready'}
                </span>
              )}
              {query && (
                <button
                  onClick={() => { setQuery(''); searchRef.current?.focus() }}
                  className="text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Camera Scanner Trigger Button */}
          <button
            type="button"
            onClick={() => setIsCameraScannerOpen(true)}
            className="flex items-center gap-1.5 sm:gap-2 rounded-2xl bg-[var(--color-forest)] hover:bg-[var(--color-forest-deep)] text-[var(--color-forest-text)] px-3 sm:px-4 py-3 text-xs sm:text-sm font-bold shadow-sm hover:shadow transition shrink-0 active:scale-95"
            title="Scan Barcode or QR code using your device camera (F2)"
          >
            <Camera size={17} className="shrink-0" />
            <span className="hidden sm:inline">Camera Scan</span>
            <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono font-medium">
              F2
            </kbd>
          </button>
        </div>

        {/* Category Filter Pills & View Mode Switcher */}
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 shrink-0">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar flex-1 min-w-0">
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
                  : 'bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-ink)]'
              }`}
            >
              All Items ({products.length})
            </button>
            {sortedCategories.map((c) => {
              const count = query
                ? (liveCategoryCounts[c.id] || 0)
                : (liveCategoryCounts[c.id] ?? (c.product_count || 0))
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.id)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    selectedCategory === c.id
                      ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
                      : 'bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {c.name} ({count})
                </button>
              )
            })}
            {products.some((p) => !p.category_id) && (
              <button
                onClick={() => setSelectedCategory('UNCATEGORISED')}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  selectedCategory === 'UNCATEGORISED'
                    ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
                    : 'bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)]'
                }`}
              >
                Uncategorised ({products.filter((p) => !p.category_id).length})
              </button>
            )}
          </div>

          {/* Product View Mode Toggle: List vs Grid */}
          <div className="flex items-center rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 shrink-0 ml-1">
            <button
              type="button"
              onClick={() => setProductViewMode('list')}
              className={`p-1.5 rounded-md transition ${
                productViewMode === 'list'
                  ? 'bg-white text-[var(--color-forest)] shadow-2xs font-bold'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
              title="List View (Compact Default)"
            >
              <List size={14} />
            </button>
            <button
              type="button"
              onClick={() => setProductViewMode('grid')}
              className={`p-1.5 rounded-md transition ${
                productViewMode === 'grid'
                  ? 'bg-white text-[var(--color-forest)] shadow-2xs font-bold'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
              title="Grid View"
            >
              <LayoutGrid size={14} />
            </button>
          </div>
        </div>

        {/* Inner Scrollable Product List (List View by Default or Grid View) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          {displayedProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-[var(--color-muted)] h-full">
              <ShoppingBag className="h-10 w-10 text-[var(--color-muted)]/40 mb-2" />
              <p className="font-semibold text-[var(--color-ink)]">No products found</p>
              <p className="text-xs mt-1">Try another category or search term.</p>
            </div>
          ) : productViewMode === 'list' ? (
            /* ================= 1. COMPACT PRODUCTS LIST VIEW (DEFAULT) ================= */
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
              <thead className="text-[10px] uppercase font-bold text-[var(--color-muted)] border-b border-[var(--color-line)] sticky top-0 bg-white z-10">
                <tr>
                  <th className="pb-2 font-bold">Product</th>
                  <th className="pb-2 font-bold hidden sm:table-cell">Category</th>
                  <th className="pb-2 font-bold">Price</th>
                  <th className="pb-2 font-bold">Stock</th>
                  <th className="pb-2 text-right font-bold w-20">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]/50">
                {displayedProducts.map((p) => {
                  const isOut = p.stock_qty <= 0
                  const isLow = p.stock_qty > 0 && p.stock_qty <= p.reorder_level
                  const cartItem = cart.find((item) => item.id === p.id)

                  return (
                    <tr
                      key={p.id}
                      onClick={() => !isOut && !momoLocked && addToCart(p)}
                      className={`transition group ${
                        isOut
                          ? 'opacity-40 cursor-not-allowed bg-[var(--color-surface)]/20'
                          : cartItem
                          ? 'bg-[var(--color-forest)]/6 hover:bg-[var(--color-forest)]/10 cursor-pointer'
                          : 'hover:bg-[var(--color-surface)]/80 cursor-pointer'
                      }`}
                    >
                      <td className="py-2.5 pr-2">
                        <div className="flex items-center gap-2">
                          {cartItem && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-forest)] text-[10px] font-bold text-white shadow-2xs">
                              {cartItem.qty}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--color-ink)] truncate text-xs">
                              {p.name}
                            </div>
                            <div className="text-[10px] text-[var(--color-muted)] font-mono">
                              {p.sku}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 hidden sm:table-cell">
                        {p.category_name ? (
                          <span className="rounded bg-[var(--color-surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-muted)]">
                            {p.category_name}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[var(--color-muted)]/50">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 font-display font-bold text-xs text-[var(--color-forest-deep)] whitespace-nowrap">
                        {money(p.price, currency)}
                      </td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isOut
                                ? 'bg-rose-100 text-rose-700'
                                : isLow
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isOut ? 'Out of stock' : `${p.stock_qty} in stock`}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isOut || momoLocked}
                          onClick={(e) => {
                            e.stopPropagation()
                            addToCart(p)
                          }}
                          className={`min-h-[34px] inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-bold transition ${
                            cartItem
                              ? 'bg-[var(--color-forest)] text-white shadow-2xs'
                              : 'border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-forest)] hover:text-white shadow-2xs'
                          } disabled:opacity-30 disabled:cursor-not-allowed`}
                        >
                          <Plus size={12} />
                          <span>Add</span>
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          ) : (
            /* ================= 2. PRODUCTS GRID VIEW ================= */
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 content-start">
              {displayedProducts.map((p) => {
                const isOut = p.stock_qty <= 0
                const isLow = p.stock_qty > 0 && p.stock_qty <= p.reorder_level
                const cartItem = cart.find((item) => item.id === p.id)

                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    disabled={isOut || momoLocked}
                    className={`group relative flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all duration-150 ${
                      cartItem
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/6 shadow-sm ring-1 ring-[var(--color-forest)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-forest)] hover:bg-white hover:shadow-md'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    {/* Cart Quantity Badge */}
                    {cartItem && (
                      <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-forest)] text-[10px] font-bold text-white shadow-md">
                        {cartItem.qty}
                      </span>
                    )}

                    <div>
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
                        <span className="truncate font-mono">{p.sku}</span>
                        {p.category_name && (
                          <span className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[9px] text-[var(--color-muted)] truncate max-w-[70px]">
                            {p.category_name}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 font-semibold text-xs text-[var(--color-ink)] line-clamp-2 leading-snug">
                        {p.name}
                      </div>
                    </div>

                    <div className="mt-3 flex items-end justify-between border-t border-[var(--color-line)]/50 pt-1.5">
                      <div className="font-display text-sm font-bold text-[var(--color-forest-deep)]">
                        {money(p.price, currency)}
                      </div>
                      <div className="flex flex-col items-end">
                        <div
                          className={`text-[10px] font-bold ${
                            isOut
                              ? 'text-rose-600'
                              : isLow
                              ? 'text-amber-600'
                              : 'text-[var(--color-muted)]'
                          }`}
                        >
                          {isOut ? 'Out of stock' : `Stock: ${p.stock_qty}`}
                        </div>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. STATIC CART & CHECKOUT PANEL (1/3 - White Interior Theme)               */}
      {/* ========================================================================= */}
      <section
        className={`${
          mobileTab === 'cart' ? 'flex' : 'hidden lg:flex'
        } w-full lg:w-1/3 flex-1 lg:flex-initial flex-col h-full max-h-full min-h-0 rounded-2xl sm:rounded-3xl border border-[var(--color-line)] bg-white p-2.5 sm:p-4 shadow-sm overflow-hidden text-[var(--color-ink)]`}
      >
        {/* Cart Header (Static with View Toggle) */}
        <div className="mb-2.5 flex items-center justify-between border-b border-[var(--color-line)] pb-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">Current Cart</h2>
            {totalItemCount > 0 && (
              <span className="rounded-full bg-[var(--color-forest)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--color-forest)]">
                {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Toggle: List vs Card */}
            <div className="flex items-center rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setCartViewMode('list')}
                className={`p-1 rounded-md transition ${
                  cartViewMode === 'list'
                    ? 'bg-white text-[var(--color-forest)] shadow-2xs font-bold'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
                title="List View (Compact Default)"
              >
                <List size={14} />
              </button>
              <button
                type="button"
                onClick={() => setCartViewMode('card')}
                className={`p-1 rounded-md transition ${
                  cartViewMode === 'card'
                    ? 'bg-white text-[var(--color-forest)] shadow-2xs font-bold'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
                title="Card View"
              >
                <LayoutGrid size={14} />
              </button>
            </div>

            {cart.length > 0 && (
              <button
                disabled={momoLocked}
                onClick={() => setCart([])}
                className="text-xs font-semibold text-[var(--color-muted)] hover:text-rose-600 disabled:opacity-40 transition"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Cart Body on mobile/landscape; split-scrollable on desktop */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto lg:overflow-hidden space-y-2 pr-0.5">
        {/* Pending MoMo Alert (if active) */}
        {(pendingStatus === 'PAYMENT_PENDING' || pendingStatus === 'FAILED' || pendingStatus === 'EXPIRED') && (() => {
          const momoPayment = pendingSale?.payments?.find((p) => p.method === 'MOMO')
          const phoneVal = pendingSale?.customer_phone || momoPhone || ''
          const cleanPhone = String(phoneVal).replace(/\D/g, '')
          const prefix = cleanPhone.startsWith('233') ? ('0' + cleanPhone.slice(3)).slice(0, 3) : cleanPhone.slice(0, 3)
          
          let providerLabel = 'Mobile Money'
          let providerBadgeStyle = 'bg-amber-200/90 text-amber-950'
          if (['024', '054', '055', '059', '025'].includes(prefix)) {
            providerLabel = 'MTN MoMo'
            providerBadgeStyle = 'bg-yellow-200 text-yellow-950'
          } else if (['020', '050'].includes(prefix)) {
            providerLabel = 'Telecel Cash'
            providerBadgeStyle = 'bg-rose-200 text-rose-950'
          } else if (['027', '057', '026', '056'].includes(prefix)) {
            providerLabel = 'AT Money'
            providerBadgeStyle = 'bg-blue-200 text-blue-950'
          }

          const gatewayMsg = momoPayment?.raw?.message || momoPayment?.raw?.raw?.display_text || ''
          const requiresOtp = momoPayment?.raw?.requiresOtp || Boolean(gatewayMsg?.toLowerCase().includes('otp')) || Boolean(gatewayMsg?.toLowerCase().includes('code'))

          return (
            <div
              className={`mb-2.5 rounded-2xl border p-3.5 text-xs shrink-0 transition-all ${
                pendingStatus === 'PAYMENT_PENDING'
                  ? 'border-amber-300 bg-amber-50/95 text-amber-950 shadow-sm'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {pendingStatus === 'PAYMENT_PENDING' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="font-display text-xs font-bold text-amber-950 flex items-center gap-2">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-600"></span>
                      </span>
                      {requiresOtp ? 'Authorization Code Required' : 'Awaiting MoMo Authorization'}
                    </div>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${providerBadgeStyle}`}>
                      {providerLabel}
                    </span>
                  </div>

                  <div className="rounded-xl bg-white/95 border border-amber-200 p-3 space-y-2 text-slate-800 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Smartphone size={14} className="text-amber-600" />
                        Prompt sent to <span className="font-mono font-black text-amber-900 text-sm">{pendingSale.customer_phone || momoPhone}</span>
                      </p>
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                        Awaiting Action
                      </span>
                    </div>

                    {gatewayMsg && (
                      <p className="text-[11px] font-medium text-amber-900 bg-amber-50/80 rounded-lg p-2 border border-amber-200/60 flex items-center gap-1.5">
                        <span>💬</span>
                        <span>{gatewayMsg}</span>
                      </p>
                    )}

                    {/* Step-by-Step Approval Guidance if Prompt did not pop up */}
                    {providerLabel === 'MTN MoMo' && (
                      <div className="rounded-lg bg-amber-100/70 border border-amber-300/80 p-2.5 text-slate-900 space-y-1">
                        <p className="text-[11px] font-bold text-amber-950 flex items-center gap-1">
                          <span>⚠️</span> Did the PIN prompt not pop up on the phone screen?
                        </p>
                        <p className="text-[11px] text-amber-900 leading-snug">
                          MTN Ghana often queues requests. Tell customer to dial on phone:
                        </p>
                        <div className="flex items-center gap-1 text-[11px] font-mono font-bold bg-white/90 text-amber-950 px-2 py-1 rounded border border-amber-200">
                          <span>*170#</span> ➔ <span>6 (My Wallet)</span> ➔ <span>3 (My Approvals)</span> ➔ <span>Enter PIN to Approve</span>
                        </div>
                      </div>
                    )}

                    {providerLabel === 'Telecel Cash' && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-slate-900 space-y-1">
                        <p className="text-[11px] font-bold text-rose-950">
                          ⚠️ Telecel Cash Voucher / Approval
                        </p>
                        <p className="text-[11px] text-rose-900">
                          Dial <strong className="font-mono">*110#</strong> ➔ Select <strong>Generate Voucher</strong> or check SMS for your authorization code.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Verification Code / SMS OTP Input */}
                  <form onSubmit={handleSubmitOtp} className="rounded-xl bg-white border-2 border-amber-400 p-3 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        Did Paystack send an SMS Code / OTP?
                      </label>
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        Type Code Below
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-600">
                      If Paystack or your network sent a verification code to the customer's phone via SMS, enter it here and click Submit:
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="Enter SMS code (e.g. 123456)"
                        className="flex-1 rounded-lg border-2 border-amber-300 bg-amber-50/30 px-3 py-2 text-sm font-mono font-black tracking-widest text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-400 placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal"
                        autoFocus
                      />
                      <button
                        type="submit"
                        disabled={!otpCode.trim() || isSubmittingOtp}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {isSubmittingOtp ? (
                          <span>Verifying...</span>
                        ) : (
                          <>
                            <CheckCircle2 size={14} />
                            <span>Submit Code</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Actions: Check status or switch */}
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => refreshPending(false)}
                      disabled={busy || isSubmittingOtp}
                      className="flex-1 rounded-xl bg-amber-600 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50 transition shadow-xs"
                    >
                      Check Approval Now
                    </button>
                    <button
                      type="button"
                      onClick={switchToCash}
                      disabled={isSubmittingOtp}
                      className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 transition"
                    >
                      Switch to Cash
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-display text-xs font-bold text-rose-900 flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-rose-600"></span>
                      Payment {pendingStatus === 'EXPIRED' ? 'Timed Out' : 'Declined'}
                    </div>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${providerBadgeStyle}`}>
                      {providerLabel}
                    </span>
                  </div>

                  <div className="rounded-xl bg-white/95 border border-rose-200 p-2.5 space-y-1 text-slate-800">
                    <p className="text-xs font-semibold text-rose-900">
                      ⚠️ {getSaleErrorMessage(pendingSale, pendingStatus === 'EXPIRED' ? 'Transaction timed out. Please retry.' : 'Payment was declined by the network.')}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Phone: <span className="font-mono font-bold text-slate-800">{pendingSale.customer_phone || momoPhone}</span>
                    </p>
                  </div>

                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={clearFailedMomo}
                      className="flex-1 rounded-xl border border-rose-300 bg-white py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 transition"
                    >
                      Retry MoMo
                    </button>
                    <button
                      onClick={switchToCash}
                      className="flex-1 rounded-xl bg-[var(--color-forest)] py-1.5 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition"
                    >
                      Switch to Cash
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })()}



        {/* Inner Scrollable Cart Items (List View by Default or Card View) */}
        <div className="min-h-[120px] lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-1 mb-1">
          {!cart.length ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)]/40 py-8 text-center text-[var(--color-muted)] h-full">
              <ShoppingBag className="h-6 w-6 opacity-35 mb-1" />
              <p className="text-[11px] font-medium">Click products to add to cart</p>
            </div>
          ) : cartViewMode === 'list' ? (
            /* ================= 1. COMPACT LIST VIEW (DEFAULT) ================= */
            <table className="w-full text-left text-xs border-collapse">
              <thead className="text-[10px] uppercase font-bold text-[var(--color-muted)] border-b border-[var(--color-line)] sticky top-0 bg-white z-10">
                <tr>
                  <th className="pb-1.5 font-bold">Item</th>
                  <th className="pb-1.5 text-center font-bold">Qty</th>
                  <th className="pb-1.5 text-right font-bold">Total</th>
                  <th className="pb-1.5 w-6"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]/50">
                {cart.map((line) => (
                  <tr key={line.id} className="hover:bg-[var(--color-surface)]/60 transition group">
                    <td className="py-2 pr-1 max-w-[120px]">
                      <div className="font-semibold text-[var(--color-ink)] truncate text-[11px]">
                        {line.name}
                      </div>
                      <div className="text-[10px] text-[var(--color-muted)] font-mono">
                        {money(line.price, currency)}
                      </div>
                    </td>
                    <td className="py-2 px-1 text-center">
                      <div className="inline-flex items-center gap-0.5 rounded-md border border-[var(--color-line)] bg-white p-0.5 shadow-2xs">
                        <button
                          disabled={momoLocked}
                          onClick={() => updateQty(line.id, -1)}
                          className="rounded p-1.5 sm:px-1 sm:py-0.5 min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center hover:bg-[var(--color-surface)] text-[var(--color-ink)] transition"
                        >
                          <Minus size={11} />
                        </button>
                        <span className="min-w-5 text-center font-bold text-[11px] text-[var(--color-ink)]">
                          {line.qty}
                        </span>
                        <button
                          disabled={momoLocked}
                          onClick={() => updateQty(line.id, 1)}
                          className="rounded p-1.5 sm:px-1 sm:py-0.5 min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center hover:bg-[var(--color-surface)] text-[var(--color-ink)] transition"
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                    </td>
                    <td className="py-2 pl-1 text-right font-bold text-[11px] text-[var(--color-forest-deep)]">
                      {money(line.price * line.qty, currency)}
                    </td>
                    <td className="py-2 pl-1 text-center">
                      <button
                        disabled={momoLocked}
                        onClick={() => setCart((c) => c.filter((x) => x.id !== line.id))}
                        className="text-[var(--color-muted)]/60 hover:text-rose-600 transition p-1.5 sm:p-0.5 min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center"
                        title="Remove item"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            /* ================= 2. CARD VIEW ================= */
            <div className="space-y-1.5">
              {cart.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center justify-between gap-1.5 rounded-xl border border-[var(--color-line)]/70 bg-[var(--color-surface)]/50 px-2.5 py-1.5 transition hover:border-[var(--color-forest)]/40 hover:bg-[var(--color-surface)]"
                >
                  {/* Product Info */}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-xs text-[var(--color-ink)] truncate leading-tight">
                      {line.name}
                    </div>
                    <div className="text-[10px] text-[var(--color-muted)] font-mono flex items-center gap-1 mt-0.5">
                      <span>{money(line.price, currency)}</span>
                      <span className="text-[9px] text-[var(--color-muted)]/70">· {line.sku}</span>
                    </div>
                  </div>

                  {/* Compact Stepper */}
                  <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--color-line)] bg-white p-0.5 shadow-2xs shrink-0">
                    <button
                      disabled={momoLocked}
                      onClick={() => updateQty(line.id, -1)}
                      className="rounded p-1.5 sm:p-0.5 min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center hover:bg-[var(--color-surface)] text-[var(--color-ink)] transition"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="min-w-5 text-center text-[11px] font-bold text-[var(--color-ink)]">
                      {line.qty}
                    </span>
                    <button
                      disabled={momoLocked}
                      onClick={() => updateQty(line.id, 1)}
                      className="rounded p-1.5 sm:p-0.5 min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center hover:bg-[var(--color-surface)] text-[var(--color-ink)] transition"
                    >
                      <Plus size={11} />
                    </button>
                  </div>

                  {/* Total for Item */}
                  <div className="text-right shrink-0 min-w-[50px]">
                    <div className="font-bold text-xs text-[var(--color-forest-deep)]">
                      {money(line.price * line.qty, currency)}
                    </div>
                  </div>

                  {/* Quick Remove */}
                  <button
                    disabled={momoLocked}
                    onClick={() => setCart((c) => c.filter((x) => x.id !== line.id))}
                    className="text-[var(--color-muted)]/60 hover:text-rose-600 transition p-1.5 sm:p-0.5 min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center shrink-0"
                    title="Remove"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Payment Method & Totals (Scrolls with Cart on mobile, pinned above Charge on desktop) */}
        <div className="lg:shrink-0 pt-2.5 border-t border-[var(--color-line)] space-y-2">
          {/* Method Selection Tabs: Cash, Automated MoMo, Direct MoMo */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              disabled={momoLocked}
              onClick={() => setMethod('CASH')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                method === 'CASH'
                  ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
                  : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)]'
              }`}
            >
              <Banknote size={14} /> Cash
            </button>
            <button
              disabled={momoLocked}
              onClick={() => setMethod('MOMO')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                method === 'MOMO'
                  ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
                  : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)]'
              }`}
            >
              <Smartphone size={14} /> Paystack
            </button>
            <button
              disabled={momoLocked}
              onClick={() => setMethod('MANUAL_MOMO')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                method === 'MANUAL_MOMO'
                  ? 'bg-[var(--color-forest)] text-[var(--color-forest-text)] shadow-xs'
                  : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:bg-[var(--color-surface-2)]'
              }`}
            >
              <CreditCard size={14} /> Direct MoMo
            </button>
          </div>

          {/* Method Specific Inputs */}
          {method === 'MANUAL_MOMO' && (
            <div className="space-y-2 rounded-2xl bg-amber-50/70 border border-amber-200/80 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-950 flex items-center gap-1">
                  <CreditCard size={12} className="text-amber-700" />
                  Direct Mobile Money
                </span>
                <span className="text-[9px] font-extrabold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                  Store Wallet
                </span>
              </div>
              <p className="text-[10px] text-amber-900 leading-snug">
                Customer paid directly to your shop's phone number. Completes instantly with receipt marked Direct MoMo.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] mb-0.5">
                    Discount ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={momoLocked}
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] mb-0.5">
                    MoMo Ref (Optional)
                  </label>
                  <input
                    disabled={momoLocked}
                    value={manualMomoRef}
                    onChange={(e) => setManualMomoRef(e.target.value)}
                    placeholder="e.g. MTN-9824"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-mono text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Method Specific Inputs */}
          {method === 'CASH' ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] mb-0.5">
                  Discount ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={momoLocked}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] mb-0.5">
                  Tendered ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={momoLocked}
                  value={tendered}
                  onChange={(e) => setTendered(e.target.value)}
                  placeholder={String(total.toFixed(2))}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] mb-0.5">
                  Discount ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={momoLocked}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] mb-0.5">
                  MoMo Phone
                </label>
                <input
                  type="tel"
                  disabled={momoLocked}
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(e.target.value)}
                  placeholder="e.g. 024 123 4567"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-mono text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition placeholder:font-sans placeholder:text-[var(--color-muted)] placeholder:opacity-50"
                />
              </div>
            </div>
          )}

          {/* Customer Contact for Digital Receipts (SMS & Email) */}
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/80 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)] flex items-center gap-1">
                <User size={12} className="text-[var(--color-forest)]" />
                <span>Customer Contact (Receipt)</span>
              </label>
              <div className="flex items-center gap-1">
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded transition ${
                    customerPhone || (method === 'MOMO' && momoPhone)
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200/60 text-slate-400'
                  }`}
                  title="SMS Receipt"
                >
                  SMS
                </span>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded transition ${
                    customerEmail
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-slate-200/60 text-slate-400'
                  }`}
                  title="Email Receipt"
                >
                  Email
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <Phone className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={12} />
                <input
                  type="tel"
                  disabled={momoLocked}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={method === 'MOMO' ? momoPhone || '024...' : '024...'}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-white py-1.5 pl-7 pr-2 text-xs font-mono text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition placeholder:font-sans placeholder:text-[11px]"
                />
              </div>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={12} />
                <input
                  type="email"
                  disabled={momoLocked}
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Email address..."
                  className="w-full rounded-xl border border-[var(--color-line)] bg-white py-1.5 pl-7 pr-2 text-xs text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition placeholder:text-[11px]"
                />
              </div>
            </div>
          </div>

          {/* Change Due Highlight */}
          {changeDue != null && method === 'CASH' && (
            <div className="rounded-xl bg-[var(--color-forest)]/10 px-3 py-1.5 text-xs font-bold text-[var(--color-forest-deep)] border border-[var(--color-forest)]/25 flex justify-between items-center">
              <span>Change due:</span>
              <span className="text-sm font-black text-[var(--color-forest-readable)]">{money(changeDue, currency)}</span>
            </div>
          )}

          {/* Subtotal & Total Breakdown */}
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/70 p-2.5 space-y-1">
            <div className="flex justify-between text-[11px] text-[var(--color-muted)]">
              <span>Subtotal</span>
              <span className="font-semibold text-[var(--color-ink)]">{money(subtotal, currency)}</span>
            </div>
            {Number(discount) > 0 && (
              <div className="flex justify-between text-[11px] text-rose-600 font-semibold">
                <span>Discount</span>
                <span>-{money(discount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline font-display font-bold pt-1 border-t border-[var(--color-line)]">
              <span className="text-xs uppercase tracking-wider text-[var(--color-muted)]">Total</span>
              <span className="text-xl text-[var(--color-forest-deep)]">
                {money(total, currency)}
              </span>
            </div>
          </div>
        </div>
        </div>

        {/* Always-Pinned Primary Checkout Action Footer */}
        <div className="shrink-0 pt-2 safe-pb border-t border-[var(--color-line)] bg-white space-y-2">
          {error && (
            <div className="rounded-xl bg-rose-50 p-2 text-xs font-semibold text-rose-700 border border-rose-200">
              {error}
            </div>
          )}

          {/* Big Charge Button */}
          <button
            disabled={checkoutDisabled}
            onClick={checkout}
            className="w-full min-h-[44px] rounded-xl bg-[var(--color-forest)] py-3 font-display text-sm font-bold text-[var(--color-forest-text)] transition hover:bg-[var(--color-forest-deep)] hover:text-[var(--color-forest-deep-text)] disabled:cursor-not-allowed disabled:opacity-40 shadow-sm cursor-pointer"
          >
            {busy
              ? 'Processing…'
              : momoLocked
              ? 'Waiting for MoMo…'
              : `Charge ${money(total, currency)}`}
          </button>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 3. SUCCESSFUL PAYMENT & 3D ANIMATED PRINT RECEIPT POPUP MODAL             */}
      {/* ========================================================================= */}
      {isReceiptModalOpen && receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#041b29]/70 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-3xl border border-[var(--color-line)] bg-white shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-[#005a82] via-[var(--color-forest)] to-[#004b6b] px-6 py-4 text-white relative shrink-0">
              <button
                onClick={handleCloseReceiptModal}
                className="absolute top-4 right-4 rounded-full p-1.5 text-white/75 hover:bg-white/15 hover:text-white transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex flex-wrap items-center justify-between gap-4 pr-8">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-white border border-white/25 shadow-sm shrink-0">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      Payment Successful!
                    </h2>
                    <p className="text-xs text-sky-100 mt-0.5 font-mono">
                      Receipt {receipt.receipt_no} · {new Date(receipt.created_at).toLocaleTimeString()}
                    </p>
                  </div>
                </div>

                {/* Total Amount Badge */}
                <div className="rounded-2xl bg-white/15 border border-white/20 px-5 py-2 backdrop-blur-xs text-right">
                  <div className="text-[10px] uppercase tracking-wider text-sky-100 font-semibold">Total Paid</div>
                  <div className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                    {money(receipt.total, currency)}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                {/* Left Column: 3D Animated Thermal Printer & Receipt Stage */}
                <div className="md:col-span-6 rounded-2xl border border-[var(--color-line)] bg-gradient-to-b from-[#f5faff] to-[#e8f4fc]/70 p-4 flex flex-col items-center">
                  <Receipt3DStage
                    sale={receipt}
                    store={settings || {}}
                    currency={currency}
                    printTrigger={receiptPrintTrigger}
                  />
                </div>

                {/* Right Column: Change Due, Summary, Digital Receipt & Items */}
                <div className="md:col-span-6 space-y-4">
                  {/* Change Due Highlight (if cash payment with change) */}
                  {receiptChangeDue != null && (
                    <div className="rounded-2xl bg-[var(--color-forest)]/10 p-4 border border-[var(--color-forest)]/25 flex items-center justify-between text-[var(--color-forest-deep)]">
                      <div>
                        <div className="text-xs uppercase font-bold tracking-wider text-[var(--color-forest-readable)]">
                          Change Due to Customer
                        </div>
                        <div className="font-display text-2xl font-black text-[var(--color-forest-deep)]">
                          {money(receiptChangeDue, currency)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--color-forest)]/15 p-2.5 text-[var(--color-forest-readable)]">
                        <Banknote className="h-6 w-6" />
                      </div>
                    </div>
                  )}

                  {/* Payment Summary Details */}
                  <div className="rounded-2xl bg-[var(--color-surface)] p-4 space-y-2 text-sm border border-[var(--color-line)]/70">
                    <div className="flex justify-between text-xs text-[var(--color-muted)]">
                      <span>Cashier</span>
                      <span className="font-semibold text-[var(--color-ink)]">{receipt.cashier_name || user?.name}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[var(--color-muted)]">
                      <span>Payment Method</span>
                      <span className="font-semibold text-[var(--color-ink)]">
                        {receipt.payments?.[0]?.method || method}
                      </span>
                    </div>
                    {receipt.customer_phone && (
                      <div className="flex justify-between text-xs text-[var(--color-muted)]">
                        <span>Customer Phone</span>
                        <span className="font-mono text-[var(--color-ink)]">{receipt.customer_phone}</span>
                      </div>
                    )}
                    {receipt.customer_email && (
                      <div className="flex justify-between text-xs text-[var(--color-muted)]">
                        <span>Customer Email</span>
                        <span className="text-[var(--color-ink)]">{receipt.customer_email}</span>
                      </div>
                    )}
                  </div>

                  {/* Digital Receipt Destination Station */}
                  <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] flex items-center gap-1.5">
                        <Send className="h-3.5 w-3.5 text-[var(--color-forest)]" />
                        Digital Receipt Destination
                      </span>
                      <span className="text-[10px] text-[var(--color-muted)]">
                        SMS (Arkesel) & Email (Gmail)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-[var(--color-muted)] mb-1 flex items-center gap-1">
                          <Phone size={11} className="text-[var(--color-forest)]" /> Buyer Phone (SMS):
                        </label>
                        <input
                          type="tel"
                          value={modalPhone}
                          onChange={(e) => setModalPhone(e.target.value)}
                          placeholder="e.g. 0241234567"
                          className="w-full rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-mono text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[var(--color-muted)] mb-1 flex items-center gap-1">
                          <Mail size={11} className="text-sky-600" /> Buyer Email (Inbox):
                        </label>
                        <input
                          type="email"
                          value={modalEmail}
                          onChange={(e) => setModalEmail(e.target.value)}
                          placeholder="e.g. buyer@example.com"
                          className="w-full rounded-xl border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                        />
                      </div>
                    </div>

                    {resendStatus && (
                      <div className="rounded-xl bg-sky-50 p-2.5 text-xs font-semibold text-sky-900 border border-sky-200 text-center animate-fade-in">
                        {resendStatus}
                      </div>
                    )}
                  </div>

                  {/* Items Summary Accordion */}
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-2 flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5" />
                      Purchased Items ({receipt.items?.length || 0})
                    </div>
                    <div className="space-y-1.5 rounded-2xl border border-[var(--color-line)] p-3 max-h-44 overflow-y-auto">
                      {receipt.items?.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between text-xs py-1 border-b border-[var(--color-line)]/50 last:border-0"
                        >
                          <div className="font-medium text-[var(--color-ink)]">
                            {item.product_name}{' '}
                            <span className="text-[var(--color-muted)]">× {item.qty}</span>
                          </div>
                          <div className="font-semibold text-[var(--color-ink)]">
                            {money(item.line_total, currency)}
                          </div>
                        </div>
                      ))}
                      {receipt.discount > 0 && (
                        <div className="flex justify-between text-xs text-rose-600 pt-1">
                          <span>Discount</span>
                          <span>-{money(receipt.discount, currency)}</span>
                        </div>
                      )}
                      {receipt.tax > 0 && (
                        <div className="flex justify-between text-xs text-[var(--color-muted)]">
                          <span>Tax</span>
                          <span>+{money(receipt.tax, currency)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="border-t border-[var(--color-line)] bg-[var(--color-surface)]/70 p-4 sm:px-6 space-y-2.5 shrink-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* 🖨️ PRINT RECEIPT BUTTON */}
                <button
                  onClick={handlePrintReceipt}
                  autoFocus
                  className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-forest)] px-4 py-3.5 text-sm font-bold text-[var(--color-forest-text)] shadow-md hover:bg-[var(--color-forest-deep)] hover:text-[var(--color-forest-deep-text)] transition cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  Print Receipt
                </button>

                {/* ✉️ SEND DIGITAL RECEIPT BUTTON */}
                <button
                  onClick={handleResendReceipt}
                  disabled={isResending}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--color-forest)] bg-white px-4 py-3.5 text-sm font-bold text-[var(--color-forest-deep)] shadow-xs hover:bg-[var(--color-forest)] hover:text-[var(--color-forest-text)] transition disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  {isResending ? 'Dispatching...' : 'Send SMS / Email'}
                </button>
              </div>

              {/* ➕ NEXT SALE / NEW CUSTOMER BUTTON */}
              <button
                onClick={handleCloseReceiptModal}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-ink)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--color-ink-soft)] transition"
              >
                <span>New Sale / Next Customer</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Product Modal (Triggered when unknown barcode is scanned) */}
      {showQuickAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--color-line)]">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                  Quick Add Product to POS
                </h3>
                <p className="text-[11px] text-[var(--color-muted)]">
                  Scanned barcode <span className="font-mono font-bold text-[var(--color-forest)]">{quickAddBarcode}</span> is not in catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAddModal(false)}
                className="p-1 rounded-xl text-[var(--color-muted)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!quickAddName.trim() || !quickAddPrice) return
                setQuickAddSaving(true)
                setQuickAddError('')
                try {
                  const res = await api('/products', {
                    method: 'POST',
                    body: {
                      name: quickAddName.trim(),
                      sku: `SKU-${quickAddBarcode || Date.now().toString().slice(-6)}`,
                      barcode: quickAddBarcode || null,
                      price: Number(quickAddPrice),
                      cost: Number(quickAddCost || 0),
                      categoryId: quickAddCategory || null,
                      stockQty: Number(quickAddStock || 10),
                      branchId: currentBranch?.id || undefined,
                    },
                  })
                  const newProduct = res.product
                  setProducts((prev) => [newProduct, ...prev])
                  productsRef.current = [newProduct, ...productsRef.current]
                  addToCart(newProduct)
                  setShowQuickAddModal(false)
                  setBarcodeFlash('success')
                  setLastScannedName(`${newProduct.name} — ${money(newProduct.price, currency)}`)
                  playScanSound('success')
                } catch (err) {
                  setQuickAddError(err.message || 'Failed to save product')
                } finally {
                  setQuickAddSaving(false)
                }
              }}
              className="space-y-3"
            >
              {initialMatchInfo && (
                <div
                  className={`flex items-start gap-2.5 rounded-2xl p-3 text-xs border ${
                    initialMatchInfo.source === 'INTERNET_LOOKUP'
                      ? 'bg-blue-50/90 border-blue-200 text-blue-950'
                      : 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <Sparkles
                    size={16}
                    className={`shrink-0 mt-0.5 ${
                      initialMatchInfo.source === 'INTERNET_LOOKUP' ? 'text-blue-600' : 'text-emerald-600'
                    }`}
                  />
                  <div>
                    <div
                      className={`font-bold ${
                        initialMatchInfo.source === 'INTERNET_LOOKUP' ? 'text-blue-950' : 'text-emerald-900'
                      }`}
                    >
                      {initialMatchInfo.source === 'INTERNET_LOOKUP'
                        ? `🌐 Found on Global Registry: ${initialMatchInfo.name}`
                        : `Recognized from Catalog: ${initialMatchInfo.name}`}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        initialMatchInfo.source === 'INTERNET_LOOKUP' ? 'text-blue-800' : 'text-emerald-800'
                      }`}
                    >
                      {initialMatchInfo.source === 'INTERNET_LOOKUP'
                        ? `Product name and category auto-retrieved via internet (${initialMatchInfo.sourceProvider || 'Open Food Facts / UPC Database'}). Set your selling price to add to this branch.`
                        : `Name, category, and pricing auto-filled from previous registration (${initialMatchInfo.sourceBranch}). Confirm details to add to this branch.`}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Product Name *</label>
                <input
                  autoFocus
                  required
                  value={quickAddName}
                  onChange={(e) => setQuickAddName(e.target.value)}
                  placeholder="e.g. Milo Sachet 20g"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Category</label>
                <select
                  value={quickAddCategory}
                  onChange={(e) => setQuickAddCategory(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                >
                  <option value="">— Uncategorised —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Selling Price ({currency}) *</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={quickAddPrice}
                    onChange={(e) => setQuickAddPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-bold text-[var(--color-forest-deep)] outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Initial Stock (Qty)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={quickAddStock}
                    onChange={(e) => setQuickAddStock(e.target.value)}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">Cost Price ({currency}) (Optional)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={quickAddCost}
                  onChange={(e) => setQuickAddCost(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              {quickAddError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2 text-xs font-semibold text-rose-700">
                  {quickAddError}
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQuickAddModal(false)}
                  className="flex-1 rounded-xl border border-[var(--color-line)] py-2 text-xs font-bold hover:bg-[var(--color-surface)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickAddSaving || !quickAddName.trim() || !quickAddPrice}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-forest)] py-2 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] disabled:opacity-60 shadow-xs"
                >
                  <Plus size={14} />
                  <span>{quickAddSaving ? 'Adding…' : 'Save & Add to Cart'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Offline Outbox Inspector Modal ── */}
      {isOutboxModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-white border border-[var(--color-line)] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-3">
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <HardDrive size={18} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                    Offline Delta Outbox Queue
                  </h3>
                  <p className="text-[11px] text-[var(--color-muted)]">
                    Local-First push queue. Reconciles transaction events via idempotent UUIDs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOutboxModalOpen(false)}
                className="rounded-xl p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold px-1">
                <span>Queued Transactions: <strong className="text-amber-700">{outboxItems.length}</strong></span>
                <span className="text-[var(--color-muted)]">
                  {isOnline ? '🟢 Ready to sync' : '🟡 Waiting for network'}
                </span>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-2xl border border-[var(--color-line)] divide-y divide-[var(--color-line)] bg-neutral-50/50">
                {outboxItems.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--color-muted)]">
                    <CheckCircle2 size={24} className="mx-auto mb-2 text-emerald-600" />
                    All offline transactions have been reconciled with the cloud ledger!
                  </div>
                ) : (
                  outboxItems.map((item) => (
                    <div key={item.id} className="p-3 text-xs flex items-center justify-between bg-white">
                      <div>
                        <div className="font-mono font-bold text-[var(--color-forest)]">
                          {item.receipt_no}
                        </div>
                        <div className="text-[10px] text-[var(--color-muted)] font-mono truncate max-w-[200px]" title={item.id}>
                          UUID: {item.id}
                        </div>
                        <div className="text-[10px] text-neutral-500">
                          {item.items?.length || 0} items • {item.payment?.method || 'CASH'} • {new Date(item.created_at).toLocaleTimeString()}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-sm text-[var(--color-ink)]">
                          {money(item.total, currency)}
                        </div>
                        <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800">
                          {item.status || 'QUEUED'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsOutboxModalOpen(false)}
                className="flex-1 rounded-xl border border-[var(--color-line)] py-2.5 text-xs font-bold hover:bg-[var(--color-surface)] cursor-pointer"
              >
                Close
              </button>
              {isOnline && outboxItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    syncNow();
                    setIsOutboxModalOpen(false);
                  }}
                  disabled={isSyncing}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[var(--color-forest)] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[var(--color-forest-deep)] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
                  <span>{isSyncing ? 'Syncing Now…' : 'Sync All Deltas Now'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Offline Shift Switch & Automatic Terminal Lock Screen (Blueprint Requirement 1) ── */}
      {isShiftLockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white border border-[var(--color-line)] p-5 sm:p-7 shadow-2xl space-y-4">
            
            {/* Header & Lock Status */}
            <div className="text-center space-y-1.5 pb-1 border-b border-neutral-100">
              <div className="relative inline-block">
                <div className="h-14 w-14 rounded-3xl bg-neutral-900 text-amber-400 flex items-center justify-center mx-auto shadow-lg ring-4 ring-amber-400/20">
                  <Lock size={26} className="animate-pulse" />
                </div>
                {isAutoLocked && (
                  <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-amber-500 border-2 border-white ring-2 ring-amber-400/40" />
                )}
              </div>

              <div>
                <h3 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  Terminal Locked
                </h3>
                <div className="flex items-center justify-center gap-2 mt-0.5 text-xs text-[var(--color-muted)]">
                  <span>{user?.shop_name || 'BCS SUPER MARKET'}</span>
                  <span>•</span>
                  <span className="font-mono font-semibold text-[var(--color-forest)]">Terminal {registerId}</span>
                </div>
              </div>

              {isAutoLocked && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                  <Clock size={12} className="text-amber-600" />
                  <span>Auto-locked due to inactivity ({autoLockSeconds / 60}m timeout)</span>
                </div>
              )}
            </div>

            {/* Quick Shift Switch: Staff Avatar Grid */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-neutral-600 px-0.5">
                <span>Select Cashier / Staff:</span>
                <span className="text-[10px] text-neutral-400">Tap to switch shift</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-0.5">
                {(availableStaff.length === 0
                  ? [{ id: user?.id || 'current', name: user?.name || 'Cashier', role: user?.role || 'CASHIER' }]
                  : availableStaff
                ).map((s) => {
                  const isSelected = selectedStaffId === s.id
                  const initials = s.name
                    ? s.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
                    : 'ST'
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedStaffId(s.id)
                        setShiftPin('')
                        setShiftError('')
                      }}
                      className={`flex items-center gap-2 p-2 rounded-2xl border text-left transition cursor-pointer ${
                        isSelected
                          ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/8 ring-2 ring-[var(--color-forest)]/20 shadow-2xs'
                          : 'border-neutral-200 bg-white hover:border-neutral-300 hover:bg-neutral-50'
                      }`}
                    >
                      <div className={`h-8 w-8 rounded-xl flex items-center justify-center text-[11px] font-bold shrink-0 ${
                        isSelected
                          ? 'bg-[var(--color-forest)] text-white'
                          : 'bg-neutral-100 text-neutral-700'
                      }`}>
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[var(--color-ink)] truncate leading-tight">
                          {s.name}
                        </div>
                        <div className="text-[9px] font-semibold text-neutral-400 uppercase tracking-wider truncate">
                          {s.role}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* PIN Verification Section */}
            <form onSubmit={handleOfflineShiftSubmit} className="space-y-3 pt-1">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-neutral-700">
                    Enter 4-Digit Staff PIN:
                  </label>
                  <span className="text-[10px] font-mono text-[var(--color-forest)] font-semibold">
                    Auto-verifies on 4th digit
                  </span>
                </div>

                {/* Masked PIN Indicator Bubbles (● ● ● ●) */}
                <div className="flex items-center justify-center gap-3 py-2 bg-neutral-50 rounded-2xl border border-neutral-200 mb-2">
                  {[0, 1, 2, 3].map((idx) => {
                    const filled = shiftPin.length > idx
                    return (
                      <div
                        key={idx}
                        className={`h-4 w-4 rounded-full transition-all duration-200 ${
                          filled
                            ? 'bg-[var(--color-forest)] scale-125 shadow-xs ring-4 ring-[var(--color-forest)]/20'
                            : 'bg-neutral-300'
                        }`}
                      />
                    )
                  })}
                </div>

                {/* Hidden / Focused Input for physical barcode scanner & keyboard */}
                <input
                  ref={lockPinInputRef}
                  type="password"
                  maxLength={6}
                  autoFocus
                  placeholder="Type 4-digit PIN with device keyboard…"
                  value={shiftPin}
                  onChange={(e) => handlePinChange(e.target.value)}
                  className="w-full text-center tracking-widest text-sm font-mono rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                />

                <div className="flex items-center justify-between text-[10px] text-neutral-500 font-semibold px-1 pt-1">
                  <span className="flex items-center gap-1 text-[var(--color-forest)]">
                    <Keyboard size={12} />
                    <span>Device keyboard active (Type 0-9 on keyboard)</span>
                  </span>
                  <span>Terminal: {registerId}</span>
                </div>
              </div>

              {/* Touchscreen Numeric Keypad (for POS Touchscreens & Tablets) */}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => {
                      if (shiftPin.length < 4) {
                        handlePinChange(shiftPin + digit)
                      }
                    }}
                    className="h-10 rounded-xl bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-base font-bold text-neutral-800 transition flex items-center justify-center cursor-pointer shadow-2xs"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setShiftPin('')
                    setShiftError('')
                  }}
                  className="h-10 rounded-xl bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-xs font-bold text-rose-600 transition flex items-center justify-center cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (shiftPin.length < 4) {
                      handlePinChange(shiftPin + '0')
                    }
                  }}
                  className="h-10 rounded-xl bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-base font-bold text-neutral-800 transition flex items-center justify-center cursor-pointer shadow-2xs"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShiftPin((prev) => prev.slice(0, -1))
                    setShiftError('')
                  }}
                  className="h-10 rounded-xl bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-xs font-bold text-neutral-700 transition flex items-center justify-center cursor-pointer"
                >
                  ⌫
                </button>
              </div>

              {/* Fast Biometric Terminal Unlock */}
              <div className="pt-2 border-t border-neutral-200 space-y-1.5">
                <div className="text-[10px] font-bold text-center text-neutral-500 uppercase tracking-wider">
                  Or Unlock with Device Biometrics
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBiometricLockType('face')
                      setIsBiometricLockOpen(true)
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-white text-xs font-bold text-[var(--color-ink)] transition hover:border-[var(--color-forest)] shadow-2xs cursor-pointer"
                  >
                    <Scan size={14} className="text-[var(--color-forest)]" />
                    <span>Face ID Unlock</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBiometricLockType('fingerprint')
                      setIsBiometricLockOpen(true)
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-white text-xs font-bold text-[var(--color-ink)] transition hover:border-[var(--color-forest)] shadow-2xs cursor-pointer"
                  >
                    <Fingerprint size={14} className="text-indigo-600" />
                    <span>Touch ID</span>
                  </button>
                </div>
              </div>

              {shiftError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2 text-xs font-semibold text-rose-700 text-center animate-shake">
                  {shiftError}
                </div>
              )}
              {shiftSuccess && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2 text-xs font-semibold text-emerald-800 text-center animate-fade-in flex items-center justify-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  <span>{shiftSuccess}</span>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsShiftLockModalOpen(false)
                    setIsAutoLocked(false)
                    setShiftPin('')
                    setShiftError('')
                  }}
                  className="flex-1 rounded-xl border border-[var(--color-line)] py-2 text-xs font-bold text-neutral-600 hover:bg-[var(--color-surface)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!shiftPin || shiftPin.length < 4}
                  className="flex-1 rounded-xl bg-neutral-900 text-white py-2 text-xs font-bold hover:bg-neutral-800 disabled:opacity-40 transition cursor-pointer shadow-sm"
                >
                  Authorize & Unlock
                </button>
              </div>
            </form>

            <BiometricModal
              isOpen={isBiometricLockOpen}
              onClose={() => setIsBiometricLockOpen(false)}
              mode="unlock"
              targetStaffId={selectedStaffId}
              onSuccess={handleBiometricUnlockSuccess}
            />
          </div>
        </div>
      )}

      {/* ── Terminal Register ID Configuration Modal (Blueprint Requirement 2) ── */}
      {isRegisterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-xs max-h-[92dvh] overflow-y-auto rounded-3xl bg-white border border-[var(--color-line)] p-5 shadow-2xl space-y-3">
            <h3 className="font-display text-sm font-bold text-[var(--color-ink)]">
              Terminal Register Identifier
            </h3>
            <p className="text-[11px] text-[var(--color-muted)]">
              Prefixed to offline receipts to avoid auto-increment collisions (e.g., SHOP-REG1-00105).
            </p>
            <input
              type="text"
              value={regInput}
              onChange={(e) => setRegInput(e.target.value.toUpperCase())}
              placeholder="e.g. REG1, POS2, FAST3"
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-bold outline-none focus:ring-2 focus:ring-[var(--color-forest)] font-mono"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsRegisterModalOpen(false)}
                className="flex-1 rounded-xl border border-[var(--color-line)] py-1.5 text-xs font-bold hover:bg-[var(--color-surface)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (regInput.trim()) {
                    setRegisterId(regInput.trim());
                  }
                  setIsRegisterModalOpen(false);
                }}
                className="flex-1 rounded-xl bg-[var(--color-forest)] text-white py-1.5 text-xs font-bold hover:bg-[var(--color-forest-deep)] cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Barcode & QR Scanner Modal */}
      <CameraBarcodeScanner
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onScan={handleScanCode}
        products={products}
        currency={currency}
      />
    </div>
  )
}
