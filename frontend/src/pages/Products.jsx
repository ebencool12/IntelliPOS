
import { useEffect, useState, useMemo } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Package,
  Layers,
  AlertTriangle,
  CheckCircle2,
  X,
  RefreshCw,
  FolderPlus,
  TrendingUp,
  ArrowUpDown,
  Boxes,
  Archive,
  DollarSign,
  QrCode,
  Camera,
  Printer,
  ScanLine,
  Building2,
} from 'lucide-react'
import QRCode from 'qrcode'
import { api, money } from '../lib/api'
import { useStore } from '../context/StoreContext'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import CameraBarcodeScanner from '../components/CameraBarcodeScanner'
import StockLedgerTab from '../components/StockLedgerTab'
import { parseScannedCode, lookupInitialBarcode } from '../lib/barcodeParser'
import { playScanSound } from '../lib/sound'

const initialForm = {
  name: '',
  sku: '',
  barcode: '',
  price: '',
  cost: '',
  stockQty: '',
  storeroomQty: '0',
  reorderLevel: '5',
  categoryId: '',
  packSize: '1',
  packagingType: 'Carton',
  cartonCost: '',
  cartonBarcode: '',
}

export default function Products() {
  const { settings } = useStore()
  const { user } = useAuth()
  const { currentBranch } = useBranch()
  const currency = settings?.currency || 'GHS'
  const isManagerOrAdmin = ['ADMIN', 'MANAGER'].includes(user?.role)

  const [searchParams, setSearchParams] = useSearchParams()
  const focusId = searchParams.get('focus')

  // Main State
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [stockFilter, setStockFilter] = useState('ALL') // 'ALL', 'LOW_STOCK', 'OUT_OF_STOCK', 'IN_STOCK'

  // Product Add / Edit Modal State
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [productForm, setProductForm] = useState(initialForm)
  const [modalError, setModalError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Delete Confirmation Modal State
  const [deletingProduct, setDeletingProduct] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Quick Restock Modal State
  const [restockingProduct, setRestockingProduct] = useState(null)
  const [restockQty, setRestockQty] = useState('')
  const [restockMode, setRestockMode] = useState('ADD') // 'ADD' or 'SET'
  const [restockCost, setRestockCost] = useState('')
  const [restockPrice, setRestockPrice] = useState('')
  const [restockNote, setRestockNote] = useState('')

  // Quick Storeroom Transfer Modal State
  const [transferProduct, setTransferProduct] = useState(null)
  const [transferQty, setTransferQty] = useState('')
  const [transferDirection, setTransferDirection] = useState('STOREROOM_TO_FLOOR')
  const [transferNotes, setTransferNotes] = useState('')
  const [transferring, setTransferring] = useState(false)
  const [transferError, setTransferError] = useState('')

  // Inventory Tabs & Scanner State
  const [inventoryTab, setInventoryTab] = useState('catalog') // 'catalog' | 'ledger'
  const [isInventoryCameraOpen, setIsInventoryCameraOpen] = useState(false)

  // Categories Modal State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false)
  const [categoryForm, setCategoryForm] = useState({ name: '', description: '' })
  const [editingCat, setEditingCat] = useState(null)
  const [catModalError, setCatModalError] = useState('')
  const [deletingCat, setDeletingCat] = useState(null)

  // QR / Barcode Modal & Form Camera Scan State
  const [qrProduct, setQrProduct] = useState(null)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [isCameraScanningForm, setIsCameraScanningForm] = useState(false)

  // Focused product from navigation
  const [focusedId, setFocusedId] = useState(focusId)

  // Generate QR code for selected product
  useEffect(() => {
    if (!qrProduct) {
      setQrDataUrl('')
      return
    }
    const payload = qrProduct.barcode || qrProduct.sku
    QRCode.toDataURL(payload, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
      .then(setQrDataUrl)
      .catch((err) => console.error('Failed to generate QR code:', err))
  }, [qrProduct])

  // Load all products and categories
  async function loadData() {
    try {
      setLoading(true)
      const [p, c] = await Promise.all([
        api('/products'),
        api('/products/categories'),
      ])
      setProducts(p.products || [])
      setCategories(c.categories || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [currentBranch?.id])

  useEffect(() => {
    if (focusId && products.length > 0) {
      setFocusedId(focusId)
      setTimeout(() => {
        const el = document.getElementById(`product-${focusId}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 250)
    }
  }, [focusId, products])

  // Clear notification alerts after 4 seconds
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(''), 4000)
      return () => clearTimeout(timer)
    }
  }, [success])

  // Barcode Scan Handler (from Camera or External Scanner)
  async function handleInventoryScan(rawCode) {
    const code = parseScannedCode(rawCode)
    if (!code) return
    setIsInventoryCameraOpen(false)

    // Check if product exists in products list
    const found = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase() === code.toLowerCase()) ||
        p.id === code
    )

    if (found) {
      setRestockingProduct(found)
      setRestockQty('10')
      setRestockMode('ADD')
      setRestockCost(found.cost !== null && found.cost !== undefined ? String(found.cost) : '')
      setRestockPrice(found.price !== null && found.price !== undefined ? String(found.price) : '')
      setRestockNote('Fast scan intake')
      setSuccess(`Product found: "${found.name}". Enter intake quantity.`)
      playScanSound('success')
    } else {
      setEditingProduct(null)
      let initial = null
      try {
        initial = await lookupInitialBarcode(code)
      } catch {}

      if (initial?.name) {
        setProductForm({
          ...initialForm,
          name: initial.name,
          sku: initial.sku || `SKU-${code}`,
          barcode: code,
          price: initial.price !== undefined && initial.price !== null ? String(initial.price) : '',
          cost: initial.cost !== undefined && initial.cost !== null ? String(initial.cost) : '',
          categoryId: initial.categoryId || '',
          stockQty: '20',
        })
        const sourceLabel = initial.source === 'INTERNET_LOOKUP'
          ? `🌐 Identified online via ${initial.sourceProvider || 'Global Registry'}`
          : `from ${initial.sourceBranch || 'Store Catalog'}`
        setSuccess(`Recognized: "${initial.name}" (${sourceLabel}). Details pre-filled!`)
      } else {
        setProductForm({
          ...initialForm,
          name: '',
          sku: `SKU-${code}`,
          barcode: code,
          price: '',
          cost: '',
          stockQty: '20',
        })
        setSuccess(`New barcode detected: ${code}. Enter product name, price, and stock to add to inventory.`)
      }
      setIsProductModalOpen(true)
      playScanSound('success')
    }
  }

  // Hardware Scanner Listener in Inventory
  useEffect(() => {
    let buffer = ''
    let lastTime = 0
    let timer = null

    function handleKeyDown(e) {
      const tag = e.target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return

      const now = Date.now()
      const isEnter = e.key === 'Enter'
      const isPrintable = e.key.length === 1

      if (now - lastTime < 65) {
        if (isEnter) {
          e.preventDefault()
          const code = buffer.trim()
          buffer = ''
          if (code.length >= 2) {
            handleInventoryScan(code)
          }
        } else if (isPrintable) {
          buffer += e.key
        }
      } else if (isPrintable) {
        buffer = e.key
      }
      lastTime = now

      clearTimeout(timer)
      timer = setTimeout(() => {
        buffer = ''
      }, 120)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      clearTimeout(timer)
    }
  }, [products])

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(''), 5000)
      return () => clearTimeout(timer)
    }
  }, [error])

  // Filtered products calculation
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Search match
      const query = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !query ||
        p.name.toLowerCase().includes(query) ||
        p.sku.toLowerCase().includes(query) ||
        (p.barcode && p.barcode.toLowerCase().includes(query)) ||
        (p.category_name && p.category_name.toLowerCase().includes(query))

      // Category match
      const matchesCategory =
        selectedCategory === 'ALL' ||
        (selectedCategory === 'UNCATEGORISED' && !p.category_id) ||
        p.category_id === selectedCategory

      // Stock status match
      let matchesStock = true
      if (stockFilter === 'OUT_OF_STOCK') {
        matchesStock = p.stock_qty <= 0
      } else if (stockFilter === 'LOW_STOCK') {
        matchesStock = p.stock_qty > 0 && p.stock_qty <= p.reorder_level
      } else if (stockFilter === 'IN_STOCK') {
        matchesStock = p.stock_qty > p.reorder_level
      }

      return matchesSearch && matchesCategory && matchesStock
    })
  }, [products, searchQuery, selectedCategory, stockFilter])

  // Inventory Statistics
  const stats = useMemo(() => {
    const total = products.length
    const lowStock = products.filter((p) => p.stock_qty > 0 && p.stock_qty <= p.reorder_level).length
    const outOfStock = products.filter((p) => p.stock_qty <= 0).length
    const totalValuation = products.reduce((sum, p) => sum + (Number(p.price) * Number(p.stock_qty)), 0)
    return { total, lowStock, outOfStock, totalValuation }
  }, [products])

  // Open Modal to Add Product
  function openAddModal() {
    setEditingProduct(null)
    setProductForm(initialForm)
    setModalError('')
    setIsProductModalOpen(true)
  }

  // Open Modal to Edit Product
  function openEditModal(product) {
    setEditingProduct(product)
    setProductForm({
      name: product.name || '',
      sku: product.sku || '',
      barcode: product.barcode || '',
      price: String(product.price ?? ''),
      cost: String(product.cost ?? ''),
      stockQty: String(product.stock_qty ?? ''),
      storeroomQty: String(product.storeroom_qty ?? '0'),
      reorderLevel: String(product.reorder_level ?? '5'),
      categoryId: product.category_id || '',
      packSize: String(product.pack_size || 1),
      packagingType: product.packaging_type || 'Carton',
      cartonCost: product.carton_cost ? String(product.carton_cost) : '',
      cartonBarcode: product.carton_barcode || '',
    })
    setModalError('')
    setIsProductModalOpen(true)
  }

  // Quick Storeroom Transfer helpers
  function openTransferModal(product) {
    setTransferProduct(product)
    setTransferQty('5')
    setTransferDirection('STOREROOM_TO_FLOOR')
    setTransferNotes('')
    setTransferError('')
  }

  async function handleTransferSubmit(e) {
    e.preventDefault()
    if (!transferProduct) return
    const qtyNum = parseInt(transferQty, 10)
    if (!qtyNum || qtyNum <= 0) {
      setTransferError('Please enter a valid transfer quantity.')
      return
    }
    setTransferring(true)
    setTransferError('')
    try {
      await api('/storeroom/transfer', {
        method: 'POST',
        body: {
          productId: transferProduct.id,
          qty: qtyNum,
          direction: transferDirection,
          notes: transferNotes || undefined,
        },
      })
      setSuccess(`Successfully transferred ${qtyNum} units of ${transferProduct.name}`)
      setTransferProduct(null)
      setTransferQty('')
      setTransferNotes('')
      await loadData()
    } catch (err) {
      setTransferError(err.message || 'Failed to complete transfer')
    } finally {
      setTransferring(false)
    }
  }

  // Generate random SKU helper
  function generateSku() {
    const prefix = productForm.name
      ? productForm.name.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'PRD')
      : 'PRD'
    const random = Math.floor(1000 + Math.random() * 9000)
    setProductForm((f) => ({ ...f, sku: `${prefix}-${random}` }))
  }

  // Submit Product (Create or Update)
  async function handleProductSubmit(e) {
    e.preventDefault()
    setModalError('')
    setIsSubmitting(true)

    try {
      const packSizeNum = Math.max(1, parseInt(productForm.packSize, 10) || 1)
      const payload = {
        name: productForm.name.trim(),
        sku: productForm.sku.trim().toUpperCase(),
        barcode: productForm.barcode ? productForm.barcode.trim() : null,
        price: Number(productForm.price),
        cost: Number(productForm.cost || 0),
        stockQty: Number(productForm.stockQty || 0),
        storeroomQty: Number(productForm.storeroomQty || 0),
        reorderLevel: Number(productForm.reorderLevel || 5),
        categoryId: productForm.categoryId || null,
        packSize: packSizeNum,
        packagingType: productForm.packagingType || 'Carton',
        cartonCost: productForm.cartonCost ? Number(productForm.cartonCost) : undefined,
        cartonBarcode: productForm.cartonBarcode ? productForm.cartonBarcode.trim() : null,
      }

      if (editingProduct) {
        // UPDATE (PATCH)
        await api(`/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: payload,
        })
        setSuccess(`Product "${payload.name}" updated successfully`)
      } else {
        // CREATE (POST)
        await api('/products', {
          method: 'POST',
          body: {
            ...payload,
            branchId: currentBranch?.id || undefined,
          },
        })
        setSuccess(`Product "${payload.name}" created successfully`)
      }

      setIsProductModalOpen(false)
      await loadData()
    } catch (err) {
      setModalError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  // Handle Product Deletion (DELETE)
  async function handleDeleteProduct() {
    if (!deletingProduct) return
    setIsDeleting(true)
    try {
      const res = await api(`/products/${deletingProduct.id}`, {
        method: 'DELETE',
      })
      setSuccess(res.message || `Product "${deletingProduct.name}" removed`)
      setDeletingProduct(null)
      await loadData()
    } catch (err) {
      setError(err.message)
    } finally {
      setIsDeleting(false)
    }
  }

  // Handle Quick Restock Submission
  async function handleRestockSubmit(e) {
    e.preventDefault()
    if (!restockingProduct) return
    const inputNumber = Number(restockQty)
    if (isNaN(inputNumber) || inputNumber < 0) {
      setError('Please enter a valid stock number')
      return
    }

    try {
      await api(`/products/${restockingProduct.id}/restock`, {
        method: 'POST',
        body: {
          qty: inputNumber,
          mode: restockMode,
          unitCost: restockCost !== '' ? Number(restockCost) : Number(restockingProduct.cost || 0),
          price: restockPrice !== '' ? Number(restockPrice) : Number(restockingProduct.price || 0),
          note: restockNote.trim() || undefined,
        },
      })
      const newStock =
        restockMode === 'ADD'
          ? Number(restockingProduct.stock_qty) + inputNumber
          : inputNumber
      setSuccess(`Stock updated for ${restockingProduct.name} (Now: ${newStock})`)
      setRestockingProduct(null)
      setRestockQty('')
      setRestockCost('')
      setRestockPrice('')
      setRestockNote('')
      await loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  // Category Management Handlers
  async function handleCategorySubmit(e) {
    e.preventDefault()
    setCatModalError('')
    try {
      if (editingCat) {
        await api(`/products/categories/${editingCat.id}`, {
          method: 'PATCH',
          body: categoryForm,
        })
        setSuccess(`Category "${categoryForm.name}" updated`)
      } else {
        await api('/products/categories', {
          method: 'POST',
          body: categoryForm,
        })
        setSuccess(`Category "${categoryForm.name}" created`)
      }
      setCategoryForm({ name: '', description: '' })
      setEditingCat(null)
      await loadData()
    } catch (err) {
      setCatModalError(err.message)
    }
  }

  async function handleDeleteCategory(cat) {
    if (!confirm(`Are you sure you want to delete category "${cat.name}"? Products in this category will become Uncategorised.`)) {
      return
    }
    try {
      await api(`/products/categories/${cat.id}`, {
        method: 'DELETE',
      })
      setSuccess(`Category "${cat.name}" deleted`)
      if (editingCat?.id === cat.id) {
        setEditingCat(null)
        setCategoryForm({ name: '', description: '' })
      }
      await loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  // Profit margin calculation for product form
  const markupInfo = useMemo(() => {
    const cost = Number(productForm.cost) || 0
    const price = Number(productForm.price) || 0
    if (price <= 0 || cost <= 0) return null
    const profit = price - cost
    const margin = (profit / price) * 100
    return {
      profit,
      margin: margin.toFixed(1),
    }
  }, [productForm.cost, productForm.price])

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notifications */}
      {success && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 flex items-center gap-3 rounded-2xl bg-[var(--color-ink)] px-5 py-3.5 text-white shadow-2xl animate-fade-up">
          <CheckCircle2 className="h-5 w-5 text-emerald-400" />
          <span className="text-sm font-medium">{success}</span>
          <button onClick={() => setSuccess('')} className="ml-2 text-white/60 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 flex items-center gap-3 rounded-2xl bg-rose-950 px-5 py-3.5 text-rose-100 shadow-2xl border border-rose-800 animate-fade-up">
          <AlertTriangle className="h-5 w-5 text-rose-400" />
          <span className="text-sm font-medium">{error}</span>
          <button onClick={() => setError('')} className="ml-2 text-white/60 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--color-ink)]">
              Inventory & Products
            </h1>
            <span className="rounded-full bg-[var(--color-surface-2)] px-3 py-0.5 text-xs font-semibold text-[var(--color-muted)]">
              {products.length} {products.length === 1 ? 'Item' : 'Items'}
            </span>
            {currentBranch && (
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-bold text-emerald-800 flex items-center gap-1 shadow-2xs">
                <Building2 size={12} className="text-emerald-600" />
                <span>{currentBranch.name}</span>
              </span>
            )}
            {user?.role === 'MANAGER' && !currentBranch && (
              <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-0.5 text-xs font-bold text-blue-700">
                Created by you
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            {currentBranch
              ? `Managing catalogue and real-time stock for ${currentBranch.name}.`
              : user?.role === 'MANAGER'
              ? 'Viewing items created by you. Real-time catalogue, stock tracking, and pricing.'
              : 'Manage store catalogue, stock tracking, pricing, and product categories.'}
          </p>
        </div>

        {/* Action Buttons */}
        {isManagerOrAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Scan to Add or Restock Button */}
            <button
              type="button"
              onClick={() => setIsInventoryCameraOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-[var(--color-forest)] px-3.5 py-2.5 text-sm font-bold text-[var(--color-forest-text)] shadow-xs hover:bg-[var(--color-forest-deep)] hover:text-[var(--color-forest-deep-text)] transition cursor-pointer"
              title="Scan Barcode with Camera to Add New Item or Restock Existing Item"
            >
              <Camera className="h-4 w-4" />
              <span>Scan to Add / Restock</span>
            </button>

            <button
              onClick={() => setIsCategoryModalOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-[var(--color-line)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--color-ink)] shadow-sm hover:bg-[var(--color-surface)] transition cursor-pointer"
            >
              <Layers className="h-4 w-4 text-[var(--color-muted)]" />
              Categories ({categories.length})
            </button>

            <Link
              to="/storeroom?bulk=true"
              className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 shadow-sm hover:bg-amber-100 transition"
              title="Add items in bulk by cartons, wholesale packs, or unit counts"
            >
              <Boxes className="h-4 w-4 text-amber-700" />
              <span>Bulk Add (Cartons & Units)</span>
            </Link>

            <button
              onClick={openAddModal}
              className="flex items-center gap-2 rounded-xl bg-[var(--color-forest)] px-4 py-2.5 text-sm font-semibold text-[var(--color-forest-text)] shadow-sm hover:bg-[var(--color-forest-deep)] hover:text-[var(--color-forest-deep-text)] transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          </div>
        )}
      </div>

      {/* Inventory Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--color-line)] pb-1 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setInventoryTab('catalog')}
          className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${
            inventoryTab === 'catalog'
              ? 'bg-[var(--color-ink)] text-white shadow-xs'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
          }`}
        >
          <Package size={16} />
          <span>Product Catalog ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setInventoryTab('ledger')}
          className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${
            inventoryTab === 'ledger'
              ? 'bg-[var(--color-forest)] text-white shadow-xs'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
          }`}
        >
          <TrendingUp size={16} />
          <span>Stock History & Restock Ledger</span>
        </button>
      </div>

      {/* Stock History & Restock Ledger Tab View */}
      {inventoryTab === 'ledger' && (
        <StockLedgerTab
          currency={currency}
          onFastRestock={(p) => {
            setRestockingProduct(p)
            setRestockQty('10')
            setRestockMode('ADD')
            setRestockCost(p.cost !== null && p.cost !== undefined ? String(p.cost) : '')
            setRestockPrice(p.price !== null && p.price !== undefined ? String(p.price) : '')
            setRestockNote('Ledger restock')
          }}
        />
      )}

      {/* Product Catalog Tab View */}
      {inventoryTab === 'catalog' && (
        <>

      {/* Inventory Stat Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4.5 shadow-sm">
          <div className="flex items-center justify-between text-[var(--color-muted)]">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Products</span>
            <Boxes className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--color-ink)]">{stats.total}</div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">Active in catalogue</div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4.5 shadow-sm">
          <div className="flex items-center justify-between text-amber-600">
            <span className="text-xs font-semibold uppercase tracking-wider">Low Stock</span>
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-700">{stats.lowStock}</div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">Below reorder level</div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4.5 shadow-sm">
          <div className="flex items-center justify-between text-rose-600">
            <span className="text-xs font-semibold uppercase tracking-wider">Out of Stock</span>
            <Archive className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">{stats.outOfStock}</div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">Requires immediate restock</div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4.5 shadow-sm">
          <div className="flex items-center justify-between text-[var(--color-forest)]">
            <span className="text-xs font-semibold uppercase tracking-wider">Retail Value</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--color-ink)]">
            {money(stats.totalValuation, currency)}
          </div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">Total inventory worth</div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        {/* Search input */}
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-muted)]" />
          <input
            type="text"
            placeholder="Search by product name, SKU, or category..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] py-2 pl-9 pr-8 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Dropdown */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] outline-none"
          >
            <option value="ALL">All Categories</option>
            <option value="UNCATEGORISED">Uncategorised</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.product_count || 0})
              </option>
            ))}
          </select>

          {/* Stock Filter Dropdown */}
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] outline-none"
          >
            <option value="ALL">All Stock Levels</option>
            <option value="IN_STOCK">In Stock</option>
            <option value="LOW_STOCK">Low Stock</option>
            <option value="OUT_OF_STOCK">Out of Stock</option>
          </select>

          {/* Refresh button */}
          <button
            onClick={loadData}
            title="Refresh Inventory"
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-2 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-ink)] transition"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Inventory Table */}
      <div className="overflow-hidden rounded-3xl border border-[var(--color-line)] bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--color-line)] bg-[var(--color-surface)]/60 text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
              <tr>
                <th className="py-3.5 pl-6 pr-4">Product & SKU</th>
                <th className="py-3.5 px-4">Category</th>
                {user?.role === 'ADMIN' && <th className="py-3.5 px-4">Created By</th>}
                <th className="py-3.5 px-4 text-right">Cost</th>
                <th className="py-3.5 px-4 text-right">Selling Price</th>
                <th className="py-3.5 px-4 text-center">Floor Stock</th>
                <th className="py-3.5 px-4 text-center">Storeroom</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                {isManagerOrAdmin && <th className="py-3.5 pl-4 pr-6 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-line)]">
              {loading && products.length === 0 ? (
                <tr>
                  <td colSpan={user?.role === 'ADMIN' ? 9 : 8} className="py-12 text-center text-[var(--color-muted)]">
                    <RefreshCw className="mx-auto mb-2 h-6 w-6 animate-spin text-[var(--color-forest)]" />
                    Loading products catalogue...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={user?.role === 'ADMIN' ? 9 : 8} className="py-12 text-center text-[var(--color-muted)]">
                    <Package className="mx-auto mb-2 h-8 w-8 text-[var(--color-muted)]/50" />
                    <p className="font-semibold text-[var(--color-ink)]">No products found</p>
                    <p className="mt-1 text-xs">
                      {searchQuery || selectedCategory !== 'ALL' || stockFilter !== 'ALL'
                        ? 'Try clearing filters or search query.'
                        : 'Click "Add Product" above to create your first inventory item.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isLow = p.stock_qty > 0 && p.stock_qty <= p.reorder_level
                  const isOut = p.stock_qty <= 0
                  const isFocused = focusedId === p.id
                  const marginPercent =
                    p.price > 0 && p.cost > 0
                      ? (((p.price - p.cost) / p.price) * 100).toFixed(0)
                      : null

                  return (
                    <tr
                      key={p.id}
                      id={`product-${p.id}`}
                      className={`transition-colors hover:bg-[var(--color-surface)]/40 ${
                        isFocused ? 'bg-[var(--color-forest)]/10 font-medium' : ''
                      }`}
                    >
                      {/* Product Name & SKU / Barcode */}
                      <td className="py-4 pl-6 pr-4">
                        <div className="font-semibold text-[var(--color-ink)]">{p.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs text-[var(--color-muted)]">
                          <span className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink)]">
                            SKU: {p.sku}
                          </span>
                          {p.barcode && (
                            <span className="rounded bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 flex items-center gap-1">
                              <ScanLine size={10} /> {p.barcode}
                            </span>
                          )}
                          {p.pack_size > 1 && (
                            <span className="font-sans rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 flex items-center gap-1">
                              📦 {p.packaging_type || 'Carton'} of {p.pack_size}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-4 px-4">
                        {p.category_name ? (
                          <span className="inline-flex items-center rounded-lg bg-[var(--color-surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink-soft)]">
                            {p.category_name}
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--color-muted)] italic">Uncategorised</span>
                        )}
                      </td>

                      {/* Creator Manager (Admin view) */}
                      {user?.role === 'ADMIN' && (
                        <td className="py-4 px-4">
                          <span className="inline-flex items-center rounded-lg bg-[var(--color-surface-2)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]">
                            {p.creator_name || 'Admin / System'}
                          </span>
                        </td>
                      )}

                      {/* Cost */}
                      <td className="py-4 px-4 text-right text-[var(--color-muted)]">
                        {p.cost > 0 ? money(p.cost, currency) : '—'}
                      </td>

                      {/* Selling Price & Margin */}
                      <td className="py-4 px-4 text-right">
                        <div className="font-semibold text-[var(--color-ink)]">
                          {money(p.price, currency)}
                        </div>
                        {marginPercent && (
                          <div className="text-[11px] font-medium text-emerald-700">
                            +{marginPercent}% margin
                          </div>
                        )}
                      </td>

                      {/* Floor Stock Level */}
                      <td className="py-4 px-4 text-center">
                        <div className="inline-flex items-baseline gap-1 font-mono">
                          <span
                            className={`text-base font-bold ${
                              isOut
                                ? 'text-rose-600'
                                : isLow
                                ? 'text-amber-600'
                                : 'text-[var(--color-forest)]'
                            }`}
                          >
                            {p.stock_qty}
                          </span>
                          <span className="text-xs text-[var(--color-muted)]">
                            / {p.reorder_level} min
                          </span>
                        </div>
                      </td>

                      {/* Storeroom Stock Level */}
                      <td className="py-4 px-4 text-center">
                        <div className="flex flex-col items-center gap-1 font-mono">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              (p.storeroom_qty || 0) > 0
                                ? 'bg-indigo-50 border border-indigo-200/80 text-indigo-700'
                                : 'bg-zinc-100 text-zinc-500'
                            }`}
                          >
                            <Archive className="h-3 w-3" />
                            {p.storeroom_qty || 0}
                          </span>
                          {p.pack_size > 1 && (p.storeroom_qty || 0) > 0 && (
                            <span className="font-sans text-[10px] font-bold text-amber-900 bg-amber-100/80 border border-amber-200 rounded px-1.5 py-0.5 whitespace-nowrap">
                              📦 {Math.floor((p.storeroom_qty || 0) / p.pack_size)} {p.packaging_type || 'ctn'}{(p.storeroom_qty || 0) % p.pack_size > 0 ? ` + ${(p.storeroom_qty || 0) % p.pack_size}` : ''}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status Badge */}
                      <td className="py-4 px-4 text-center">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            In Stock
                          </span>
                        )}
                      </td>

                      {/* Actions: Edit, Restock, Transfer, Delete */}
                      {isManagerOrAdmin && (
                        <td className="py-4 pl-4 pr-6 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Transfer button */}
                            <button
                              onClick={() => openTransferModal(p)}
                              title="Transfer Stock between Storeroom & Shop Floor"
                              className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition shadow-xs inline-flex items-center gap-1"
                            >
                              <ArrowUpDown className="h-3.5 w-3.5" />
                              <span className="hidden xl:inline">Transfer</span>
                            </button>

                            {/* Restock button */}
                            <button
                              onClick={() => {
                                setRestockingProduct(p)
                                setRestockQty('')
                                setRestockMode('ADD')
                              }}
                              title="Adjust Stock"
                              className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition shadow-xs"
                            >
                              Restock
                            </button>

                            {/* QR & Barcode Label button */}
                            <button
                              onClick={() => setQrProduct(p)}
                              title="View & Print QR / Barcode Label"
                              className="rounded-lg border border-[var(--color-line)] bg-white p-1.5 text-[var(--color-muted)] hover:border-emerald-600 hover:text-emerald-700 transition shadow-xs"
                            >
                              <QrCode className="h-4 w-4" />
                            </button>

                            {/* Edit button */}
                            <button
                              onClick={() => openEditModal(p)}
                              title="Edit Product"
                              className="rounded-lg border border-[var(--color-line)] bg-white p-1.5 text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] transition shadow-xs"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>

                            {/* Delete button */}
                            <button
                              onClick={() => setDeletingProduct(p)}
                              title="Remove Product"
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 hover:text-rose-700 transition shadow-xs"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* ========================================================================= */}
      {/* 1. ADD / EDIT PRODUCT MODAL                                               */}
      {/* ========================================================================= */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-2xl sm:p-8">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[var(--color-ink)]">
                  {editingProduct ? 'Edit Product' : 'Add New Product'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                  {editingProduct
                    ? `Updating details for SKU: ${editingProduct.sku}`
                    : 'Fill in product information to add it to the inventory catalog.'}
                </p>
              </div>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleProductSubmit} className="mt-5 space-y-4">
              {/* Product Name */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                  Product Name <span className="text-rose-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Basmati Rice 5kg"
                  value={productForm.name}
                  onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                />
              </div>

              {/* SKU & Category Row */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                      SKU Code <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={generateSku}
                      className="text-[11px] font-semibold text-[var(--color-forest)] hover:underline"
                    >
                      Generate SKU
                    </button>
                  </div>
                  <input
                    required
                    type="text"
                    placeholder="e.g. RICE-001"
                    value={productForm.sku}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, sku: e.target.value.toUpperCase() }))
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 font-mono text-sm uppercase outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                      Barcode / QR (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCameraScanningForm(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-forest)] hover:underline"
                    >
                      <Camera size={13} /> Camera Scan
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. 600123456789 or scan"
                    value={productForm.barcode || ''}
                    onChange={(e) => setProductForm((f) => ({ ...f, barcode: e.target.value }))}
                    onBlur={async (e) => {
                      const val = e.target.value.trim()
                      if (!val || productForm.name) return
                      try {
                        const initial = await lookupInitialBarcode(val)
                        if (initial?.name) {
                          setProductForm((f) => ({
                            ...f,
                            name: f.name || initial.name,
                            sku: f.sku || initial.sku || `SKU-${val}`,
                            price: f.price || (initial.price !== undefined ? String(initial.price) : ''),
                            cost: f.cost || (initial.cost !== undefined ? String(initial.cost) : ''),
                            categoryId: f.categoryId || initial.categoryId || '',
                          }))
                          const sourceLabel = initial.source === 'INTERNET_LOOKUP'
                            ? `🌐 Identified online via ${initial.sourceProvider || 'Global Registry'}`
                            : `from ${initial.sourceBranch || 'Store Catalog'}`
                          setSuccess(`Auto-filled: "${initial.name}" (${sourceLabel}).`)
                        }
                      } catch {}
                    }}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 font-mono text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                </div>
              </div>

              {/* Category Selection */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                  Category
                </label>
                <select
                  value={productForm.categoryId}
                  onChange={(e) => setProductForm((f) => ({ ...f, categoryId: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                >
                  <option value="">Uncategorised</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Price & Cost Row */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                    Selling Price ({currency}) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={productForm.price}
                    onChange={(e) => setProductForm((f) => ({ ...f, price: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                    Cost Price ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={productForm.cost}
                    onChange={(e) => setProductForm((f) => ({ ...f, cost: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                </div>
              </div>

              {/* Margin preview banner */}
              {markupInfo && (
                <div className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 border border-emerald-200 flex items-center justify-between">
                  <span>
                    Gross Profit per unit: <strong>{money(markupInfo.profit, currency)}</strong>
                  </span>
                  <span className="font-bold">Margin: {markupInfo.margin}%</span>
                </div>
              )}

              {/* Wholesale Packaging & Carton Configuration */}
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-[var(--color-forest-deep)] font-bold text-xs uppercase tracking-wider">
                  <Boxes size={15} />
                  <span>Wholesale Packaging & Carton Specification</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                      Packaging Type
                    </label>
                    <select
                      value={productForm.packagingType}
                      onChange={(e) => setProductForm((f) => ({ ...f, packagingType: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    >
                      <option value="Carton">Carton</option>
                      <option value="Box">Box</option>
                      <option value="Case">Case</option>
                      <option value="Bag">Bag</option>
                      <option value="Bale">Bale</option>
                      <option value="Pack">Pack</option>
                      <option value="Sack">Sack</option>
                      <option value="Crate">Crate</option>
                      <option value="Piece">Piece / Single</option>
                    </select>
                    <span className="text-[10px] text-[var(--color-muted)]">Container type</span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                      Units per {productForm.packagingType || 'Carton'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="1"
                      value={productForm.packSize}
                      onChange={(e) => setProductForm((f) => ({ ...f, packSize: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                    <span className="text-[10px] text-[var(--color-muted)]">e.g. 24 tins per carton</span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                      Cost per {productForm.packagingType || 'Carton'} ({currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Optional"
                      value={productForm.cartonCost}
                      onChange={(e) => {
                        const cc = e.target.value
                        setProductForm((f) => {
                          const ps = Math.max(1, parseInt(f.packSize, 10) || 1)
                          const updatedCost = cc && parseFloat(cc) > 0 ? (parseFloat(cc) / ps).toFixed(2) : f.cost
                          return { ...f, cartonCost: cc, cost: updatedCost }
                        })
                      }}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                    <span className="text-[10px] text-[var(--color-muted)]">Auto-syncs unit cost</span>
                  </div>
                </div>
              </div>

              {/* Stock Quantities & Reorder Level */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                    Floor Stock (POS Units)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={productForm.stockQty}
                    onChange={(e) => setProductForm((f) => ({ ...f, stockQty: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                  <span className="text-[10px] text-[var(--color-muted)]">Available on shop floor</span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                    Storeroom Stock (Units)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={productForm.storeroomQty}
                    onChange={(e) => setProductForm((f) => ({ ...f, storeroomQty: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                  <span className="text-[10px] text-[var(--color-muted)]">
                    {(parseInt(productForm.packSize, 10) || 1) > 1 ? (
                      `≈ ${Math.floor((parseInt(productForm.storeroomQty, 10) || 0) / (parseInt(productForm.packSize, 10) || 1))} ${productForm.packagingType || 'Carton'}s in reserve`
                    ) : (
                      'Warehouse / backstore'
                    )}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                    Reorder Alert Level (Units)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="5"
                    value={productForm.reorderLevel}
                    onChange={(e) => setProductForm((f) => ({ ...f, reorderLevel: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                  <span className="text-[10px] text-[var(--color-muted)]">Threshold for warning</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="rounded-xl border border-[var(--color-line)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[var(--color-forest)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : editingProduct
                    ? 'Save Changes'
                    : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. DELETE PRODUCT CONFIRMATION MODAL                                      */}
      {/* ========================================================================= */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-rose-200 bg-white p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                <Trash2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  Delete Product
                </h3>
                <p className="text-xs text-[var(--color-muted)]">This action will remove the item</p>
              </div>
            </div>

            <p className="mt-4 text-sm text-[var(--color-ink)]">
              Are you sure you want to delete{' '}
              <strong className="text-rose-700">{deletingProduct.name}</strong> (SKU:{' '}
              <span className="font-mono">{deletingProduct.sku}</span>)?
            </p>

            <p className="mt-2 text-xs text-[var(--color-muted)] bg-[var(--color-surface)] p-3 rounded-xl border border-[var(--color-line)]">
              ℹ If this product has previous sale records, it will be safely deactivated so your
              past sales history and reports remain accurate.
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                disabled={isDeleting}
                className="rounded-xl border border-[var(--color-line)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteProduct}
                disabled={isDeleting}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 transition disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Yes, Delete Product'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. QUICK RESTOCK MODAL                                                    */}
      {/* ========================================================================= */}
      {restockingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  Quick Stock Adjustment
                </h3>
                <p className="text-xs text-[var(--color-muted)]">
                  {restockingProduct.name} ({restockingProduct.sku})
                </p>
              </div>
              <button
                onClick={() => setRestockingProduct(null)}
                className="rounded-full p-1 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRestockSubmit} className="mt-4 space-y-4">
              <div className="flex items-center justify-between rounded-xl bg-[var(--color-surface)] p-3">
                <span className="text-xs font-semibold text-[var(--color-muted)]">Current Stock</span>
                <span className="text-lg font-bold text-[var(--color-ink)]">
                  {restockingProduct.stock_qty} units
                </span>
              </div>

              {/* Mode Toggle: Add units vs Set total */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--color-surface)] p-1">
                <button
                  type="button"
                  onClick={() => setRestockMode('ADD')}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    restockMode === 'ADD'
                      ? 'bg-white text-[var(--color-ink)] shadow-xs'
                      : 'text-[var(--color-muted)]'
                  }`}
                >
                  + Add Stock Quantity
                </button>
                <button
                  type="button"
                  onClick={() => setRestockMode('SET')}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    restockMode === 'SET'
                      ? 'bg-white text-[var(--color-ink)] shadow-xs'
                      : 'text-[var(--color-muted)]'
                  }`}
                >
                  = Set Total Stock
                </button>
              </div>

              {/* Quantity input */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                  {restockMode === 'ADD' ? 'Quantity to Add' : 'New Total Quantity'}
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  autoFocus
                  placeholder={restockMode === 'ADD' ? 'e.g. 20' : 'e.g. 50'}
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-base font-semibold outline-none ring-[var(--color-forest)] focus:ring-2"
                />
              </div>

              {/* Quick pill increments */}
              {restockMode === 'ADD' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--color-muted)]">Quick add:</span>
                  {[5, 10, 25, 50, 100].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRestockQty(String((Number(restockQty) || 0) + n))}
                      className="rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs font-semibold hover:bg-[var(--color-surface)]"
                    >
                      +{n}
                    </button>
                  ))}
                </div>
              )}

              {/* Optional Cost and Price Updates */}
              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[var(--color-line)]/50">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--color-muted)]">
                    Unit Cost ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={String(restockingProduct.cost || '0.00')}
                    value={restockCost}
                    onChange={(e) => setRestockCost(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--color-muted)]">
                    Selling Price ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={String(restockingProduct.price || '0.00')}
                    value={restockPrice}
                    onChange={(e) => setRestockPrice(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-bold text-[var(--color-forest-deep)] outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--color-muted)]">
                  Intake Note / Supplier Ref (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Batch #402 from Kasoa Depot"
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
                />
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockingProduct(null)}
                  className="rounded-xl border border-[var(--color-line)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--color-forest)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-forest-deep)] transition"
                >
                  Save Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3.5. QUICK STOREROOM TRANSFER MODAL                                       */}
      {/* ========================================================================= */}
      {transferProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-2xl sm:p-8">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--color-ink)] flex items-center gap-2">
                  <ArrowUpDown className="h-5 w-5 text-indigo-600" />
                  Stock Transfer
                </h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                  Move inventory between Storeroom & Shop Floor
                </p>
              </div>
              <button
                onClick={() => setTransferProduct(null)}
                className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {transferError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{transferError}</span>
              </div>
            )}

            <div className="mt-4 rounded-2xl bg-[var(--color-surface)] p-3.5 border border-[var(--color-line)]">
              <div className="font-bold text-sm text-[var(--color-ink)]">{transferProduct.name}</div>
              <div className="text-xs text-[var(--color-muted)] font-mono mt-0.5">SKU: {transferProduct.sku}</div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white p-2 rounded-xl border border-[var(--color-line)]">
                  <span className="text-[var(--color-muted)] block text-[10px] font-bold uppercase">Floor Stock (POS)</span>
                  <span className="text-sm font-bold text-[var(--color-forest)]">{transferProduct.stock_qty} units</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-[var(--color-line)]">
                  <span className="text-[var(--color-muted)] block text-[10px] font-bold uppercase">Storeroom Stock</span>
                  <span className="text-sm font-bold text-indigo-700">{transferProduct.storeroom_qty || 0} units</span>
                </div>
              </div>
            </div>

            <form onSubmit={handleTransferSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-1.5">
                  Transfer Direction
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTransferDirection('STOREROOM_TO_FLOOR')}
                    className={`p-2.5 rounded-xl border text-xs font-bold transition flex flex-col items-center gap-1 ${
                      transferDirection === 'STOREROOM_TO_FLOOR'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-xs'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <span>Storeroom ➔ Floor</span>
                    <span className="text-[10px] font-normal opacity-80">(Backstore to POS)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferDirection('FLOOR_TO_STOREROOM')}
                    className={`p-2.5 rounded-xl border text-xs font-bold transition flex flex-col items-center gap-1 ${
                      transferDirection === 'FLOOR_TO_STOREROOM'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-xs'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <span>Floor ➔ Storeroom</span>
                    <span className="text-[10px] font-normal opacity-80">(Return to Backstore)</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                  Transfer Quantity
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  autoFocus
                  placeholder="e.g. 10"
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-base font-semibold outline-none ring-indigo-500 focus:ring-2"
                />
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="text-[11px] text-[var(--color-muted)]">Quick:</span>
                  {[5, 10, 20, 50].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTransferQty(String(n))}
                      className="rounded-lg border border-[var(--color-line)] bg-white px-2 py-0.5 text-xs font-semibold hover:bg-[var(--color-surface)]"
                    >
                      {n}
                    </button>
                  ))}
                  {transferDirection === 'STOREROOM_TO_FLOOR' && (transferProduct.storeroom_qty || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setTransferQty(String(transferProduct.storeroom_qty || 0))}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      All ({transferProduct.storeroom_qty})
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--color-muted)]">
                  Transfer Reason / Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Restocked shelf display, aisle 2"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferProduct(null)}
                  className="rounded-xl border border-[var(--color-line)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferring}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition disabled:opacity-50"
                >
                  {transferring ? 'Transferring...' : 'Execute Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. CATEGORIES MANAGEMENT MODAL                                            */}
      {/* ========================================================================= */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 animate-fade-up overflow-y-auto">
          <div className="my-auto w-full max-w-2xl rounded-3xl border border-[var(--color-line)] bg-white p-5 shadow-2xl sm:p-8 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[var(--color-ink)]">
                  Category Management
                </h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                  Organise products into logical categories for faster POS checkout and reporting.
                </p>
              </div>
              <button
                onClick={() => {
                  setIsCategoryModalOpen(false)
                  setEditingCat(null)
                  setCategoryForm({ name: '', description: '' })
                }}
                className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {catModalError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{catModalError}</span>
              </div>
            )}

            <div className="mt-5 grid gap-6 lg:grid-cols-[1.1fr_1.3fr]">
              {/* Category Form */}
              <form onSubmit={handleCategorySubmit} className="space-y-3.5">
                <h3 className="text-sm font-bold text-[var(--color-ink)]">
                  {editingCat ? `Edit Category: ${editingCat.name}` : 'Create New Category'}
                </h3>

                <div>
                  <label className="block text-xs font-semibold text-[var(--color-muted)]">
                    Category Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Beverages"
                    value={categoryForm.name}
                    onChange={(e) => setCategoryForm((f) => ({ ...f, name: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--color-muted)]">
                    Description (optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Brief description..."
                    value={categoryForm.description}
                    onChange={(e) => setCategoryForm((f) => ({ ...f, description: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm outline-none ring-[var(--color-forest)] focus:ring-2"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--color-forest)] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[var(--color-forest-deep)] transition"
                  >
                    {editingCat ? 'Save Category' : 'Add Category'}
                  </button>
                  {editingCat && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(null)
                        setCategoryForm({ name: '', description: '' })
                      }}
                      className="rounded-xl border border-[var(--color-line)] px-3 py-2.5 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              {/* Existing Categories List */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-[var(--color-ink)]">
                  Existing Categories ({categories.length})
                </h3>
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1">
                  {categories.length === 0 ? (
                    <p className="text-xs text-[var(--color-muted)] italic py-4 text-center">
                      No categories created yet.
                    </p>
                  ) : (
                    categories.map((c) => (
                      <div
                        key={c.id}
                        className={`flex items-center justify-between rounded-xl border p-3 transition ${
                          editingCat?.id === c.id
                            ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/5'
                            : 'border-[var(--color-line)] bg-[var(--color-surface)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <div className="font-semibold text-sm text-[var(--color-ink)] truncate">
                            {c.name}
                          </div>
                          <div className="text-xs text-[var(--color-muted)]">
                            {c.product_count || 0} products {c.description && `· ${c.description}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCat(c)
                              setCategoryForm({ name: c.name, description: c.description || '' })
                            }}
                            className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[var(--color-surface)]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(c)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-600 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. PRODUCT QR CODE & BARCODE MODAL                                       */}
      {/* ========================================================================= */}
      {qrProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-white border border-[var(--color-line)] shadow-2xl p-5 sm:p-6 flex flex-col items-center text-center">
            <div className="w-full flex items-center justify-between pb-3 border-b border-[var(--color-line)] mb-4">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-emerald-600" />
                <h3 className="font-bold text-sm text-[var(--color-ink)]">QR & Barcode Label</h3>
              </div>
              <button
                onClick={() => setQrProduct(null)}
                className="p-1 rounded-lg text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="font-bold text-base text-[var(--color-ink)] mb-0.5">
              {qrProduct.name}
            </div>
            <div className="text-xs text-[var(--color-muted)] mb-4 font-mono">
              SKU: {qrProduct.sku} {qrProduct.barcode ? `· Barcode: ${qrProduct.barcode}` : ''}
            </div>

            {/* QR Code Graphic */}
            <div className="p-4 bg-white rounded-2xl border-2 border-[var(--color-line)] shadow-sm mb-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${qrProduct.name}`}
                  className="w-48 h-48 mx-auto"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-[var(--color-muted)]">
                  Generating QR code...
                </div>
              )}
            </div>

            <div className="text-base font-extrabold text-emerald-700 font-amount mb-4">
              {money(qrProduct.price, currency)}
            </div>

            <div className="w-full grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const printWin = window.open('', '_blank')
                  printWin.document.write(`
                    <html>
                      <head>
                        <title>Label - ${qrProduct.name}</title>
                        <style>
                          body { font-family: sans-serif; text-align: center; padding: 20px; }
                          h2 { margin: 4px 0; font-size: 16px; }
                          p { margin: 2px 0; font-size: 12px; color: #555; }
                          .price { font-size: 18px; font-weight: bold; margin-top: 8px; }
                          img { width: 180px; height: 180px; margin: 10px auto; display: block; }
                        </style>
                      </head>
                      <body onload="window.print(); window.close();">
                        <h2>${qrProduct.name}</h2>
                        <p>SKU: ${qrProduct.sku}</p>
                        ${qrProduct.barcode ? `<p>Barcode: ${qrProduct.barcode}</p>` : ''}
                        <img src="${qrDataUrl}" />
                        <div class="price">${money(qrProduct.price, currency)}</div>
                      </body>
                    </html>
                  `)
                  printWin.document.close()
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-xs font-bold transition shadow-sm"
              >
                <Printer size={14} /> Print Label
              </button>
              <button
                onClick={() => setQrProduct(null)}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)] text-[var(--color-ink)] py-2.5 text-xs font-semibold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner for Product Form */}
      <CameraBarcodeScanner
        isOpen={isCameraScanningForm}
        onClose={() => setIsCameraScanningForm(false)}
        onScan={async (scannedCode) => {
          setIsCameraScanningForm(false)
          setProductForm((f) => ({ ...f, barcode: scannedCode }))
          try {
            const initial = await lookupInitialBarcode(scannedCode)
            if (initial?.name) {
              setProductForm((f) => ({
                ...f,
                barcode: scannedCode,
                name: f.name || initial.name,
                sku: f.sku || initial.sku || `SKU-${scannedCode}`,
                price: f.price || (initial.price !== undefined ? String(initial.price) : ''),
                cost: f.cost || (initial.cost !== undefined ? String(initial.cost) : ''),
                categoryId: f.categoryId || initial.categoryId || '',
              }))
              const sourceLabel = initial.source === 'INTERNET_LOOKUP'
                ? `🌐 Identified online via ${initial.sourceProvider || 'Global Registry'}`
                : `from ${initial.sourceBranch || 'Store Catalog'}`
              setSuccess(`Auto-filled: "${initial.name}" (${sourceLabel}).`)
            }
          } catch {}
          return { name: `Scanned: ${scannedCode}`, sku: scannedCode }
        }}
        currency={currency}
      />
      {/* Camera Scanner Modal for Inventory (Restock / Add Item) */}
      <CameraBarcodeScanner
        isOpen={isInventoryCameraOpen}
        onClose={() => setIsInventoryCameraOpen(false)}
        onScan={handleInventoryScan}
        products={products}
        currency={currency}
      />
    </div>
  )
}
