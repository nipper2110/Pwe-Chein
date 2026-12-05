import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ApiError } from './api/http'
import './i18n' // starts i18next (language detection and translations) before anything renders
import App from './App.tsx'
import { loginEnded, signedOut } from './utils/session'
import './index.css'

// Retry network blips and server errors, but never "client errors" (400, 401, 404, 429...):
// asking again cannot fix them, and retrying a 429 (rate limited) would only make it worse.
// If the server says our login ended (for example the account was scheduled for deletion on another device),
// show the logged-out site everywhere instead of leaving a half logged-in page.
const onError = (error: unknown) => {
  if (loginEnded(error)) signedOut(queryClient)
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
        if (error instanceof ApiError && error.code === 'API_UNAVAILABLE') return false // the server already knows it is down
        return failureCount < 2
      },
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
