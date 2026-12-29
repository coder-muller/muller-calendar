import { NETWORK_ERROR, RATE_LIMIT_MESSAGE } from "./auth/error-messages"

/**
 * pt-BR copy for the API's error codes. Pure (no DOM, no React) so the iOS
 * app shows the very same words: it imports this module from `web`.
 */

export const SPACE_CHANGED = "SPACE_CHANGED"

/** For the few screens that can show it (a long job started in the old space). */
export const SPACE_CHANGED_MESSAGE =
  "Você trocou de espaço em outra aba. Recarregue a página para continuar."

const FORBIDDEN_MESSAGE = "Você não tem permissão para fazer isso."

/** The API's own error codes, in pt-BR. */
const API_MESSAGES: Record<string, string> = {
  FORBIDDEN: FORBIDDEN_MESSAGE,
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
 * The copy for a failed call, by its code and status. The server's own
 * `message` is never shown (it is not localized); unknown codes use
 * `fallback`, which should say what failed and what to do next.
 */
export function errorMessageFor(
  error: { code: string; status: number },
  fallback: string
): string {
  // Handled by refreshing spaces; there is nothing to tell the person.
  if (error.code === SPACE_CHANGED) return ""

  const known =
    lookup(API_MESSAGES, error.code) ?? lookup(AUTH_MESSAGES, error.code)
  if (known) return known

  if (error.status === 429) {
    return RATE_LIMIT_MESSAGE
  }
  if (error.status === 401) {
    return "Sua sessão expirou. Entre novamente."
  }
  if (error.status === 403) return FORBIDDEN_MESSAGE

  return fallback
}
