import type { PendingDeletion } from './account'
import { ApiError, request } from './http'

import type { Language } from '../i18n/languages'

export interface User {
  id: string
  name: string
  email: string
  /** The language saved in the profile, or null for accounts that never picked one. */
  language: Language | null
  /** How this person signs in. */
  signIn: { password: boolean; google: boolean }
}

/** A correct login either logs in, or says the account is waiting to be deleted (then the restore screen is shown). */
export type LoginResult = { user: User } | { pendingDeletion: PendingDeletion }

export { ApiError }

/** The logged-in user, or null if nobody is logged in (a 401 is a normal answer here, not an error). */
export async function fetchMe(): Promise<User | null> {
  try {
    return (await request<{ user: User }>('/api/auth/me')).user
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  }
}

export const registerUser = async (input: { name: string; email: string; password: string; language?: Language }): Promise<User> =>
  (await request<{ user: User }>('/api/auth/register', { method: 'POST', body: JSON.stringify(input) })).user

export const loginUser = (input: { email: string; password: string }): Promise<LoginResult> =>
  request<LoginResult>('/api/auth/login', { method: 'POST', body: JSON.stringify(input) })

export const logoutUser = async (): Promise<void> => {
  await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })
}

export const saveLanguage = async (language: Language): Promise<User> =>
  (await request<{ user: User }>('/api/auth/language', { method: 'PUT', body: JSON.stringify({ language }) })).user

/** Sends the Google ID token to our server, which verifies it and logs the person in (or creates the account). */
export const googleSignIn = (input: { credential: string; language?: Language }): Promise<LoginResult> =>
  request<LoginResult>('/api/auth/google', { method: 'POST', body: JSON.stringify(input) })
