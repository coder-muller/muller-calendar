import { Link } from "@tanstack/react-router"
import { useMemo, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { isGlossaryKey } from "@/lib/legal/glossary"

import { GlossaryTerm } from "./glossary-term"
import { classifyHref, parseInline, type InlineNode } from "./legal-text"

const linkClass =
  "rounded-xs text-foreground underline decoration-foreground/30 decoration-1 underline-offset-[3px] [overflow-wrap:anywhere] transition-[text-decoration-color] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)]:hover:decoration-foreground"

function LegalLink({ label, href }: { label: string; href: string }) {
  const target = classifyHref(href)

  if (target.kind === "route") {
    // Landing is handled by the legal layout (it scrolls to the hash inside
    // the new document), so the router must not scroll on its own.
    if (target.to === "/terms" || target.to === "/privacy") {
      return (
        <Link
          to={target.to}
          hash={target.hash}
          search={(prev) => prev}
          resetScroll={false}
          hashScrollIntoView={false}
          className={linkClass}
        >
          {label}
        </Link>
      )
    }
    return (
      <a href={href} className={linkClass}>
        {label}
      </a>
    )
  }
  if (target.kind === "anchor") {
    return (
      <a href={`#${target.id}`} className={linkClass}>
        {label}
      </a>
    )
  }
  if (target.kind === "mailto") {
    return (
      <a href={target.href} className={linkClass}>
        {label}
      </a>
    )
  }
  return (
    <a
      href={target.href}
      target="_blank"
      rel="noreferrer"
      className={linkClass}
    >
      {label}
    </a>
  )
}

function render(nodes: readonly InlineNode[]): ReactNode[] {
  // Keyed by where each node starts in its text: stable and unique.
  let at = 0
  return nodes.map((node) => {
    const key = at
    at += nodeLength(node)
    switch (node.type) {
      case "bold":
        return (
          <strong key={key} className="font-medium text-foreground">
            {render(node.children)}
          </strong>
        )
      case "term":
        return isGlossaryKey(node.key) ? (
          <GlossaryTerm key={key} termKey={node.key}>
            {node.label}
          </GlossaryTerm>
        ) : (
          <span key={key}>{node.label}</span>
        )
      case "link":
        return <LegalLink key={key} label={node.label} href={node.href} />
      default:
        return <span key={key}>{node.text}</span>
    }
  })
}

function nodeLength(node: InlineNode): number {
  if (node.type === "bold") {
    return node.children.reduce((sum, child) => sum + nodeLength(child), 0)
  }
  return node.type === "text" ? node.text.length : node.label.length
}

/**
 * The documents' inline markup (`**bold**`, `[label](href)`, `[[term]]`) as
 * elements. Every piece of document text goes through here.
 */
export function LegalInline({
  text,
  className,
}: {
  text: string
  className?: string
}) {
  const nodes = useMemo(() => render(parseInline(text)), [text])
  return <span className={cn(className)}>{nodes}</span>
}
