import { useNavigate } from "@tanstack/react-router"
import { toast } from "@/lib/toast"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"

import { CreateSpaceForm } from "@/components/spaces/create-space-form"

/** "Criar espaço" from the switcher: the new space opens at once. */
export function CreateSpaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-6 sm:max-w-md"
        // The logo button comes first in the form, but the name is what you
        // type first; a touch screen keeps the default (no keyboard pop-up).
        initialFocus={(type) =>
          type === "touch" ? null : document.getElementById("space-name")
        }
      >
        <DialogHeader>
          <DialogTitle className="text-base">Criar espaço</DialogTitle>
          <DialogDescription>
            Reúna as pessoas e a agenda de um grupo, como uma família ou uma
            equipe.
          </DialogDescription>
        </DialogHeader>
        <CreateSpaceForm
          onCancel={() => onOpenChange(false)}
          onCreated={async () => {
            onOpenChange(false)
            toast.success("Espaço criado")
            await navigate({ to: "/calendar" })
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
