// Stadium page sections for the admin brief §6.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Crest } from '@/components/Crest'
import { Card, Spinner } from '@/components/ui'
import {
  BreakdownTable,
  MatchList,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'
import { stadiumFacts, useStadiumEvents } from '@/lib/stadiumInsights'

type Tally = {
  id: string
  name: string
  photo?: string | null
  n: number
  w?: number
}

function TopList({
  title,
  list,
  to,
  unit,
  wins,
}: {
  title: string
  list: Tally[]
  to: (id: string) => string
  unit: string
  wins?: boolean
}) {
  return (
    <Card className="flex flex-col gap-2 !p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {list.length === 0 ? (
        <span className="text-xs text-ink-soft">لا بيانات موثقة</span>
      ) : (
        list.map((x) => (
          <div
            key={x.id}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Crest value={x.photo} name={x.name} size={22} />
              <Link
                to={to(x.id)}
                className="truncate text-ink hover:text-brand-700 hover:underline"
              >
                {x.name}
              </Link>
            </span>
            <span className="shrink-0 text-xs text-ink-soft">
              {wins ? (
                <>
                  <span className="ltr-nums font-bold text-ink">{x.w}</span> فوز
                  من <span className="ltr-nums">{x.n}</span>
                </>
              ) : (
                <>
                  <span className="ltr-nums font-bold text-ink">{x.n}</span>{' '}
                  {unit}
                </>
              )}
            </span>
          </div>
        ))
      )}
    </Card>
  )
}

export function StadiumRecordsTab({ id }: { id: string }) {
  const ev = useStadiumEvents(id)
  const f = useMemo(() => (ev.data ? stadiumFacts(ev.data) : null), [ev.data])
  if (!f) return <Spinner label="جارٍ تحليل مباريات الملعب…" />
  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile label="مباريات دولية" value={f.intl.length} tone="brand" />
        <StatTile label="مباريات محلية" value={f.domestic.length} />
        <StatTile
          label="نهائيات استضافها"
          value={f.finals.length}
          tone="good"
        />
        <StatTile label="ألقاب حُسمت على أرضه" value={f.titlesDecided.length} />
        <StatTile
          label="حُسمت بهدف ذهبي أو فضي"
          value={f.decisive.length}
          tone={f.decisive.length ? 'warn' : undefined}
        />
      </TileGrid>

      <Section title="الفرق التي اتخذته ملعبًا" count={f.users.length}>
        {f.users.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا مباريات على أرض صاحبها هنا (كل المباريات على أرض محايدة).
          </p>
        ) : (
          <BreakdownTable
            head={['الفريق', 'مباريات على أرضه هنا', 'الفترة']}
            rows={f.users.map((u) => ({
              key: u.id,
              cells: [
                <Link
                  key="t"
                  to={`/clubs/${u.id}`}
                  className="text-ink hover:text-brand-700"
                >
                  {u.name}
                </Link>,
                u.n,
                <span key="y" className="ltr-nums text-xs">
                  {u.first.slice(0, 4) === u.last.slice(0, 4)
                    ? u.first.slice(0, 4)
                    : `${u.first.slice(0, 4)}–${u.last.slice(0, 4)}`}
                </span>,
              ],
            }))}
          />
        )}
      </Section>

      <div className="grid gap-3 md:grid-cols-2">
        <TopList
          title="أكثر الفرق لعبًا هنا"
          list={f.teams}
          to={(x) => `/clubs/${x}`}
          unit="مباراة"
        />
        <TopList
          title="أكثر الفرق انتصارًا هنا"
          list={f.winners}
          to={(x) => `/clubs/${x}`}
          unit=""
          wins
        />
        <TopList
          title="أكثر اللاعبين مشاركة"
          list={f.apps}
          to={(x) => `/players/${x}`}
          unit="مباراة"
        />
        <TopList
          title="أكثر اللاعبين تسجيلًا"
          list={f.scorers}
          to={(x) => `/players/${x}`}
          unit="هدف"
        />
        <TopList
          title="أكثر المدربين قيادة للمباريات"
          list={f.coaches}
          to={(x) => `/coaches/${x}`}
          unit="مباراة"
        />
        <TopList
          title="أكثر الحكام إدارة للمباريات"
          list={f.refs}
          to={(x) => `/referees/${x}`}
          unit="مباراة"
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Section title="حسب البطولة">
          <BreakdownTable
            head={['البطولة', 'مباريات']}
            rows={f.byComp.map((c) => ({ key: c.id, cells: [c.name, c.n] }))}
          />
        </Section>
        <Section title="حسب الموسم">
          <BreakdownTable
            head={['الموسم', 'مباريات']}
            rows={f.bySeason.map((c) => ({
              key: c.id,
              cells: [
                <span key="s" className="ltr-nums">
                  {c.name}
                </span>,
                c.n,
              ],
            }))}
          />
        </Section>
      </div>

      {f.pairs.length > 0 && (
        <Section title="المواجهات التي احتضنها أكثر من مرة">
          <BreakdownTable
            head={['المواجهة', 'مرات']}
            rows={f.pairs.map((p) => ({
              key: `${p.a}|${p.b}`,
              cells: [
                <Link
                  key="p"
                  to={`/head-to-head?a=${p.a}&b=${p.b}&stadium=${id}`}
                  className="text-ink hover:text-brand-700"
                >
                  {p.an} × {p.bn}
                </Link>,
                p.n,
              ],
            }))}
          />
        </Section>
      )}

      <Section title="النهائيات التي استضافها" count={f.finals.length}>
        <MatchList
          matches={[...f.finals].reverse()}
          empty="لا نهائيات موثقة هنا"
        />
        {f.titlesDecided.length > 0 && (
          <p className="text-xs text-ink-soft">
            حُسم على أرضه:{' '}
            {f.titlesDecided
              .map((m) =>
                `${m.cs?.competition?.name_ar ?? ''} ${m.cs?.season?.label ?? ''}`.trim(),
              )
              .join('، ')}
          </p>
        )}
      </Section>

      {f.decisive.length > 0 && (
        <Section
          title="مباريات حُسمت بالهدف الذهبي أو الفضي"
          count={f.decisive.length}
        >
          <MatchList matches={[...f.decisive].reverse()} />
        </Section>
      )}

      <Section title="المباريات الدولية" count={f.intl.length}>
        <MatchList
          matches={[...f.intl].reverse()}
          empty="لا مباريات دولية موثقة هنا"
        />
      </Section>
      <p className="text-[11px] text-ink-soft">
        المباراة الدولية: طرفها منتخب، أو ضمن بطولة خليجية أو عربية أو آسيوية أو
        عالمية. مشاركات اللاعبين من التشكيلات والأحداث الموثقة فقط.
      </p>
    </div>
  )
}
