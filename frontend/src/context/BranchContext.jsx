import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { api } from '../lib/api'
import { useAuth } from './AuthContext'

const BranchContext = createContext(null)

export function BranchProvider({ children }) {
  const { user } = useAuth()
  const [branches, setBranches] = useState(() => {
    try {
      const cached = localStorage.getItem('intellipos_branches_cache')
      return cached ? JSON.parse(cached) : []
    } catch {
      return []
    }
  })
  const [loading, setLoading] = useState(false)
  const [selectedBranch, setSelectedBranch] = useState(() => {
    try {
      const saved = localStorage.getItem('intellipos_active_branch')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const isBranchScoped = Boolean(user?.branch_id)
  const isMasterAdmin = user?.role === 'SUPERADMIN' || (user?.role === 'ADMIN' && !user?.branch_id)
  const isBranchAdmin = user?.role === 'ADMIN' && Boolean(user?.branch_id)

  const refreshBranches = useCallback(async () => {
    if (!user) {
      setBranches([])
      return
    }
    setLoading(true)
    try {
      const data = await api('/branches')
      const list = data.branches || []
      setBranches(list)
      try {
        localStorage.setItem('intellipos_branches_cache', JSON.stringify(list))
      } catch {}

      // If user has a branch_id (Branch Admin, Manager, Cashier), permanently lock to their branch
      if (user.branch_id) {
        const myBranch =
          list.find((b) => b.id === user.branch_id) ||
          list[0] ||
          { id: user.branch_id, name: user.branch_name || 'Assigned Branch' }
        setSelectedBranch(myBranch)
        if (myBranch?.id) {
          try {
            localStorage.setItem('intellipos_active_branch', JSON.stringify(myBranch))
            localStorage.setItem('intellipos_active_branch_id', myBranch.id)
            localStorage.setItem('intellipos_active_branch_name', myBranch.name)
          } catch {}
        }
      } else {
        // Global Super Admin (no branch_id): can switch branches or stay global
        setSelectedBranch((prev) => {
          if (!prev?.id) return null
          const found = list.find((b) => b.id === prev.id)
          return found || prev
        })
      }
    } catch (err) {
      // In offline mode, use cached branches list
      const cached = localStorage.getItem('intellipos_branches_cache')
      if (cached) {
        try {
          const list = JSON.parse(cached)
          setBranches(list)
        } catch {}
      }
      console.warn('Failed to load branches:', err.message)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    refreshBranches()

    function handleShopChanged() {
      refreshBranches()
    }

    window.addEventListener('intellipos_shop_changed', handleShopChanged)
    window.addEventListener('storage', handleShopChanged)
    return () => {
      window.removeEventListener('intellipos_shop_changed', handleShopChanged)
      window.removeEventListener('storage', handleShopChanged)
    }
  }, [refreshBranches])

  // Branch-scoped users (including Branch Admins) are always locked into their assigned branch
  const currentBranch = isBranchScoped
    ? (branches.find((b) => b.id === user.branch_id) ||
       (selectedBranch?.id === user.branch_id ? selectedBranch : null) ||
       { id: user.branch_id, name: user.branch_name || 'Assigned Branch' })
    : selectedBranch

  const selectBranch = useCallback((branchOrId) => {
    if (isBranchScoped) return // branch scoped users cannot switch branch

    if (!branchOrId) {
      setSelectedBranch(null)
      localStorage.removeItem('intellipos_active_branch')
      localStorage.removeItem('intellipos_active_branch_id')
      localStorage.removeItem('intellipos_active_branch_name')
      return
    }

    const branch = typeof branchOrId === 'string'
      ? branches.find((b) => b.id === branchOrId) || { id: branchOrId, name: 'Branch' }
      : branchOrId

    setSelectedBranch(branch)
    try {
      localStorage.setItem('intellipos_active_branch', JSON.stringify(branch))
      localStorage.setItem('intellipos_active_branch_id', branch.id)
      localStorage.setItem('intellipos_active_branch_name', branch.name)
    } catch {}
  }, [branches, isBranchScoped])

  const clearBranch = useCallback(() => {
    if (isBranchScoped) return
    selectBranch(null)
  }, [selectBranch, isBranchScoped])

  return (
    <BranchContext.Provider
      value={{
        branches,
        currentBranch,
        loading,
        selectBranch,
        clearBranch,
        refreshBranches,
        isMasterAdmin,
        isBranchAdmin,
        isBranchScoped,
        isGlobalAdmin: isMasterAdmin && !currentBranch,
      }}
    >
      {children}
    </BranchContext.Provider>
  )
}

export function useBranch() {
  const ctx = useContext(BranchContext)
  if (!ctx) {
    throw new Error('useBranch must be used within a BranchProvider')
  }
  return ctx
}
