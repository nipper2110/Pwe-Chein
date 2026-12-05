import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { fetchMe, googleSignIn, loginUser, logoutUser, registerUser, type LoginResult, type User } from '../api/auth'

import { ME_KEY, signedOut } from '../utils/session'

/** Who is logged in? `data` is the user, null (logged out), or undefined while we are still asking. */
export const useUser = () =>
  useQuery({
    queryKey: ME_KEY,
    queryFn: fetchMe,
    staleTime: Infinity, // only changes when the user logs in or out
    retry: false,
  })

// After login/register we put the user straight into the cache, so the whole app updates at once.
/** After a login: put the user into the cache, or go to the restore screen if the account is pending deletion. */
function useAfterLogin() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return (result: LoginResult) => {
    if ('user' in result) queryClient.setQueryData(ME_KEY, result.user)
    else {
      queryClient.removeQueries({ queryKey: ['restore'] })
      void navigate('/restore')
    }
  }
}

export function useLogin() {
  return useMutation({ mutationFn: loginUser, onSuccess: useAfterLogin() })
}

export function useRegister() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: registerUser,
    onSuccess: (user: User) => queryClient.setQueryData(ME_KEY, user),
  })
}

export function useGoogleLogin() {
  return useMutation({ mutationFn: googleSignIn, onSuccess: useAfterLogin() })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: logoutUser, onSuccess: () => signedOut(queryClient) })
}
