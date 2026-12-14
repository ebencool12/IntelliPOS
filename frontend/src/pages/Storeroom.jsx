import { useEffect, useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArrowRightLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Filter,
  Plus,
  RefreshCw,
  Building2,
  CheckCircle2,
  AlertCircle,
  Clock,
  User,
  Layers,
  FileText,
  Boxes,
  Barcode,
  Sparkles,
  ShoppingBag,
  Package,
  PackageCheck,
  PackageOpen,
  ChevronRight,
  TrendingUp,
  Edit2,
  X,
  Save,
  PackagePlus,
  DollarSign,
  Tag,
  ClipboardList,
  FileSpreadsheet,
  Upload,
  Download,
  Trash2,
  PlusCircle,
  Table,
} from 'lucide-react'
import { api, money } from '../lib/api'
import { useBranch } from '../context/BranchContext'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import { playScanSound } from '../lib/sound'

const initialProductForm = {
  name: '',
  sku: '',
  barcode: '',
  price: '',
  cost: '',
  storeroomQty: '50',
  stockQty: '0',
  reorderLevel: '5',
  categoryId: '',
  packSize: '1',
  packagingType: 'Carton',
  cartonCost: '',
  stockEntryMode: 'units', // 'units' | 'cartons'
  initialCartons: '5',
}

export default function Storeroom() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { currentBranch, isMasterAdmin } = useBranch()
  const { user } = useAuth()
  const { settings } = useStore()
  const currency = settings?.currency || 'GHS'

  const [activeTab, setActiveTab] = useState('inventory') // 'inventory' | 'transfers'
  const [summary, setSummary] = useState(null)
  const [products, setProducts] = useState([])
  const [transfers, setTransfers] = useState([])
  const [loading, setLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState('all') // 'all' | 'has_storeroom' | 'low_storeroom'
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [categories, setCategories] = useState([])

  // Transfer Modal State
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [transferType, setTransferType] = useState('UNIT') // 'UNIT' | 'CARTON'
  const [transferCartons, setTransferCartons] = useState('1')
  const [transferQty, setTransferQty] = useState('10')
  const [transferDirection, setTransferDirection] = useState('TO_FLOOR') // 'TO_FLOOR' | 'TO_STOREROOM'
  const [transferNote, setTransferNote] = useState('')
  const [transferSubmitting, setTransferSubmitting] = useState(false)
  const [transferModalError, setTransferModalError] = useState('')

  // Intake Modal State
  const [isIntakeModalOpen, setIsIntakeModalOpen] = useState(false)
  const [intakeProduct, setIntakeProduct] = useState(null)
  const [intakeType, setIntakeType] = useState('CARTON') // 'CARTON' | 'UNIT'
  const [intakeCartons, setIntakeCartons] = useState('5')
  const [intakePackSize, setIntakePackSize] = useState('24')
  const [intakePackagingType, setIntakePackagingType] = useState('Carton')
  const [intakeLooseQty, setIntakeLooseQty] = useState('0')
  const [intakeCartonCost, setIntakeCartonCost] = useState('')
  const [intakeQty, setIntakeQty] = useState('50')
  const [intakeCost, setIntakeCost] = useState('')
  const [intakeNote, setIntakeNote] = useState('Supplier shipment intake')
  const [intakeSubmitting, setIntakeSubmitting] = useState(false)
  const [intakeModalError, setIntakeModalError] = useState('')

  // Product Add / Edit Modal State
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [productForm, setProductForm] = useState(initialProductForm)
  const [productModalError, setProductModalError] = useState('')
  const [productSubmitting, setProductSubmitting] = useState(false)

  // Bulk Add Modal State
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false)
  const [bulkMode, setBulkMode] = useState('grid') // 'grid' | 'paste'
  const [bulkEntryMode, setBulkEntryMode] = useState('carton') // 'carton' | 'unit'
  const [bulkTargetLocation, setBulkTargetLocation] = useState('STOREROOM') // 'STOREROOM' | 'FLOOR'
  const [bulkPasteText, setBulkPasteText] = useState('')
  const [bulkRows, setBulkRows] = useState([
    { id: 1, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
    { id: 2, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
    { id: 3, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
    { id: 4, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
    { id: 5, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
  ])
  const [bulkSubmitting, setBulkSubmitting] = useState(false)
  const [bulkModalError, setBulkModalError] = useState('')

  async function loadData(showSpin = false) {
    if (showSpin) setIsRefreshing(true)
    setError('')
    try {
      const [sumRes, prodRes, transRes, catRes] = await Promise.all([
        api('/storeroom/summary'),
        api('/storeroom/products'),
        api('/storeroom/transfers'),
        api('/products/categories'),
      ])
      setSummary(sumRes.summary || null)
      setProducts(prodRes.products || [])
      setTransfers(transRes.transfers || [])
      setCategories(catRes.categories || [])
    } catch (err) {
      setError(err.message || 'Failed to load storeroom data')
    } finally {
      setLoading(false)
      if (showSpin) setIsRefreshing(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [currentBranch])

  useEffect(() => {
    if (searchParams.get('bulk') === 'true') {
      openBulkModal()
    }
  }, [searchParams])

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))

      const matchesCat = categoryFilter === 'ALL' || p.category_id === categoryFilter

      let matchesFilter = true
      if (filterType === 'has_storeroom') {
        matchesFilter = (p.storeroom_qty || 0) > 0
      } else if (filterType === 'low_storeroom') {
        matchesFilter = (p.storeroom_qty || 0) <= (p.reorder_level || 5)
      }

      return matchesSearch && matchesCat && matchesFilter
    })
  }, [products, searchQuery, categoryFilter, filterType])

  // Open Transfer Modal for a product
  function openTransferModal(product, direction = 'TO_FLOOR') {
    setSelectedProduct(product)
    setTransferDirection(direction)
    const packSize = product.pack_size || 1
    const hasCartons = packSize > 1
    setTransferType(hasCartons ? 'CARTON' : 'UNIT')
    setTransferCartons('1')
    setTransferQty(
      direction === 'TO_FLOOR'
        ? String(Math.min(product.storeroom_qty || 10, 10) || 1)
        : String(Math.min(product.stock_qty || 10, 10) || 1)
    )
    setTransferNote(
      direction === 'TO_FLOOR'
        ? 'Restock front shelves for POS sales'
        : 'Return excess floor stock to storeroom'
    )
    setTransferModalError('')
    setIsTransferModalOpen(true)
  }

  // Handle Transfer Submit
  async function handleTransferSubmit(e) {
    e.preventDefault()
    if (!selectedProduct) return
    const isCarton = transferType === 'CARTON'
    const cartonsVal = parseInt(transferCartons, 10)
    const qtyVal = parseInt(transferQty, 10)

    if (isCarton && (!cartonsVal || cartonsVal <= 0)) {
      setTransferModalError('Please enter a valid positive carton count.')
      return
    }
    if (!isCarton && (!qtyVal || qtyVal <= 0)) {
      setTransferModalError('Please enter a valid positive quantity.')
      return
    }

    setTransferSubmitting(true)
    setTransferModalError('')
    try {
      const res = await api('/storeroom/transfer', {
        method: 'POST',
        body: {
          productId: selectedProduct.id,
          transferType,
          cartons: isCarton ? cartonsVal : undefined,
          qty: !isCarton ? qtyVal : undefined,
          direction: transferDirection,
          notes: transferNote.trim(),
        },
      })
      playScanSound('success')
      setSuccess(res.message || 'Stock transfer recorded successfully!')
      setTimeout(() => setSuccess(''), 4500)
      setIsTransferModalOpen(false)
      loadData(false)
    } catch (err) {
      playScanSound('error')
      setTransferModalError(err.message || 'Transfer failed.')
    } finally {
      setTransferSubmitting(false)
    }
  }

  // Open Intake Modal
  function openIntakeModal(product) {
    setIntakeProduct(product)
    const packSize = product.pack_size || 1
    const pkgType = product.packaging_type || 'Carton'
    setIntakeType(packSize > 1 ? 'CARTON' : 'UNIT')
    setIntakeCartons('5')
    setIntakePackSize(String(packSize))
    setIntakePackagingType(pkgType)
    setIntakeLooseQty('0')
    setIntakeCartonCost(product.carton_cost ? String(product.carton_cost) : (product.cost && packSize > 1 ? String((product.cost * packSize).toFixed(2)) : ''))
    setIntakeQty(String(packSize > 1 ? packSize * 5 : 50))
    setIntakeCost(product.cost ? String(product.cost) : '')
    setIntakeNote('Supplier intake into storeroom')
    setIntakeModalError('')
    setIsIntakeModalOpen(true)
  }

  // Handle Intake Submit
  async function handleIntakeSubmit(e) {
    e.preventDefault()
    if (!intakeProduct) return
    const isCarton = intakeType === 'CARTON'
    const cartonsVal = parseInt(intakeCartons, 10)
    const qtyVal = parseInt(intakeQty, 10)

    if (isCarton && (!cartonsVal || cartonsVal <= 0)) {
      setIntakeModalError('Please enter a valid positive carton count.')
      return
    }
    if (!isCarton && (!qtyVal || qtyVal <= 0)) {
      setIntakeModalError('Please enter a valid positive quantity.')
      return
    }

    setIntakeSubmitting(true)
    setIntakeModalError('')
    try {
      const res = await api('/storeroom/intake', {
        method: 'POST',
        body: {
          productId: intakeProduct.id,
          intakeType,
          cartons: isCarton ? cartonsVal : undefined,
          packSize: isCarton ? parseInt(intakePackSize, 10) || 1 : undefined,
          packagingType: isCarton ? intakePackagingType : undefined,
          looseQty: isCarton ? parseInt(intakeLooseQty, 10) || 0 : undefined,
          cartonCost: isCarton && intakeCartonCost ? Number(intakeCartonCost) : undefined,
          qty: !isCarton ? qtyVal : undefined,
          unitCost: !isCarton && intakeCost ? Number(intakeCost) : undefined,
          note: intakeNote.trim(),
        },
      })
      playScanSound('success')
      setSuccess(res.message || 'Received stock into storeroom successfully!')
      setTimeout(() => setSuccess(''), 4500)
      setIsIntakeModalOpen(false)
      loadData(false)
    } catch (err) {
      playScanSound('error')
      setIntakeModalError(err.message || 'Intake failed.')
    } finally {
      setIntakeSubmitting(false)
    }
  }

  // Live profit and margin calculation for product form
  const markupInfo = useMemo(() => {
    const p = parseFloat(productForm.price) || 0
    const c = parseFloat(productForm.cost) || 0
    if (p <= 0 || c <= 0) return null
    const profit = p - c
    const margin = ((profit / p) * 100).toFixed(1)
    return { profit, margin }
  }, [productForm.price, productForm.cost])

  // Open modal to add a new item directly to storeroom
  function openAddProductModal() {
    setEditingProduct(null)
    setProductForm({
      name: '',
      sku: '',
      barcode: '',
      price: '',
      cost: '',
      storeroomQty: '50',
      stockQty: '0',
      reorderLevel: '5',
      categoryId: '',
      packSize: '1',
      packagingType: 'Carton',
      cartonCost: '',
      stockEntryMode: 'units',
      initialCartons: '5',
    })
    setProductModalError('')
    setIsProductModalOpen(true)
  }

  // Open modal to edit an existing item at storeroom
  function openEditProductModal(product) {
    setEditingProduct(product)
    const packSize = product.pack_size || 1
    setProductForm({
      name: product.name || '',
      sku: product.sku || '',
      barcode: product.barcode || '',
      price: String(product.price ?? ''),
      cost: String(product.cost ?? ''),
      storeroomQty: String(product.storeroom_qty ?? '0'),
      stockQty: String(product.stock_qty ?? '0'),
      reorderLevel: String(product.reorder_level ?? '5'),
      categoryId: product.category_id || '',
      packSize: String(packSize),
      packagingType: product.packaging_type || 'Carton',
      cartonCost: product.carton_cost ? String(product.carton_cost) : '',
      stockEntryMode: 'units',
      initialCartons: packSize > 1 ? String(Math.floor((product.storeroom_qty || 0) / packSize)) : '0',
    })
    setProductModalError('')
    setIsProductModalOpen(true)
  }

  // Generate SKU helper
  function generateSku() {
    const prefix = productForm.name
      ? productForm.name.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'STR')
      : 'STR'
    const random = Math.floor(1000 + Math.random() * 9000)
    setProductForm((f) => ({ ...f, sku: `${prefix}-${random}` }))
  }

  // Handle Add / Edit product submit
  async function handleProductSubmit(e) {
    e.preventDefault()
    setProductModalError('')
    setProductSubmitting(true)

    try {
      const packSizeNum = Math.max(1, parseInt(productForm.packSize, 10) || 1)
      let initialStoreroom = Number(productForm.storeroomQty || 0)
      if (!editingProduct && productForm.stockEntryMode === 'cartons') {
        const cCount = Math.max(0, parseInt(productForm.initialCartons, 10) || 0)
        initialStoreroom = cCount * packSizeNum
      }

      const payload = {
        name: productForm.name.trim(),
        sku: productForm.sku.trim().toUpperCase(),
        barcode: productForm.barcode ? productForm.barcode.trim() : null,
        price: Number(productForm.price),
        cost: Number(productForm.cost || 0),
        storeroomQty: initialStoreroom,
        stockQty: Number(productForm.stockQty || 0),
        reorderLevel: Number(productForm.reorderLevel || 5),
        categoryId: productForm.categoryId || null,
        packSize: packSizeNum,
        packagingType: productForm.packagingType || 'Carton',
        cartonCost: productForm.cartonCost ? Number(productForm.cartonCost) : undefined,
      }

      if (editingProduct) {
        await api(`/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: payload,
        })
        playScanSound('success')
        setSuccess(`Item "${payload.name}" updated successfully!`)
      } else {
        await api('/products', {
          method: 'POST',
          body: {
            ...payload,
            branchId: currentBranch?.id || undefined,
          },
        })
        playScanSound('success')
        setSuccess(`Item "${payload.name}" added to Storeroom inventory!`)
      }

      setTimeout(() => setSuccess(''), 4500)
      setIsProductModalOpen(false)
      loadData(false)
    } catch (err) {
      playScanSound('error')
      setProductModalError(err.message || 'Failed to save product')
    } finally {
      setProductSubmitting(false)
    }
  }

  // Live Summary metrics for the bulk table
  const bulkSummaryStats = useMemo(() => {
    let filledItems = 0
    let totalCartons = 0
    let totalUnits = 0
    let totalEstimatedCost = 0
    let totalEstimatedValue = 0

    for (const r of bulkRows) {
      if (r.name && r.name.trim()) {
        filledItems++
        const isCarton = bulkEntryMode === 'carton' || r.entryType === 'CARTON' || (r.cartons && parseInt(r.cartons, 10) > 0)
        const packSize = Math.max(1, parseInt(r.packSize, 10) || 1)
        const cartons = Math.max(0, parseInt(r.cartons, 10) || 0)
        const u = isCarton ? (cartons * packSize) : (parseInt(r.unitsCount, 10) || 0)
        const p = parseFloat(r.price) || 0
        const cost = parseFloat(r.cost) || 0
        totalCartons += cartons
        totalUnits += u
        totalEstimatedCost += u * cost
        totalEstimatedValue += u * p
      }
    }

    return { filledItems, totalCartons, totalUnits, totalEstimatedCost, totalEstimatedValue }
  }, [bulkRows, bulkEntryMode])

  // Open Bulk Modal
  function openBulkModal() {
    setBulkRows([
      { id: Date.now() + 1, name: '', entryType: 'CARTON', cartons: '10', packSize: '24', packagingType: 'Carton', unitsCount: '240', cartonCost: '', cost: '', price: '', categoryId: '' },
      { id: Date.now() + 2, name: '', entryType: 'CARTON', cartons: '5', packSize: '12', packagingType: 'Carton', unitsCount: '60', cartonCost: '', cost: '', price: '', categoryId: '' },
      { id: Date.now() + 3, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
      { id: Date.now() + 4, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
      { id: Date.now() + 5, name: '', entryType: 'CARTON', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
    ])
    setBulkPasteText('')
    setBulkTargetLocation('STOREROOM')
    setBulkMode('grid')
    setBulkEntryMode('carton')
    setBulkModalError('')
    setIsBulkModalOpen(true)
  }

  function closeBulkModal() {
    setIsBulkModalOpen(false)
    if (searchParams.get('bulk') === 'true') {
      const next = new URLSearchParams(searchParams)
      next.delete('bulk')
      setSearchParams(next, { replace: true })
    }
  }

  function addBulkRows(count = 1) {
    setBulkRows((prev) => [
      ...prev,
      ...Array.from({ length: count }, (_, i) => ({
        id: Date.now() + Math.random() + i,
        name: '',
        entryType: bulkEntryMode === 'carton' ? 'CARTON' : 'UNIT',
        cartons: '',
        packSize: '24',
        packagingType: 'Carton',
        unitsCount: '',
        cartonCost: '',
        cost: '',
        price: '',
        categoryId: '',
      })),
    ])
  }

  function updateBulkRow(id, field, value) {
    setBulkRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row
        const updated = { ...row, [field]: value }

        if (field === 'cartons') {
          const c = parseInt(value, 10) || 0
          const ps = parseInt(row.packSize, 10) || 1
          updated.unitsCount = c > 0 ? String(c * ps) : ''
        } else if (field === 'packSize') {
          const ps = Math.max(1, parseInt(value, 10) || 1)
          const c = parseInt(row.cartons, 10) || 0
          if (c > 0) updated.unitsCount = String(c * ps)
          if (row.cartonCost) {
            const cc = parseFloat(row.cartonCost) || 0
            updated.cost = cc > 0 ? (cc / ps).toFixed(2) : ''
          }
        } else if (field === 'cartonCost') {
          const cc = parseFloat(value) || 0
          const ps = Math.max(1, parseInt(row.packSize, 10) || 1)
          updated.cost = cc > 0 ? (cc / ps).toFixed(2) : ''
        } else if (field === 'cost') {
          const uCost = parseFloat(value) || 0
          const ps = Math.max(1, parseInt(row.packSize, 10) || 1)
          if (ps > 1 && uCost > 0) {
            updated.cartonCost = (uCost * ps).toFixed(2)
          }
        }

        return updated
      })
    )
  }

  function removeBulkRow(id) {
    setBulkRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev))
  }

  function clearAllBulkRows() {
    setBulkRows([
      { id: Date.now() + 1, name: '', entryType: bulkEntryMode === 'carton' ? 'CARTON' : 'UNIT', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
      { id: Date.now() + 2, name: '', entryType: bulkEntryMode === 'carton' ? 'CARTON' : 'UNIT', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
      { id: Date.now() + 3, name: '', entryType: bulkEntryMode === 'carton' ? 'CARTON' : 'UNIT', cartons: '', packSize: '24', packagingType: 'Carton', unitsCount: '', cartonCost: '', cost: '', price: '', categoryId: '' },
    ])
  }

  function parsePastedBulkText() {
    if (!bulkPasteText.trim()) {
      setBulkModalError('Please paste some item lines first.')
      return
    }

    const lines = bulkPasteText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    const newRows = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (line.toLowerCase().startsWith('item name')) continue

      const parts = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
        ? line.split(';')
        : line.includes('|')
        ? line.split('|')
        : line.split(',')

      const cleanParts = parts.map((p) => p.trim())
      const name = cleanParts[0] || ''
      if (!name) continue

      let cartons = ''
      let packSize = '24'
      let packagingType = 'Carton'
      let units = ''
      let cartonCost = ''
      let price = ''
      let cost = ''

      if (bulkEntryMode === 'carton') {
        if (cleanParts.length >= 5) {
          cartons = cleanParts[1].replace(/[^0-9]/g, '')
          packSize = cleanParts[2].replace(/[^0-9]/g, '') || '24'
          cartonCost = cleanParts[3].replace(/[^0-9.]/g, '')
          price = cleanParts[4].replace(/[^0-9.]/g, '')
        } else if (cleanParts.length === 4) {
          cartons = cleanParts[1].replace(/[^0-9]/g, '')
          packSize = cleanParts[2].replace(/[^0-9]/g, '') || '24'
          price = cleanParts[3].replace(/[^0-9.]/g, '')
        } else if (cleanParts.length === 3) {
          cartons = cleanParts[1].replace(/[^0-9]/g, '')
          packSize = cleanParts[2].replace(/[^0-9]/g, '') || '24'
        } else if (cleanParts.length === 2) {
          cartons = cleanParts[1].replace(/[^0-9]/g, '')
        }
        const c = parseInt(cartons, 10) || 0
        const ps = parseInt(packSize, 10) || 1
        units = c > 0 ? String(c * ps) : ''
        if (cartonCost) {
          const cc = parseFloat(cartonCost) || 0
          cost = cc > 0 ? (cc / ps).toFixed(2) : ''
        }
      } else {
        if (cleanParts.length >= 4) {
          units = cleanParts[1].replace(/[^0-9]/g, '')
          price = cleanParts[2].replace(/[^0-9.]/g, '')
          cost = cleanParts[3].replace(/[^0-9.]/g, '')
        } else if (cleanParts.length === 3) {
          units = cleanParts[1].replace(/[^0-9]/g, '')
          price = cleanParts[2].replace(/[^0-9.]/g, '')
        } else if (cleanParts.length === 2) {
          units = cleanParts[1].replace(/[^0-9]/g, '')
        }
      }

      newRows.push({
        id: Date.now() + i + Math.random(),
        name,
        entryType: bulkEntryMode === 'carton' ? 'CARTON' : 'UNIT',
        cartons,
        packSize,
        packagingType,
        unitsCount: units,
        cartonCost,
        cost,
        price,
        categoryId: '',
      })
    }

    if (newRows.length === 0) {
      setBulkModalError('Could not parse any valid items. Make sure each line has at least an item name.')
      return
    }

    setBulkRows(newRows)
    setBulkMode('grid')
    setBulkModalError('')
    playScanSound('success')
  }

  function downloadCsvTemplate() {
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      encodeURIComponent(
        'Item Name,Entry Type,Quantity,Units Per Carton,Packaging Type,Cost Per Carton,Selling Price,Unit Cost\n' +
        'Ideal Milk 160g,CARTON,10,24,Carton,192.00,10.00,8.00\n' +
        'Royal Feast Rice 50kg,CARTON,20,1,Bag,750.00,850.00,750.00\n' +
        'Milo 400g,CARTON,5,12,Box,360.00,35.00,30.00\n' +
        'Voltic Water 500ml,CARTON,15,16,Pack,35.00,3.00,2.18\n' +
        'Sugar Bread,UNIT,50,1,Piece,0.00,12.00,9.00\n'
      )
    const link = document.createElement('a')
    link.setAttribute('href', csvContent)
    link.setAttribute('download', 'storeroom_carton_and_bulk_template.csv')
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  function handleCsvFileUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result
      if (typeof text === 'string') {
        setBulkPasteText(text)
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        const validLines = lines.filter((l) => !l.toLowerCase().includes('item name'))
        const newRows = validLines.map((line, i) => {
          const parts = line.split(/[,;\t|]/).map((p) => p.trim())
          const isCarton = parts[1]?.toUpperCase() === 'CARTON' || parts.length >= 5
          const cartons = isCarton ? (parts[2] || '').replace(/[^0-9]/g, '') : ''
          const packSize = (parts[3] || '24').replace(/[^0-9]/g, '') || '24'
          const pkgType = parts[4] || 'Carton'
          const cartonCost = (parts[5] || '').replace(/[^0-9.]/g, '')
          const price = (parts[6] || parts[2] || '').replace(/[^0-9.]/g, '')
          const cost = (parts[7] || parts[3] || '').replace(/[^0-9.]/g, '')
          const units = isCarton && cartons ? String(Number(cartons) * Number(packSize)) : (parts[1] || '').replace(/[^0-9]/g, '')

          return {
            id: Date.now() + i + Math.random(),
            name: parts[0] || '',
            entryType: isCarton ? 'CARTON' : 'UNIT',
            cartons,
            packSize,
            packagingType: pkgType,
            unitsCount: units,
            cartonCost,
            price,
            cost,
            categoryId: '',
          }
        }).filter((r) => r.name)

        if (newRows.length > 0) {
          setBulkRows(newRows)
          setBulkMode('grid')
          playScanSound('success')
        }
      }
    }
    reader.readAsText(file)
  }

  async function handleBulkSubmit(e) {
    e.preventDefault()
    setBulkModalError('')

    const validRows = bulkRows.filter((r) => r.name && r.name.trim().length > 0)
    if (validRows.length === 0) {
      setBulkModalError('Please enter at least one item with a name.')
      return
    }

    const payloadItems = validRows.map((r) => {
      const isCarton = bulkEntryMode === 'carton' || r.entryType === 'CARTON' || (r.cartons && parseInt(r.cartons, 10) > 0)
      const packSize = Math.max(1, parseInt(r.packSize, 10) || 1)
      const cartons = Math.max(0, parseInt(r.cartons, 10) || 0)
      const computedUnits = isCarton ? (cartons * packSize) : (parseInt(r.unitsCount, 10) || 0)

      return {
        name: r.name.trim(),
        entryType: isCarton ? 'CARTON' : 'UNIT',
        cartons: isCarton ? cartons : undefined,
        packSize,
        packagingType: r.packagingType || 'Carton',
        unitsCount: computedUnits,
        cartonCost: r.cartonCost ? parseFloat(r.cartonCost) : undefined,
        cost: parseFloat(r.cost) || 0,
        price: parseFloat(r.price) || 0,
        categoryId: r.categoryId || undefined,
      }
    })

    setBulkSubmitting(true)
    try {
      const res = await api('/products/bulk', {
        method: 'POST',
        body: {
          items: payloadItems,
          targetLocation: bulkTargetLocation,
        },
      })

      playScanSound('success')
      setSuccess(res.message || `Successfully processed ${validRows.length} items!`)
      setTimeout(() => setSuccess(''), 5500)
      closeBulkModal()
      loadData(false)
    } catch (err) {
      playScanSound('error')
      setBulkModalError(err.message || 'Failed to process bulk items')
    } finally {
      setBulkSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-line)] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--color-forest)] text-white shadow-sm">
              <Archive size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--color-ink)]">
                  Storeroom & Warehouse
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Live Trace Ledger
                </span>
              </div>
              <p className="mt-0.5 text-xs sm:text-sm text-[var(--color-muted)]">
                Manage bulk backstore stock, intake deliveries, and track every item transferred to POS inventory.
              </p>
            </div>
          </div>
        </div>

        {/* Top Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddProductModal}
            className="flex items-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--color-forest-deep)] transition shadow-sm cursor-pointer"
          >
            <Plus size={15} />
            <span>Add Item</span>
          </button>

          <button
            type="button"
            onClick={openBulkModal}
            className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 transition shadow-2xs cursor-pointer"
            title="Add multiple products in bulk using cartons or units counts"
          >
            <Boxes size={15} />
            <span>Bulk Add (Cartons & Units)</span>
          </button>

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface)] transition shadow-2xs"
            title="Refresh Storeroom Data"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Global Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 animate-fade-up">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-900 animate-fade-up">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[var(--color-muted)] mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Storeroom Stock</span>
            <div className="h-8 w-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <Archive size={17} />
            </div>
          </div>
          <div className="text-2xl font-black text-[var(--color-ink)]">
            {(summary?.totalStoreroomUnits || 0).toLocaleString()} <span className="text-xs font-normal text-[var(--color-muted)]">units</span>
          </div>
          {summary?.totalCartons > 0 && (
            <div className="text-[11px] font-bold text-amber-800 mt-0.5">
              📦 {summary.totalCartons.toLocaleString()} Cartons / Bulk in Reserve
            </div>
          )}
          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">
            Total inventory in backstore warehouse
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[var(--color-muted)] mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">POS Floor Stock</span>
            <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ShoppingBag size={17} />
            </div>
          </div>
          <div className="text-2xl font-black text-[var(--color-ink)]">
            {(summary?.totalFloorUnits || 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--color-muted)] mt-1">
            Units ready for checkout in POS
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[var(--color-muted)] mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Today's Transfers</span>
            <div className="h-8 w-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <ArrowRightLeft size={17} />
            </div>
          </div>
          <div className="text-2xl font-black text-[var(--color-ink)]">
            {(summary?.unitsToFloorToday || 0).toLocaleString()} <span className="text-xs font-normal text-[var(--color-muted)]">units</span>
          </div>
          <div className="text-[11px] text-blue-700 font-medium mt-1">
            {summary?.transfersTodayCount || 0} transfer operation(s) today
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[var(--color-muted)] mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Low Storeroom Stock</span>
            <div className="h-8 w-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Boxes size={17} />
            </div>
          </div>
          <div className="text-2xl font-black text-[var(--color-ink)]">
            {(summary?.lowStoreroomItems || 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-rose-600 font-medium mt-1">
            Items needing warehouse replenishment
          </div>
        </div>
      </div>

      {/* Main Tabs */}
      <div className="flex rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`flex-1 shrink-0 whitespace-nowrap px-3 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
            activeTab === 'inventory'
              ? 'bg-white text-[var(--color-forest-deep)] shadow-xs'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          }`}
        >
          <Boxes size={16} />
          <span>Storeroom Inventory ({products.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('transfers')}
          className={`flex-1 shrink-0 whitespace-nowrap px-3 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
            activeTab === 'transfers'
              ? 'bg-white text-[var(--color-forest-deep)] shadow-xs'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          }`}
        >
          <Clock size={16} />
          <span>Transfer Trace Records ({transfers.length})</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: STOREROOM INVENTORY LISTING & QUICK TRANSFER                      */}
      {/* ========================================================================= */}
      {activeTab === 'inventory' && (
        <div className="rounded-3xl border border-[var(--color-line)] bg-white shadow-sm overflow-hidden space-y-4 p-5 sm:p-6">
          {/* Search & Filters Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={16} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by name, SKU, or scan barcode..."
                className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] pl-10 pr-4 py-2.5 text-xs sm:text-sm text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {/* Category Filter */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-ink)] outline-none focus:ring-2 focus:ring-[var(--color-forest)]"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {/* Status Filter Buttons */}
              <div className="flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterType('all')}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    filterType === 'all' ? 'bg-white text-[var(--color-ink)] shadow-2xs font-bold' : 'text-[var(--color-muted)]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('has_storeroom')}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    filterType === 'has_storeroom' ? 'bg-white text-[var(--color-ink)] shadow-2xs font-bold' : 'text-[var(--color-muted)]'
                  }`}
                >
                  In Storeroom
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('low_storeroom')}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    filterType === 'low_storeroom' ? 'bg-white text-rose-700 shadow-2xs font-bold' : 'text-[var(--color-muted)]'
                  }`}
                >
                  Low (&le;5)
                </button>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto border border-[var(--color-line)] rounded-2xl">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[var(--color-surface)] text-[var(--color-muted)] uppercase text-[10px] font-bold tracking-wider border-b border-[var(--color-line)]">
                <tr>
                  <th className="px-4 py-3">Product Name & SKU</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-center">Storeroom Stock</th>
                  <th className="px-4 py-3 text-center">POS Floor Stock</th>
                  <th className="px-4 py-3 text-center">Total Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-[var(--color-muted)]">
                      <Archive size={32} className="mx-auto text-[var(--color-muted)]/50 mb-2" />
                      <p className="font-semibold">No storeroom items matching criteria</p>
                      <p className="text-xs mt-0.5">Try adjusting your search query or category filter.</p>
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const storeroomQty = p.storeroom_qty || 0
                    const floorQty = p.stock_qty || 0
                    const totalQty = storeroomQty + floorQty
                    const isLowStoreroom = storeroomQty <= (p.reorder_level || 5)

                    return (
                      <tr key={p.id} className="hover:bg-[var(--color-surface)]/60 transition group">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.branch_name && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-neutral-100 text-neutral-600 font-normal">
                                {p.branch_name}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center flex-wrap gap-2 mt-0.5 text-[11px] text-[var(--color-muted)] font-mono">
                            <span>{p.sku}</span>
                            {p.barcode && <span>• 🏷️ {p.barcode}</span>}
                            {p.pack_size > 1 && (
                              <span className="font-sans text-[10px] font-bold text-amber-900 bg-amber-100/80 px-1.5 py-0.5 rounded border border-amber-200">
                                📦 {p.packaging_type || 'Carton'} of {p.pack_size}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
                          {p.category_name || 'Uncategorized'}
                        </td>

                        <td className="px-4 py-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black ${
                                storeroomQty === 0
                                  ? 'bg-neutral-100 text-neutral-500'
                                  : isLowStoreroom
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {storeroomQty.toLocaleString()} units
                            </span>
                            {p.pack_size > 1 && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-950 bg-amber-100/90 px-2 py-0.5 rounded-md border border-amber-300 shadow-2xs">
                                📦 {Math.floor(storeroomQty / p.pack_size)} {p.packaging_type || 'Carton'}{Math.floor(storeroomQty / p.pack_size) === 1 ? '' : 's'}
                                {storeroomQty % p.pack_size > 0 && (
                                  <span className="text-[10px] font-semibold text-amber-800">
                                    + {storeroomQty % p.pack_size} loose
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black ${
                                floorQty === 0
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              }`}
                            >
                              {floorQty.toLocaleString()} units
                            </span>
                            {p.pack_size > 1 && floorQty >= p.pack_size && (
                              <span className="inline-flex items-center text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                ≈ {Math.floor(floorQty / p.pack_size)} {p.packaging_type || 'Carton'}{Math.floor(floorQty / p.pack_size) === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-center font-bold text-[var(--color-ink)]">
                          {totalQty.toLocaleString()}
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Transfer to POS Floor Button */}
                            <button
                              type="button"
                              onClick={() => openTransferModal(p, 'TO_FLOOR')}
                              disabled={storeroomQty === 0}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-forest)] text-white text-xs font-bold hover:bg-[var(--color-forest-deep)] transition shadow-2xs disabled:opacity-40 disabled:hover:bg-[var(--color-forest)] cursor-pointer"
                              title="Transfer from Storeroom to POS Shelf"
                            >
                              <ArrowRightLeft size={13} />
                              <span>Transfer to Floor</span>
                            </button>

                            {/* Receive into Storeroom Button */}
                            <button
                              type="button"
                              onClick={() => openIntakeModal(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] text-xs font-semibold hover:bg-[var(--color-surface)] transition shadow-2xs cursor-pointer"
                              title="Intake shipment directly into Storeroom"
                            >
                              <Plus size={13} />
                              <span className="hidden sm:inline">Intake</span>
                            </button>

                            {/* Edit Storeroom Item Details & Stock */}
                            <button
                              type="button"
                              onClick={() => openEditProductModal(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-white text-[var(--color-ink)] text-xs font-semibold hover:bg-[var(--color-surface)] hover:border-emerald-600 hover:text-emerald-800 transition shadow-2xs cursor-pointer"
                              title="Edit item details, pricing & storeroom balance"
                            >
                              <Edit2 size={13} />
                              <span className="hidden sm:inline">Edit</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: TRANSFER TRACE & AUDIT RECORDS                                      */}
      {/* ========================================================================= */}
      {activeTab === 'transfers' && (
        <div className="rounded-3xl border border-[var(--color-line)] bg-white shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--color-line)] pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
                Storeroom Transfer Audit Trail
              </h2>
              <p className="text-xs text-[var(--color-muted)] mt-0.5">
                Every movement of goods taken from the storeroom to POS inventory is traced with actor, quantity, and timestamp.
              </p>
            </div>
            <div className="text-xs text-[var(--color-muted)] font-semibold">
              Total Records: {transfers.length}
            </div>
          </div>

          <div className="overflow-x-auto border border-[var(--color-line)] rounded-2xl">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[var(--color-surface)] text-[var(--color-muted)] uppercase text-[10px] font-bold tracking-wider border-b border-[var(--color-line)]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Product Name & SKU</th>
                  <th className="px-4 py-3 text-center">Movement Direction</th>
                  <th className="px-4 py-3 text-center">Quantity</th>
                  <th className="px-4 py-3">Transferred By</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Notes / Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-[var(--color-muted)]">
                      <Clock size={32} className="mx-auto text-[var(--color-muted)]/50 mb-2" />
                      <p className="font-semibold">No stock transfers recorded yet</p>
                      <p className="text-xs mt-0.5">When goods are moved from the storeroom to POS, records will appear here.</p>
                    </td>
                  </tr>
                ) : (
                  transfers.map((t) => {
                    const isToFloor = t.direction === 'TO_FLOOR'
                    return (
                      <tr key={t.id} className="hover:bg-[var(--color-surface)]/50 transition">
                        <td className="px-4 py-3 whitespace-nowrap text-xs text-[var(--color-muted)] font-mono">
                          {new Date(t.created_at).toLocaleString([], {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>

                        <td className="px-4 py-3">
                          <div className="font-bold text-[var(--color-ink)]">{t.product_name || 'Product'}</div>
                          <div className="text-[11px] text-[var(--color-muted)] font-mono">{t.product_sku}</div>
                        </td>

                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {isToFloor ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <ArrowUpRight size={13} className="text-emerald-600" />
                              <span>Storeroom &rarr; Floor (POS)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <ArrowDownLeft size={13} className="text-amber-600" />
                              <span>Floor &rarr; Storeroom</span>
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center font-black text-sm">
                          <span className={isToFloor ? 'text-emerald-700' : 'text-amber-700'}>
                            {isToFloor ? `+${t.qty}` : `-${t.qty}`}
                          </span>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)]">
                            <User size={13} className="text-[var(--color-forest)]" />
                            <span>{t.actor_name || 'Administrator'}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
                          {t.branch_name || 'Main Branch'}
                        </td>

                        <td className="px-4 py-3 text-xs text-[var(--color-muted)] max-w-xs truncate">
                          {t.notes || 'Routine stock intake'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: TRANSFER STOCK BETWEEN STOREROOM AND FLOOR/POS                     */}
      {/* ========================================================================= */}
      {isTransferModalOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
          <div className="relative my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-[var(--color-line)] text-[var(--color-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
                  <ArrowRightLeft size={20} />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold">Transfer Stock</h3>
                  <p className="text-xs text-[var(--color-muted)]">Move items to/from the POS sales floor</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTransferModalOpen(false)}
                className="text-[var(--color-muted)] hover:text-[var(--color-ink)] p-1.5 rounded-lg hover:bg-[var(--color-surface)]"
              >
                &times;
              </button>
            </div>

            {transferModalError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-rose-600" />
                <span>{transferModalError}</span>
              </div>
            )}

            <form onSubmit={handleTransferSubmit} className="space-y-4">
              {/* Product Info Card */}
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-2">
                <div className="font-bold text-sm text-[var(--color-ink)]">{selectedProduct.name}</div>
                <div className="text-xs text-[var(--color-muted)] font-mono">SKU: {selectedProduct.sku}</div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--color-line)]">
                  <div className="rounded-xl bg-white p-2.5 text-center border border-[var(--color-line)]">
                    <div className="text-[10px] font-bold text-[var(--color-muted)] uppercase">Storeroom Stock</div>
                    <div className="text-lg font-black text-amber-700 mt-0.5">
                      {(selectedProduct.storeroom_qty || 0).toLocaleString()} <span className="text-xs font-normal">units</span>
                    </div>
                    {(selectedProduct.pack_size || 1) > 1 && (
                      <div className="text-[10px] font-bold text-amber-900 bg-amber-50 rounded-md px-1.5 py-0.5 mt-1 border border-amber-200">
                        📦 {Math.floor((selectedProduct.storeroom_qty || 0) / selectedProduct.pack_size)} {selectedProduct.packaging_type || 'Carton'}s
                        {(selectedProduct.storeroom_qty || 0) % selectedProduct.pack_size > 0 ? ` + ${(selectedProduct.storeroom_qty || 0) % selectedProduct.pack_size} loose` : ''}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl bg-white p-2.5 text-center border border-[var(--color-line)]">
                    <div className="text-[10px] font-bold text-[var(--color-muted)] uppercase">POS Floor Stock</div>
                    <div className="text-lg font-black text-emerald-700 mt-0.5">
                      {(selectedProduct.stock_qty || 0).toLocaleString()} <span className="text-xs font-normal">units</span>
                    </div>
                    {(selectedProduct.pack_size || 1) > 1 && (
                      <div className="text-[10px] font-bold text-emerald-900 bg-emerald-50 rounded-md px-1.5 py-0.5 mt-1 border border-emerald-200">
                        ≈ {Math.floor((selectedProduct.stock_qty || 0) / selectedProduct.pack_size)} {selectedProduct.packaging_type || 'Carton'}s
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Transfer Direction Toggle */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Transfer Direction
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTransferDirection('TO_FLOOR')}
                    className={`flex items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition ${
                      transferDirection === 'TO_FLOOR'
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)] ring-1 ring-[var(--color-forest)]'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <ArrowUpRight size={15} />
                    <span>To POS Floor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferDirection('TO_STOREROOM')}
                    className={`flex items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition ${
                      transferDirection === 'TO_STOREROOM'
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)] ring-1 ring-[var(--color-forest)]'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <ArrowDownLeft size={15} />
                    <span>To Storeroom</span>
                  </button>
                </div>
              </div>

              {/* Transfer Mode Toggle: By Cartons vs By Units (if pack_size > 1) */}
              {(selectedProduct.pack_size || 1) > 1 && (
                <div>
                  <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                    Transfer Unit Mode
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTransferType('CARTON')}
                      className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-xs font-bold transition ${
                        transferType === 'CARTON'
                          ? 'border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-400'
                          : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                      }`}
                    >
                      <span>📦 By {selectedProduct.packaging_type || 'Carton'}s ({selectedProduct.pack_size}/pack)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransferType('UNIT')}
                      className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-xs font-bold transition ${
                        transferType === 'UNIT'
                          ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)] ring-2 ring-[var(--color-forest)]'
                          : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                      }`}
                    >
                      <span>🔢 By Individual Units</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Transfer Quantity Input */}
              {transferType === 'CARTON' && (selectedProduct.pack_size || 1) > 1 ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-[var(--color-ink)]">
                      Number of {selectedProduct.packaging_type || 'Carton'}s to Transfer *
                    </label>
                    <span className="text-[11px] text-[var(--color-muted)]">
                      Max available:{' '}
                      {Math.floor(
                        (transferDirection === 'TO_FLOOR'
                          ? selectedProduct.storeroom_qty || 0
                          : selectedProduct.stock_qty || 0) / selectedProduct.pack_size
                      )}{' '}
                      {selectedProduct.packaging_type || 'carton'}s
                    </span>
                  </div>
                  <input
                    required
                    type="number"
                    min="1"
                    max={
                      Math.max(
                        1,
                        Math.floor(
                          (transferDirection === 'TO_FLOOR'
                            ? selectedProduct.storeroom_qty || 0
                            : selectedProduct.stock_qty || 0) / selectedProduct.pack_size
                        )
                      )
                    }
                    value={transferCartons}
                    onChange={(e) => setTransferCartons(e.target.value)}
                    className="w-full rounded-xl border border-amber-300 bg-amber-50/30 px-3.5 py-2.5 text-base font-black text-amber-950 outline-none focus:bg-white focus:ring-2 focus:ring-amber-500 transition"
                  />

                  {/* Carton calculation preview */}
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between">
                    <span className="font-semibold">
                      📦 {transferCartons || 0} {selectedProduct.packaging_type || 'carton'}(s) &times; {selectedProduct.pack_size} units:
                    </span>
                    <span className="font-black text-sm text-amber-950">
                      = {((parseInt(transferCartons || 0, 10) || 0) * selectedProduct.pack_size).toLocaleString()} units moving
                    </span>
                  </div>

                  {/* Quick add carton buttons */}
                  <div className="flex items-center gap-1.5 mt-2">
                    {[1, 2, 5, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setTransferCartons(String(num))}
                        className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-white text-[11px] font-bold hover:bg-[var(--color-surface)] transition text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                      >
                        +{num} {selectedProduct.packaging_type || 'ctn'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const maxC = Math.floor(
                          (transferDirection === 'TO_FLOOR'
                            ? selectedProduct.storeroom_qty || 0
                            : selectedProduct.stock_qty || 0) / selectedProduct.pack_size
                        )
                        setTransferCartons(String(Math.max(1, maxC)))
                      }}
                      className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-100/70 text-[11px] font-bold text-amber-900 hover:bg-amber-200 transition"
                    >
                      All Cartons
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-[var(--color-ink)]">
                      Quantity to Transfer (Units) *
                    </label>
                    <span className="text-[11px] text-[var(--color-muted)]">
                      Max:{' '}
                      {transferDirection === 'TO_FLOOR'
                        ? selectedProduct.storeroom_qty || 0
                        : selectedProduct.stock_qty || 0}{' '}
                      units
                    </span>
                  </div>
                  <input
                    required
                    type="number"
                    min="1"
                    max={
                      transferDirection === 'TO_FLOOR'
                        ? selectedProduct.storeroom_qty || 1
                        : selectedProduct.stock_qty || 1
                    }
                    value={transferQty}
                    onChange={(e) => setTransferQty(e.target.value)}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-base font-black text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />

                  {/* Quick add pill buttons */}
                  <div className="flex items-center gap-1.5 mt-2">
                    {[5, 10, 20, 50].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setTransferQty(String(num))}
                        className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-white text-[11px] font-bold hover:bg-[var(--color-surface)] transition text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                      >
                        +{num}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const max =
                          transferDirection === 'TO_FLOOR'
                            ? selectedProduct.storeroom_qty || 0
                            : selectedProduct.stock_qty || 0
                        setTransferQty(String(max))
                      }}
                      className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition"
                    >
                      All
                    </button>
                  </div>
                </div>
              )}

              {/* Transfer Notes */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Transfer Notes / Reason (Optional)
                </label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="e.g. Restocked front shelves, weekend rush"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsTransferModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-muted)] hover:bg-[var(--color-surface)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 cursor-pointer"
                >
                  {transferSubmitting ? 'Transferring…' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DIRECT INTAKE OF BULK SHIPMENTS INTO STOREROOM                     */}
      {/* ========================================================================= */}
      {isIntakeModalOpen && intakeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
          <div className="relative my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-[var(--color-line)] text-[var(--color-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                  <Plus size={20} />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold">Storeroom Stock Intake</h3>
                  <p className="text-xs text-[var(--color-muted)]">Receive bulk shipment from supplier</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsIntakeModalOpen(false)}
                className="text-[var(--color-muted)] hover:text-[var(--color-ink)] p-1.5 rounded-lg hover:bg-[var(--color-surface)]"
              >
                &times;
              </button>
            </div>

            {intakeModalError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-rose-600" />
                <span>{intakeModalError}</span>
              </div>
            )}

            <form onSubmit={handleIntakeSubmit} className="space-y-4">
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 space-y-1">
                <div className="font-bold text-sm text-[var(--color-ink)]">{intakeProduct.name}</div>
                <div className="flex items-center gap-2 text-xs text-[var(--color-muted)] font-mono">
                  <span>SKU: {intakeProduct.sku}</span>
                  {intakeProduct.pack_size > 1 && (
                    <span className="font-sans text-[10px] font-bold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200">
                      Standard: {intakeProduct.packaging_type || 'Carton'} of {intakeProduct.pack_size}
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-amber-800 pt-1">
                  Current Storeroom Stock: {(intakeProduct.storeroom_qty || 0).toLocaleString()} units
                  {intakeProduct.pack_size > 1 && (
                    <span className="font-normal text-amber-900">
                      {' '} (≈ {Math.floor((intakeProduct.storeroom_qty || 0) / intakeProduct.pack_size)} {intakeProduct.packaging_type || 'Carton'}s)
                    </span>
                  )}
                </div>
              </div>

              {/* Intake Type Selector */}
              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Shipment Intake Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIntakeType('CARTON')}
                    className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-xs font-bold transition ${
                      intakeType === 'CARTON'
                        ? 'border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-400'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <span>📦 By Cartons / Wholesale Bulk</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIntakeType('UNIT')}
                    className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-xs font-bold transition ${
                      intakeType === 'UNIT'
                        ? 'border-[var(--color-forest)] bg-[var(--color-forest)]/10 text-[var(--color-forest-deep)] ring-2 ring-[var(--color-forest)]'
                        : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <span>🔢 By Individual Units</span>
                  </button>
                </div>
              </div>

              {intakeType === 'CARTON' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                        Cartons / Packs Received *
                      </label>
                      <input
                        required
                        type="number"
                        min="1"
                        value={intakeCartons}
                        onChange={(e) => setIntakeCartons(e.target.value)}
                        placeholder="e.g. 10"
                        className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 text-base font-black text-amber-950 outline-none focus:bg-white focus:ring-2 focus:ring-amber-500 transition"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                        Units per Carton *
                      </label>
                      <input
                        required
                        type="number"
                        min="1"
                        value={intakePackSize}
                        onChange={(e) => setIntakePackSize(e.target.value)}
                        placeholder="e.g. 24"
                        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-bold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                        Packaging Label
                      </label>
                      <input
                        type="text"
                        value={intakePackagingType}
                        onChange={(e) => setIntakePackagingType(e.target.value)}
                        placeholder="Carton, Box, Case, Bag"
                        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                        Extra Loose Units (if any)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={intakeLooseQty}
                        onChange={(e) => setIntakeLooseQty(e.target.value)}
                        placeholder="0"
                        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-semibold text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                      Cost per Carton / Pack ({currency}) (Optional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={intakeCartonCost}
                      onChange={(e) => setIntakeCartonCost(e.target.value)}
                      placeholder="e.g. 180.00"
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                  </div>

                  {/* Live calculation banner */}
                  <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-3 text-xs text-amber-950 space-y-1">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Total Storeroom Addition:</span>
                      <span className="font-black text-sm text-amber-950">
                        {((parseInt(intakeCartons || 0, 10) * (parseInt(intakePackSize || 1, 10))) + (parseInt(intakeLooseQty || 0, 10))).toLocaleString()} units
                      </span>
                    </div>
                    {intakeCartonCost && parseFloat(intakeCartonCost) > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-amber-800 pt-1 border-t border-amber-200">
                        <span>Calculated Unit Cost:</span>
                        <span className="font-bold">
                          {money(parseFloat(intakeCartonCost) / Math.max(1, parseInt(intakePackSize, 10) || 1), currency)} per individual unit
                        </span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                      Quantity Received into Storeroom (Units) *
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      value={intakeQty}
                      onChange={(e) => setIntakeQty(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-base font-black text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                      Unit Cost ({currency}) (Optional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={intakeCost}
                      onChange={(e) => setIntakeCost(e.target.value)}
                      placeholder="e.g. 15.50"
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-[var(--color-ink)] mb-1.5">
                  Intake Reference / Waybill / Note
                </label>
                <input
                  type="text"
                  value={intakeNote}
                  onChange={(e) => setIntakeNote(e.target.value)}
                  placeholder="e.g. Supplier Invoice #892, Container 3"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2 text-xs text-[var(--color-ink)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsIntakeModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-muted)] hover:bg-[var(--color-surface)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={intakeSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 cursor-pointer"
                >
                  {intakeSubmitting ? 'Receiving…' : 'Confirm Intake'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD / EDIT PRODUCT DIRECTLY AT STOREROOM                            */}
      {/* ========================================================================= */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
          <div className="relative my-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-white p-5 sm:p-7 shadow-2xl border border-[var(--color-line)] text-[var(--color-ink)] max-h-[92dvh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4 mb-5 shrink-0">
              <div className="flex items-center gap-3">
                <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${editingProduct ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-800'}`}>
                  {editingProduct ? <Edit2 size={20} /> : <PackagePlus size={22} />}
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold">
                    {editingProduct ? `Edit Storeroom Item` : 'Add New Item to Storeroom'}
                  </h3>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5">
                    {editingProduct
                      ? `Update specifications, pricing, and stock balances for "${editingProduct.name}".`
                      : 'Register new inventory goods and configure initial backstore warehouse stock.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="text-[var(--color-muted)] hover:text-[var(--color-ink)] p-2 rounded-xl hover:bg-[var(--color-surface)] transition"
              >
                <X size={18} />
              </button>
            </div>

            {/* Error banner */}
            {productModalError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2 shrink-0">
                <AlertCircle size={16} className="shrink-0 text-rose-600" />
                <span>{productModalError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleProductSubmit} className="space-y-4 overflow-y-auto pr-1">
              {/* Product Name */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-1">
                  Item Name *
                </label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Royal Feast Fragrant Jasmine Rice 5kg"
                  value={productForm.name}
                  onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-semibold outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                />
              </div>

              {/* SKU & Barcode Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted)]">
                      SKU Code *
                    </label>
                    <button
                      type="button"
                      onClick={generateSku}
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
                    >
                      Auto-generate
                    </button>
                  </div>
                  <input
                    required
                    type="text"
                    placeholder="e.g. RICE-4091"
                    value={productForm.sku}
                    onChange={(e) => setProductForm((f) => ({ ...f, sku: e.target.value.toUpperCase() }))}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-mono font-bold uppercase outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-1">
                    Barcode (Optional)
                  </label>
                  <div className="relative">
                    <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" size={16} />
                    <input
                      type="text"
                      placeholder="e.g. 600123456789"
                      value={productForm.barcode}
                      onChange={(e) => setProductForm((f) => ({ ...f, barcode: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] pl-9 pr-3.5 py-2.5 text-sm font-mono outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                  </div>
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-1">
                  Product Category
                </label>
                <select
                  value={productForm.categoryId}
                  onChange={(e) => setProductForm((f) => ({ ...f, categoryId: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-medium outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                >
                  <option value="">Uncategorised</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Price & Cost */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-1">
                    Unit Cost ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={productForm.cost}
                    onChange={(e) => setProductForm((f) => ({ ...f, cost: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                  <span className="text-[10px] text-[var(--color-muted)]">Cost to purchase from supplier</span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-muted)] mb-1">
                    Selling Price ({currency}) *
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={productForm.price}
                    onChange={(e) => setProductForm((f) => ({ ...f, price: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-bold text-[var(--color-forest-deep)] outline-none focus:bg-white focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />
                  <span className="text-[10px] text-[var(--color-muted)]">Retail checkout price at POS</span>
                </div>
              </div>

              {/* Margin Preview Banner */}
              {markupInfo && (
                <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 border border-emerald-200 flex items-center justify-between">
                  <span>Gross Profit per unit: <strong>{money(markupInfo.profit, currency)}</strong></span>
                  <span className="font-bold bg-white px-2 py-0.5 rounded-md border border-emerald-300">
                    Margin: +{markupInfo.margin}%
                  </span>
                </div>
              )}

              {/* Packaging & Carton / Wholesale Configuration */}
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-[var(--color-forest-deep)] font-bold text-xs uppercase tracking-wider">
                  <Package size={15} />
                  <span>Wholesale Packaging & Carton Specification</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                      Units per {productForm.packagingType || 'Carton'} *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="1"
                      value={productForm.packSize}
                      onChange={(e) => {
                        const ps = Math.max(1, parseInt(e.target.value, 10) || 1)
                        setProductForm((f) => ({
                          ...f,
                          packSize: e.target.value,
                          storeroomQty: f.stockEntryMode === 'cartons' ? String(parseInt(f.initialCartons || 0, 10) * ps) : f.storeroomQty
                        }))
                      }}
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

              {/* Stock Quantities (Storeroom Focused) */}
              <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-xs uppercase tracking-wider">
                    <Archive size={15} />
                    <span>Warehouse & Shelf Stock Distribution</span>
                  </div>

                  {/* Stock Entry Mode Toggle (Carton vs Units) if packSize > 1 */}
                  {(parseInt(productForm.packSize, 10) || 1) > 1 && (
                    <div className="flex rounded-lg border border-amber-300 bg-white p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          const ps = Math.max(1, parseInt(productForm.packSize, 10) || 1)
                          const curUnits = parseInt(productForm.storeroomQty, 10) || 0
                          setProductForm((f) => ({
                            ...f,
                            stockEntryMode: 'cartons',
                            initialCartons: String(Math.floor(curUnits / ps)),
                          }))
                        }}
                        className={`px-2 py-0.5 rounded-md transition ${
                          productForm.stockEntryMode === 'cartons'
                            ? 'bg-amber-100 text-amber-900'
                            : 'text-neutral-500 hover:text-neutral-900'
                        }`}
                      >
                        📦 In {productForm.packagingType || 'Carton'}s
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductForm((f) => ({ ...f, stockEntryMode: 'units' }))}
                        className={`px-2 py-0.5 rounded-md transition ${
                          productForm.stockEntryMode === 'units'
                            ? 'bg-amber-100 text-amber-900'
                            : 'text-neutral-500 hover:text-neutral-900'
                        }`}
                      >
                        🔢 In Units
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    {productForm.stockEntryMode === 'cartons' && (parseInt(productForm.packSize, 10) || 1) > 1 ? (
                      <div>
                        <label className="block text-xs font-black text-amber-950 mb-1">
                          {productForm.packagingType || 'Carton'}s in Storeroom *
                        </label>
                        <input
                          required
                          type="number"
                          min="0"
                          step="1"
                          placeholder="0"
                          value={productForm.initialCartons}
                          onChange={(e) => {
                            const cVal = e.target.value
                            const ps = Math.max(1, parseInt(productForm.packSize, 10) || 1)
                            const cNum = Math.max(0, parseInt(cVal, 10) || 0)
                            setProductForm((f) => ({
                              ...f,
                              initialCartons: cVal,
                              storeroomQty: String(cNum * ps),
                            }))
                          }}
                          className="w-full rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-sm font-black text-amber-900 outline-none focus:ring-2 focus:ring-amber-500 transition"
                        />
                        <span className="text-[11px] font-bold text-amber-900 mt-1 block">
                          = {((parseInt(productForm.initialCartons || 0, 10) || 0) * (parseInt(productForm.packSize, 10) || 1)).toLocaleString()} units total
                        </span>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-black text-amber-950 mb-1">
                          Storeroom Stock (Units) *
                        </label>
                        <input
                          required
                          type="number"
                          min="0"
                          step="1"
                          placeholder="0"
                          value={productForm.storeroomQty}
                          onChange={(e) => setProductForm((f) => ({ ...f, storeroomQty: e.target.value }))}
                          className="w-full rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-sm font-black text-amber-900 outline-none focus:ring-2 focus:ring-amber-500 transition"
                        />
                        {(parseInt(productForm.packSize, 10) || 1) > 1 && (
                          <span className="text-[10px] text-amber-800/80">
                            ≈ {Math.floor((parseInt(productForm.storeroomQty, 10) || 0) / (parseInt(productForm.packSize, 10) || 1))} {productForm.packagingType || 'Carton'}s
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                      Floor Stock (POS Units)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="0"
                      value={productForm.stockQty}
                      onChange={(e) => setProductForm((f) => ({ ...f, stockQty: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 text-sm font-bold text-emerald-800 outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                    <span className="text-[10px] text-[var(--color-muted)]">On shop display shelf</span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--color-ink)] mb-1">
                      Reorder Alert Level (Units)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="5"
                      value={productForm.reorderLevel}
                      onChange={(e) => setProductForm((f) => ({ ...f, reorderLevel: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                    />
                    <span className="text-[10px] text-[var(--color-muted)]">Low stock threshold</span>
                  </div>
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="pt-3 border-t border-[var(--color-line)] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={productSubmitting}
                  className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 cursor-pointer"
                >
                  <Save size={14} />
                  <span>
                    {productSubmitting
                      ? 'Saving…'
                      : editingProduct
                      ? 'Update Storeroom Item'
                      : 'Add to Storeroom'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: BULK ADD ITEMS BY UNITS COUNT                                      */}
      {/* ========================================================================= */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
          <div className="relative my-auto w-full max-w-4xl overflow-hidden rounded-3xl bg-white p-4 sm:p-7 shadow-2xl border border-[var(--color-line)] text-[var(--color-ink)] max-h-[92dvh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[var(--color-line)] pb-4 mb-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-800 shrink-0">
                  <Boxes size={24} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-xl sm:text-2xl font-bold">Bulk Add Items</h3>
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900 border border-amber-300">
                      {bulkEntryMode === 'carton' ? '📦 Wholesale Cartons & Bulk Packs' : '🔢 Individual Units Count'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5">
                    {bulkEntryMode === 'carton'
                      ? 'Fast carton-level entry: enter carton counts and units per carton. Total units and wholesale costs are auto-calculated.'
                      : 'Fast multi-item entry: enter names and loose unit counts. SKUs and barcodes are generated automatically.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeBulkModal}
                className="text-[var(--color-muted)] hover:text-[var(--color-ink)] p-2 rounded-xl hover:bg-[var(--color-surface)] transition"
              >
                <X size={18} />
              </button>
            </div>

            {/* Error message */}
            {bulkModalError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2 shrink-0">
                <AlertCircle size={16} className="shrink-0 text-rose-600" />
                <span>{bulkModalError}</span>
              </div>
            )}

            {/* Mode Selectors Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 shrink-0">
              {/* Packaging Mode: Cartons vs Units */}
              <div className="flex rounded-xl border-2 border-amber-300 bg-amber-50/50 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setBulkEntryMode('carton')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                    bulkEntryMode === 'carton'
                      ? 'bg-amber-500 text-white shadow-2xs font-black'
                      : 'text-amber-900 hover:bg-amber-100/60'
                  }`}
                >
                  <Boxes size={14} />
                  <span>📦 Wholesale Cartons / Bulk</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBulkEntryMode('unit')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                    bulkEntryMode === 'unit'
                      ? 'bg-[var(--color-forest)] text-white shadow-2xs font-black'
                      : 'text-[var(--color-ink)] hover:bg-white/60'
                  }`}
                >
                  <Package size={14} />
                  <span>🔢 Individual Units</span>
                </button>
              </div>

              {/* View mode & Destination */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setBulkMode('grid')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg transition ${
                      bulkMode === 'grid'
                        ? 'bg-white text-[var(--color-forest-deep)] shadow-2xs font-extrabold'
                        : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    <Table size={13} />
                    <span>Grid ({bulkRows.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkMode('paste')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg transition ${
                      bulkMode === 'paste'
                        ? 'bg-white text-[var(--color-forest-deep)] shadow-2xs font-extrabold'
                        : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    <ClipboardList size={13} />
                    <span>Paste / CSV</span>
                  </button>
                </div>

                <div className="flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setBulkTargetLocation('STOREROOM')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                      bulkTargetLocation === 'STOREROOM'
                        ? 'bg-amber-100 text-amber-900 shadow-2xs'
                        : 'text-[var(--color-muted)]'
                    }`}
                  >
                    <Archive size={12} />
                    <span>Storeroom</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkTargetLocation('FLOOR')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                      bulkTargetLocation === 'FLOOR'
                        ? 'bg-emerald-100 text-emerald-900 shadow-2xs'
                        : 'text-[var(--color-muted)]'
                    }`}
                  >
                    <ShoppingBag size={12} />
                    <span>Floor</span>
                  </button>
                </div>
              </div>
            </div>

            {/* TAB CONTENT */}
            {bulkMode === 'grid' ? (
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                <div className="overflow-x-auto border border-[var(--color-line)] rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--color-surface)] text-[var(--color-muted)] uppercase text-[10px] font-bold tracking-wider border-b border-[var(--color-line)]">
                      {bulkEntryMode === 'carton' ? (
                        <tr>
                          <th className="px-2.5 py-2.5 text-center w-8">#</th>
                          <th className="px-3 py-2.5 min-w-[170px]">Item Name *</th>
                          <th className="px-2.5 py-2.5 w-24">Packaging</th>
                          <th className="px-2.5 py-2.5 w-20 text-center bg-amber-100/70 text-amber-950 font-black">Cartons *</th>
                          <th className="px-2 py-2.5 w-20 text-center">Units/Ctn *</th>
                          <th className="px-2 py-2.5 w-24 text-center bg-amber-50 text-amber-900 font-bold">Total Units</th>
                          <th className="px-2.5 py-2.5 w-24 text-right">Cost/Ctn ({currency})</th>
                          <th className="px-2 py-2.5 w-20 text-right text-[var(--color-muted)]">Unit Cost</th>
                          <th className="px-2.5 py-2.5 w-24 text-right text-emerald-800 font-bold">Selling Price</th>
                          <th className="px-3 py-2.5 min-w-[130px]">Category</th>
                          <th className="px-2 py-2.5 w-8 text-center"></th>
                        </tr>
                      ) : (
                        <tr>
                          <th className="px-2.5 py-2.5 text-center w-10">#</th>
                          <th className="px-3 py-2.5 min-w-[200px]">Item Name *</th>
                          <th className="px-3 py-2.5 w-28 text-center bg-amber-50/60 text-amber-900">Units Count *</th>
                          <th className="px-3 py-2.5 w-28 text-right">Selling Price ({currency})</th>
                          <th className="px-3 py-2.5 w-28 text-right">Unit Cost ({currency})</th>
                          <th className="px-3 py-2.5 min-w-[140px]">Category</th>
                          <th className="px-2 py-2.5 w-10 text-center"></th>
                        </tr>
                      )}
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {bulkRows.map((row, idx) => {
                        const packSizeNum = Math.max(1, parseInt(row.packSize, 10) || 1)
                        const cartonsNum = Math.max(0, parseInt(row.cartons, 10) || 0)
                        const computedUnits = bulkEntryMode === 'carton' ? (cartonsNum * packSizeNum) : (parseInt(row.unitsCount, 10) || 0)

                        return (
                          <tr key={row.id} className="hover:bg-[var(--color-surface)]/50 transition">
                            <td className="px-2.5 py-2 text-center text-[var(--color-muted)] font-mono text-[11px]">
                              {idx + 1}
                            </td>

                            {/* Item Name */}
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                required
                                placeholder="e.g. Royal Feast Rice 5kg"
                                value={row.name}
                                onChange={(e) => updateBulkRow(row.id, 'name', e.target.value)}
                                className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-[var(--color-forest)] focus:ring-1 focus:ring-[var(--color-forest)] transition"
                              />
                            </td>

                            {bulkEntryMode === 'carton' ? (
                              <>
                                {/* Packaging Type */}
                                <td className="px-2.5 py-2">
                                  <select
                                    value={row.packagingType || 'Carton'}
                                    onChange={(e) => updateBulkRow(row.id, 'packagingType', e.target.value)}
                                    className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1.5 text-[11px] font-semibold outline-none focus:ring-1 focus:ring-[var(--color-forest)]"
                                  >
                                    <option value="Carton">Carton</option>
                                    <option value="Box">Box</option>
                                    <option value="Case">Case</option>
                                    <option value="Bag">Bag</option>
                                    <option value="Bale">Bale</option>
                                    <option value="Pack">Pack</option>
                                    <option value="Sack">Sack</option>
                                    <option value="Crate">Crate</option>
                                    <option value="Piece">Piece</option>
                                  </select>
                                </td>

                                {/* Cartons Count */}
                                <td className="px-2.5 py-2 bg-amber-100/40">
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="0"
                                    value={row.cartons}
                                    onChange={(e) => updateBulkRow(row.id, 'cartons', e.target.value)}
                                    className="w-full text-center rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-xs font-black text-amber-950 outline-none focus:ring-2 focus:ring-amber-500 transition"
                                  />
                                </td>

                                {/* Units Per Carton */}
                                <td className="px-2 py-2">
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    placeholder="24"
                                    value={row.packSize}
                                    onChange={(e) => updateBulkRow(row.id, 'packSize', e.target.value)}
                                    className="w-full text-center rounded-lg border border-[var(--color-line)] bg-white px-1.5 py-1.5 text-xs font-bold outline-none focus:ring-1 focus:ring-[var(--color-forest)] transition"
                                  />
                                </td>

                                {/* Total Units (Live Computed) */}
                                <td className="px-2 py-2 text-center bg-amber-50/70 font-black text-amber-900">
                                  <span className="inline-block px-1.5 py-0.5 rounded bg-white border border-amber-200">
                                    {computedUnits > 0 ? computedUnits.toLocaleString() : '0'}
                                  </span>
                                </td>

                                {/* Carton Cost */}
                                <td className="px-2.5 py-2">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={row.cartonCost}
                                    onChange={(e) => updateBulkRow(row.id, 'cartonCost', e.target.value)}
                                    className="w-full text-right rounded-lg border border-[var(--color-line)] bg-white px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-[var(--color-forest)] transition"
                                  />
                                </td>

                                {/* Unit Cost (Computed) */}
                                <td className="px-2 py-2 text-right text-[var(--color-muted)] font-mono text-[11px]">
                                  {row.cost ? money(row.cost, currency) : '—'}
                                </td>

                                {/* Selling Price */}
                                <td className="px-2.5 py-2">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={row.price}
                                    onChange={(e) => updateBulkRow(row.id, 'price', e.target.value)}
                                    className="w-full text-right rounded-lg border border-[var(--color-line)] bg-white px-2 py-1.5 text-xs font-bold text-emerald-800 outline-none focus:ring-1 focus:ring-[var(--color-forest)] transition"
                                  />
                                </td>
                              </>
                            ) : (
                              <>
                                {/* Units Count */}
                                <td className="px-3 py-2 bg-amber-50/30">
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="0"
                                    value={row.unitsCount}
                                    onChange={(e) => updateBulkRow(row.id, 'unitsCount', e.target.value)}
                                    className="w-full text-center rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-xs font-black text-amber-900 outline-none focus:ring-2 focus:ring-amber-500 transition"
                                  />
                                </td>

                                {/* Selling Price */}
                                <td className="px-3 py-2">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={row.price}
                                    onChange={(e) => updateBulkRow(row.id, 'price', e.target.value)}
                                    className="w-full text-right rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 outline-none focus:border-[var(--color-forest)] focus:ring-1 focus:ring-[var(--color-forest)] transition"
                                  />
                                </td>

                                {/* Cost */}
                                <td className="px-3 py-2">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={row.cost}
                                    onChange={(e) => updateBulkRow(row.id, 'cost', e.target.value)}
                                    className="w-full text-right rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-muted)] outline-none focus:border-[var(--color-forest)] focus:ring-1 focus:ring-[var(--color-forest)] transition"
                                  />
                                </td>
                              </>
                            )}

                            {/* Category */}
                            <td className="px-3 py-2">
                              <select
                                value={row.categoryId}
                                onChange={(e) => updateBulkRow(row.id, 'categoryId', e.target.value)}
                                className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1.5 text-[11px] text-[var(--color-ink)] outline-none focus:ring-1 focus:ring-[var(--color-forest)]"
                              >
                                <option value="">Uncategorised</option>
                                {categories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </td>

                            {/* Delete row */}
                            <td className="px-2 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeBulkRow(row.id)}
                                className="text-[var(--color-muted)] hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 transition"
                                title="Remove row"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Grid row additions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => addBulkRows(1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-white font-bold hover:bg-[var(--color-surface)] transition text-[var(--color-ink)] shadow-2xs"
                    >
                      <Plus size={13} />
                      <span>+1 Row</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addBulkRows(5)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-white font-bold hover:bg-[var(--color-surface)] transition text-[var(--color-ink)] shadow-2xs"
                    >
                      <Plus size={13} />
                      <span>+5 Rows</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addBulkRows(10)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-white font-bold hover:bg-[var(--color-surface)] transition text-[var(--color-ink)] shadow-2xs"
                    >
                      <Plus size={13} />
                      <span>+10 Rows</span>
                    </button>
                    <button
                      type="button"
                      onClick={clearAllBulkRows}
                      className="text-[var(--color-muted)] hover:text-rose-600 font-semibold px-2 py-1 text-xs ml-2"
                    >
                      Clear Rows
                    </button>
                  </div>

                  <span className="text-[11px] text-[var(--color-muted)]">
                    Tip: Press Tab to quickly move between columns. Empty rows are safely ignored.
                  </span>
                </div>
              </div>
            ) : (
              /* Paste Text / CSV Upload Mode */
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)]/60 p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                      <ClipboardList size={14} className="text-amber-700" />
                      <span>Paste Item Lines (from WhatsApp, Notes, or Excel)</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={downloadCsvTemplate}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                      >
                        <Download size={12} />
                        <span>Download CSV Template</span>
                      </button>

                      <label className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer">
                        <Upload size={12} />
                        <span>Upload .CSV</span>
                        <input
                          type="file"
                          accept=".csv,.txt"
                          onChange={handleCsvFileUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <textarea
                    rows={8}
                    value={bulkPasteText}
                    onChange={(e) => setBulkPasteText(e.target.value)}
                    placeholder={
                      bulkEntryMode === 'carton'
                        ? `Paste lines in carton format:
Item Name, Cartons, Units Per Carton, Cost Per Carton, Selling Price
Ideal Milk 160g, 10, 24, 192.00, 10.00
Milo 400g, 5, 12, 360.00, 35.00
Voltic Water 500ml, 15, 16, 35.00, 3.00
Gino Tomato Paste 70g, 8, 50, 160.00, 4.50`
                        : `Paste lines in unit count format:
Royal Feast Rice 5kg, 45, 95.00, 75.00
Gino Tomato Paste 70g, 100, 4.50, 3.20
Peak Evaporated Milk 160g, 48
Ideal Milk 160g, 72, 8.50`
                    }
                    className="w-full rounded-xl border border-[var(--color-line)] bg-white p-3 text-xs font-mono outline-none focus:ring-2 focus:ring-[var(--color-forest)] transition"
                  />

                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-[11px] text-[var(--color-muted)]">
                      Separators supported: comma (,), tab, pipe (|), or semicolon (;)
                    </span>
                    <button
                      type="button"
                      onClick={parsePastedBulkText}
                      className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold text-xs hover:bg-amber-700 transition shadow-sm cursor-pointer"
                    >
                      Parse & Load into Grid ➔
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Live Summary & Submit Bar */}
            <div className="mt-4 pt-4 border-t border-[var(--color-line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--color-muted)]">Valid Items:</span>
                  <span className="font-bold text-[var(--color-ink)] bg-neutral-100 px-2 py-0.5 rounded-md">
                    {bulkSummaryStats.filledItems} items
                  </span>
                </div>
                {bulkEntryMode === 'carton' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--color-muted)]">Total Cartons:</span>
                    <span className="font-black text-amber-950 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md">
                      📦 {bulkSummaryStats.totalCartons.toLocaleString()} cartons
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--color-muted)]">Total Units:</span>
                  <span className="font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                    🔢 {bulkSummaryStats.totalUnits.toLocaleString()} units
                  </span>
                </div>
                {bulkSummaryStats.totalEstimatedValue > 0 && (
                  <div className="hidden md:flex items-center gap-1.5">
                    <span className="text-[var(--color-muted)]">Retail Valuation:</span>
                    <span className="font-bold text-emerald-800">
                      {money(bulkSummaryStats.totalEstimatedValue, currency)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={closeBulkModal}
                  className="px-4 py-2.5 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)] transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={bulkSubmitting || bulkSummaryStats.filledItems === 0}
                  onClick={handleBulkSubmit}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[var(--color-forest)] text-xs font-bold text-white shadow-md hover:bg-[var(--color-forest-deep)] transition disabled:opacity-50 cursor-pointer"
                >
                  <Save size={15} />
                  <span>
                    {bulkSubmitting
                      ? 'Saving All Items…'
                      : bulkEntryMode === 'carton' && bulkSummaryStats.totalCartons > 0
                      ? `Import All ${bulkSummaryStats.filledItems} Items (${bulkSummaryStats.totalCartons} Cartons / ${bulkSummaryStats.totalUnits.toLocaleString()} Units)`
                      : `Import All ${bulkSummaryStats.filledItems} Items (${bulkSummaryStats.totalUnits.toLocaleString()} Units)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
