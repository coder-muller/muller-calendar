import { useNavigate } from "@tanstack/react-router"
import { toast } from "@/lib/toast"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { useSidebar } from "@workspace/ui/components/sidebar"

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
  const { setOpenMobile } = useSidebar()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-base">Criar espaço</DialogTitle>
          <DialogDescription>
            Um espaço reúne as pessoas e a agenda de um grupo, como uma família
            ou uma equipe.
          </DialogDescription>
        </DialogHeader>
        <CreateSpaceForm
          onCancel={() => onOpenChange(false)}
          onCreated={async () => {
            onOpenChange(false)
            toast.success("Espaço criado")
            await navigate({ to: "/app" })
            setOpenMobile(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
