import { useState, type ReactNode } from 'react'
import { AREAS, type AreaFile } from '../area'
import { hoursOn, openClose, needsStandby, type HoursFile, type ShopInfo } from '../hours'
import { OFFICIAL_ORIGIN, formatDateTime, imageSrc, monthDay, shownDecision, today, yen, type Goods, type Pick, type Plans } from '../lib'
import { souvenirAt, souvenirOf, targetsOn, type Souvenir, type SouvenirFile } from '../souvenir'
import { FilterSelect, type Option } from './FilterSelect'

type ParkKey = 'TDL' | 'TDS'
const PARK_NAME: Record<ParkKey, string> = { TDL: 'ランド', TDS: 'シー' }

interface Props {
  /** 「食べる」「買う」にしたフードと、この日のプランに入れたフード */
  items: Goods[]
  plans: Plans
  /** key は「日付/パーク」 */
  onPlan: (key: string, ids: string[], on: boolean) => void
  onClearPlan: (key: string, ids: string[]) => void
  onOpenPlan: (date: string, park: ParkKey) => void
  pickOf: (id: string) => Pick
  hours: HoursFile | null | 'error'
  souvenirs: SouvenirFile | null
  areas: AreaFile
  date: string
  park: ParkKey
  onDate: (d: string) => void
  onPark: (p: ParkKey) => void
  onPickFood: () => void
}

/** この画面での振り分け。「〜バケット付き」「〜スーベニアケース付き」は中身が食べ物なので食事 */
const KIND_LABEL = { meal: '食事', souvenir: 'スーベニア' }
type Kind = keyof typeof KIND_LABEL
const kindOf = (g: Goods): Kind => (shownDecision(g, 'buy') === 'buy' ? 'souvenir' : 'meal')

/** お店の条件での絞り込み */
const CONDITIONS = {
  mobile: ['モバイルオーダー', (i: ShopInfo) => !!i.mobile],
  priority: ['プライオリティシーティング', (i: ShopInfo) => !!i.priority],
  reserve: ['事前予約', (i: ShopInfo) => !!i.reserve],
  standby: ['スタンバイパス', (i: ShopInfo, date: string) => needsStandby(i, date)],
} satisfies Record<string, [string, (i: ShopInfo, date: string) => boolean]>
type Condition = keyof typeof CONDITIONS
const SORTS = {
  openEarly: '開店が早い順',
  openLate: '開店が遅い順',
  closeEarly: '閉店が早い順',
  closeLate: '閉店が遅い順',
}
type Sort = keyof typeof SORTS

/** 選んだ日のボタンが画面の端で切れていたら、横に動かして全体を見せる */
const showChip = (el: HTMLElement | null) => {
  const box = el?.parentElement
  if (el && box) box.scrollLeft = el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2
}

const weekdayOf = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('ja-JP', { weekday: 'short' })

/** その日に買えない理由。買えるなら空 */
function offSale(g: Goods, date: string): string {
  if (g.releaseDate && g.releaseDate > date) return `${monthDay(g.releaseDate)}に発売`
  if (g.endDate && g.endDate < date) return `${monthDay(g.endDate)}で販売終了`
  return g.removedAt ? '公式サイトでの掲載終了' : ''
}

/** 行く日を選んで、食べる・買うにしたフードのお店の営業時間などを見る画面 */
export function DayPlan({ items, plans, onPlan, onClearPlan, onOpenPlan, pickOf, hours, souvenirs, areas, date, park, onDate, onPark, onPickFood }: Props) {
  const [area, setArea] = useState('all')
  const [kind, setKind] = useState<'all' | Kind>('all')
  const [cond, setCond] = useState<'all' | Condition>('all')
  const [sort, setSort] = useState<Sort>('openEarly')
  const file = hours && hours !== 'error' ? hours : null
  const lastDay = file?.dates[file.dates.length - 1] ?? ''
  const known = !!file?.dates.includes(date)
  const other: ParkKey = park === 'TDL' ? 'TDS' : 'TDL'
  const parkOf = (shop: string) => file?.shops[shop]?.park ?? areas.shops[shop]?.[0]?.split('/')[0]
  const shopsIn = (g: Goods, p: ParkKey) => (g.shops ?? []).filter((s) => parkOf(s) === p)
  const isHere = (g: Goods, p: ParkKey) => (g.shops?.some(parkOf) ? shopsIn(g, p).length > 0 : !g.park || g.park === '共通' || g.park === p)

  // ランドとシーを切り替えたら、前のパークのエリアは効かせない
  const areaOn = area.startsWith(`${park}/`) ? area : 'all'
  const filtered = areaOn !== 'all' || kind !== 'all' || cond !== 'all'
  const clear = () => {
    setArea('all')
    setKind('all')
    setCond('all')
  }
  const shopOk = (s: string) => {
    if (areaOn !== 'all' && !areas.shops[s]?.includes(areaOn)) return false
    const info = file?.shops[s]
    return cond === 'all' || (!!info && CONDITIONS[cond][1](info, date))
  }
  const byOpen = sort === 'openEarly' || sort === 'openLate'
  /** 並び替えに使う時刻（分）。時間が分からなければ null */
  const minutes = (shop: string) => openClose((file && hoursOn(file, shop, date)) || '')?.[byOpen ? 0 : 1] ?? null
  const inPark = items.filter((g) => isHere(g, park))
  const here = inPark
    .filter((g) => (kind === 'all' || kindOf(g) === kind) && ((areaOn === 'all' && cond === 'all') || shopsIn(g, park).some(shopOk)))
    .map((g) => {
      // スーベニアは、売る期間がお店ごとに違う
      const sv = souvenirOf(souvenirs, g)
      const notYet = (s: string) => !!souvenirAt(sv, s, date)?.off
      // 買える店を先に出す
      const rank = (s: string) => {
        if (notYet(s)) return 3
        const t = file && hoursOn(file, s, date)
        return !file || t ? 0 : t === null ? 1 : 2
      }
      // 何店もあるときは、いちばん早く開く店（閉店で並べるときは、いちばん遅くまで開いている店）を先に出す
      const better = (a: string, b: string) => {
        const [x, y] = [minutes(a), minutes(b)]
        return x === null || y === null ? 0 : byOpen ? x - y : y - x
      }
      const shops = shopsIn(g, park).filter(shopOk).sort((a, b) => rank(a) - rank(b) || better(a, b))
      const why = shops.length === 0 ? '' : shops.every(notYet) ? 'この日は販売なし' : known && shops.every((s) => rank(s) >= 2) ? 'お店の営業予定なし' : ''
      return { g, sv, shops, off: offSale(g, date) || why }
    })
  const places = AREAS[park].map((a) => `${park}/${a}`)
  const areaIndex = (shops: string[]) => {
    const i = places.findIndex((a) => areas.shops[shops[0]]?.includes(a))
    return i < 0 ? places.length : i
  }
  // 先頭に出している店の時刻で並べる。同じ時刻はエリア順、時間が分からないものは後ろ
  here.sort((a, b) => {
    const [x, y] = [a, b].map(({ shops }) => (shops.length ? minutes(shops[0]) : null))
    const byArea = areaIndex(a.shops) - areaIndex(b.shops)
    if (x === null || y === null) return Number(x === null) - Number(y === null) || byArea
    return (sort === 'openEarly' || sort === 'closeEarly' ? x - y : y - x) || byArea
  })
  const areaOptions = places.map((v): Option => [v, v.split('/')[1], inPark.filter((g) => shopsIn(g, park).some((s) => areas.shops[s]?.includes(v))).length]).filter(([v, , n]) => n || v === areaOn)
  const planKey = `${date}/${park}`
  const inPlan = (g: Goods) => !!plans[planKey]?.[g.id]?.on
  const plannedIds = inPark.filter(inPlan).map((g) => g.id)
  // プランに入れたものは、買えなくなっても消さずに理由を出す
  const planned = here.filter((x) => inPlan(x.g)).sort((a, b) => Number(!!a.off) - Number(!!b.off))
  const ok = here.filter((x) => !inPlan(x.g) && !x.off)
  const ng = here.filter((x) => !inPlan(x.g) && x.off)
  /** 保存した日。これからの日を近い順に、過ぎた日はその後ろに新しい順に */
  const now = today()
  const saved = Object.entries(plans)
    .filter(([, e]) => Object.values(e).some((x) => x.on))
    .map(([key]) => ({ key, day: key.slice(0, 10), p: key.slice(11) as ParkKey }))
    .sort((a, b) => Number(a.day < now) - Number(b.day < now) || (a.day < now ? b.key.localeCompare(a.key) : a.key.localeCompare(b.key)))
  /** ほかの日のプランに入れてあれば、その日 */
  const elsewhere = (id: string) => saved.filter((s) => s.key !== planKey && s.day >= now && plans[s.key][id]?.on).map((s) => `${monthDay(s.day)} ${PARK_NAME[s.p]}`)
  const otherCount = items.filter((g) => !isHere(g, park) && isHere(g, other)).length
  const sum = planned.filter((x) => !x.off).reduce((s, { g }) => s + g.price * pickOf(g.id).quantity, 0)

  const list = (rows: typeof here) => (
    <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">
      {rows.map(({ g, sv, shops, off }) => (
        <Row key={`${g.id}/${park}`} g={g} sv={sv} souvenirs={souvenirs} qty={pickOf(g.id).quantity} shops={shops} off={off} date={date} file={file} areas={areas}>
          {!inPlan(g) && elsewhere(g.id).length > 0 && <span className="text-xs text-sub">{elsewhere(g.id).join('・')}のプランにあります</span>}
          {inPlan(g) ? (
            <button type="button" onClick={() => onPlan(planKey, [g.id], false)} className="min-h-11 px-1 text-xs text-sub underline underline-offset-4">
              プランから外す
              <span className="sr-only">：{g.name}</span>
            </button>
          ) : (
            !off && (
              <button type="button" onClick={() => onPlan(planKey, [g.id], true)} className="min-h-11 rounded-xl bg-buy-soft px-4 text-sm font-bold text-buy">
                ＋ この日に入れる
                <span className="sr-only">：{g.name}</span>
              </button>
            )
          )}
        </Row>
      ))}
    </ul>
  )

  return (
    <main className="mx-auto max-w-6xl px-3 sm:px-4">
      {saved.length > 0 && (
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-3 pt-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="保存したプラン">
          {saved.map(({ key, day, p }) => (
            <button
              key={key}
              ref={key === planKey ? showChip : undefined}
              type="button"
              aria-pressed={key === planKey}
              onClick={() => onOpenPlan(day, p)}
              className={`min-h-11 shrink-0 rounded-xl px-3 text-sm ${key === planKey ? 'bg-buy font-bold text-white' : `bg-soft ${day < now ? 'text-sub' : ''}`}`}
            >
              {monthDay(day)}({weekdayOf(day)}) {PARK_NAME[p]}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b sm:justify-start sm:gap-4 border-line pb-3 pt-1">
        <label className="flex items-center gap-1 text-sm font-bold">
          <span className="sr-only">パークに行く日</span>
          <input type="date" value={date} min={date < now ? undefined : now} max={lastDay || undefined} onChange={(e) => e.target.value && onDate(e.target.value)} className="min-h-11 rounded-xl bg-soft px-2 text-base font-normal" />
          <span>({weekdayOf(date)})</span>
        </label>
        <div className="grid grid-cols-2 rounded-xl bg-soft p-1" role="group" aria-label="行くパーク">
          {(['TDL', 'TDS'] as const).map((p) => (
            <button key={p} type="button" aria-pressed={park === p} onClick={() => onPark(p)} className={`min-h-9 rounded-lg px-3 text-sm ${park === p ? 'bg-white font-bold text-buy shadow-sm' : ''}`}>
              {PARK_NAME[p]}
            </button>
          ))}
        </div>
      </div>

      {hours === 'error' && <p className="mt-3 rounded-xl bg-maybe-soft p-3 text-sm">営業時間のデータを読み込めませんでした。通信できる場所で開き直してください。</p>}
      {file && !known && (
        <p className="mt-3 rounded-xl bg-maybe-soft p-3 text-sm">
          {date > lastDay ? `この日の営業時間は、まだ分かりません（今は${monthDay(lastDay)}まで）。翌月分は、公式サイトで前の月の8日ごろに出ます。` : 'この日の営業時間のデータがありません。'}
        </p>
      )}

      {items.length === 0 ? (
        <div className="grid justify-items-center gap-3 py-16 text-center text-sm">
          <p>「食べる」「買う」にしたフードが、ここに並びます。</p>
          <button type="button" onClick={onPickFood} className="min-h-11 rounded-xl bg-buy px-5 font-bold text-white">
            フードを選ぶ
          </button>
        </div>
      ) : (
        <>
          {inPark.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4">
              <FilterSelect id="day-area" label="エリア" value={areaOn} onChange={setArea} options={[['all', 'すべて'], ...areaOptions]} />
              <FilterSelect id="day-kind" label="振り分け" value={kind} onChange={(v) => setKind(v as typeof kind)} options={[['all', 'すべて'], ...Object.entries(KIND_LABEL)]} />
              {file && <FilterSelect id="day-cond" label="お店の条件" value={cond} onChange={(v) => setCond(v as typeof cond)} options={[['all', 'すべて'], ...Object.entries(CONDITIONS).map(([k, [t]]): Option => [k, t])]} />}
              {known && (
                <span className="ml-auto">
                  <FilterSelect id="day-sort" label="並び替え" value={sort} onChange={(v) => setSort(v as Sort)} options={Object.entries(SORTS)} />
                </span>
              )}
            </div>
          )}
          {inPark.length > 0 && here.length === 0 && (
            <div className="py-12 text-center text-sm text-sub">
              <p>{cond === 'standby' ? 'スタンバイパスの対象になっているお店は、この中にありません。' : '条件に合うものがありません。'}</p>
              <button type="button" onClick={clear} className="mt-2 min-h-11 text-buy underline underline-offset-4">
                絞り込みをやめる
              </button>
            </div>
          )}
          {inPark.length === 0 && <p className="py-12 text-center text-sm text-sub">{PARK_NAME[park]}で買えるものは、まだ選んでいません。</p>}
          {here.length > 0 && (
            <section aria-labelledby="plan-h">
              <div className="flex items-baseline justify-between text-xs text-sub">
                <span>
                  <h2 id="plan-h" className="inline text-sm font-bold text-ink">
                    {monthDay(date)}のプラン
                  </h2>
                  <span className="ml-2">{planned.length}件</span>
                  {filtered && (
                    <button type="button" onClick={clear} className="ml-3 min-h-9 underline underline-offset-4">
                      絞り込みをやめる
                    </button>
                  )}
                </span>
                <span>
                  合計 <b className="ml-1 text-base tabular-nums text-ink">{yen(sum)}</b>
                </span>
              </div>
              {planned.length > 0 ? (
                list(planned)
              ) : (
                <p className="mt-2 rounded-xl bg-soft p-3 text-sm">{plannedIds.length ? '条件に合うものは、プランに入っていません。' : '下の「＋ この日に入れる」を押すと、この日のプランとして保存されます。'}</p>
              )}
              {plannedIds.length > 0 && !filtered && (
                <button type="button" onClick={() => onClearPlan(planKey, plannedIds)} className="min-h-11 text-xs text-sub underline underline-offset-4">
                  この日のプランを消す
                </button>
              )}
            </section>
          )}
          {ok.length > 0 && (
            <section aria-labelledby="ok-h" className="mt-6">
              <h2 id="ok-h" className="text-sm font-bold">
                まだ入れていないもの<span className="ml-2 text-xs font-normal text-sub">{ok.length}件</span>
              </h2>
              {list(ok)}
            </section>
          )}
          {ng.length > 0 && (
            <section aria-labelledby="ng-h" className="mt-6">
              <h2 id="ng-h" className="text-sm font-bold">
                この日は買えないもの
              </h2>
              {list(ng)}
            </section>
          )}
          {otherCount > 0 && (
            <button type="button" onClick={() => onPark(other)} className="mt-3 min-h-11 text-sm text-buy underline underline-offset-4">
              {PARK_NAME[other]}だけで買えるもの {otherCount}件を見る
            </button>
          )}
        </>
      )}

      {file && (
        <p className="mt-8 text-xs leading-relaxed text-sub">
          営業時間は {formatDateTime(file.updatedAt)} 時点の予定です。天候などで変わることがあります。スタンバイパスは当日急に始まることもあり、予約の空きやモバイルオーダーの受付状況はここでは分かりません。当日は公式アプリで確認してください。商品だけの販売条件は、商品名を押すと開く公式ページに載っています。
        </p>
      )}
    </main>
  )
}

function Row({ children, g, sv, souvenirs, qty, shops, off, date, file, areas }: { children: ReactNode; g: Goods; sv?: Souvenir; souvenirs: SouvenirFile | null; qty: number; shops: string[]; off: string; date: string; file: HoursFile | null; areas: AreaFile }) {
  const [all, setAll] = useState(false)
  const [imgError, setImgError] = useState(false)
  const src = imageSrc(g.imageUrl)
  // 1店だけ隠すくらいなら全部出す
  const shown = all || shops.length <= 2 ? shops : shops.slice(0, 1)
  const label = KIND_LABEL[kindOf(g)]
  return (
    <li className="border-b border-line py-3.5">
      <div className="flex items-center gap-3">
        {src && !imgError ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgError(true)} className="size-14 shrink-0 rounded-lg bg-soft object-cover" /> : <div className="size-14 shrink-0 rounded-lg bg-soft" />}
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold leading-snug [overflow-wrap:anywhere]">
            {g.officialUrl ? (
              <a href={g.officialUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {g.name}
                <span className="sr-only">（公式ページを開く）</span>
              </a>
            ) : (
              g.name
            )}
          </h3>
          <p className="text-xs text-sub">
            {label}
            {g.option && `・${g.option}`}
          </p>
          {sv?.addOn && <p className="text-xs text-sub">これだけでは買えません</p>}
          {off && <p className="text-xs font-bold text-buy">{off}</p>}
        </div>
        <p className="shrink-0 text-right text-sm font-bold tabular-nums">
          {yen(g.price * qty)}
          {qty > 1 && <span className="block text-xs font-normal text-sub">{qty}個</span>}
        </p>
      </div>
      {shops.length === 0 && <p className="mt-2 text-xs text-sub">売っているお店の情報がありません。</p>}
      {shown.map((s) => (
        <Shop key={s} name={s} sv={sv} souvenirs={souvenirs} date={date} file={file} area={areas.shops[s]?.map((a) => a.split('/')[1]).join('・') ?? ''} />
      ))}
      <div className="mt-1.5 flex flex-wrap items-center justify-end gap-x-3">
        {shops.length > 2 && (
          <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="mr-auto min-h-11 text-xs text-sub underline underline-offset-4">
            {all ? '閉じる' : `ほか${shops.length - 1}店を見る`}
          </button>
        )}
        {children}
      </div>
    </li>
  )
}

function Shop({ name, sv, souvenirs, date, file, area }: { name: string; sv?: Souvenir; souvenirs: SouvenirFile | null; date: string; file: HoursFile | null; area: string }) {
  const [open, setOpen] = useState(false)
  const info = file?.shops[name]
  const time = file ? hoursOn(file, name, date) : null
  const row = souvenirAt(sv, name, date)
  const foods = row && souvenirs ? targetsOn(souvenirs, row, date) : []
  const tags: [text: string, strong: boolean][] = []
  if (info) {
    if (info.reserve) tags.push(['事前予約が必要', true])
    if (needsStandby(info, date)) tags.push(['スタンバイパス対象', true])
    if (info.mobile === 'only') tags.push(['モバイルオーダーのみ', true])
    if (info.mobile === 'yes') tags.push(['モバイルオーダー可', false])
    if (info.priority) tags.push(['プライオリティシーティング可', false])
  }
  return (
    <div className="mt-2.5 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        {info ? (
          <a href={OFFICIAL_ORIGIN + info.url} target="_blank" rel="noopener noreferrer" className="min-w-0 underline decoration-line underline-offset-4 [overflow-wrap:anywhere]">
            {name}
            <span className="sr-only">（お店の公式ページを開く）</span>
          </a>
        ) : (
          <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
        )}
        {row?.off ? (
          <span className="shrink-0 text-xs font-bold text-buy">{row.from > date ? `${monthDay(row.from)}から販売` : `${monthDay(row.to)}で販売終了`}</span>
        ) : (
        <span className={`shrink-0 tabular-nums ${time ? 'font-bold' : 'text-xs text-sub'}`}>{time || (time === '' ? '営業予定なし' : '時間の情報なし')}</span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sub">
        {area}
        {tags.map(([t, strong]) => (
          <span key={t} className={`rounded px-1.5 py-0.5 ${strong ? 'bg-buy-soft font-bold text-buy' : 'bg-maybe-soft text-maybe-ink'}`}>
            {t}
          </span>
        ))}
        {info && tags.length === 0 && <span>予約・モバイルオーダーの対象外</span>}
      </div>
      {sv && row && (
        <div className="mt-2 rounded-xl bg-soft">
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 w-full items-center gap-2 px-2.5 text-left text-xs">
            <b>対象フード</b>
            {foods.length > 0 && <span className="text-sub">{foods.length > 1 ? `${foods.length}種類（どれか1つに付けられます）` : '1種類'}</span>}
            <svg viewBox="0 0 10 6" className={`ml-auto w-2.5 shrink-0 ${open ? 'rotate-180' : ''}`} fill="currentColor" aria-hidden="true">
              <path d="M0 0h10L5 6z" />
            </svg>
          </button>
          {!open ? null : foods.length ? (
            <ul className="grid grid-cols-3 gap-2 px-2.5 pb-2.5 sm:grid-cols-4">
              {foods.map((f) => (
                <li key={f.key}>
                  <Target id={f.id} name={f.name} image={f.image} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2.5 pb-2.5 text-xs text-sub">メニュー名が公式サイトに載っていません。商品名を押して、公式ページで確認してください。</p>
          )}
        </div>
      )}
    </div>
  )
}

/** スーベニアを付けられるフード1つ。押すと公式ページが開く */
function Target({ id, name, image }: { id: string; name: string; image: string }) {
  const [imgError, setImgError] = useState(false)
  const body = (
    <>
      {image && !imgError ? (
        <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgError(true)} className="aspect-square w-full rounded-lg bg-white object-cover" />
      ) : (
        <span className="grid aspect-square w-full place-items-center rounded-lg bg-white text-[11px] text-sub">写真なし</span>
      )}
      <span className="mt-1 line-clamp-3 text-[11px] leading-tight [overflow-wrap:anywhere]">{name}</span>
    </>
  )
  if (!id) return body
  return (
    <a href={`${OFFICIAL_ORIGIN}/food/${id}/`} target="_blank" rel="noopener noreferrer" className="block">
      {body}
      <span className="sr-only">（公式ページを開く）</span>
    </a>
  )
}
