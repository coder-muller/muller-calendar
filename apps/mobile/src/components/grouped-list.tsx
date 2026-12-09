import { SymbolView, type SFSymbol } from "expo-symbols"
import { Children, Fragment, isValidElement, type ReactNode } from "react"
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native"

import { Txt } from "@/components/txt"
import { radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

/**
 * A grouped inset section, like iOS Settings: an optional header above the
 * card, hairlines between rows (inset past the leading icon), and an
 * optional footer under it for what the rows mean.
 */
export function ListSection({
  title,
  aside,
  footer,
  children,
  style,
}: {
  title?: string
  /** Right of the header, e.g. a count. */
  aside?: ReactNode
  footer?: ReactNode
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const rows = Children.toArray(children).filter(isValidElement)

  return (
    <View style={[styles.section, style]}>
      {title ? (
        <View style={styles.header}>
          <Txt
            variant="footnote"
            tone="muted"
            accessibilityRole="header"
            style={styles.flex}
          >
            {title}
          </Txt>
          {aside}
        </View>
      ) : null}
      {rows.length > 0 ? (
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          {rows.map((row, index) => (
            <Fragment key={row.key ?? index}>
              {index > 0 ? (
                <View
                  style={[styles.separator, { backgroundColor: colors.border }]}
                />
              ) : null}
              {row}
            </Fragment>
          ))}
        </View>
      ) : null}
      {footer ? (
        typeof footer === "string" ? (
          <Txt variant="footnote" tone="muted" style={styles.footer}>
            {footer}
          </Txt>
        ) : (
          <View style={styles.footer}>{footer}</View>
        )
      ) : null}
    </View>
  )
}

type RowProps = {
  title: string
  subtitle?: string | undefined
  /** Trailing text, e.g. the current value. */
  value?: string | undefined
  /** An SF Symbol on a quiet tile, or any node (a dot, initials). */
  icon?: SFSymbol | undefined
  leading?: ReactNode
  /** A control on the trailing side (a switch); the row itself stays inert. */
  trailing?: ReactNode
  /** A checkmark on the trailing side: the selected option of a list. */
  checked?: boolean | undefined
  chevron?: boolean | undefined
  pending?: boolean | undefined
  tone?: "default" | "destructive" | undefined
  /** Centred label, for a lone action row ("Sair da conta"). */
  centered?: boolean | undefined
  disabled?: boolean | undefined
  onPress?: (() => void) | undefined
  accessibilityLabel?: string | undefined
  accessibilityHint?: string | undefined
  subtitleLines?: number | undefined
}

/**
 * One row: a 44 pt minimum that grows with Dynamic Type. A pressable row
 * highlights while pressed, like a table cell (no scale, no animation): it
 * is used many times a day.
 */
export function ListRow({
  title,
  subtitle,
  value,
  icon,
  leading,
  trailing,
  checked,
  chevron,
  pending,
  tone = "default",
  centered,
  disabled,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  subtitleLines = 2,
}: RowProps) {
  const { colors } = useTheme()
  const inert = !onPress || disabled || pending
  // Spoken from the texts only: a derived label would also read the icon's
  // symbol name ("person.2") and an avatar's initials.
  const label =
    accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(", ")

  const content = (
    <>
      {icon ? (
        <View style={[styles.iconTile, { backgroundColor: colors.muted }]}>
          <SymbolView
            name={icon}
            size={16}
            weight="medium"
            tintColor={
              tone === "destructive" ? colors.destructive : colors.foreground
            }
          />
        </View>
      ) : (
        leading
      )}
      <View
        style={[
          styles.text,
          centered ? styles.centered : null,
          // Beside a control the label keeps its width and the control gives way.
          trailing ? styles.textBesideControl : null,
        ]}
      >
        <Txt
          tone={tone === "destructive" ? "destructive" : "default"}
          style={disabled ? styles.dim : null}
        >
          {title}
        </Txt>
        {subtitle ? (
          <Txt
            variant="footnote"
            tone="muted"
            numberOfLines={subtitleLines}
            style={disabled ? styles.dim : null}
          >
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {value ? (
        <Txt tone="muted" numberOfLines={1} style={styles.value}>
          {value}
        </Txt>
      ) : null}
      {pending ? <ActivityIndicator color={colors.mutedForeground} /> : null}
      {checked && !pending ? (
        <SymbolView
          name="checkmark"
          size={16}
          weight="semibold"
          tintColor={colors.foreground}
        />
      ) : null}
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {chevron && !pending ? (
        <SymbolView
          name="chevron.right"
          size={13}
          weight="semibold"
          tintColor={colors.ring}
        />
      ) : null}
    </>
  )

  if (!onPress) {
    return (
      <View
        style={styles.row}
        accessible={!trailing}
        accessibilityLabel={trailing ? accessibilityLabel : label}
        accessibilityState={checked === undefined ? undefined : { checked }}
      >
        {content}
      </View>
    )
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={inert}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        disabled: Boolean(disabled),
        busy: Boolean(pending),
        ...(checked === undefined ? {} : { selected: checked }),
      }}
      style={({ pressed }) => [
        styles.row,
        pressed ? { backgroundColor: colors.muted } : null,
      ]}
    >
      {content}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  section: { gap: 7 },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    paddingHorizontal: 16,
  },
  flex: { flex: 1 },
  card: {
    borderRadius: radius.xl,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  footer: { paddingHorizontal: 16 },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  iconTile: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2 },
  textBesideControl: { flexShrink: 0 },
  trailing: { flexShrink: 1, alignItems: "flex-end" },
  centered: { alignItems: "center" },
  value: { flexShrink: 1, maxWidth: "50%", textAlign: "right" },
  dim: { opacity: 0.5 },
})
