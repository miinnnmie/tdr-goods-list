import { SHOWN_LABEL, yen, type Filters, type Shown } from '../lib'

export interface Totals {
  eat: { count: number; qty: number; sum: number }
  buy: { count: number; qty: number; sum: number }
  maybe: { count: number; qty: number; sum: number }
  none: number
}

interface Props {
  totals: Totals
  food: boolean
  active: Filters['decision']
  onPick: (d: 'all' | Shown) => void
}

/** すべて / 買う / 検討の切り替え。金額も一緒に出す。選んでいるものをもう一度押すと「すべて」に戻る */
export function Summary({ totals, food, active, onPick }: Props) {
  const tab = (k: 'all' | Shown) => {
    const on = active === k
    const t = k === 'all' ? null : totals[k]
    const tone = k === 'maybe' ? 'border-maybe text-maybe-ink' : 'border-buy text-buy'
    return (
      <button key={k} type="button" onClick={() => onPick(k)} aria-pressed={on} className={`flex min-h-11 shrink-0 items-baseline gap-1 whitespace-nowrap border-b-3 pt-2 leading-6! ${food ? 'text-[13px] sm:text-sm' : 'text-sm'} ${on ? `font-bold ${tone}` : 'border-transparent'}`}>
        {k === 'all' ? 'すべて' : SHOWN_LABEL[k]}
        {t && (
          <>
            <span className={`text-xs font-normal text-sub ${food ? 'max-sm:sr-only' : ''}`}>{t.count}点</span>
            <b className={`leading-6! tabular-nums ${food ? 'text-[15px] sm:text-base' : 'text-base'}`}>{yen(t.sum)}</b>
          </>
        )}
      </button>
    )
  }
  return (
    <section aria-label="振り分けの切り替え" className="border-b border-line bg-white">
      <div className={`mx-auto flex max-w-6xl overflow-x-auto px-3 [scrollbar-width:none] sm:gap-8 sm:px-4 ${food ? 'gap-3' : 'gap-5'}`}>
        {(food ? (['all', 'eat', 'buy', 'maybe'] as const) : (['all', 'buy', 'maybe'] as const)).map(tab)}
      </div>
    </section>
  )
}

/** 合計（検討も含む）。画面の下にいつも出しておく */
export function TotalBar({ totals, grandSum }: { totals: Totals; grandSum: number }) {
  return (
    <section aria-label="合計" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
      <p className="mx-auto flex min-h-12 max-w-6xl items-center justify-between gap-2 whitespace-nowrap px-3.5 text-xs text-sub">
        <span>
          合計 <b className="ml-1 text-lg tabular-nums text-ink">{yen(totals.eat.sum + totals.buy.sum + totals.maybe.sum)}</b>
        </span>
        <span>
          グッズ＋フード <b className="ml-1 text-base tabular-nums text-ink">{yen(grandSum)}</b>
        </span>
      </p>
    </section>
  )
}
