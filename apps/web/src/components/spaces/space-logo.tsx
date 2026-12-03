import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@workspace/ui/components/avatar"
import { cn } from "@workspace/ui/lib/utils"

import { monogram } from "@/lib/spaces/logo"

const SIZES = {
  xs: "size-5 text-[9px]",
  sm: "size-6 text-[10px]",
  md: "size-8 text-xs",
  lg: "size-10 text-sm",
  xl: "size-14 text-lg",
} as const

export type SpaceLogoSize = keyof typeof SIZES

/**
 * A space's logo, in the squircle of the default DiceBear set. Without a URL
 * (or when it fails to load) the monogram of the name takes its place, so the
 * slot never goes empty or shows a broken image. Decorative: the name is
 * always written next to it.
 */
export function SpaceLogo({
  name,
  logo,
  size = "md",
  className,
}: {
  name: string
  logo?: string | null | undefined
  size?: SpaceLogoSize
  className?: string
}) {
  return (
    <Avatar
      className={cn(
        "rounded-lg after:rounded-lg",
        SIZES[size],
        size === "xl" && "rounded-xl after:rounded-xl",
        className
      )}
    >
      {logo ? (
        <AvatarImage
          src={logo}
          alt=""
          // Logos are arbitrary third-party URLs: do not leak the app's address.
          referrerPolicy="no-referrer"
          className="rounded-[inherit]"
        />
      ) : null}
      <AvatarFallback
        className="rounded-[inherit] font-medium tracking-tight"
        aria-hidden
      >
        {monogram(name)}
      </AvatarFallback>
    </Avatar>
  )
}
