import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { getQuizStats, getQuoteFlow, MIN_VOTES_FOR_CHART, ROLLING_WINDOW, type QuoteeStats } from "@/lib/quiz-stats";
import { ProgressChart } from "@/components/quiz/progress-chart";
import { FlowChart } from "@/components/quiz/flow-chart";
import { ChevronRightIcon, DownloadIcon } from "lucide-react";
import { SERIES_COLORS } from "@/lib/chart-colors";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quizstatistik",
};

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");

export default async function QuizStatsPage() {
  const session = await auth();
  if (session?.role !== "minister") return notFound();

  const [stats, flow] = await Promise.all([getQuizStats(), getQuoteFlow()]);
  const recentNet = flow.recent.added - flow.recent.quizzed;
  const colorOf = new Map(stats.series.map(s => [s.userId, s.color]));
  // One y scale for every person's chart, so their bars compare by height
  const peopleMonths = flow.people.flatMap(p => p.months);
  const peopleScale = {
    maxUp: Math.max(1, ...peopleMonths.map(m => m.added)),
    maxDown: Math.max(1, ...peopleMonths.map(m => m.quizzed)),
  };

  return <main className="flex flex-col items-center px-4 pb-16">
    <div className="w-full max-w-4xl flex flex-col gap-y-8">
      <div>
        <h1 className="mt-4">Quizstatistik</h1>
        <p className="opacity-60 mt-1">
          Resultaten från det dagliga citatquizet i Discord.{" "}
          <a href="/citat" className="global">Alla citat</a>
        </p>
        {stats.rounds > 0 && <div className="flex flex-row flex-wrap items-center gap-2 mt-3 text-sm">
          <span className="opacity-60">Ladda ner all data:</span>
          <a href="/citat/stats/export?format=csv" download className="inline-flex items-center gap-x-1.5 px-3 py-1 border border-gray-300 rounded-sm hover:bg-gray-100 transition-colors">
            <DownloadIcon className="size-4" /> CSV
          </a>
          <a href="/citat/stats/export?format=json" download className="inline-flex items-center gap-x-1.5 px-3 py-1 border border-gray-300 rounded-sm hover:bg-gray-100 transition-colors">
            <DownloadIcon className="size-4" /> JSON
          </a>
          <span className="opacity-60">En rad per röst i CSV-filen, med citatet och rätt svar.</span>
        </div>}
      </div>

      {stats.rounds === 0
        ? <p>Inga avslutade quizrundor ännu.</p>
        : <>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatTile label="Avslutade rundor" value={String(stats.rounds)} />
            <StatTile label="Röster" value={String(stats.votes)} />
            <StatTile label="Andel rätt" value={percent(stats.correct, stats.votes)} />
            <StatTile
              label="Sedan"
              value={stats.firstRoundAt
                ? new Date(stats.firstRoundAt).toLocaleDateString("sv-SE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Stockholm" })
                : "–"}
            />
          </dl>

          <section className="flex flex-col gap-y-2">
            <h2>Över tid</h2>
            <ProgressChart series={stats.series} rollingWindow={ROLLING_WINDOW} />
            <p className="text-sm opacity-60">
              Andel rätt räknas över alla rundor personen röstat i hittills, eller bara de
              senaste {ROLLING_WINDOW}.
              Den som röstat färre än {MIN_VOTES_FOR_CHART} gånger syns bara i tabellen.
            </p>
          </section>

          <section className="flex flex-col gap-y-2">
            <h2>Citat in och ut</h2>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <StatTile label="Kvar att quizza" value={String(flow.left)} />
              <StatTile label="Netto senaste 30 dagarna" value={signed(recentNet)} />
            </dl>
            <FlowChart months={flow.months} />
            <p className="text-sm opacity-60">
              Nya citat som quizet kan fråga om, mot quizrundor, per månad. Senaste 30 dagarna
              kom {flow.recent.added} nya citat och {flow.recent.quizzed} gick åt.
              {recentNet < 0
                ? ` I den takten räcker de ${Math.round(flow.left / -recentNet)} månader till.`
                : " Vi skriver minst lika många som vi hinner quizza."}
            </p>
          </section>

          {flow.people.length > 0 && <section className="flex flex-col gap-y-2">
            <h3>Per person</h3>
            <p className="text-sm opacity-60">
              Samma sak uppdelat på vem som sa citatet, på samma skala. Övriga personer delar en ruta.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
              {flow.people.map(person => (
                <div key={person.key} className="flex flex-col gap-y-1">
                  <div className="flex flex-row items-baseline justify-between gap-x-3 text-sm">
                    <span className="flex flex-row items-center gap-x-2 font-semibold truncate">
                      <span className="inline-block w-4 h-0.5 rounded-full shrink-0" style={{ backgroundColor: person.color }} />
                      {person.name}
                    </span>
                    <span className="tabular-nums whitespace-nowrap opacity-60">
                      {signed(person.added)} in · {signed(-person.quizzed)} ut · {person.left} kvar
                    </span>
                  </div>
                  <FlowChart
                    months={person.months}
                    height={150}
                    scale={peopleScale}
                    compact
                    label={`Nya och quizzade citat av ${person.name} per månad`}
                  />
                </div>
              ))}
            </div>
          </section>}

          <section className="flex flex-col gap-y-2">
            <h2>Topplista</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Minister</TableHead>
                  <TableHead className="text-right">Rätt</TableHead>
                  <TableHead className="text-right">Röster</TableHead>
                  <TableHead className="text-right">Träffsäkerhet</TableHead>
                  <TableHead className="text-right">Längsta svit</TableHead>
                  <TableHead className="text-right">Nuvarande svit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {stats.players.map(p => (
                  <TableRow key={p.userId}>
                    <TableCell>
                      <span className="flex flex-row items-center gap-x-2">
                        <span
                          className="inline-block w-4 h-0.5 rounded-full"
                          style={{ backgroundColor: colorOf.get(p.userId) ?? "transparent" }}
                        />
                        {p.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-semibold">{p.correct}</TableCell>
                    <TableCell className="text-right">{p.votes}</TableCell>
                    <TableCell className="text-right">{percent(p.correct, p.votes)}</TableCell>
                    <TableCell className="text-right">{p.longestStreak}</TableCell>
                    <TableCell className="text-right">{p.currentStreak}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="flex flex-col gap-y-2">
            <h2>Vems citat är svårast?</h2>
            <p className="text-sm opacity-60">Andel rätt svar när citatet var av personen. Svårast överst.</p>
            <ul className="flex flex-col gap-y-1.5">
              {stats.quotees.map(q => (
                <li key={q.name}>
                  {q.people?.length
                    ? <details className="group">
                      <summary className="list-none cursor-pointer [&::-webkit-details-marker]:hidden">
                        <QuoteeRow quotee={q} expandable />
                      </summary>
                      <ul className="flex flex-col gap-y-1.5 mt-1.5 ps-4 border-s-2 border-gray-200">
                        {q.people.map(person => <li key={person.name}><QuoteeRow quotee={person} nested /></li>)}
                      </ul>
                    </details>
                    : <QuoteeRow quotee={q} />}
                </li>
              ))}
            </ul>
          </section>
        </>}
    </div>
  </main>;
}

function StatTile({ label, value }: { label: string; value: string }) {
  return <div className="border-2 rounded-md px-3 py-2">
    <dt className="text-sm opacity-60">{label}</dt>
    <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
  </div>;
}

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");

function QuoteeRow({ quotee: q, expandable = false, nested = false }: { quotee: QuoteeStats; expandable?: boolean; nested?: boolean }) {
  const share = q.votes ? q.correct / q.votes : 0;
  return <div
    // Nested rows sit 1rem + a 2px border in; a narrower name column keeps the bars aligned
    className={`grid items-center gap-x-3 text-sm ${nested
      ? "grid-cols-[calc(8rem-2px)_1fr] sm:grid-cols-[calc(10rem-2px)_1fr]"
      : "grid-cols-[9rem_1fr] sm:grid-cols-[11rem_1fr]"}`}
    title={`${q.name}: ${q.correct} av ${q.votes} röster rätt, ${q.rounds} ${q.rounds === 1 ? "runda" : "rundor"}`}
  >
    <span className="truncate flex flex-row items-center gap-x-1">
      {expandable && <ChevronRightIcon className="size-4 shrink-0 transition-transform group-open:rotate-90" />}
      {q.name}
    </span>
    <span className="flex flex-row items-center gap-x-2">
      <span
        className="h-4 rounded-r-sm"
        style={{ width: `calc(${share} * (100% - 7rem))`, backgroundColor: SERIES_COLORS[0] }}
      />
      <span className="tabular-nums whitespace-nowrap">
        {percent(q.correct, q.votes)}
        <span className="opacity-60"> · {q.rounds} {q.rounds === 1 ? "runda" : "rundor"}</span>
      </span>
    </span>
  </div>;
}
