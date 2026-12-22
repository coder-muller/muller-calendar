import { DatePicker, Host } from "@expo/ui/swift-ui"
import {
  datePickerStyle,
  labelsHidden,
  tint,
} from "@expo/ui/swift-ui/modifiers"
import { View } from "react-native"

import { useTheme } from "@/theme/use-theme"

/**
 * The system compact date (and time) picker (SwiftUI). `label` is what
 * VoiceOver reads; the row beside it carries the visible text.
 */
export function NativeDate({
  value,
  onChange,
  withTime,
  label,
}: {
  value: Date
  onChange: (date: Date) => void
  withTime: boolean
  label: string
}) {
  const { colors } = useTheme()
  return (
    // Claims the touch so a pressable row around it never fires as well.
    <View onStartShouldSetResponder={() => true}>
      <Host matchContents>
        <DatePicker
          title={label}
          selection={value}
          displayedComponents={withTime ? ["date", "hourAndMinute"] : ["date"]}
          onDateChange={onChange}
          modifiers={[
            datePickerStyle("compact"),
            labelsHidden(),
            tint(colors.foreground),
          ]}
        />
      </Host>
    </View>
  )
}
