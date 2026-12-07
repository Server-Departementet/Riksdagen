import type { Metadata } from "next";
import { getFilteredQuotes, getPersonColors, getPersonIdsByName, getQuoteeCounts, getSenderCounts } from "@/lib/quotes";
import type { QuoteFacet } from "@/lib/quote-facets";
import { decodeFacetSelection } from "@/lib/quote-facets";
import { isMinisterName } from "@/lib/ministers";
import { FilterPanel } from "@/components/quotes/filter-panel";
import { QuoteList } from "@/components/quotes/quote-list";
import { ChartNoAxesColumnIcon } from "lucide-react";
import type {
  QuoteSortDirection,
  QuoteSortValue,
} from "@/lib/quote-sort";
import {
  DEFAULT_QUOTE_SORT_DIRECTION,
  DEFAULT_QUOTE_SORT_VALUE,
  isQuoteSortValue,
} from "@/lib/quote-sort";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Citat",
};

type FilterParams = {
  quotee?: string | string[]; // Repeated once per selected quotee
  sender?: string | string[]; // Repeated once per selected sender
  q?: string; // Search query
  sort?: string;
  dir?: string;
};

const count = new Intl.NumberFormat("sv-SE");

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<FilterParams>;
}) {
  const params = await searchParams;
  const {
    quotee: paramQuotees,
    sender: paramSenders,
    q: paramQuery,
    sort: paramSort,
    dir: paramDirection,
  } = params;

  const sortValue: QuoteSortValue = isQuoteSortValue(paramSort)
    ? paramSort
    : DEFAULT_QUOTE_SORT_VALUE;
  const sortDirection: QuoteSortDirection = typeof paramDirection === "string" && paramDirection.toLowerCase() === "asc"
    ? "asc"
    : DEFAULT_QUOTE_SORT_DIRECTION;

  const searchQuery = paramQuery?.trim() ? paramQuery.trim() : undefined;

  const [quoteeCounts, senderCounts, personColors, personIds] = await Promise.all([
    getQuoteeCounts(searchQuery),
    getSenderCounts(searchQuery),
    getPersonColors(),
    getPersonIdsByName(),
  ]);

  const colorOfQuotee = (name: string) => personColors.get(personIds.quotees.get(name) ?? "");
  const colorOfSender = (name: string) => personColors.get(personIds.senders.get(name) ?? "");
  const quoteeFacets: QuoteFacet[] = quoteeCounts.map(facet => ({ ...facet, color: colorOfQuotee(facet.value) }));
  const senderFacets: QuoteFacet[] = senderCounts.map(facet => ({ ...facet, color: colorOfSender(facet.value) }));

  // Both filters start out on the ministers only. A quotee is a minister when the
  // crawler tied the name to a Discord id; a sender is matched on the post holders.
  const {
    selected: selectedQuotees,
    isFiltered: quoteesFiltered,
  } = decodeFacetSelection(paramQuotees, quoteeCounts, name => personIds.quotees.has(name));
  const {
    selected: selectedSenders,
    isFiltered: sendersFiltered,
  } = decodeFacetSelection(paramSenders, senderCounts, isMinisterName);

  const filteredToNothing =
    (quoteesFiltered && selectedQuotees.length === 0)
    || (sendersFiltered && selectedSenders.length === 0);

  const quotes = filteredToNothing
    ? []
    : await getFilteredQuotes({
      quotees: quoteesFiltered ? selectedQuotees : undefined,
      senders: sendersFiltered ? selectedSenders : undefined,
      searchQuery,
      sortValue,
      sortDirection,
    });

  // Every quote is counted once per quotee, so the facets add up to all quotes the search matches
  const total = quoteeCounts.reduce((sum, facet) => sum + facet.count, 0);

  return <main
    className={`
      flex flex-col items-center
      lg:flex-row lg:items-start lg:justify-center

      gap-y-4
      lg:gap-x-10

      px-0
    `}
  >
    <aside
      className={`
        w-full max-w-3xl shrink-0 px-4 pt-6
        flex flex-col gap-y-4

        lg:sticky lg:top-(--header-height) lg:w-80 lg:max-h-(--screen-height)
        lg:overflow-y-auto
      `}
    >
      <div>
        <h1 className="text-left text-4xl">Citat</h1>
        <p className="mt-1 text-sm text-muted-foreground font-normal">
          Allt minnesvärt som sagts och hamnat i citatkanalen.
        </p>
        <a
          href="/citat/stats"
          className="no-global mt-3 inline-flex items-center gap-x-1.5 rounded-md border px-3 py-1.5 text-sm font-normal transition-colors hover:bg-gray-100"
        >
          <ChartNoAxesColumnIcon className="size-4" />
          Quizstatistik
        </a>
      </div>

      {/* Keyed on the URL so a soft navigation remounts the panel with the
          server-normalised selection (dropped facets, defaulted sort) */}
      <FilterPanel
        key={JSON.stringify(params)}
        quotees={quoteeFacets}
        senders={senderFacets}
        selectedQuotees={selectedQuotees}
        selectedSenders={selectedSenders}
        query={searchQuery}
        sortValue={sortValue}
        sortDirection={sortDirection}
      />
    </aside>

    <section className="w-full max-w-3xl px-4 pb-16 lg:px-0 lg:pt-6">
      <p className="text-sm text-muted-foreground font-normal" aria-live="polite">
        <span className="title-font text-2xl font-semibold text-foreground tabular-nums">
          {count.format(quotes.length)}
        </span>
        {" "}
        {quotes.length === total ? "citat" : `av ${count.format(total)} citat`}
        {searchQuery && <> som matchar <span className="font-medium text-foreground">”{searchQuery}”</span></>}
      </p>

      {quotes.length === 0 && <div className="mt-4 rounded-lg border border-dashed px-6 py-10 text-center">
        <p className="title-font text-xl font-medium">Inga citat här</p>
        <p className="mt-1 text-sm text-muted-foreground font-normal">
          {total === 0
            ? "Sökningen gav inga träffar. Prova ett annat ord."
            : "Inget matchar urvalet. Välj fler under Citerade eller Skriven av."}
        </p>
      </div>}

      {/* Keyed on the URL so a new selection starts over from the top of the list */}
      <QuoteList
        key={JSON.stringify(params)}
        quotes={quotes}
        colors={Object.fromEntries(personColors)}
        sortValue={sortValue}
      />
    </section>
  </main>;
}
