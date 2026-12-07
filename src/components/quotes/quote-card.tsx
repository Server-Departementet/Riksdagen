import type { Quote } from "@/app/citat/types";
import {
  attachmentUrl,
  contextSeparator,
  formatQuoteDate,
  formatQuoteDateTime,
  parseQuote,
} from "@/lib/quote-format";
import { ExternalLinkIcon } from "lucide-react";

/** One quote: what was said, by whom and in what context, then who wrote it down and when. */
export function QuoteCard({ quote, color }: {
  quote: Quote;
  /** The quotee's display colour; quotees who are not ministers have none. */
  color?: string;
}) {
  const { lines, isDialogue } = parseQuote(quote);
  const context = quote.context && <span className="italic text-muted-foreground font-normal">
    {contextSeparator(quote.context)}{quote.context}
  </span>;

  return <li
    className={`
      relative overflow-hidden rounded-lg border bg-card
      ps-5 pe-4 py-3
    `}
  >
    <span
      aria-hidden
      className="absolute inset-y-0 start-0 w-1 bg-gray-300"
      style={color ? { backgroundColor: color } : undefined}
    />

    <blockquote className="flex flex-col gap-y-1.5">
      {lines.map((line, i) => (
        <p key={i} className="title-font text-xl/snug font-normal text-pretty whitespace-pre-wrap">
          {line.speaker ? `”${line.text}”` : line.text}
          {isDialogue && line.speaker && <span className="base-font text-sm font-normal whitespace-nowrap">
            {" "}– {line.speaker}{i === lines.length - 1 && context}
          </span>}
        </p>
      ))}
    </blockquote>

    {quote.attachments?.map(path => (
      <a
        key={path}
        href={attachmentUrl(path)}
        target="_blank"
        rel="noreferrer"
        className="no-global mt-2 block w-fit"
      >
        <img
          src={attachmentUrl(path)}
          alt="Bild som hör till citatet"
          loading="lazy"
          className="max-h-64 max-w-full rounded-md border"
        />
      </a>
    ))}

    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
      {!isDialogue && <p className="text-sm font-normal">
        – {quote.quotee}{context}
      </p>}

      <p className="ms-auto flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground font-normal">
        <time
          dateTime={new Date(quote.createdTimestamp).toISOString()}
          title={formatQuoteDateTime(quote.createdTimestamp)}
          className="font-normal tabular-nums"
        >
          {formatQuoteDate(quote.createdTimestamp)}
        </time>
        <span aria-hidden className="font-normal">·</span>
        <span className="font-normal">inskickat av {quote.sender}</span>
        <span aria-hidden className="font-normal">·</span>
        <QuoteLink href={quote.link}>Discord</QuoteLink>
        {quote.originalLink && <>
          <span aria-hidden className="font-normal">·</span>
          <QuoteLink href={quote.originalLink}>original</QuoteLink>
        </>}
      </p>
    </div>
  </li>;
}

function QuoteLink({ href, children }: { href: string; children: string }) {
  return <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="no-global inline-flex items-center gap-x-1 font-normal underline-offset-2 hover:text-foreground hover:underline"
  >
    {children}
    <ExternalLinkIcon className="size-3" />
  </a>;
}
