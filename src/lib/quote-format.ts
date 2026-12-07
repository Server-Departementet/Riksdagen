import type { Quote } from "@/app/citat/types";
import type { QuoteSortValue } from "@/lib/quote-sort";

/** One spoken line of a quote. A plain quote has one; a dialogue has one per speaker. */
export type QuoteLine = {
  /** What was said, without the surrounding quote marks. */
  text: string;
  /** Missing when the line could not be taken apart; `text` is then the line as written. */
  speaker?: string;
};

// Same rules as the crawler in Riksdagen-Bot (src/quotes/quote-utils.ts), which is what
// decided how `body` looks: `"text"` for one speaker, a `"text" - name` line each for several.
const attributionSplitRegex = /(?<="[^"]+?"\s*)-(?=\s*[\p{L}\p{N}_])/u;

export function isMultiSpeakerQuote(body: string): boolean {
  return body.includes("\n")
    && body.split("\n").every(line => line.trim().startsWith("\"") && line.trim().includes("-"));
}

function unquote(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")
    ? trimmed.slice(1, -1).trim()
    : null;
}

export type ParsedQuote = {
  lines: QuoteLine[];
  /** Several people talking, each line with its own speaker. */
  isDialogue: boolean;
};

/** Take a quote's body apart into what was said, line by line, and by whom. */
export function parseQuote(quote: Pick<Quote, "body" | "quotee">): ParsedQuote {
  const lines = quote.body.split("\n").map(line => line.trim()).filter(Boolean);

  if (!isMultiSpeakerQuote(quote.body)) {
    // One speaker, who may have been written down as several quoted lines
    const texts = lines.map(unquote);
    return {
      isDialogue: false,
      lines: texts.every(text => text !== null)
        ? texts.map(text => ({ text, speaker: quote.quotee }))
        : [{ text: quote.body.trim() }],
    };
  }

  return {
    isDialogue: true,
    lines: lines.map((line, i): QuoteLine => {
      const parts = line.split(attributionSplitRegex);
      const text = parts.length === 2 && parts[0] ? unquote(parts[0]) : null;
      const speaker = parts[1]?.trim();
      if (text === null || !speaker) return { text: line };
      // The last line still carries the context after the name; the quotee is that name alone
      return { text, speaker: i === lines.length - 1 ? quote.quotee : speaker };
    }),
  };
}

// The words the crawler splits a quotee from its context on. They are kept at the start
// of the context; a context without one came after a comma.
const contextLeadWords = ["i", "om", "när", "som", "till", "efter", "medan"];

/** How a context follows the name it belongs to: "Arvid om en dikt", "Arvid, trött". */
export function contextSeparator(context: string): string {
  const firstWord = context.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return contextLeadWords.includes(firstWord) ? " " : ", ";
}

// Dates are put together from numeric parts and our own month names. The cards render on
// both the server and in the browser, and the two do not always agree on how a month is
// abbreviated in Swedish ("sep." or "sept."), which would be a hydration mismatch.
const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
const SHORT_MONTHS = ["jan.", "feb.", "mars", "apr.", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];

const partsFormat = new Intl.DateTimeFormat("en-GB", {
  year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  timeZone: "Europe/Stockholm",
});

function stockholmTime(timestamp: number) {
  const parts = Object.fromEntries(partsFormat.formatToParts(timestamp).map(part => [part.type, part.value]));
  return {
    year: parts.year ?? "",
    month: Number(parts.month) - 1,
    day: Number(parts.day),
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** "12 sep. 2026" */
export function formatQuoteDate(timestamp: number): string {
  const { year, month, day } = stockholmTime(timestamp);
  return `${day} ${SHORT_MONTHS[month]} ${year}`;
}

/** "12 september 2026 kl. 17:14" */
export function formatQuoteDateTime(timestamp: number): string {
  const { year, month, day, time } = stockholmTime(timestamp);
  return `${day} ${MONTHS[month]} ${year} kl. ${time}`;
}

/** "September 2026" */
function formatQuoteMonth(timestamp: number): string {
  const { year, month } = stockholmTime(timestamp);
  const name = MONTHS[month] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

export type QuoteGroup = {
  /** Null when the sort order has nothing to group on. */
  label: string | null;
  quotes: Quote[];
  /** How many quotes come before this group in the list. */
  start: number;
};

/** Split an already sorted list into runs sharing a heading: months, quotees or senders. */
export function groupQuotes(quotes: Quote[], sortValue: QuoteSortValue): QuoteGroup[] {
  const labelOf = (quote: Quote): string | null => {
    switch (sortValue) {
      case "date": return formatQuoteMonth(quote.createdTimestamp);
      case "quotee": return quote.quotee;
      case "sender": return quote.sender;
      case "length": return null;
    }
  };

  const groups: QuoteGroup[] = [];
  for (const [index, quote] of quotes.entries()) {
    const label = labelOf(quote);
    const current = groups.at(-1);
    // Names are sorted case-insensitively, so they are matched that way too
    if (current && current.label?.toLowerCase() === label?.toLowerCase()) {
      current.quotes.push(quote);
    }
    else {
      groups.push({ label, quotes: [quote], start: index });
    }
  }
  return groups;
}

/** Where the web app serves a stored attachment path ("public/quote-attachments/…") from. */
export function attachmentUrl(storedPath: string): string {
  return "/" + storedPath.replace(/^\/?public\//, "").replace(/^\//, "");
}
