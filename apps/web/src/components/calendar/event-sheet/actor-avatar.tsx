import { IconUser } from "@tabler/icons-react"

import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"

import { MemberAvatar } from "@/components/spaces/member-avatar"
import type { ActivityActor } from "@/lib/calendar/activity"

/** Who did it: their photo or initials, or a neutral person once they are gone. */
export function ActorAvatar({
  actor,
  className,
}: {
  actor: ActivityActor | null
  className?: string
}) {
  if (actor) {
    return (
      <MemberAvatar
        name={actor.name}
        image={actor.image}
        size="sm"
        className={className}
      />
    )
  }
  return (
    <Avatar size="sm" className={className}>
      <AvatarFallback aria-hidden>
        <IconUser className="size-3.5" />
      </AvatarFallback>
    </Avatar>
  )
}
