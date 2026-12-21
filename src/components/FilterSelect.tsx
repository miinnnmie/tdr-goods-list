export type Option = [value: string, text: string, count?: number]
/** 見た目は小さな文字、実体は標準の選択欄（iPhone で画面が拡大しないよう、選択欄自体は16px） */
export function FilterSelect({ id, label, value, onChange, options, groups = [], narrow = false }: { id: string; label: string; value: string; onChange: (v: string) => void; options: Option[]; groups?: { label: string; options: Option[] }[]; narrow?: boolean }) {
  const item = ([v, t, n]: Option) => (
    <option key={v} value={v}>
      {t}
      {n !== undefined && `（${n}）`}
    </option>
  )
  const current = [...options, ...groups.flatMap((g) => g.options)].find(([v]) => v === value)?.[1]
  const on = value !== options[0][0]
  return (
    <span className="relative flex min-h-11 shrink-0 items-center gap-1 rounded-lg text-sm focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-maybe">
      <span className={`max-w-28 truncate sm:max-w-none ${on ? 'font-bold text-buy' : ''}`}>
        {(() => {
          const t = on || id.endsWith('sort') ? (current ?? '') : label
          // 長いお店の名前は、スマホでは先頭の数文字だけ（文字の途中で切れて隙間ができないよう、文字数で切る）
          if (!narrow || t.length <= 6) return t
          return (
            <>
              <span className="sm:hidden">{t.slice(0, 5)}…</span>
              <span className="hidden sm:inline">{t}</span>
            </>
          )
        })()}
      </span>
      <svg viewBox="0 0 10 6" className="w-2" fill="currentColor" aria-hidden="true">
        <path d="M0 0h10L5 6z" />
      </svg>
      <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full cursor-pointer text-base opacity-0">
        {options.map(item)}
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map(item)}
          </optgroup>
        ))}
      </select>
    </span>
  )
}
