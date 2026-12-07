import { cn } from "@workspace/ui/lib/utils"

import type { LegalBlock } from "@/lib/legal/types"

import { LegalInline } from "./legal-inline"
import { isCodeCell } from "./legal-text"

const LABEL =
  "font-mono text-xs uppercase tracking-[0.05em] text-muted-foreground"

function Cell({ text }: { text: string }) {
  return isCodeCell(text) ? (
    <code className="font-mono text-[13px] [overflow-wrap:anywhere] text-foreground">
      {text}
    </code>
  ) : (
    <LegalInline text={text} />
  )
}

/**
 * A table is a real <table> when its own container is wide enough, and a
 * stack of hairline-separated rows (a mono label above each value) when it is
 * not. The switch is a container query, so it follows the column the table
 * sits in. Only one of the two is ever displayed, so screen readers get one.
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
                className={cn(
                  LABEL,
                  "border-b border-border pr-6 pb-3 text-left align-bottom font-normal last:pr-0"
                )}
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
                    "py-4 pr-6 align-top [overflow-wrap:break-word] last:pr-0",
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
        className="flex list-none flex-col border-b border-border @xl:hidden"
      >
        {rows.map((row) => (
          <li
            key={row.join("|")}
            className="border-t border-border py-4 first:pt-4"
          >
            <p className="font-medium [overflow-wrap:anywhere] text-foreground">
              <Cell text={row[0] ?? ""} />
            </p>
            <dl className="mt-3 flex flex-col gap-3">
              {row.slice(1).map((cell, cellIndex) => (
                <div key={columns[cellIndex + 1]}>
                  <dt className={LABEL}>{columns[cellIndex + 1]}</dt>
                  <dd className="mt-1 [overflow-wrap:anywhere]">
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
 * The blocks of a section: paragraphs, lists, notes and tables. Body text is
 * a step softer than ink; bold and links inside bring their own ink.
 */
export function LegalBlocks({ blocks }: { blocks: readonly LegalBlock[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-5 text-base leading-[1.7] text-foreground/80">
      {blocks.map((block) => {
        if (block.type === "p") {
          return (
            <p
              key={block.text}
              className="text-pretty [overflow-wrap:break-word]"
            >
              <LegalInline text={block.text} />
            </p>
          )
        }
        if (block.type === "list") {
          return (
            <ul
              key={block.items.join("|")}
              className="flex list-disc flex-col gap-2 pl-6 marker:text-muted-foreground/70"
            >
              {block.items.map((item) => (
                <li
                  key={item}
                  className="pl-1 text-pretty [overflow-wrap:break-word]"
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
              className="border-l border-border pl-4 text-[15px] leading-relaxed text-pretty [overflow-wrap:break-word] text-muted-foreground"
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
