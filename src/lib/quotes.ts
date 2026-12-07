import "server-only";
import type { Quote } from "@/app/citat/types";
import type { Prisma, Quote as QuoteRow } from "@/lib/prisma/generated";
import { prisma } from "@/lib/prisma";
import type { QuoteFacet } from "@/lib/quote-facets";
import { lineColors } from "@/lib/chart-colors";
import type { QuoteSortDirection, QuoteSortValue } from "@/lib/quote-sort";
import {
  DEFAULT_QUOTE_SORT_DIRECTION,
  DEFAULT_QUOTE_SORT_VALUE,
} from "@/lib/quote-sort";

export type QuoteFilter = {
  /** Only keep quotes attributed to one of these quotees. Omitted or empty means "all". */
  quotees?: string[];
  /** Only keep quotes submitted by one of these senders. Omitted or empty means "all". */
  senders?: string[];
  /** Free text matched against body, quotee, sender and context. */
  searchQuery?: string;
  sortValue?: QuoteSortValue;
  sortDirection?: QuoteSortDirection;
};

/** Read the quotes (injected by the Riksdagen-Bot crawler), newest first. */
export async function getQuotes(): Promise<Quote[]> {
  const rows = await prisma.quote.findMany({ orderBy: { createdTimestamp: "desc" } });
  return rows.map(fromQuoteRow);
}

/** Read the canonical quotes, filtered and sorted according to the given criteria. */
export async function getFilteredQuotes({
  quotees,
  senders,
  searchQuery,
  sortValue = DEFAULT_QUOTE_SORT_VALUE,
  sortDirection = DEFAULT_QUOTE_SORT_DIRECTION,
}: QuoteFilter): Promise<Quote[]> {
  const rows = await prisma.quote.findMany({
    where: buildQuoteWhere({ quotees, senders, searchQuery }),
  });

  const directionMultiplier = sortDirection === "asc" ? 1 : -1;
  const collator = new Intl.Collator("sv-SE", { sensitivity: "base" });

  return rows
    .map(fromQuoteRow)
    .sort((a, b) => {
      let comparison;
      switch (sortValue) {
        case "date":
          comparison = a.createdTimestamp - b.createdTimestamp;
          break;
        case "quotee":
          comparison = collator.compare(a.quotee, b.quotee);
          break;
        case "sender":
          comparison = collator.compare(a.sender, b.sender);
          break;
        case "length":
          comparison = a.body.length - b.body.length;
          break;
        default:
          comparison = 0;
      }

      if (comparison !== 0) {
        return comparison * directionMultiplier;
      }

      // Newest first within a group, then a stable tie-breaker on the message ID
      const secondary = b.createdTimestamp - a.createdTimestamp;
      if (secondary !== 0) {
        return secondary;
      }

      return a.id.localeCompare(b.id);
    });
}

/**
 * The distinct quotees available for filtering, with how many quotes each has.
 * The search query is applied first, so the list mirrors what can actually be shown.
 */
export async function getQuoteeCounts(searchQuery?: string): Promise<QuoteFacet[]> {
  const groups = await prisma.quote.groupBy({
    by: ["quotee"],
    where: buildQuoteWhere({ searchQuery }),
    _count: { _all: true },
  });

  return sortFacets(groups.map(group => ({ value: group.quotee, count: group._count._all })));
}

/** The distinct senders available for filtering, counted the same way as the quotees. */
export async function getSenderCounts(searchQuery?: string): Promise<QuoteFacet[]> {
  const groups = await prisma.quote.groupBy({
    by: ["sender"],
    where: buildQuoteWhere({ searchQuery }),
    _count: { _all: true },
  });

  return sortFacets(groups.map(group => ({ value: group.sender, count: group._count._all })));
}

/**
 * A display colour per minister (by Discord id), from their avatar colour and tuned to
 * read on white the same way as the lines on /citat/stats.
 */
export async function getPersonColors(): Promise<Map<string, string>> {
  // Stable order by Discord id, so someone without an avatar colour keeps their palette slot
  const users = await prisma.user.findMany({ select: { id: true, avatarColor: true }, orderBy: { id: "asc" } });
  const colors = lineColors(users.map(user => user.avatarColor));
  return new Map(users.flatMap((user, i) => {
    const color = colors[i];
    return color ? [[user.id, color] as const] : [];
  }));
}

/** Which Discord id each minister's quotee name and sender name belongs to. */
export async function getPersonIdsByName(): Promise<{ quotees: Map<string, string>; senders: Map<string, string> }> {
  const [quotees, senders] = await Promise.all([
    prisma.quote.findMany({
      where: { quoteeId: { not: null } },
      distinct: ["quotee"],
      select: { quotee: true, quoteeId: true },
    }),
    prisma.quote.findMany({ distinct: ["sender"], select: { sender: true, authorId: true } }),
  ]);

  return {
    quotees: new Map(quotees.flatMap(row => row.quoteeId ? [[row.quotee, row.quoteeId] as const] : [])),
    senders: new Map(senders.map(row => [row.sender, row.authorId] as const)),
  };
}

/** Most quotes first, then alphabetically so the panel keeps a stable order. */
function sortFacets(facets: QuoteFacet[]): QuoteFacet[] {
  const collator = new Intl.Collator("sv-SE", { sensitivity: "base" });
  return facets.sort((a, b) => b.count - a.count || collator.compare(a.value, b.value));
}

function buildQuoteWhere({
  quotees,
  senders,
  searchQuery,
}: Pick<QuoteFilter, "quotees" | "senders" | "searchQuery">): Prisma.QuoteWhereInput {
  const conditions: Prisma.QuoteWhereInput[] = [];

  const trimmedQuery = searchQuery?.trim();
  if (trimmedQuery) {
    conditions.push({
      OR: [
        { body: { contains: trimmedQuery } },
        { quotee: { contains: trimmedQuery } },
        { sender: { contains: trimmedQuery } },
        { context: { contains: trimmedQuery } },
      ],
    });
  }

  if (quotees && quotees.length > 0) {
    conditions.push({ quotee: { in: quotees } });
  }

  if (senders && senders.length > 0) {
    conditions.push({ sender: { in: senders } });
  }

  return conditions.length > 0 ? { AND: conditions } : {};
}

function fromQuoteRow(row: QuoteRow): Quote {
  return {
    id: row.id,
    authorId: row.authorId,
    createdTimestamp: Number(row.createdTimestamp),
    link: row.link,
    originalLink: row.originalLink ?? undefined,
    sender: row.sender,
    body: row.body,
    quotee: row.quotee,
    quoteeId: row.quoteeId ?? undefined,
    context: row.context ?? undefined,
    attachments: (row.attachments as string[] | null) ?? undefined,
  };
}
