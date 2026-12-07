import {
  ACCESS_PRESET_KEYS,
  MAX_INVITE_EMAILS,
  OWNER_LABEL_MAX,
  OWNER_LABEL_MIN,
} from "api/spaces-shared"
import { z } from "zod"

/**
 * Field rules for the space forms, in pt-BR, shared by every screen so the
 * same input is judged the same way. Type forms with
 * `useForm<z.input<S>, unknown, z.output<S>>`.
 */

export const SPACE_NAME_MAX = 60

export const spaceNameSchema = z
  .string("Informe o nome do espaço")
  .trim()
  .min(2, "O nome deve ter pelo menos 2 caracteres")
  .max(SPACE_NAME_MAX, `O nome deve ter no máximo ${SPACE_NAME_MAX} caracteres`)
  .transform((value) => value.replace(/\s+/g, " "))

export const ownerLabelSchema = z
  .string("Informe o nome do dono")
  .trim()
  .min(
    OWNER_LABEL_MIN,
    `O nome deve ter pelo menos ${OWNER_LABEL_MIN} caracteres`
  )
  .max(
    OWNER_LABEL_MAX,
    `O nome deve ter no máximo ${OWNER_LABEL_MAX} caracteres`
  )

const emailValidator = z.email()

export function isValidEmail(value: string): boolean {
  return emailValidator.safeParse(value).success
}

/** The e-mails of an invitation: 1 to MAX_INVITE_EMAILS, all valid. */
const inviteEmailsSchema = z
  .array(z.string())
  .min(1, "Informe pelo menos um e-mail")
  .max(
    MAX_INVITE_EMAILS,
    `Convide até ${MAX_INVITE_EMAILS} pessoas de cada vez`
  )
  .refine(
    (emails) => emails.every(isValidEmail),
    "Corrija ou remova os e-mails inválidos"
  )

export const inviteSchema = z.object({
  emails: inviteEmailsSchema,
  preset: z.enum(ACCESS_PRESET_KEYS, "Escolha o acesso"),
})
