import { yen, type Decision, type Filters } from '../lib'
import { Mark } from './Mark'

export interface Totals {
  buy: { count: number; qty: number; sum: number }
  maybe: { count: number; qty: number; sum: number }
  none: number
}

interface Props {
  totals: Totals
  active: Filters['decision']
  onPick: (d: Decision) => void
}

/** 画面の下に固定した合計。押すとその印の商品だけを表示する */
export function Summary({ totals, active, onPick }: Props) {
  const side = (k: Decision, label: string) => {
    const t = totals[k]
    const on = active === k
    const color = k === 'buy' ? 'text-buy' : 'text-maybe'
    const fill = k === 'buy' ? 'bg-buy text-white' : 'bg-maybe text-white'
    return (
      <button type="button" onClick={() => onPick(k)} aria-pressed={on} className={`flex min-h-15 items-center gap-2.5 px-3 py-2 text-left sm:px-5 ${on ? fill : ''}`}>
        <Mark kind={k} className={`size-6 shrink-0 ${on ? '' : color}`} />
        <span className="min-w-0">
          <span className="block text-xl font-bold leading-tight tabular-nums">{yen(t.sum)}</span>
          <span className={`block text-xs ${on ? '' : 'text-sub'}`}>
            {label} {t.count}点{t.qty !== t.count && `・${t.qty}個`}
          </span>
        </span>
      </button>
    )
  }
  return (
    <section aria-label="集計" className="fixed inset-x-0 bottom-0 z-30 border-t border-ink bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-6xl grid-cols-2 items-stretch divide-x divide-line sm:grid-cols-[1fr_1fr_auto]">
        {side('buy', '買う')}
        {side('maybe', '迷う')}
        <p className="hidden items-center px-5 text-sm sm:flex">
          あわせて<strong className="ml-2 text-base tabular-nums">{yen(totals.buy.sum + totals.maybe.sum)}</strong>
        </p>
      </div>
    </section>
  )
}
