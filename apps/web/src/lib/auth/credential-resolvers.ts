import { zodResolver } from "@hookform/resolvers/zod"

import {
  codeSchema,
  emailStepSchema,
  newPasswordStepSchema,
  signInPasswordSchema,
  signUpSchema,
} from "@/lib/auth/credential-schemas"

/**
 * The form resolvers, in the one module that holds zod and the resolver
 * adapter. Nothing on the guest pages' first paint imports it: it loads
 * through `lazyResolver`.
 */
export const credentialResolvers = {
  code: zodResolver(codeSchema),
  emailStep: zodResolver(emailStepSchema),
  newPasswordStep: zodResolver(newPasswordStepSchema),
  signInPassword: zodResolver(signInPasswordSchema),
  signUp: zodResolver(signUpSchema),
}
