import { Host, Toggle } from "@expo/ui/swift-ui"
import {
  disabled as disabledModifier,
  labelsHidden,
  tint,
} from "@expo/ui/swift-ui/modifiers"
import { View } from "react-native"

import { useTheme } from "@/theme/use-theme"

/**
 * The system switch (SwiftUI), tinted ink instead of the system green: the
 * app has no accent colour. `label` is what VoiceOver reads; it is not drawn,
 * the row beside it carries the visible text.
 */
export function NativeSwitch({
  value,
  onValueChange,
  label,
  disabled = false,
}: {
  value: boolean
  onValueChange: (value: boolean) => void
  label: string
  disabled?: boolean | undefined
}) {
  const { colors } = useTheme()
  return (
    // Claims the touch so a pressable row around it never fires as well.
    <View onStartShouldSetResponder={() => true}>
      <Host matchContents>
        <Toggle
          isOn={value}
          onIsOnChange={onValueChange}
          label={label}
          modifiers={[
            labelsHidden(),
            tint(colors.foreground),
            disabledModifier(disabled),
          ]}
        />
      </Host>
    </View>
  )
}
