import { memo, useState } from 'react'
import { SHOWN_LABEL, shownDecision, PARK_LABEL, imageSrc, statusLabel, yen, type Decision, type Goods, type Pick } from '../lib'

interface Props {
  item: Goods
  pick: Pick
  onDecision: (id: string, d: Decision) => void
  onQuantity: (id: string, delta: number) => void
  onEdit: (item: Goods) => void
}

function GoodsCardBase({ item, pick, onDecision, onQuantity, onEdit }: Props) {
  const [imgError, setImgError] = useState(false)
  const [allShops, setAllShops] = useState(false)
  const src = imageSrc(item.imageUrl)
  const d = pick.decision
  const ring = d === 'buy' ? 'border-buy ring-1 ring-buy' : d === 'maybe' ? 'border-maybe ring-1 ring-maybe' : 'border-line'
  const label = statusLabel(item)
  const shops = item.shops ?? []

  const photo =
    src && !imgError ? (
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full bg-soft object-cover" onError={() => setImgError(true)} />
    ) : (
      <div className="grid aspect-square w-full place-items-center bg-soft text-xs text-sub">写真なし</div>
    )
  const name = <h3 className="line-clamp-2 min-h-[2lh] text-xs narrow:text-[11px] font-bold leading-tight wide:min-h-0 wide:text-sm wide:leading-snug [overflow-wrap:anywhere]">{item.name}</h3>

  return (
    <article className={`relative flex flex-col overflow-hidden rounded-xl border wide:rounded-2xl bg-white ${ring}`}>
      {item.officialUrl ? (
        <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true">
          {photo}
        </a>
      ) : (
        photo
      )}
      {label && <span className="pointer-events-none absolute right-0 top-0 rounded-bl-md bg-white py-0.5 pl-1.5 pr-1 text-[10px] wide:top-3 wide:rounded-l-lg wide:py-1 wide:pl-2.5 wide:pr-2 wide:text-xs font-bold text-buy">{label}</span>}

      <div className="px-1.5 pb-1.5 pt-1.5 narrow:px-1 narrow:pb-1 wide:px-2.5 wide:pb-2.5 wide:pt-2">
        {item.officialUrl ? (
          <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" className="block hover:underline">
            {name}
            <span className="sr-only">（公式ページを開く）</span>
          </a>
        ) : (
          name
        )}
        <p className="flex flex-col wide:flex-row wide:flex-wrap wide:items-baseline wide:justify-between wide:gap-1">
          <span className="text-[15px] narrow:text-[13px] font-bold leading-snug tabular-nums wide:text-lg wide:leading-normal">{yen(item.price)}</span>
          <span className="min-h-[1lh] whitespace-nowrap text-[10px] leading-tight text-sub wide:min-h-0 wide:text-xs">{PARK_LABEL[item.park]}</span>
        </p>
        {item.kind === 'food' && (
          // ボタンの高さが隣とそろうよう、中身がなくても2行分を空けておく
          <div className="text-[10px] leading-tight text-sub wide:text-xs">
            <button type="button" aria-expanded={allShops} aria-label={`販売店舗：${shops.join('、')}`} onClick={() => setAllShops((v) => !v)} className="block w-full py-0.5 text-left">
              {allShops ? (
                shops.map((s) => (
                  <span key={s} className="block border-b border-line py-0.5 [overflow-wrap:anywhere]">
                    {s}
                  </span>
                ))
              ) : (
                <span className="block min-h-[1lh] truncate underline decoration-line underline-offset-2">
                  {shops.length > 1 && `${shops.length}店・`}
                  {shops[0]}
                </span>
              )}
            </button>
            <p className={`min-h-[1lh] font-bold text-ink ${allShops ? '[overflow-wrap:anywhere]' : 'truncate'}`}>{item.option}</p>
          </div>
        )}
        {item.memo && <p className="text-xs text-sub [overflow-wrap:anywhere]">{item.memo}</p>}

        <div className="mt-1 grid grid-cols-2 gap-1 wide:mt-1.5 wide:gap-1.5" role="group" aria-label="振り分け">
          {(['buy', 'maybe'] as const).map((k) => {
            const on = d === k
            const color = !on ? 'bg-soft' : k === 'buy' ? 'bg-buy text-white' : 'bg-maybe'
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => onDecision(item.id, k)} className={`min-h-11 rounded-lg text-[13px] narrow:rounded-md narrow:text-[11px] font-bold wide:min-h-11 wide:rounded-xl wide:text-sm ${color}`}>
                {SHOWN_LABEL[shownDecision(item, k)]}
              </button>
            )
          })}
        </div>

        {(d || pick.quantity > 1) && (
          <div className="mt-1 flex items-center">
            <button type="button" onClick={() => onQuantity(item.id, -1)} disabled={pick.quantity <= 1} aria-label="個数を減らす" className="h-11 w-8 narrow:w-6 shrink-0 wide:size-11 text-xl font-bold disabled:opacity-25">
              −
            </button>
            <p className="min-w-0 flex-1 whitespace-nowrap text-center text-[13px] narrow:text-xs leading-tight wide:text-sm tabular-nums">
              <output aria-live="polite" className="font-bold">
                {pick.quantity}
              </output>
              個{pick.quantity > 1 && <span className="hidden text-xs text-sub wide:block">{yen(item.price * pick.quantity)}</span>}
            </p>
            <button type="button" onClick={() => onQuantity(item.id, 1)} aria-label="個数を増やす" className="h-11 w-8 narrow:w-6 shrink-0 wide:size-11 text-xl font-bold">
              ＋
            </button>
          </div>
        )}
        {item.source !== 'official' && (
          <button type="button" onClick={() => onEdit(item)} aria-label={`${item.name}を編集`} className="mt-1 min-h-9 w-full text-xs text-sub underline underline-offset-2">
            編集
          </button>
        )}
      </div>
    </article>
  )
}

export const GoodsCard = memo(GoodsCardBase)
