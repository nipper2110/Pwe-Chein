import { request } from './http'

export interface NicknameState {
  nickname: string
  /** When it may be changed again; null = now. */
  canChangeAt: string | null
}

export const fetchNickname = (): Promise<NicknameState> => request<NicknameState>('/api/auth/nickname')

export const saveNickname = (nickname: string): Promise<NicknameState> =>
  request<NicknameState>('/api/auth/nickname', { method: 'PUT', body: JSON.stringify({ nickname }) })
