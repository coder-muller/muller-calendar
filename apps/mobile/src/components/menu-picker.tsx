import { Host, Picker, Text } from "@expo/ui/swift-ui"
import {
  disabled as disabledModifier,
  labelsHidden,
  pickerStyle,
  tag,
  tint,
} from "@expo/ui/swift-ui/modifiers"
import { View } from "react-native"

import { useTheme } from "@/theme/use-theme"

/**
 * The system pop-up menu picker (SwiftUI): the current value with up/down
 * chevrons, a native menu of options on tap. `label` is what VoiceOver reads.
 */
export function MenuPicker<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled = false,
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  label: string
  disabled?: boolean
}) {
  const { colors } = useTheme()
  return (
    // Claims the touch so a pressable row around it never fires as well.
    <View onStartShouldSetResponder={() => true}>
      <Host matchContents>
        <Picker
          label={label}
          selection={value}
          onSelectionChange={onChange}
          modifiers={[
            pickerStyle("menu"),
            labelsHidden(),
            tint(disabled ? colors.mutedForeground : colors.foreground),
            disabledModifier(disabled),
          ]}
        >
          {options.map((option) => (
            <Text key={option.value} modifiers={[tag(option.value)]}>
              {option.label}
            </Text>
          ))}
        </Picker>
      </Host>
    </View>
  )
}
