import { IconChevronDown } from "@tabler/icons-react"
import { AUDIT_DOMAINS } from "api/audit-shared"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"

import { FiltersDrawer } from "@/components/settings/audit/filters-drawer"
import { RiskControl } from "@/components/settings/audit/risk-control"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { DOMAIN_LABELS } from "@/lib/audit/copy"
import type { AuditSearch } from "@/lib/audit/search"
import type { SpaceMember } from "@/lib/spaces/types"

/** The menus' value for "no filter": a radio item needs a string. */
const ANY = "any"

/** A fixed width per menu: choosing a value must not move its neighbours. */
const TRIGGER =
  "h-9 min-w-0 justify-start gap-1.5 rounded-lg px-2.5 font-normal"

function DomainMenu({
  value,
  onChange,
}: {
  value: AuditSearch["domain"]
  onChange: (value: AuditSearch["domain"]) => void
}) {
  const label = value ? DOMAIN_LABELS[value] : "Tudo"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={`Tipo: ${label}`}
            className={cn(TRIGGER, "w-44")}
          />
        }
      >
        <span className="text-muted-foreground">Tipo</span>
        <span className="min-w-0 flex-1 truncate text-left font-medium">
          {label}
        </span>
        <IconChevronDown
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-44">
        <DropdownMenuRadioGroup
          value={value ?? ANY}
          onValueChange={(next) =>
            onChange(AUDIT_DOMAINS.find((domain) => domain === next))
          }
        >
          <DropdownMenuRadioItem value={ANY} closeOnClick>
            Tudo
          </DropdownMenuRadioItem>
          <DropdownMenuSeparator />
          {AUDIT_DOMAINS.map((domain) => (
            <DropdownMenuRadioItem key={domain} value={domain} closeOnClick>
              {DOMAIN_LABELS[domain]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PersonMenu({
  value,
  members,
  onChange,
}: {
  value: string | undefined
  members: readonly SpaceMember[]
  onChange: (value: string | undefined) => void
}) {
  const chosen = members.find((member) => member.userId === value)
  // A person who left is still in the log (and in a shared link).
  const label =
    value === undefined ? "Qualquer pessoa" : (chosen?.name ?? "Outra pessoa")

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={`Pessoa: ${label}`}
            className={cn(TRIGGER, "w-56")}
          />
        }
      >
        <span className="text-muted-foreground">Pessoa</span>
        {chosen ? (
          <MemberAvatar
            name={chosen.name}
            image={chosen.image}
            size="sm"
            className="size-5 shrink-0 text-[9px]"
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate text-left font-medium">
          {label}
        </span>
        <IconChevronDown
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-56">
        <DropdownMenuRadioGroup
          value={value ?? ANY}
          onValueChange={(next) =>
            onChange(members.find((member) => member.userId === next)?.userId)
          }
        >
          <DropdownMenuRadioItem value={ANY} closeOnClick>
            Qualquer pessoa
          </DropdownMenuRadioItem>
          {members.length > 0 ? <DropdownMenuSeparator /> : null}
          {members.map((member) => (
            <DropdownMenuRadioItem
              key={member.userId}
              value={member.userId}
              closeOnClick
            >
              <MemberAvatar
                name={member.name}
                image={member.image}
                size="sm"
                className="shrink-0"
              />
              <span className="max-w-52 min-w-0 truncate">{member.name}</span>
              {member.isMe ? (
                <span className="text-muted-foreground">(você)</span>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Risk first (the filter people reach for), then type and person. From `sm`
 * everything is one row of controls; on a phone the risk control takes the
 * full width and the other two collapse into one "Filtros" button. "Limpar"
 * is there only while something is set.
 */
export function AuditFilters({
  search,
  members,
  onChange,
  onClear,
}: {
  search: AuditSearch
  members: readonly SpaceMember[]
  onChange: (patch: AuditSearch) => void
  onClear: () => void
}) {
  const hidden =
    (search.domain === undefined ? 0 : 1) + (search.actor === undefined ? 0 : 1)
  const active = hidden > 0 || search.risk !== undefined

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
      <RiskControl
        value={search.risk ?? "all"}
        onChange={(risk) =>
          onChange({ risk: risk === "all" ? undefined : risk })
        }
      />
      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-2 sm:flex">
          <DomainMenu
            value={search.domain}
            onChange={(domain) => onChange({ domain })}
          />
          <PersonMenu
            value={search.actor}
            members={members}
            onChange={(actor) => onChange({ actor })}
          />
        </div>
        <FiltersDrawer
          search={search}
          members={members}
          count={hidden}
          onChange={onChange}
        />
        {/* Always laid out: it appears by turning visible, and nothing moves. */}
        <Button
          type="button"
          variant="ghost"
          disabled={!active}
          aria-hidden={!active}
          tabIndex={active ? undefined : -1}
          onClick={onClear}
          className={cn(
            "h-11 rounded-lg px-3 text-muted-foreground sm:h-9",
            !active && "invisible"
          )}
        >
          Limpar
        </Button>
      </div>
    </div>
  )
}
