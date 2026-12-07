"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useId, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  ChevronDownIcon,
  Loader2Icon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import type {
  QuoteSortDirection,
  QuoteSortValue } from "@/lib/quote-sort";
import {
  DEFAULT_QUOTE_SORT_DIRECTION,
  DEFAULT_QUOTE_SORT_VALUE,
  QUOTE_SORT_OPTIONS,
} from "@/lib/quote-sort";

import type { QuoteFacet } from "@/lib/quote-facets";
import { encodeFacetSelection } from "@/lib/quote-facets";

const sameMembers = (a: string[], b: string[]) => a.length === b.length && a.every(value => b.includes(value));

/** How many rows of a facet list fit before it scrolls (max-h-44 over 1.75rem rows). */
const COLLAPSED_ROWS = 6;

const sectionTitle = "w-auto text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground";

export function FilterPanel({
  quotees,
  senders,
  selectedQuotees: initialSelectedQuotees,
  selectedSenders: initialSelectedSenders,
  query: initialQuery,
  sortValue: initialSortValue,
  sortDirection: initialSortDirection,
}: {
  quotees: QuoteFacet[];
  senders: QuoteFacet[];
  selectedQuotees: string[];
  selectedSenders: string[];
  query?: string;
  sortValue: QuoteSortValue;
  sortDirection: QuoteSortDirection;
}) {
  const [selectedQuotees, setSelectedQuotees] = useState(initialSelectedQuotees);
  const [selectedSenders, setSelectedSenders] = useState(initialSelectedSenders);
  const [searchQuery, setSearchQuery] = useState(initialQuery ?? "");
  const [sortOption, setSortOption] = useState<QuoteSortValue>(initialSortValue);
  const [sortDirection, setSortDirection] = useState<QuoteSortDirection>(initialSortDirection);

  // Below lg the panel sits above the quotes, folded away until asked for. The page
  // remounts it on every navigation, which folds it again once the filters are applied.
  const [isOpen, setIsOpen] = useState(false);
  const formId = useId();

  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  // Whether the panel differs from what the list below is showing
  const isDirty =
    !sameMembers(selectedQuotees, initialSelectedQuotees)
    || !sameMembers(selectedSenders, initialSelectedSenders)
    || searchQuery.trim() !== (initialQuery ?? "")
    || sortOption !== initialSortValue
    || sortDirection !== initialSortDirection;

  return (<>
    <button
      type="button"
      aria-expanded={isOpen}
      aria-controls={formId}
      onClick={() => setIsOpen(open => !open)}
      className="lg:hidden flex w-full items-center gap-x-2 rounded-md border px-3 py-2 text-sm"
    >
      <SlidersHorizontalIcon className="size-4 shrink-0" />
      <span className="font-medium">Filter och sortering</span>
      <span className="min-w-0 flex-1 truncate text-end text-xs text-muted-foreground font-normal">
        {initialSelectedQuotees.length} av {quotees.length} citerade
      </span>
      <ChevronDownIcon className={`size-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
    </button>

    <form
      id={formId}
      className={`
        w-full
        flex-col
        gap-y-4
        ${isOpen ? "flex" : "hidden"} lg:flex
      `}
      action={() => {
        // Navigate with the current filters as query params. A soft navigation
        // only re-renders this page's server component; the layout, sidebar
        // and scripts stay put rather than reloading the whole document.
        const params = new URLSearchParams();

        // Always written out: an absent param means "first visit", which
        // pre-selects the ministers rather than everyone
        for (const quotee of encodeFacetSelection(selectedQuotees, quotees.length)) {
          params.append("quotee", quotee);
        }

        for (const sender of encodeFacetSelection(selectedSenders, senders.length)) {
          params.append("sender", sender);
        }

        if (searchQuery.trim() !== "") {
          params.append("q", searchQuery.trim());
        }

        if (sortOption !== DEFAULT_QUOTE_SORT_VALUE) {
          params.append("sort", sortOption);
        }

        if (sortDirection !== DEFAULT_QUOTE_SORT_DIRECTION) {
          params.append("dir", sortDirection);
        }

        startTransition(() => {
          router.push(`${pathname}?${params.toString()}`, { scroll: false });
        });
      }}
    >
      <label className="flex flex-col gap-y-1.5">
        <span className={sectionTitle}>Sök</span>
        <span className="relative">
          <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            type="search"
            placeholder="Citat, person eller sammanhang"
            className="ps-8 font-normal"
          />
        </span>
      </label>

      <FacetFilter
        title="Citerade"
        facets={quotees}
        selected={selectedQuotees}
        setSelected={setSelectedQuotees}
      />

      <FacetFilter
        title="Skriven av"
        facets={senders}
        selected={selectedSenders}
        setSelected={setSelectedSenders}
      />

      <div className="flex flex-col gap-y-1.5">
        <h2 className={sectionTitle}>Sortering</h2>
        <div className="flex items-center gap-2">
          <Select value={sortOption} onValueChange={value => setSortOption(value as QuoteSortValue)}>
            <SelectTrigger className="flex-1 min-w-0" aria-label="Sortera efter">
              {/* Given its text outright: left to itself the value is blank until hydration */}
              <SelectValue placeholder="Sortera">
                {QUOTE_SORT_OPTIONS.find(option => option.value === sortOption)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {QUOTE_SORT_OPTIONS.map(option => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            aria-label={sortDirection === "desc" ? "Fallande ordning" : "Stigande ordning"}
            title={sortDirection === "desc" ? "Fallande ordning" : "Stigande ordning"}
            aria-pressed={sortDirection === "asc"}
            onClick={() => setSortDirection(prev => prev === "asc" ? "desc" : "asc")}
            className="size-9 shrink-0 p-0"
          >
            {sortDirection === "asc"
              ? <ArrowDownNarrowWide className="size-5" />
              : <ArrowDownWideNarrow className="size-5" />}
          </Button>
        </div>
      </div>

      {/* Stays in view at the bottom of the side column, and stands out once there is something to apply */}
      <div className="lg:sticky lg:bottom-0 lg:-mt-2 lg:bg-background lg:pt-2 lg:pb-4">
        <Button
          type="submit"
          variant={isDirty ? "default" : "outline"}
          disabled={isPending}
          aria-busy={isPending}
          className="w-full"
        >
          {isPending && <Loader2Icon className="size-4 animate-spin" />}
          {isPending ? "Uppdaterar" : "Uppdatera"}
        </Button>
      </div>
    </form>
  </>);
}

/** A scrollable checkbox list for one filterable field, with a select all/none shortcut. */
function FacetFilter({
  title,
  facets,
  selected,
  setSelected,
}: {
  title: string;
  facets: QuoteFacet[];
  selected: string[];
  setSelected: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const listId = useId();
  const allSelected = facets.length > 0 && selected.length === facets.length;
  const largest = Math.max(1, ...facets.map(facet => facet.count));

  // A long list can be given three times the height, to find someone without as much scrolling
  const [isExpanded, setIsExpanded] = useState(false);
  const isExpandable = facets.length > COLLAPSED_ROWS;

  return (
    <fieldset className="w-full min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-x-4">
        <legend className={`${sectionTitle} float-left`}>
          {title}
          <span className="ms-1.5 font-normal normal-case tracking-normal tabular-nums">
            {selected.length}/{facets.length}
          </span>
        </legend>

        <Button
          type="button"
          variant="link"
          className="h-auto shrink-0 p-0 text-xs font-normal"
          onClick={() => setSelected(allSelected ? [] : facets.map(f => f.value))}
        >
          {allSelected ? "Rensa" : "Välj alla"}
        </Button>
      </div>

      {/* The stable gutter keeps the width identical whether or not the list scrolls */}
      <div
        id={listId}
        className={`flex flex-col overflow-y-auto pe-1 [scrollbar-gutter:stable] ${isExpanded ? "max-h-132" : "max-h-44"}`}
      >
        {facets.map(({ value, count, color }) =>
          <label
            key={`filter-${title}-${value}`}
            className="relative flex w-full cursor-pointer items-center gap-x-2 rounded-sm px-1.5 py-1 text-sm hover:bg-gray-100"
          >
            {/* How this value's share of the quotes compares with the largest one */}
            <span
              aria-hidden
              className="absolute inset-y-0.5 start-0 rounded-sm bg-gray-400 opacity-15"
              style={{ width: `${(count / largest) * 100}%`, ...color ? { backgroundColor: color } : {} }}
            />

            <Checkbox
              className="relative bg-background"
              checked={selected.includes(value)}
              onCheckedChange={(checked) => {
                setSelected(prev => checked === true
                  ? [...prev, value]
                  : prev.filter(v => v !== value),
                );
              }}
            />

            <span className="relative min-w-0 flex-1 truncate font-normal" title={value}>
              {value}
            </span>

            <span className="relative shrink-0 text-xs text-muted-foreground font-normal tabular-nums">
              {count}
            </span>
          </label>,
        )}

        {facets.length === 0 && (
          <span className="text-sm text-muted-foreground font-normal">Inga träffar</span>
        )}
      </div>

      {isExpandable && <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={listId}
        onClick={() => setIsExpanded(expanded => !expanded)}
        className="mt-1 flex w-full items-center justify-center gap-x-1 rounded-sm py-0.5 text-xs text-muted-foreground font-normal hover:bg-gray-100 hover:text-foreground"
      >
        {isExpanded ? "Visa färre" : "Visa fler"}
        <ChevronDownIcon className={`size-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
      </button>}
    </fieldset>
  );
}
