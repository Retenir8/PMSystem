const DEFAULT_API_BASE_URL = '/api'

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '')
}

function envValue(value: string | undefined, fallback: string) {
  const nextValue = value?.trim()
  return nextValue ? nextValue : fallback
}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (value === undefined) {
    return fallback
  }

  return value === 'true'
}

export const apiBaseUrl = trimTrailingSlash(
  envValue(import.meta.env.VITE_API_BASE_URL, DEFAULT_API_BASE_URL),
)

export const mockApiEnabled = parseBoolean(import.meta.env.VITE_MOCK_ENABLED, false)

export class ApiError extends Error {
  readonly status: number
  readonly payload: unknown

  constructor(message: string, status: number, payload: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

function buildApiUrl(path: string) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${apiBaseUrl}${normalizedPath}`
}

async function parseResponsePayload(response: Response) {
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    return response.json()
  }

  return response.text()
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(buildApiUrl(path), {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (!response.ok) {
    const payload = await parseResponsePayload(response)
    throw new ApiError(`接口请求失败：${response.status}`, response.status, payload)
  }

  return parseResponsePayload(response) as Promise<T>
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path)
}

export function apiPost<T, TPayload extends object>(
  path: string,
  payload: TPayload,
): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
}

export function resolveBackendAssetUrl(path: string | null | undefined) {
  if (!path) {
    return null
  }

  if (/^(https?:|data:|blob:)/.test(path)) {
    return path
  }

  if (/^https?:/.test(apiBaseUrl)) {
    return new URL(path, apiBaseUrl).href
  }

  return path
}
