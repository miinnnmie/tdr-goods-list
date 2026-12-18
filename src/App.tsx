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
  slashDate,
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
  const showAnnouncements = announcements.length > 0 && filters.sale !== 'onsale' && filters.decision === 'all' && !filters.q

  return (
    <div className="min-h-dvh pb-28">
      <header className="bg-buy text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-3 px-3 pb-4 pt-[max(16px,env(safe-area-inset-top))] sm:px-4">
          <h1 className="min-w-[230px] flex-1 text-[26px] font-extrabold leading-tight sm:text-4xl">
            パークグッズ買い物リスト
            <small className="mt-1 block text-sm font-normal opacity-90">東京ディズニーリゾートの販売中・発売予定グッズを振り分けて予算を確認</small>
          </h1>
          <nav className="flex flex-wrap gap-2" aria-label="データ">
            <button type="button" onClick={() => openData('import')} className="min-h-11 rounded-full bg-maybe px-4 text-sm font-bold text-ink">
              公式サイトから取り込み
            </button>
            {ACTIONS_URL && (
              <a href={ACTIONS_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full border-2 border-white px-4 text-sm font-bold">
                データを手動更新する
              </a>
            )}
            <button type="button" onClick={() => openData('sync')} className="min-h-11 rounded-full border-2 border-white/70 px-4 text-sm font-bold">
              {syncCfg ? '同期中' : '端末間の同期'}
            </button>
            <button type="button" onClick={() => openData('backup')} className="min-h-11 rounded-full border-2 border-white/70 px-4 text-sm font-bold">
              バックアップ
            </button>
          </nav>
        </div>
      </header>

      <Summary totals={totals} updatedAt={updatedAt} importedAt={user.importedAt} active={filters.decision}
        onPick={(d) => setF('decision', filters.decision === d ? 'all' : d)}
        sync={sync}
        onSyncClick={() => openData('sync')}
      />

      <main className="mx-auto max-w-6xl px-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2 pt-4">
          <label className="relative min-w-[220px] flex-[1_1_260px]">
            <span className="sr-only">キーワード検索</span>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-sub" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input id="q" type="search" value={filters.q} onChange={(e) => setF('q', e.target.value)} placeholder="商品名・シリーズ名で検索" className="min-h-11 w-full rounded-full border-2 border-line pl-10 pr-4 text-base" />
          </label>
          <select id="park" aria-label="パーク" value={filters.park} onChange={(e) => setF('park', e.target.value as Filters['park'])} className="min-h-11 flex-1 rounded-full border-2 border-line bg-white px-3 text-base sm:flex-none">
            <option value="all">パーク：すべて</option>
            <option value="TDL">ランドで買える</option>
            <option value="TDS">シーで買える</option>
          </select>
          <select id="sale" aria-label="販売状況" value={filters.sale} onChange={(e) => setF('sale', e.target.value as Filters['sale'])} className="min-h-11 flex-1 rounded-full border-2 border-line bg-white px-3 text-base sm:flex-none">
            <option value="all">販売状況：すべて</option>
            <option value="onsale">販売中</option>
            <option value="upcoming">発売予定</option>
          </select>
          <select id="sort" aria-label="並び替え" value={filters.sort} onChange={(e) => setF('sort', e.target.value as Filters['sort'])} className="min-h-11 flex-1 rounded-full border-2 border-line bg-white px-3 text-base sm:flex-none">
            <option value="new">新着・発売日順</option>
            <option value="priceDesc">価格が高い順</option>
            <option value="priceAsc">価格が安い順</option>
          </select>
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto py-3" role="group" aria-label="振り分けで絞り込み">
          {(Object.keys(chipLabels) as Filters['decision'][]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={filters.decision === k}
              onClick={() => setF('decision', k)}
              className={`min-h-10 shrink-0 rounded-full border-2 px-4 text-sm font-bold ${filters.decision === k ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}
            >
              {chipLabels[k]}
              <span className="ml-1 font-normal opacity-70">{chipCounts[k]}</span>
            </button>
          ))}
        </div>

        {showAnnouncements && (
          <section className="mb-4 rounded-2xl bg-maybe-soft p-3" aria-labelledby="ann-h">
            <h2 id="ann-h" className="text-sm font-extrabold">
              発売予定のお知らせ <span className="font-normal text-sub">（商品の詳細は公式サイトで発売前に公開されます）</span>
            </h2>
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {announcements.filter((a) => matchPark(a.park, filters.park)).map((a) => (
                <li key={a.url}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm">
                    <span className="shrink-0 rounded-full bg-maybe px-2 py-0.5 text-xs font-bold">{slashDate(a.releaseDate)}</span>
                    <span className="[overflow-wrap:anywhere]">{a.title}</span>
                    {a.park && <span className="ml-auto shrink-0 text-xs text-sub">{PARK_LABEL[a.park]}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="pb-2 text-xs text-sub">
          {visible.length}件を表示中（表示中の合計 {yen(visibleSum)}）
        </p>

        {all.length === 0 ? (
          <div className="grid justify-items-center gap-3 rounded-3xl bg-soft px-4 py-12 text-center">
            <p className="text-lg font-extrabold">まだグッズがありません</p>
            <p className="max-w-md text-sm text-sub">
              {loadError ? '商品データ（goods.json）を読み込めませんでした。' : '自動取得のデータがまだないか、取得できていません。'}
              公式サイトのグッズページからブックマークレットで取り込むか、手動で追加してください。
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={btn.primary} onClick={() => openData('import')}>
                公式サイトから取り込み
              </button>
              <button type="button" className={btn.outline} onClick={() => setEditing({ open: true, item: null })}>
                手動で追加
              </button>
            </div>
          </div>
        ) : visible.length === 0 ? (
          <p className="py-16 text-center text-sub">条件に合うグッズがありません。</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {visible.map((g) => (
              <GoodsCard key={g.id} item={g} pick={pickOf(g.id)} onDecision={onDecision} onQuantity={onQuantity} onEdit={onEdit} />
            ))}
          </div>
        )}
        <p className="mt-8 text-xs text-sub">
          商品情報・画像の出典：東京ディズニーリゾート公式サイト。価格・発売日は変更されることがあります。最新情報は公式サイト・アプリでご確認ください。本アプリは個人用の非公式ツールです。
        </p>
      </main>

      <button
        type="button"
        onClick={() => setEditing({ open: true, item: null })}
        aria-label="グッズを手動で追加"
        className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-4 z-30 grid size-14 place-items-center rounded-full bg-buy text-3xl font-bold text-white shadow-lg"
      >
        ＋
      </button>

      {toast && (
        <div role="status" className="fixed bottom-[max(84px,calc(env(safe-area-inset-bottom)+68px))] left-1/2 z-40 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-sm text-white shadow-xl">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="min-h-9 shrink-0 rounded-full bg-maybe px-4 font-bold text-ink"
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
