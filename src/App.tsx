import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DataDialog, type DataTab } from './components/DataDialog'
import { GoodsCard } from './components/GoodsCard'
import { ItemDialog } from './components/ItemDialog'
import { btn } from './components/Modal'
import { Summary, type Totals } from './components/Summary'
import {
  emptyUserData,
  isImportPayload,
  loadFilters,
  matchPark,
  PARK_LABEL,
  loadUserData,
  mergeUserData,
  normalizeGoods,
  replaceStamped,
  saveFilters,
  saveUserData,
  formatDateTime,
  monthDay,
  today,
  yen,
  type Announcement,
  type Decision,
  type Filters,
  type Goods,
  type GoodsFile,
  type ImportPayload,
  type UserData,
} from './lib'
import { SyncError, connect, loadSyncConfig, pull, push, saveSyncConfig, type SyncConfig } from './sync'

export interface SyncState {
  status: 'off' | 'syncing' | 'ok' | 'error'
  at?: string
  error?: string
}

const ACTIONS_URL = __REPO__ ? `https://github.com/${__REPO__}/actions/workflows/update-goods.yml` : ''
const ALLOWED_ORIGINS = ['https://www.tokyodisneyresort.jp', 'https://tokyodisneyresort.jp']
// ブックマークレットから #import 付きで開かれたかどうか（読み込み時に一度だけ判定）
const OPENED_FOR_IMPORT = location.hash === '#import'
if (OPENED_FOR_IMPORT) history.replaceState(null, '', location.pathname + location.search)

interface Toast {
  text: string
  undo?: () => void
}

export default function App() {
  const [official, setOfficial] = useState<Goods[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [user, setUser] = useState<UserData>(() => loadUserData())
  const [filters, setFilters] = useState<Filters>(() => loadFilters())
  const [editing, setEditing] = useState<{ open: boolean; item: Goods | null }>({ open: false, item: null })
  const [dataOpen, setDataOpen] = useState(false)
  const [dataTab, setDataTab] = useState<DataTab>('import')
  const [pending, setPending] = useState<ImportPayload | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const showToast = useCallback((t: Toast) => {
    setToast(t)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), t.undo ? 7000 : 3500)
  }, [])

  // 公式データ（GitHub Actions が更新する goods.json）
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/goods.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: GoodsFile) => {
        setOfficial((d.items ?? []).map((g) => normalizeGoods({ ...g }, 'official')).filter((g): g is Goods => !!g))
        setAnnouncements((d.announcements ?? []).filter((a) => a.releaseDate >= today()))
        setUpdatedAt(d.updatedAt ?? null)
      })
      .catch(() => setLoadError(true))
  }, [])

  // ユーザーデータは変わるたびに保存
  const firstSave = useRef(true)
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false
      return
    }
    if (!saveUserData(user)) showToast({ text: '端末に保存できませんでした（容量不足の可能性）。写真を減らすか、バックアップを書き出してください。' })
  }, [user, showToast])
  useEffect(() => saveFilters(filters), [filters])

  // ---- 端末間同期（GitHub の非公開 Gist） ----
  const [syncCfg, setSyncCfg] = useState<SyncConfig | null>(() => loadSyncConfig())
  const [sync, setSync] = useState<SyncState>(() => ({ status: loadSyncConfig() ? 'syncing' : 'off' }))
  const userRef = useRef(user)
  userRef.current = user
  const lastSynced = useRef('')
  const busy = useRef(false)
  const again = useRef(false)

  const runSync = useCallback(async (cfg: SyncConfig | null) => {
    if (!cfg) return
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    setSync((s) => ({ ...s, status: 'syncing' }))
    try {
      const local = userRef.current
      const remote = await pull(cfg)
      const merged = remote ? mergeUserData(local, remote) : local
      const mergedJson = JSON.stringify(merged)
      if (!remote || JSON.stringify(remote) !== mergedJson) await push(cfg, merged)
      lastSynced.current = mergedJson
      // 同期中に画面で変更があったら、その変更を消さないよう合わせ直してから反映
      setUser((cur) => (cur === local ? merged : mergeUserData(cur, merged)))
      if (userRef.current !== local) again.current = true
      setSync({ status: 'ok', at: new Date().toISOString() })
    } catch (e) {
      setSync({ status: 'error', error: e instanceof SyncError ? e.message : '同期に失敗しました。' })
    } finally {
      busy.current = false
      if (again.current) {
        again.current = false
        window.setTimeout(() => runSync(cfg), 300)
      }
    }
  }, [])

  // 起動時と、アプリに戻ってきたときに最新を取りに行く
  useEffect(() => {
    if (!syncCfg) return
    runSync(syncCfg)
    const onVisible = () => document.visibilityState === 'visible' && runSync(syncCfg)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [syncCfg, runSync])

  // 画面で変更したら少し待ってから保存
  useEffect(() => {
    if (!syncCfg || JSON.stringify(user) === lastSynced.current) return
    const timer = window.setTimeout(() => runSync(syncCfg), 1500)
    return () => clearTimeout(timer)
  }, [user, syncCfg, runSync])

  const connectSync = async (token: string) => {
    const cfg = await connect(token, userRef.current)
    saveSyncConfig(cfg)
    setSyncCfg(cfg)
    showToast({ text: '同期を始めました。ほかの端末でも同じトークンを登録してください。' })
  }
  const disconnectSync = () => {
    saveSyncConfig(null)
    setSyncCfg(null)
    setSync({ status: 'off' })
    showToast({ text: 'この端末の同期をやめました（データはこの端末に残っています）。' })
  }

  // ブックマークレットからの受け取り（#import で開かれたとき）
  useEffect(() => {
    if (!OPENED_FOR_IMPORT) return
    const onMsg = (e: MessageEvent) => {
      if (!ALLOWED_ORIGINS.includes(e.origin) || !isImportPayload(e.data)) return
      setPending(e.data)
      setDataTab('import')
      setDataOpen(true)
    }
    window.addEventListener('message', onMsg)
    const ping = () => window.opener?.postMessage({ type: 'tdr-goods-ready' }, '*')
    const timers = [0, 600, 1500, 3000].map((ms) => window.setTimeout(ping, ms))
    return () => {
      window.removeEventListener('message', onMsg)
      timers.forEach(clearTimeout)
    }
  }, [])

  const all = useMemo(() => {
    // 同じ商品が両方にあるときは、新しく取り込んだ方を使う
    const since = updatedAt ? Date.parse(updatedAt) : 0
    const imported = new Map(user.imported.map((g) => [g.id, g]))
    const ids = new Set(official.map((g) => g.id))
    const base = official.map((g) => {
      const mine = imported.get(g.id)
      return mine && (mine.t ?? 0) > since ? mine : g
    })
    return [...base, ...user.imported.filter((g) => !ids.has(g.id)), ...user.manual]
  }, [official, updatedAt, user.imported, user.manual])

  const pickOf = useCallback((id: string) => user.picks[id] ?? { quantity: 1 }, [user.picks])

  const totals = useMemo<Totals>(() => {
    const t: Totals = { buy: { count: 0, qty: 0, sum: 0 }, maybe: { count: 0, qty: 0, sum: 0 }, none: 0 }
    for (const g of all) {
      const p = pickOf(g.id)
      if (p.decision) {
        const x = t[p.decision]
        x.count++
        x.qty += p.quantity
        x.sum += g.price * p.quantity
      } else t.none++
    }
    return t
  }, [all, pickOf])

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    const list = all.filter((g) => {
      const d = pickOf(g.id).decision
      if (filters.decision === 'none' ? d : filters.decision !== 'all' && d !== filters.decision) return false
      if (filters.sale !== 'all' && (g.saleStatus !== filters.sale || g.removedAt)) return false
      if (!matchPark(g.park, filters.park)) return false
      if (q && !`${g.name} ${g.series}`.toLowerCase().includes(q)) return false
      return true
    })
    const key = (g: Goods) => g.releaseDate || g.firstSeen || ''
    return list.sort((a, b) => {
      if (filters.sort === 'priceDesc') return b.price - a.price
      if (filters.sort === 'priceAsc') return a.price - b.price
      if (!!a.removedAt !== !!b.removedAt) return a.removedAt ? 1 : -1
      return key(b).localeCompare(key(a)) || Number(!!b.isNew) - Number(!!a.isNew)
    })
  }, [all, filters, pickOf])

  const visibleSum = visible.reduce((s, g) => s + g.price * pickOf(g.id).quantity, 0)

  const onDecision = useCallback((id: string, d: Decision) => {
    setUser((u) => {
      const cur = u.picks[id] ?? { quantity: 1 }
      return { ...u, picks: { ...u.picks, [id]: { ...cur, decision: cur.decision === d ? undefined : d, t: Date.now() } } }
    })
  }, [])
  const onQuantity = useCallback((id: string, delta: number) => {
    setUser((u) => {
      const cur = u.picks[id] ?? { quantity: 1 }
      return { ...u, picks: { ...u.picks, [id]: { ...cur, quantity: Math.max(1, cur.quantity + delta), t: Date.now() } } }
    })
  }, [])
  const onEdit = useCallback((item: Goods) => setEditing({ open: true, item }), [])

  /** 「元に戻す」：以前の状態に、ほかの端末より新しい時刻を付けて戻す */
  const undoTo = (before: UserData) => setUser((cur) => replaceStamped(before, cur))

  const saveItem = (g: Goods) => {
    const item = { ...g, t: Date.now() }
    setUser((u) => {
      const key = item.source === 'imported' ? 'imported' : 'manual'
      const arr = u[key]
      const i = arr.findIndex((x) => x.id === item.id)
      const deleted = { ...u.deleted }
      delete deleted[item.id]
      return { ...u, deleted, [key]: i >= 0 ? arr.map((x) => (x.id === item.id ? item : x)) : [item, ...arr] }
    })
    setEditing({ open: false, item: null })
    showToast({ text: editing.item ? '保存しました' : '追加しました' })
  }

  const deleteItem = (g: Goods) => {
    const before = user
    setUser((u) => ({
      ...u,
      imported: u.imported.filter((x) => x.id !== g.id),
      manual: u.manual.filter((x) => x.id !== g.id),
      deleted: { ...u.deleted, [g.id]: Date.now() },
    }))
    setEditing({ open: false, item: null })
    showToast({ text: `「${g.name}」を削除しました`, undo: () => undoTo(before) })
  }

  const importPayload = (p: ImportPayload) => {
    const before = user
    const now = Date.now()
    const prev = new Map(user.imported.map((g) => [g.id, g]))
    const officialIds = new Set(official.map((g) => g.id))
    const incoming = p.items
      .map((x) => normalizeGoods({ ...x, firstSeen: prev.get(String(x.id))?.firstSeen ?? today(), t: now } as Goods & Record<string, unknown>, 'imported'))
      .filter((g): g is Goods => !!g && !g.id.startsWith('manual_'))
    const added = incoming.filter((g) => !prev.has(g.id) && !officialIds.has(g.id)).length
    setUser((u) => {
      const map = new Map(u.imported.map((g) => [g.id, g]))
      const deleted = { ...u.deleted }
      for (const g of incoming) {
        const old = map.get(g.id)
        // ランドのページとシーのページの両方に載っていた商品は「共通」にする
        const park = !g.park ? (old?.park ?? '') : old?.park && old.park !== g.park ? '共通' : g.park
        map.set(g.id, { ...old, ...g, park, memo: old?.memo ?? g.memo })
        delete deleted[g.id]
      }
      return { ...u, deleted, imported: [...map.values()], importedAt: new Date().toISOString() }
    })
    setPending(null)
    setDataOpen(false)
    showToast({ text: `${incoming.length}件を取り込みました（新規${added}件）`, undo: () => undoTo(before) })
  }

  const restore = (d: UserData, mode: 'merge' | 'replace') => {
    const before = user
    if (mode === 'replace') setUser((cur) => replaceStamped(d, cur))
    else setUser((u) => mergeUserData(u, replaceStamped(d, d))) // バックアップ側を新しい扱いにして上書き
    setDataOpen(false)
    showToast({ text: 'バックアップを読み込みました', undo: () => undoTo(before) })
  }

  const setF = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }))
  const openData = (t: DataTab) => {
    setDataTab(t)
    setDataOpen(true)
  }

  const chipCounts = { all: all.length, buy: totals.buy.count, maybe: totals.maybe.count, none: totals.none }
  const chipLabels: Record<Filters['decision'], string> = { all: 'すべて', buy: '買う', maybe: '迷う', none: '未分類' }
  const shownAnnouncements = filters.sale !== 'onsale' && filters.decision === 'all' && !filters.q ? announcements.filter((a) => matchPark(a.park, filters.park)) : []
  const syncLabel =
    sync.status === 'syncing' ? '同期中…' : sync.status === 'ok' ? `同期ずみ ${formatDateTime(sync.at).slice(-5)}` : sync.status === 'error' ? '同期エラー' : ''

  // 新しい順のときはシリーズごとに見出しを付けて並べる。価格順のときは分けない
  const groups = useMemo<[string | null, Goods[]][]>(() => {
    if (filters.sort !== 'new') return [[null, visible]]
    const m = new Map<string, Goods[]>()
    for (const g of visible) {
      const list = m.get(g.series)
      if (list) list.push(g)
      else m.set(g.series, [g])
    }
    return [...m]
  }, [visible, filters.sort])

  const menuRef = useRef<HTMLDetailsElement>(null)
  const closeMenu = () => {
    if (menuRef.current) menuRef.current.open = false
  }
  useEffect(() => {
    const outside = (e: MouseEvent) => {
      if (menuRef.current?.open && !menuRef.current.contains(e.target as Node)) menuRef.current.open = false
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menuRef.current) menuRef.current.open = false
    }
    document.addEventListener('click', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('click', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [])

  return (
    <div className="min-h-dvh pb-28">
      <header className="mx-auto flex max-w-6xl items-center gap-4 px-4 pb-1 pt-[max(10px,env(safe-area-inset-top))]">
        <h1 className="mr-auto text-lg font-bold">パークグッズ買い物リスト</h1>
        {syncLabel && (
          <button type="button" onClick={() => openData('sync')} className={`min-h-11 text-xs ${sync.status === 'error' ? 'font-bold text-buy underline' : 'text-sub'}`}>
            {syncLabel}
          </button>
        )}
        <details ref={menuRef} className="relative">
          <summary className="flex min-h-11 list-none items-center text-sm font-bold underline underline-offset-4">メニュー</summary>
          <nav aria-label="メニュー" onClick={closeMenu} className="absolute right-0 top-full z-40 grid w-64 divide-y divide-line border border-ink bg-white text-sm [&>*]:flex [&>*]:min-h-12 [&>*]:items-center [&>*]:px-4 [&>*]:text-left">
            <button type="button" onClick={() => setEditing({ open: true, item: null })}>
              グッズを手動で追加
            </button>
            <button type="button" onClick={() => openData('import')}>
              公式サイトから取り込み
            </button>
            <button type="button" onClick={() => openData('sync')}>
              端末間の同期{syncCfg && '（設定ずみ）'}
            </button>
            <button type="button" onClick={() => openData('backup')}>
              バックアップ
            </button>
            {ACTIONS_URL && (
              <a href={ACTIONS_URL} target="_blank" rel="noopener noreferrer">
                データを手動更新する（GitHub）
              </a>
            )}
          </nav>
        </details>
      </header>

      <div className="mx-auto max-w-6xl px-4">
        <div className="grid gap-x-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label>
            <span className="sr-only">キーワード検索</span>
            <input id="q" type="search" value={filters.q} onChange={(e) => setF('q', e.target.value)} placeholder="商品名・シリーズ名でさがす" className="min-h-12 w-full appearance-none rounded-none border-b border-ink bg-transparent text-base placeholder:text-sub" />
          </label>
          <div className="grid grid-cols-3 gap-4 sm:w-[400px]">
            <FilterSelect id="park" label="パーク" value={filters.park} onChange={(v) => setF('park', v as Filters['park'])} options={[['all', '全パーク'], ['TDL', 'ランド'], ['TDS', 'シー']]} />
            <FilterSelect id="sale" label="販売状況" value={filters.sale} onChange={(v) => setF('sale', v as Filters['sale'])} options={[['all', '全時期'], ['onsale', '販売中'], ['upcoming', '発売予定']]} />
            <FilterSelect id="sort" label="並び替え" value={filters.sort} onChange={(v) => setF('sort', v as Filters['sort'])} options={[['new', '新しい順'], ['priceDesc', '高い順'], ['priceAsc', '安い順']]} />
          </div>
        </div>
      </div>

      <div className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl gap-5 px-4" role="group" aria-label="振り分けで絞り込み">
          {(Object.keys(chipLabels) as Filters['decision'][]).map((k) => {
            const on = filters.decision === k
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setF('decision', k)} className={`-mb-px min-h-12 whitespace-nowrap border-b-3 text-sm ${on ? 'border-ink font-bold' : 'border-transparent text-sub'}`}>
                {chipLabels[k]}
                <span className="ml-1 text-xs font-normal tabular-nums">{chipCounts[k]}</span>
              </button>
            )
          })}
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4">
        {shownAnnouncements.length > 0 && (
          <section className="pt-6" aria-labelledby="ann-h">
            <h2 id="ann-h" className="text-base font-bold">
              これから発売
            </h2>
            <ul className="mt-1 divide-y divide-line">
              {shownAnnouncements.map((a) => (
                <li key={a.url}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-baseline gap-3 py-2.5 text-sm hover:underline">
                    <strong className="shrink-0 tabular-nums">{monthDay(a.releaseDate)}</strong>
                    <span className="[overflow-wrap:anywhere]">{a.title}</span>
                    {a.park && <span className="ml-auto shrink-0 text-xs text-sub">{PARK_LABEL[a.park]}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {all.length === 0 ? (
          <div className="py-14">
            <p className="text-base font-bold">まだグッズがありません</p>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-sub">
              {loadError && '商品データ（goods.json）を読み込めませんでした。'}
              公式サイトのグッズページから取り込むか、手動で追加してください。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={btn.primary} onClick={() => openData('import')}>
                公式サイトから取り込み
              </button>
              <button type="button" className={btn.outline} onClick={() => setEditing({ open: true, item: null })}>
                手動で追加
              </button>
            </div>
          </div>
        ) : visible.length === 0 ? (
          <p className="py-14 text-sm text-sub">条件に合うグッズがありません。</p>
        ) : (
          groups.map(([series, items]) => (
            <section key={series ?? 'flat'} className="pt-7">
              {series !== null && (
                <h2 className="mb-3 text-balance text-base font-bold leading-snug [word-break:auto-phrase] [overflow-wrap:anywhere]">
                  {series || 'そのほか'}
                  <span className="ml-2 text-xs font-normal text-sub">{items.length}点</span>
                </h2>
              )}
              <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-4 sm:gap-x-5 lg:grid-cols-5">
                {items.map((g) => (
                  <GoodsCard key={g.id} item={g} pick={pickOf(g.id)} showSeries={series === null} onDecision={onDecision} onQuantity={onQuantity} onEdit={onEdit} />
                ))}
              </div>
            </section>
          ))
        )}

        <footer className="mt-14 border-t border-line pt-4 text-xs leading-relaxed text-sub">
          <p>
            {visible.length}点を表示（合計 {yen(visibleSum)}）　商品データ {formatDateTime(updatedAt)}
            {user.importedAt && `　最終取り込み ${formatDateTime(user.importedAt)}`}
          </p>
          <p className="mt-1">
            価格は税込です。商品情報と画像の出典は東京ディズニーリゾート公式サイトです。価格や発売日は変わることがあるので、最新の情報は公式サイトやアプリで確認してください。個人用の非公式ツールです。
          </p>
        </footer>
      </main>

      <Summary totals={totals} active={filters.decision} onPick={(d) => setF('decision', filters.decision === d ? 'all' : d)} />

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+72px)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-sm bg-ink px-4 py-1 text-sm text-white">
          <span className="flex-1 py-2">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="min-h-11 shrink-0 font-bold underline underline-offset-4"
              onClick={() => {
                toast.undo?.()
                setToast(null)
              }}
            >
              元に戻す
            </button>
          )}
        </div>
      )}

      <ItemDialog open={editing.open} item={editing.item} onClose={() => setEditing({ open: false, item: null })} onSave={saveItem} onDelete={deleteItem} />
      <DataDialog
        open={dataOpen}
        tab={dataTab}
        onTab={setDataTab}
        pending={pending}
        user={user ?? emptyUserData()}
        onClose={() => setDataOpen(false)}
        onImport={importPayload}
        onDiscardPending={() => setPending(null)}
        onRestore={restore}
        syncProps={{ sync, connected: !!syncCfg, onConnect: connectSync, onDisconnect: disconnectSync, onSyncNow: () => runSync(syncCfg) }}
      />
    </div>
  )
}

function FilterSelect({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <span className="relative block">
      <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`min-h-12 w-full appearance-none rounded-none border-b border-line bg-transparent pr-5 text-base ${id !== 'sort' && value !== 'all' ? 'border-ink font-bold' : ''}`}>
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 12 12" className="pointer-events-none absolute right-0.5 top-1/2 size-3 -translate-y-1/2" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="m2 4 4 4 4-4" />
      </svg>
    </span>
  )
}
