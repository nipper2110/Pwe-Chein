import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchNickname, saveNickname } from '../api/nickname'
import { useUser } from './useAuth'

export function useNickname() {
  const user = useUser()
  return useQuery({ queryKey: ['nickname', user.data?.id], queryFn: fetchNickname, enabled: Boolean(user.data) })
}

export function useSaveNickname() {
  const queryClient = useQueryClient()
  const user = useUser()
  return useMutation({
    mutationFn: saveNickname,
    onSuccess: (state) => {
      queryClient.setQueryData(['nickname', user.data?.id], state)
      void queryClient.invalidateQueries({ queryKey: ['leaderboard'] })
    },
  })
}
