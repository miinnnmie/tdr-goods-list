import type { SyncState } from '../App'
import { formatDateTime, yen, type Decision, type Filters } from '../lib'

export interface Totals {
  buy: { count: number; qty: number; sum: number }
  maybe: { count: number; qty: number; sum: number }
  none: number
}

interface Props {
  totals: Totals
  updatedAt: string | null
  importedAt?: string
  active: Filters['decision']
  onPick: (d: Decision) => void
  sync: SyncState
  onSyncClick: () => void
}

export function Summary({ totals, updatedAt, importedAt, active, onPick, sync, onSyncClick }: Props) {
  const syncLabel =
    sync.status === 'syncing' ? '同期中…' : sync.status === 'ok' ? `同期済み ${formatDateTime(sync.at).slice(-5)}` : sync.status === 'error' ? '同期エラー（タップで詳細）' : ''
  const tile = (k: Decision, label: string, cls: string) => {
    const t = totals[k]
    const on = active === k
    return (
      <button
        type="button"
        onClick={() => onPick(k)}
        aria-pressed={on}
        className={`rounded-2xl border-2 px-3 py-2 text-left ${cls} ${on ? 'border-current' : 'border-transparent'}`}
      >
        <span className="flex items-center gap-1.5 text-xs font-bold sm:text-sm">
          <i className="size-2.5 rounded-full bg-current" />
          {label}
        </span>
        <span className="block whitespace-nowrap text-[22px] font-extrabold leading-tight tabular-nums text-ink sm:text-3xl">{yen(t.sum)}</span>
        <span className="block text-xs text-sub">
          {t.count}点（計{t.qty}個）
        </span>
      </button>
    )
  }
  return (
    <section aria-label="集計" className="sticky top-0 z-20 border-b border-line bg-white/95 shadow-[0_8px_16px_-14px_rgba(0,0,0,.4)] backdrop-blur">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-2 px-3 py-2 sm:px-4">
        {tile('buy', '買う', 'bg-buy-soft text-buy')}
        {tile('maybe', '迷う', 'bg-maybe-soft text-[#a86a00]')}
        <p className="col-span-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-sub">
          <span>
            合計（買う＋迷う）<strong className="text-ink">{yen(totals.buy.sum + totals.maybe.sum)}</strong>
          </span>
          <span>未分類 {totals.none}点</span>
          <span>商品データ更新 {formatDateTime(updatedAt)}</span>
          {importedAt && <span>最終取り込み {formatDateTime(importedAt)}</span>}
          {syncLabel && (
            <button type="button" onClick={onSyncClick} className={`underline underline-offset-2 ${sync.status === 'error' ? 'font-bold text-buy' : ''}`}>
              {syncLabel}
            </button>
          )}
        </p>
      </div>
    </section>
  )
}
