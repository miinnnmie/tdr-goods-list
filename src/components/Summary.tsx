import { yen, type Decision, type Filters } from '../lib'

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

/** 買う・検討の合計。スクロールしても上に残る。押すとその商品だけを表示する */
export function Summary({ totals, active, onPick }: Props) {
  const side = (k: Decision, label: string) => {
    const t = totals[k]
    const on = active === k
    const color = k === 'buy' ? 'text-buy' : 'text-maybe-ink'
    const fill = on ? (k === 'buy' ? 'bg-buy-soft shadow-[inset_0_-3px_var(--color-buy)]' : 'bg-maybe-soft shadow-[inset_0_-3px_var(--color-maybe)]') : ''
    return (
      <button type="button" onClick={() => onPick(k)} aria-pressed={on} className={`px-3.5 py-2 text-left ${fill}`}>
        <span className={`block text-xs font-bold ${color}`}>
          {label} {t.count}点{t.qty !== t.count && `・${t.qty}個`}
        </span>
        <span className="block whitespace-nowrap text-[22px] font-bold leading-tight tabular-nums">{yen(t.sum)}</span>
      </button>
    )
  }
  return (
    <section aria-label="集計" className="sticky top-0 z-20 border-y border-line bg-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-line sm:grid-cols-[1fr_1fr_auto]">
        {side('buy', '買う')}
        {side('maybe', '検討')}
        <p className="hidden px-5 py-2 sm:block">
          <span className="block text-xs text-sub">あわせて</span>
          <span className="block text-[22px] font-bold leading-tight tabular-nums">{yen(totals.buy.sum + totals.maybe.sum)}</span>
        </p>
      </div>
    </section>
  )
}
