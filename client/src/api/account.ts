import { request } from './http'
import type { User } from './auth'

export interface PendingDeletion {
  requestedAt: string
  /** When the account is permanently deleted. */
  purgeAt: string
}

export type DeletionMode = 'recoverable' | 'permanent'

export type Proof = { password: string } | { googleCredential: string }

export type DeleteResult = { deleted: true } | { deleted: false; pendingDeletion: PendingDeletion }

const post = <T>(url: string, body?: unknown): Promise<T> =>
  request<T>(url, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const deleteAccount = ({ mode, proof }: { mode: DeletionMode; proof: Proof }): Promise<DeleteResult> =>
  post<DeleteResult>('/api/auth/account/delete', { mode, ...(mode === 'permanent' ? { confirmPermanent: true } : {}), ...proof })

// The restore screen. These work with the short-lived restore cookie the server sets at login.
export const fetchRestore = async (): Promise<PendingDeletion> =>
  (await request<{ pendingDeletion: PendingDeletion }>('/api/auth/restore')).pendingDeletion

export const restoreAccount = async (): Promise<User> => (await post<{ user: User }>('/api/auth/restore')).user

export const keepDeletion = async (): Promise<void> => {
  await post<{ ok: boolean }>('/api/auth/restore/cancel')
}

export const deleteFromRestore = async (): Promise<void> => {
  await post<{ deleted: true }>('/api/auth/restore/delete', { confirmPermanent: true })
}
