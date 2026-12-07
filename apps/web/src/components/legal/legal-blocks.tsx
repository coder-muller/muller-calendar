import { cn } from "@workspace/ui/lib/utils"

import type { LegalBlock } from "@/lib/legal/types"

import { LegalInline } from "./legal-inline"
import { isCodeCell } from "./legal-text"

/** A small round marker, level with the first line of the text. */
const LIST_MARKER =
  "relative pl-5 before:absolute before:top-[calc(0.85em-2.5px)] before:left-0 before:size-[5px] before:rounded-full before:bg-muted-foreground/40"

function Cell({ text }: { text: string }) {
  return isCodeCell(text) ? (
    <code className="font-mono text-[13px] text-foreground">{text}</code>
  ) : (
    <LegalInline text={text} />
  )
}

/**
 * A table is a real <table> when its own container is wide enough, and a stack
 * of small cards (column labels above each value) when it is not. The switch
 * is a container query, so it follows the column the table sits in, not the
 * viewport. Only one of the two is ever displayed, so screen readers get one.
 */
function LegalTable({
  caption,
  columns,
  rows,
}: Extract<LegalBlock, { type: "table" }>) {
  return (
    <div className="@container min-w-0 text-[15px] leading-relaxed">
      <table className="hidden w-full border-collapse text-left @xl:table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                className="border-b border-border pr-4 pb-2 text-left align-bottom text-xs font-normal text-muted-foreground last:pr-0"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.join("|")}
              className="border-b border-border last:border-b-0"
            >
              {row.map((cell, cellIndex) => (
                <td
                  key={columns[cellIndex]}
                  className={cn(
                    "py-3 pr-4 align-top [overflow-wrap:break-word] last:pr-0",
                    cellIndex === 0 && "font-medium text-foreground"
                  )}
                >
                  <Cell text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul
        aria-label={caption}
        className="flex list-none flex-col gap-2 @xl:hidden"
      >
        {rows.map((row) => (
          <li
            key={row.join("|")}
            className="rounded-lg border border-border px-4 py-3"
          >
            <p className="font-medium [overflow-wrap:anywhere] text-foreground">
              <Cell text={row[0] ?? ""} />
            </p>
            <dl className="mt-2 flex flex-col gap-2">
              {row.slice(1).map((cell, cellIndex) => (
                <div key={columns[cellIndex + 1]}>
                  <dt className="text-xs text-muted-foreground">
                    {columns[cellIndex + 1]}
                  </dt>
                  <dd className="mt-0.5 [overflow-wrap:anywhere]">
                    <Cell text={cell} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The blocks of a section: paragraphs, lists, notes and tables. Colour is the
 * caller's (via `className`); bold and links inside bring their own ink.
 */
export function LegalBlocks({
  blocks,
  className,
}: {
  blocks: readonly LegalBlock[]
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-4 text-base leading-[1.7]",
        className
      )}
    >
      {blocks.map((block) => {
        if (block.type === "p") {
          return (
            <p
              key={block.text}
              className="max-w-[65ch] text-pretty [overflow-wrap:anywhere]"
            >
              <LegalInline text={block.text} />
            </p>
          )
        }
        if (block.type === "list") {
          return (
            <ul
              key={block.items.join("|")}
              className="flex max-w-[65ch] flex-col gap-2"
            >
              {block.items.map((item) => (
                <li
                  key={item}
                  className={cn(
                    LIST_MARKER,
                    "text-pretty [overflow-wrap:anywhere]"
                  )}
                >
                  <LegalInline text={item} />
                </li>
              ))}
            </ul>
          )
        }
        if (block.type === "note") {
          return (
            <p
              key={block.text}
              className="max-w-[65ch] rounded-lg border border-border bg-muted/50 px-4 py-3 text-[15px] leading-relaxed text-pretty [overflow-wrap:anywhere]"
            >
              <LegalInline text={block.text} />
            </p>
          )
        }
        return <LegalTable key={block.caption} {...block} />
      })}
    </div>
  )
}
