import { IconVideo } from "@tabler/icons-react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

/** "Entrar na reunião": opens the call in a new tab, never in the app's. */
export function JoinButton({
  href,
  primary,
}: {
  href: string
  primary?: boolean
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        buttonVariants({
          variant: primary ? "default" : "outline",
          size: "lg",
        }),
        "h-11 w-fit rounded-lg px-4",
        !primary && "bg-card"
      )}
    >
      <IconVideo aria-hidden />
      Entrar na reunião
    </a>
  )
}
