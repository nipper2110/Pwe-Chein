import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { deleteAccount, deleteFromRestore, fetchRestore, keepDeletion, restoreAccount } from '../api/account'
import { ME_KEY, signedOut } from '../utils/session'

/** What the "account deleted" page is told. */
export interface Farewell {
  /** Set when the account can still be restored until this date; missing = deleted for good. */
  purgeAt?: string
}

function useLeave() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return (farewell: Farewell) => {
    // Leave the page first: the Account page would otherwise redraw itself as "logged out" for a moment.
    void navigate('/account-deleted', { replace: true, state: farewell })
    signedOut(queryClient)
    queryClient.removeQueries({ queryKey: ['restore'] })
  }
}

export function useDeleteAccount() {
  const leave = useLeave()
  return useMutation({
    mutationFn: deleteAccount,
    onSuccess: (result) => leave(result.deleted ? {} : { purgeAt: result.pendingDeletion.purgeAt }),
  })
}

/** The pending deletion shown on the restore screen (only right after logging in to such an account). */
export const useRestoreInfo = () =>
  useQuery({ queryKey: ['restore'], queryFn: fetchRestore, retry: false, staleTime: Infinity })

export function useRestoreAccount() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: restoreAccount,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user)
      queryClient.removeQueries({ queryKey: ['restore'] })
      void navigate('/account', { replace: true, state: { restored: true } })
    },
  })
}

export function useKeepDeletion(purgeAt: string) {
  const leave = useLeave()
  return useMutation({ mutationFn: keepDeletion, onSuccess: () => leave({ purgeAt }) })
}

export function useDeleteFromRestore() {
  const leave = useLeave()
  return useMutation({ mutationFn: deleteFromRestore, onSuccess: () => leave({}) })
}
