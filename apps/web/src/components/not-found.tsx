import { Link } from "@tanstack/react-router"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"

export function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-8 px-6 text-center">
      <LogoMark className="size-9 text-foreground" />
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-balance sm:text-[1.75rem]">
          Página não encontrada
        </h1>
        <p className="text-sm text-pretty text-muted-foreground sm:text-base">
          O endereço não existe ou foi movido.
        </p>
      </div>
      <Link
        to="/"
        className={cn(buttonVariants({ size: "lg" }), "h-11 rounded-lg px-5")}
      >
        Voltar ao início
      </Link>
    </main>
  )
}
