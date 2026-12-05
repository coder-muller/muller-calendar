import {
  DEFAULT_EXPORT_FIELDS,
  EXPORT_FIELDS,
  EXPORT_FIELD_COPY,
  EXPORT_GROUPINGS,
  EXPORT_GROUPING_COPY,
  EXPORT_LAYOUTS,
  EXPORT_LAYOUT_COPY,
  EXPORT_MULTI_DAY,
  EXPORT_MULTI_DAY_COPY,
  EXPORT_ORIENTATIONS,
  EXPORT_ORIENTATION_COPY,
  type ExportField,
  type ExportGrouping,
  type ExportLayout,
  type ExportMultiDay,
  type ExportOrientation,
} from "@/lib/export/options"

import {
  SelectionHeader,
  SettingsChoice,
  SettingsChoices,
} from "./export-settings"

/** One radio group over a list of values and their copy. */
function RadioPage<Value extends string>({
  label,
  values,
  copy,
  value,
  onChange,
}: {
  label: string
  values: readonly Value[]
  copy: Record<Value, { label: string; hint: string }>
  value: Value
  onChange: (value: Value) => void
}) {
  return (
    <SettingsChoices label={label}>
      {values.map((item) => (
        <SettingsChoice
          key={item}
          selected={value === item}
          onSelect={() => onChange(item)}
          label={copy[item].label}
          hint={copy[item].hint}
        />
      ))}
    </SettingsChoices>
  )
}

export function GroupingPage(props: {
  value: ExportGrouping
  onChange: (value: ExportGrouping) => void
}) {
  return (
    <RadioPage
      label="Agrupar"
      values={EXPORT_GROUPINGS}
      copy={EXPORT_GROUPING_COPY}
      {...props}
    />
  )
}

export function MultiDayPage(props: {
  value: ExportMultiDay
  onChange: (value: ExportMultiDay) => void
}) {
  return (
    <RadioPage
      label="Eventos de vários dias"
      values={EXPORT_MULTI_DAY}
      copy={EXPORT_MULTI_DAY_COPY}
      {...props}
    />
  )
}

export function LayoutPage(props: {
  value: ExportLayout
  onChange: (value: ExportLayout) => void
}) {
  return (
    <RadioPage
      label="Layout"
      values={EXPORT_LAYOUTS}
      copy={EXPORT_LAYOUT_COPY}
      {...props}
    />
  )
}

export function OrientationPage(props: {
  value: ExportOrientation
  onChange: (value: ExportOrientation) => void
}) {
  return (
    <RadioPage
      label="Orientação"
      values={EXPORT_ORIENTATIONS}
      copy={EXPORT_ORIENTATION_COPY}
      {...props}
    />
  )
}

/** Which data goes in; at least one stays on. */
export function FieldsPage({
  fields,
  onChange,
}: {
  fields: readonly ExportField[]
  onChange: (fields: ExportField[]) => void
}) {
  function toggle(field: ExportField) {
    const next = EXPORT_FIELDS.filter((item) =>
      item === field ? !fields.includes(field) : fields.includes(item)
    )
    if (next.length > 0) onChange(next)
  }

  return (
    <div className="flex flex-col gap-2">
      <SelectionHeader
        summary={`${fields.length} de ${EXPORT_FIELDS.length} dados`}
        actions={[
          { label: "Todos", onClick: () => onChange([...EXPORT_FIELDS]) },
          {
            label: "Padrão",
            onClick: () => onChange([...DEFAULT_EXPORT_FIELDS]),
          },
        ]}
      />
      <SettingsChoices label="Dados" multiple>
        {EXPORT_FIELDS.map((field) => {
          const selected = fields.includes(field)

          return (
            <SettingsChoice
              key={field}
              selected={selected}
              disabled={selected && fields.length === 1}
              onSelect={() => toggle(field)}
              label={EXPORT_FIELD_COPY[field].label}
            />
          )
        })}
      </SettingsChoices>
    </div>
  )
}
