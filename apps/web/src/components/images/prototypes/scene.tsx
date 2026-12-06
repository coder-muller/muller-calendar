import { createContext, useContext, useState, type ReactNode } from "react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import { SettingsGroup } from "@/components/settings/settings-rows"
import { randomSpaceLogo } from "@/lib/spaces/logo"

import { KINDS, type ImageKind } from "./kinds"

export type FieldProps = {
  kind: ImageKind
  initialImage: string | null
  simulateFailure: boolean
}

export type SceneProps = {
  simulateFailure: boolean
}

const PhoneFrameContext = createContext(false)

/** Marks a subtree as a phone-width frame, whatever the real viewport is. */
export const PhoneFrameProvider = PhoneFrameContext.Provider

/** True only inside the dev route's phone frame. */
export function useInPhoneFrame() {
  return useContext(PhoneFrameContext)
}

/**
 * Phone layout: a real narrow viewport, or the 390px frame of the dev route
 * (media queries cannot see the frame, so the layout reads this instead).
 */
export function usePhone() {
  const framed = useContext(PhoneFrameContext)
  const narrow = useIsMobile()
  return framed || narrow
}

/** A read-only row of the page around the field, for realistic context. */
function StaticRow({ label, value }: { label: string; value: string }) {
  const phone = usePhone()

  return (
    <div
      className={
        phone
          ? "flex min-h-17 flex-col gap-1 px-4 py-4"
          : "flex min-h-17 items-center justify-between gap-6 px-5 py-4"
      }
    >
      <p className="text-sm font-medium">{label}</p>
      <p className="truncate text-sm text-muted-foreground">{value}</p>
    </div>
  )
}

/**
 * The two places the editor lives, as in the real pages: "Foto" in the
 * profile group and "Logo" in the space group, each followed by its
 * neighbours. A direction supplies the field; everything else is context.
 */
export function Scene({
  simulateFailure,
  Field,
}: SceneProps & { Field: (props: FieldProps) => ReactNode }) {
  const [logo] = useState(randomSpaceLogo)

  return (
    <div className="flex flex-col gap-8">
      <SettingsGroup heading="Perfil">
        <Field
          kind="user"
          initialImage={null}
          simulateFailure={simulateFailure}
        />
        <StaticRow label="Nome" value={KINDS.user.sample.name} />
        <StaticRow label="E-mail" value={KINDS.user.sample.email} />
      </SettingsGroup>
      <SettingsGroup heading="Espaço">
        <Field
          kind="space"
          initialImage={logo}
          simulateFailure={simulateFailure}
        />
        <StaticRow label="Nome" value={KINDS.space.sample.name} />
      </SettingsGroup>
    </div>
  )
}
