import type { components, paths } from '@/api/schema'

export type ApiError = components['schemas']['ApiError']

/** A request the server answered with an error status, or could not be reached at all. */
export class ApiRequestError extends Error {
  /** HTTP status; 0 when the server could not be reached. */
  readonly status: number
  /** The server's reason, when it gave one in the shared error shape. */
  readonly error: ApiError | null

  constructor(status: number, error: ApiError | null) {
    super(error?.message ?? `Request failed with status ${status}`)
    this.name = 'ApiRequestError'
    this.status = status
    this.error = error
  }
}

type Method = 'get' | 'post'

/** The routes that support a method, so a renamed or removed route breaks the client build. */
type PathFor<M extends Method> = {
  [P in keyof paths]: paths[P] extends Record<M, { responses: unknown }> ? P : never
}[keyof paths]

type Operation<P extends keyof paths, M extends Method> = paths[P] extends Record<M, infer Op> ? Op : never

type OkBody<Op> = Op extends { responses: { 200: { content: { 'application/json': infer Body } } } } ? Body : undefined

type RequestBody<Op> = Op extends { requestBody: { content: { 'application/json': infer Body } } } ? Body : never

export function apiGet<P extends PathFor<'get'>>(path: P, token?: string | null): Promise<OkBody<Operation<P, 'get'>>> {
  return request('GET', path, undefined, token)
}

/** A route that takes no body is called with `undefined` in its place. */
type PostArgs<Op> = [RequestBody<Op>] extends [never]
  ? [body: undefined, token?: string | null]
  : [body: RequestBody<Op>, token?: string | null]

export function apiPost<P extends PathFor<'post'>>(
  path: P,
  ...[body, token]: PostArgs<Operation<P, 'post'>>
): Promise<OkBody<Operation<P, 'post'>>> {
  return request('POST', path, body, token)
}

async function request<T>(method: string, path: string, body: unknown, token: string | null | undefined): Promise<T> {
  // ngrok's free tier shows an interstitial page to requests without this header.
  const headers: Record<string, string> = { 'ngrok-skip-browser-warning': '1' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiRequestError(0, null)
  }

  if (!response.ok) {
    throw new ApiRequestError(response.status, await readError(response))
  }

  return (response.status === 204 ? undefined : await response.json()) as T
}

async function readError(response: Response): Promise<ApiError | null> {
  try {
    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null && 'code' in body && 'message' in body) {
      return body as ApiError
    }
  } catch {
    // Not JSON: an error the server did not describe.
  }
  return null
}

/** What to tell the user about a failed request, when no field-level message applies. */
export function describeError(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.error) return error.error.message
    if (error.status === 0) return 'Nu ajungem la server. Verifică internetul și încearcă din nou.'
    if (error.status === 429) return 'Prea multe încercări. Așteaptă un minut și încearcă din nou.'
  }
  return 'Ceva n-a mers. Încearcă din nou.'
}
