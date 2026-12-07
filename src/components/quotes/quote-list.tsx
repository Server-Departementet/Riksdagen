"use client";

import type { Quote } from "@/app/citat/types";
import type { QuoteSortValue } from "@/lib/quote-sort";
import { groupQuotes } from "@/lib/quote-format";
import { QuoteCard } from "@/components/quotes/quote-card";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";

/** How many quotes are on the page to begin with, and how many each step further down adds. */
const FIRST_BATCH = 60;
const NEXT_BATCH = 120;

const count = new Intl.NumberFormat("sv-SE");

/**
 * The quotes under their month, quotee or sender headings. Everything selected is well
 * over a thousand cards, so only the top of the list is rendered and the rest follows
 * as the reader gets near the end of it.
 */
export function QuoteList({ quotes, colors, sortValue }: {
  quotes: Quote[];
  /** Display colour per minister, by Discord id. */
  colors: Record<string, string>;
  sortValue: QuoteSortValue;
}) {
  const [shown, setShown] = useState(FIRST_BATCH);
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = shown < quotes.length;

  // Grouped over the whole list so a heading counts its quotes whether or not they are rendered yet
  const groups = useMemo(() => groupQuotes(quotes, sortValue), [quotes, sortValue]);

  useEffect(() => {
    const element = sentinel.current;
    if (!element || !hasMore) return;

    // The generous margin has the next batch in place well before the reader arrives
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setShown(current => current + NEXT_BATCH);
      }
    }, { rootMargin: "0px 0px 1500px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, shown]);

  return <>
    {groups.filter(group => group.start < shown).map(group => (
      <section key={group.start} className="mt-4">
        {group.label !== null && <h2
          className={`
            sticky top-(--header-height) z-10
            -mx-1 px-1 py-2
            flex items-baseline justify-between gap-x-4
            bg-background/90 backdrop-blur-sm
            text-left text-lg font-medium
          `}
        >
          <span className="title-font min-w-0 truncate font-medium">{group.label}</span>
          <span className="base-font shrink-0 text-xs text-muted-foreground font-normal tabular-nums">
            {count.format(group.quotes.length)} citat
          </span>
        </h2>}

        <ul className="flex flex-col gap-y-2.5">
          {group.quotes.slice(0, shown - group.start).map(quote => (
            <QuoteCard
              key={quote.id}
              quote={quote}
              color={quote.quoteeId ? colors[quote.quoteeId] : undefined}
            />
          ))}
        </ul>
      </section>
    ))}

    {hasMore && <div ref={sentinel} className="mt-6 flex justify-center">
      <Button type="button" variant="outline" onClick={() => setShown(current => current + NEXT_BATCH)}>
        Visa fler ({count.format(quotes.length - shown)} kvar)
      </Button>
    </div>}
  </>;
}
