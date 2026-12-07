import { hc } from "hono/client"
// Type-only: the server's code never reaches the browser bundle.
import type { AppType } from "api/client"

import { NETWORK_ERROR } from "@/lib/auth/error-messages"
import { REALTIME_ORIGIN_HEADER } from "@/lib/realtime/constants"
import { realtimeOrigin } from "@/lib/realtime/origin"
import {
  getBelievedSpaceId,
  notifySpaceChanged,
  SPACE_HEADER,
} from "@/lib/spaces/space-header"

function pathOf(input: Parameters<typeof fetch>[0]): string {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  try {
    return new URL(url, window.location.origin).pathname
  } catch {
    return ""
  }
}

/**
 * Adds `x-space-id` (and this tab's realtime origin) to every `/api/spaces/*`
 * call.
 */
const fetchWithSpace: typeof fetch = (input, init) => {
  const spaceId = getBelievedSpaceId()
  if (!pathOf(input).startsWith("/api/spaces/")) return fetch(input, init)

  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  )
  // A call that names its space (query/mutation of that space) keeps it.
  if (spaceId && !headers.has(SPACE_HEADER)) headers.set(SPACE_HEADER, spaceId)
  headers.set(REALTIME_ORIGIN_HEADER, realtimeOrigin)
  return fetch(input, { ...init, headers })
}

/** Typed RPC client for the custom routes (`/api/spaces/*`, `/api/account/*`). */
export const api = hc<AppType>("/", { fetch: fetchWithSpace })

export const SPACE_CHANGED = "SPACE_CHANGED"

/** For the few screens that can show it (a long job started in the old space). */
export const SPACE_CHANGED_MESSAGE =
  "Você trocou de espaço em outra aba. Recarregue a página para continuar."

/** Every failed call, from our routes or from better-auth, ends up as this. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  /** Seconds to wait before retrying; sent with `COOLDOWN`. */
  readonly retryAfter: number | undefined

  constructor(
    code: string,
    message: string,
    status: number,
    retryAfter?: number
  ) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.status = status
    this.retryAfter = retryAfter
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/**
 * The JSON of a typed Hono response. Routes declare their success body only;
 * failures reach us through the server's error handler, untyped, so the
 * status is not narrowed to 2xx. A variant typed as a failure is left out.
 */
type SuccessData<R> = R extends { ok: false }
  ? never
  : R extends { json(): Promise<infer T> }
    ? T
    : never

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

async function readBody(response: Response): Promise<unknown> {
  const type = response.headers.get("content-type") ?? ""
  if (!type.includes("json")) return undefined

  try {
    return await response.json()
  } catch {
    return undefined
  }
}

/**
 * Awaits a Hono RPC call and returns its JSON, or throws an `ApiError`.
 * A dropped connection becomes `NETWORK` (status 0), so callers handle one
 * error shape. Routes that answer with an empty body resolve to `undefined`.
 */
export async function unwrap<R extends Response>(
  request: Promise<R>
): Promise<SuccessData<R>> {
  let response: R

  try {
    response = await request
  } catch {
    throw new ApiError("NETWORK", NETWORK_ERROR, 0)
  }

  const body = await readBody(response)

  if (!response.ok) {
    const code =
      isRecord(body) && typeof body.code === "string" ? body.code : ""
    const message =
      isRecord(body) && typeof body.message === "string" ? body.message : ""
    const retryAfter =
      isRecord(body) && typeof body.retryAfter === "number"
        ? body.retryAfter
        : undefined

    // Another tab or device switched spaces: refresh instead of showing an error.
    if (response.status === 409 && code === SPACE_CHANGED) notifySpaceChanged()

    throw new ApiError(
      code || `HTTP_${response.status}`,
      message,
      response.status,
      retryAfter
    )
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the shape is the route's declared output, checked by the server's types
  return body as SuccessData<R>
}

type AuthResult<T> = Promise<{
  data: T | null
  error: {
    code?: string | undefined
    message?: string | undefined
    status: number
  } | null
}>

/**
 * The same for the better-auth client, which returns `{ data, error }`
 * instead of throwing: unwraps `data`, throws an `ApiError` on `error`.
 */
export async function unwrapAuth<T>(request: AuthResult<T>): Promise<T> {
  let result: Awaited<AuthResult<T>>

  try {
    result = await request
  } catch {
    throw new ApiError("NETWORK", NETWORK_ERROR, 0)
  }

  if (result.error) {
    const { code, message, status } = result.error
    throw new ApiError(code ?? `HTTP_${status}`, message ?? "", status)
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- better-auth answers data when there is no error
  return result.data as T
}

/** The API's own error codes, in pt-BR. */
const API_MESSAGES: Record<string, string> = {
  FORBIDDEN: "Você não tem permissão para fazer isso.",
  NOT_FOUND: "Não encontramos o que você procura. Atualize a página.",
  NO_ACTIVE_SPACE: "Escolha um espaço para continuar.",
  PERMISSION_NOT_GRANTABLE: "Você não pode conceder uma permissão que não tem.",
  CANNOT_EDIT_SELF: "Você não pode alterar o próprio acesso.",
  CANNOT_EDIT_OWNER:
    "O dono do espaço tem acesso total e não pode ser alterado.",
  CANNOT_CHANGE_OWNER: "O dono do espaço não pode ser alterado.",
  CANNOT_REMOVE_SELF: "Para sair, use Sair do espaço.",
  INVALID_CODE: "Código inválido ou expirado. Peça um novo código.",
  INVALID_PASSKEY: "Não foi possível confirmar com o passkey.",
  INVALID_PROOF: "Confirme com o código ou com o passkey.",
  NO_PASSKEY: "Você não tem um passkey cadastrado.",
  COOLDOWN: "Aguarde um instante para pedir um novo código.",
  NAME_MISMATCH: "O nome digitado não confere com o do espaço.",
  PLAN_INCOMPLETE: "Escolha o que fazer com cada espaço que é seu.",
  CALENDAR_LAST_SHARED:
    "Mantenha ao menos um calendário compartilhado com o espaço.",
  CALENDAR_LIMIT: "O espaço atingiu o limite de calendários compartilhados.",
  PRIVATE_CALENDAR_LIMIT:
    "Você atingiu o limite de calendários só seus. Exclua um para criar outro.",
  RANGE_TOO_LARGE: "O período pedido é longo demais.",
  INVALID_TIME: "Confira as datas e horários do evento.",
  EVENT_TOO_LONG: "O evento é longo demais.",
  DURATION_TOO_LONG:
    "A duração do evento precisa ser menor que o intervalo de repetição.",
  ALREADY_RESTORED: "Este evento já foi restaurado.",
  INVALID_LINK: "Use links começando com http:// ou https://.",
  TOO_MANY_LINKS: "Adicione no máximo 5 links.",
  INVALID_OCCURRENCE:
    "Esta data não faz mais parte da repetição. Atualize a página.",
  SCOPE_NOT_ALLOWED:
    "Para mudar o calendário ou a repetição, edite este e os seguintes ou todos os eventos.",
  TOO_MANY_EXCEPTIONS:
    "Esta série já tem exceções demais. Exclua os eventos seguintes ou a série toda.",
  INVALID_ICS: "Este arquivo não parece um calendário (.ics) válido.",
  TOO_MANY_EVENTS:
    "Este arquivo tem eventos demais para importar de uma vez (o limite é 20.000).",
  PAYLOAD_TOO_LARGE: "Este arquivo é grande demais para importar.",
  CALENDAR_READ_ONLY: "Este calendário não aceita eventos.",
  INVALID_TIME_ZONE: "Não foi possível identificar o seu fuso horário.",
  IMAGE_TYPE: "Envie uma imagem JPEG, PNG ou WebP.",
  IMAGE_TOO_LARGE: "A imagem ficou maior que 1 MB. Tente outra foto.",
  IMAGE_INVALID: "Não foi possível ler esta imagem. Tente outra.",
  IMAGE_NOT_FOUND: "O envio não chegou. Tente de novo.",
  IMAGE_STORAGE_FAILED:
    "Não foi possível guardar a imagem agora. Tente de novo.",
  IMAGE_RATE_LIMITED:
    "Muitos envios seguidos. Tente de novo em alguns minutos.",
  IMAGE_UPLOAD_ONLY: "Envie a imagem pelo botão de envio.",
  LOGO_UPLOAD_ONLY: "Envie a imagem pelo botão de envio.",
  INVALID_IMAGE: "Não foi possível usar esta imagem. Tente outra.",
  INVALID_LOGO: "Não foi possível usar este logo. Tente outro.",
  CANNOT_ACT_ON_ADMIN:
    "Contas de administradores não podem ser alteradas aqui.",
  USER_NOT_FOUND: "Esta conta não existe mais. Atualize a página.",
  OWNS_SHARED_SPACE:
    "Esta conta é dona de um espaço com outros membros. Suspenda a conta em vez de removê-la.",
  NETWORK: NETWORK_ERROR,
  TIMEOUT: "O servidor demorou demais para responder. Tente de novo.",
  [SPACE_CHANGED]: SPACE_CHANGED_MESSAGE,
}

/** Codes better-auth sends for the calls the screens make. */
const AUTH_MESSAGES: Record<string, string> = {
  INVALID_PASSWORD: "A senha atual está incorreta.",
  PASSWORD_TOO_SHORT: "A nova senha é curta demais.",
  PASSWORD_TOO_WEAK: "A senha deve ter uma letra maiúscula e um número.",
  INVALID_OTP: "Código inválido ou expirado. Peça um novo código.",
  USER_ALREADY_EXISTS: "Já existe uma conta com este e-mail.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com este e-mail.",
  INVALID_EMAIL: "Informe um e-mail válido.",
  ORGANIZATION_ALREADY_EXISTS: "Já existe um espaço com este nome.",
  ORGANIZATION_SLUG_ALREADY_TAKEN: "Já existe um espaço com este endereço.",
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS:
    "Você atingiu o limite de espaços.",
  INVITATION_NOT_FOUND: "Este convite não existe mais.",
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION:
    "Este convite foi enviado para outro e-mail.",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_ORGANIZATION:
    "Você não tem permissão para editar este espaço.",
  USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION:
    "Você não faz mais parte deste espaço.",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER:
    "Só você tem a propriedade do espaço. Transfira-a antes de sair.",
}

function lookup(table: Record<string, string>, code: string) {
  return Object.hasOwn(table, code) ? table[code] : undefined
}

/**
 * pt-BR copy for any error from a hook. The code decides; the server's own
 * `message` is never shown (it is not localized). Unknown codes use the
 * caller's `fallback`, which should say what failed and what to do next.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!isApiError(error)) return fallback

  // Handled by refreshing spaces; there is nothing to tell the person.
  if (error.code === SPACE_CHANGED) return ""

  const known =
    lookup(API_MESSAGES, error.code) ?? lookup(AUTH_MESSAGES, error.code)
  if (known) return known

  if (error.status === 429) {
    return "Muitas tentativas. Aguarde um instante e tente de novo."
  }
  if (error.status === 401) {
    return "Sua sessão expirou. Entre novamente."
  }
  if (error.status === 403) return API_MESSAGES.FORBIDDEN ?? fallback

  return fallback
}
