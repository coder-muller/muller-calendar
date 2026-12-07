import { privacyPolicy } from "./privacy"
import { termsOfUse } from "./terms"
import type { LegalDocument, LegalSlug } from "./types"

export const LEGAL_DOCUMENTS: Record<LegalSlug, LegalDocument> = {
  terms: termsOfUse,
  privacy: privacyPolicy,
}
