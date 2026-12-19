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
  /** グッズとフードを合わせた金額（検討も含む） */
  grandSum: number
  active: Filters['decision']
  onPick: (d: Shown) => void
}

/** 買う・検討の合計。スクロールしても上に残る。押すとその商品だけを表示する */
export function Summary({ totals, food, grandSum, active, onPick }: Props) {
  const side = (k: Shown) => {
    const t = totals[k]
    const on = active === k
    const color = k === 'maybe' ? 'text-maybe-ink' : 'text-buy'
    const fill = on ? (k === 'maybe' ? 'bg-maybe-soft shadow-[inset_0_-3px_var(--color-maybe)]' : 'bg-buy-soft shadow-[inset_0_-3px_var(--color-buy)]') : ''
    return (
      <button type="button" onClick={() => onPick(k)} aria-pressed={on} className={`py-2 text-left ${food ? 'px-2.5 sm:px-3.5' : 'px-3.5'} ${fill}`}>
        <span className={`block text-xs font-bold ${color}`}>
          {SHOWN_LABEL[k]} {t.count}点{t.qty !== t.count && `・${t.qty}個`}
        </span>
        <span className={`block whitespace-nowrap font-bold leading-tight tabular-nums ${food ? 'text-lg sm:text-[22px]' : 'text-[22px]'}`}>{yen(t.sum)}</span>
      </button>
    )
  }
  return (
    <section aria-label="集計" className="sticky top-0 z-20 border-y border-line bg-white">
      <div className={`mx-auto grid max-w-6xl divide-x divide-line ${food ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {food && side('eat')}
        {side('buy')}
        {side('maybe')}
      </div>
      <div className="border-t border-line">
        <p className={`mx-auto flex max-w-6xl items-baseline justify-between gap-2 whitespace-nowrap py-1.5 text-xs text-sub ${food ? 'px-2.5 sm:px-3.5' : 'px-3.5'}`}>
          <span>
            合計 <b className="ml-1 text-base tabular-nums text-ink">{yen(totals.eat.sum + totals.buy.sum + totals.maybe.sum)}</b>
          </span>
          <span>
            グッズ＋フード <b className="ml-1 text-sm tabular-nums text-ink">{yen(grandSum)}</b>
          </span>
        </p>
      </div>
    </section>
  )
}
