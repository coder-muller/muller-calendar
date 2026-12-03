import { Skeleton } from "@workspace/ui/components/skeleton"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { cn } from "@workspace/ui/lib/utils"

import { useSpaceRoles } from "@/lib/spaces/queries"
import type { SpaceRole } from "@/lib/spaces/types"

type RoleSelectProps = {
  /** The role key (`SpaceRole.role`); empty string means none chosen. */
  value: string
  onValueChange: (role: string) => void
  /** Reuse roles the screen already loaded; otherwise they are fetched. */
  roles?: SpaceRole[]
  disabled?: boolean
  placeholder?: string
  id?: string
  "aria-label"?: string
  "aria-describedby"?: string
  "aria-invalid"?: boolean
  size?: "sm" | "default"
  className?: string
}

/**
 * Picks a role among the ones I may hand out (`assignable`, never the owner).
 * A role I cannot assign still shows when it is the current value, disabled,
 * so the trigger can name it. Below the md breakpoint the trigger is 44px
 * tall with 16px text, so iOS does not zoom the page on focus.
 */
export function RoleSelect({
  value,
  onValueChange,
  roles: rolesProp,
  disabled,
  placeholder = "Escolha um cargo",
  size = "default",
  className,
  ...aria
}: RoleSelectProps) {
  const query = useSpaceRoles()
  const roles = rolesProp ?? query.data?.roles

  if (!roles) {
    return (
      <Skeleton className={cn("h-11 w-full rounded-md md:h-9", className)} />
    )
  }

  const options = roles.filter(
    (role) => !role.isOwner && (role.assignable || role.role === value)
  )
  const items = options.map((role) => ({ value: role.role, label: role.label }))

  return (
    <Select
      value={value === "" ? null : value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next)
      }}
      items={items}
      disabled={disabled}
    >
      <SelectTrigger
        size={size}
        className={cn("w-full max-md:h-11 max-md:text-base", className)}
        {...aria}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map((role) => (
          <SelectItem
            key={role.role}
            value={role.role}
            disabled={!role.assignable}
            className="max-md:min-h-11"
          >
            {role.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
