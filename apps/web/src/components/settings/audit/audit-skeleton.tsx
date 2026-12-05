import { Skeleton } from "@workspace/ui/components/skeleton"

const ROWS = [
  { id: "a", sentence: "w-3/4", code: "w-1/3" },
  { id: "b", sentence: "w-3/5", code: "w-2/5" },
  { id: "c", sentence: "w-4/5", code: "w-1/4" },
  { id: "d", sentence: "w-2/3", code: "w-2/5" },
  { id: "e", sentence: "w-1/2", code: "w-1/3" },
  { id: "f", sentence: "w-4/5", code: "w-1/4" },
  { id: "g", sentence: "w-3/5", code: "w-2/5" },
] as const

/**
 * The first page loading: a day heading and rows of the real height (56px,
 * the same avatar, two lines and time), so nothing jumps when the log lands.
 */
export function AuditSkeleton() {
  return (
    <output className="block" aria-busy="true">
      <span className="sr-only">Carregando a auditoria…</span>
      <div aria-hidden>
        <div className="flex h-8 items-center px-1">
          <Skeleton className="h-3 w-12" />
        </div>
        <ul className="m-0 list-none overflow-hidden rounded-xl border bg-card p-0">
          {ROWS.map(({ id, sentence, code }) => (
            <li
              key={id}
              // 56px of row and the 1px rule under it, like a real one.
              className="flex h-[57px] items-center gap-3 border-b px-3 last:h-14 last:border-b-0"
            >
              <Skeleton className="size-6 shrink-0 rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className={`h-3.5 ${sentence}`} />
                <Skeleton className={`h-3 ${code}`} />
              </div>
              <Skeleton className="h-3 w-9 shrink-0" />
              <Skeleton className="size-4 shrink-0" />
            </li>
          ))}
        </ul>
      </div>
    </output>
  )
}
