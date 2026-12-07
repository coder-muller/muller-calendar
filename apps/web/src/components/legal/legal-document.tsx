import { LEGAL_DOCUMENTS } from "@/lib/legal/documents"
import type { LegalSection, LegalSlug } from "@/lib/legal/types"

import { LegalBlocks } from "./legal-blocks"
import { LegalInline } from "./legal-inline"
import { formatLegalDate } from "./legal-text"

/** Clears the sticky header (and the notch) when a section is scrolled to. */
const SECTION_SCROLL_MARGIN =
  "scroll-mt-[calc(env(safe-area-inset-top)+5.5rem)] sm:scroll-mt-[calc(env(safe-area-inset-top)+7rem)]"

function SectionView({
  section,
  index,
}: {
  section: LegalSection
  index: number
}) {
  return (
    <section
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      className={`${SECTION_SCROLL_MARGIN} ${index === 0 ? "mt-8 sm:mt-10" : "mt-14 sm:mt-20"}`}
    >
      <h2
        id={`${section.id}-title`}
        className="flex items-baseline font-display text-[clamp(1.5rem,4vw,2rem)] leading-[1.15] font-[590] tracking-[-0.022em] text-foreground"
      >
        <span
          aria-hidden
          className="mr-3 shrink-0 font-mono text-[15px] font-normal tracking-normal text-muted-foreground tabular-nums min-[900px]:mr-0 min-[900px]:-ml-14 min-[900px]:w-14"
        >
          {index + 1}.
        </span>
        <span className="min-w-0 text-balance [overflow-wrap:break-word]">
          {section.title}
        </span>
      </h2>
      <div className="mt-5">
        <LegalBlocks blocks={section.blocks} />
      </div>
    </section>
  )
}

/**
 * One document in the manner of Linear's terms page: title, date line, the
 * opening paragraph, a hairline-framed table of contents and the sections.
 * The section number hangs in the left margin on wide screens and sits before
 * the title on narrow ones.
 */
export function LegalDocumentView({ slug }: { slug: LegalSlug }) {
  const doc = LEGAL_DOCUMENTS[slug]

  return (
    <article data-doc={slug}>
      <h1 className="font-display text-[clamp(2.5rem,7vw,4rem)] leading-[1.06] font-[590] tracking-[-0.022em] text-balance [overflow-wrap:break-word] text-foreground">
        {doc.title}
      </h1>

      <p className="mt-6 font-mono text-[13px] leading-relaxed tracking-[0.02em] text-pretty text-muted-foreground uppercase sm:mt-8">
        Última atualização:{" "}
        <time dateTime={doc.updatedAt}>{formatLegalDate(doc.updatedAt)}</time>
        {" · "}Versão {doc.version}
      </p>

      <p className="mt-6 text-base leading-[1.7] text-pretty text-foreground/80 sm:mt-8">
        <LegalInline text={doc.description} />
      </p>

      <nav
        aria-label="Neste documento"
        className="mt-8 border-y border-border py-6 sm:mt-10 sm:py-10"
      >
        <ol className="list-decimal pl-8 font-mono marker:text-muted-foreground marker:tabular-nums">
          {doc.sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="block rounded-sm py-2.5 text-[15px] leading-5 tracking-[0.02em] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)]:hover:text-foreground [@media(pointer:coarse)]:py-3"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {doc.sections.map((section, index) => (
        <SectionView key={section.id} section={section} index={index} />
      ))}
    </article>
  )
}
