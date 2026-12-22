import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AREAS, areasOf, isPlace, matchPlace, shopsOf, type AreaFile } from './area'
import { CATEGORIES, FOOD_CATEGORIES, categoryOf } from './category'
import { CategoryMenu } from './components/CategoryMenu'
import { DataDialog, type DataTab } from './components/DataDialog'
import { DayPlan } from './components/DayPlan'
import { FilterSelect, type Option } from './components/FilterSelect'
import { GoodsCard } from './components/GoodsCard'
import { ItemDialog } from './components/ItemDialog'
import { btn } from './components/Modal'
import { Summary, TotalBar, type Totals } from './components/Summary'
import type { HoursFile } from './hours'
import type { SouvenirFile } from './souvenir'
import {
  emptyUserData,
  formatDateTime,
  isEnded,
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
  shownDecision,
  slashDate,
  today,
  yen,
  type Announcement,
  type Decision,
  type Filters,
  type FoodFile,
  type Goods,
  type GoodsFile,
  type ImportPayload,
  type UserData,
} from './lib'
import { matchWords, searchWords } from './search'
import { SyncError, connect, loadSyncConfig, pull, push, saveSyncConfig, type SyncConfig } from './sync'

export interface SyncState {
  status: 'off' | 'syncing' | 'ok' | 'error'
  at?: string
  error?: string
}

const ALLOWED_ORIGINS = ['https://www.tokyodisneyresort.jp', 'https://tokyodisneyresort.jp']
// #import 付きで開かれたかどうか（読み込み時に一度だけ判定）。ブックマークレットからの受け取りと、
// メニューに出していない「取り込み」画面を開くのに使う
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
  const [food, setFood] = useState<Goods[]>([])
  const [foodUpdatedAt, setFoodUpdatedAt] = useState<string | null>(null)
  const [areaFile, setAreaFile] = useState<AreaFile>({ shops: {}, goods: {} })
  const [hours, setHours] = useState<HoursFile | null | 'error'>(null)
  const [souvenirs, setSouvenirs] = useState<SouvenirFile | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [user, setUser] = useState<UserData>(() => loadUserData())
  const [filters, setFilters] = useState<Filters>(() => {
    const f = loadFilters()
    return isPlace(f.park) ? f : { ...f, park: 'all' }
  })
  const [editing, setEditing] = useState<{ open: boolean; item: Goods | null }>({ open: false, item: null })
  const [dataOpen, setDataOpen] = useState(OPENED_FOR_IMPORT)
  const [dataTab, setDataTab] = useState<DataTab>('import')
  const [catOpen, setCatOpen] = useState(false)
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
    fetch(`${import.meta.env.BASE_URL}data/food.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: FoodFile) => {
        setFood((d.items ?? []).map((g) => normalizeGoods({ ...g }, 'official')).filter((g): g is Goods => !!g))
        setFoodUpdatedAt(d.updatedAt ?? null)
      })
      .catch(() => setLoadError(true))
    fetch(`${import.meta.env.BASE_URL}data/areas.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: AreaFile) => setAreaFile({ shops: d.shops ?? {}, goods: d.goods ?? {}, chars: d.chars ?? {} }))
      .catch(() => {
        /* 読めなくても、エリア以外の絞り込みは使える */
      })
    fetch(`${import.meta.env.BASE_URL}data/hours.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: HoursFile) => setHours(d))
      .catch(() => setHours('error'))
    fetch(`${import.meta.env.BASE_URL}data/souvenirs.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: SouvenirFile) => setSouvenirs(d))
      .catch(() => {
        /* 読めなくても、対象フードが出ないだけ */
      })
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
    const imported = new Map(user.imported.map((g) => [g.id, g]))
    const listed = [...official, ...food]
    const ids = new Set(listed.map((g) => g.id))
    const base = listed.map((g) => {
      const mine = imported.get(g.id)
      const since = Date.parse((g.kind === 'food' ? foodUpdatedAt : updatedAt) ?? '') || 0
      return mine && (mine.t ?? 0) > since ? mine : g
    })
    return [...base, ...user.imported.filter((g) => !ids.has(g.id)), ...user.manual]
  }, [official, updatedAt, food, foodUpdatedAt, user.imported, user.manual])

  /** 上のタブ（グッズ / フード）で選んでいる分。合計や件数もこの中で数える */
  const inKind = useMemo(() => all.filter((g) => (g.kind === 'food') === (filters.kind === 'food')), [all, filters.kind])
  /** 左のメニューに出す種類。1件もない種類は出さない */
  const categories = useMemo(() => {
    const n = new Map<string, number>()
    for (const g of inKind) n.set(categoryOf(g), (n.get(categoryOf(g)) ?? 0) + 1)
    const list: { key: Filters['category']; label: string; count: number }[] = (filters.kind === 'food' ? FOOD_CATEGORIES : CATEGORIES).map(([key, label]) => ({ key, label, count: n.get(key) ?? 0 }))
    return [{ key: 'all' as const, label: 'すべて', count: inKind.length }, ...list.filter((c) => c.count || c.key === filters.category)]
  }, [inKind, filters.kind, filters.category])

  const areaCounts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const g of inKind) for (const a of areasOf(g, areaFile)) m[a] = (m[a] ?? 0) + 1
    return m
  }, [inKind, areaFile])

  /** お店の絞り込みの選択肢：選んでいるパーク・エリアにあるお店を、エリアごとにまとめる（件数はそのお店の商品の数） */
  const shopGroups = useMemo(() => {
    const n = new Map<string, number>()
    for (const g of inKind) if (matchPlace(g, filters.park, areaFile)) for (const s of new Set(shopsOf(g, areaFile))) n.set(s, (n.get(s) ?? 0) + 1)
    if (filters.shop !== 'all' && !n.has(filters.shop)) n.set(filters.shop, 0)
    const parks = filters.park === 'all' ? (['TDL', 'TDS'] as const) : ([filters.park.split('/')[0]] as ('TDL' | 'TDS')[])
    const groups = parks.flatMap((p) =>
      AREAS[p]
        .filter((a) => !filters.park.includes('/') || filters.park === `${p}/${a}`)
        .map((a) => ({ label: a, key: `${p}/${a}`, options: [] as Option[] })),
    )
    const other = { label: 'その他', key: '', options: [] as Option[] }
    for (const [s, c] of [...n].sort((a, b) => a[0].localeCompare(b[0], 'ja'))) {
      const home = groups.find((g) => areaFile.shops[s]?.includes(g.key))
      // ほかのエリア・パークのお店（同じ商品を売っている別の店）は出さない
      const elsewhere = !home && !!areaFile.shops[s]?.length
      if (home || s === filters.shop) (home ?? other).options.push([s, s, c])
      else if (!elsewhere && !filters.park.includes('/')) other.options.push([s, s, c])
    }
    return [...groups, other].filter((g) => g.options.length)
  }, [inKind, filters.park, filters.shop, areaFile])

  const pickOf = useCallback((id: string) => user.picks[id] ?? { quantity: 1 }, [user.picks])

  const totals = useMemo<Totals>(() => {
    const t: Totals = { eat: { count: 0, qty: 0, sum: 0 }, buy: { count: 0, qty: 0, sum: 0 }, maybe: { count: 0, qty: 0, sum: 0 }, none: 0 }
    for (const g of inKind) {
      const p = pickOf(g.id)
      if (p.decision) {
        const x = t[shownDecision(g, p.decision)]
        x.count++
        x.qty += p.quantity
        x.sum += g.price * p.quantity
      } else t.none++
    }
    return t
  }, [inKind, pickOf])

  const grandSum = useMemo(() => all.reduce((s, g) => (pickOf(g.id).decision ? s + g.price * pickOf(g.id).quantity : s), 0), [all, pickOf])

  const visible = useMemo(() => {
    const words = searchWords(filters.q)
    const list = inKind.filter((g) => {
      const p = pickOf(g.id).decision
      const d = p && shownDecision(g, p)
      if (filters.decision === 'none' ? d : filters.decision !== 'all' && d !== filters.decision) return false
      if (filters.sale !== 'all' && (g.saleStatus !== filters.sale || isEnded(g))) return false
      if (!matchPlace(g, filters.park, areaFile)) return false
      if (filters.shop !== 'all' && !shopsOf(g, areaFile).includes(filters.shop)) return false
      if (filters.category !== 'all' && categoryOf(g) !== filters.category) return false
      if (words.length && !matchWords(words, [g.name, g.option ?? '', ...(g.shops ?? [])], g.series, areaFile.chars?.[g.id] ?? [])) return false
      return true
    })
    // 販売開始日のないフードは定番メニューなので、新着順では後ろに回す
    const key = (g: Goods) => g.releaseDate || (g.kind === 'food' ? '' : g.firstSeen) || ''
    return list.sort((a, b) => {
      if (filters.sort === 'priceDesc') return b.price - a.price
      if (filters.sort === 'priceAsc') return a.price - b.price
      if (isEnded(a) !== isEnded(b)) return isEnded(a) ? 1 : -1
      return key(b).localeCompare(key(a)) || Number(!!b.isNew) - Number(!!a.isNew)
    })
  }, [inKind, filters, pickOf, areaFile])

  const visitDate = filters.visitDate || today()
  /** 「当日プラン」に並べるもの：「食べる」「買う」にしたフード（検討は入れない）と、その日のプランに入れたもの */
  const dayItems = useMemo(() => {
    const plan = user.plans[`${visitDate}/${filters.visitPark}`]
    return all.filter((g) => g.kind === 'food' && (pickOf(g.id).decision === 'buy' || plan?.[g.id]?.on))
  }, [all, pickOf, user.plans, visitDate, filters.visitPark])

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
  /** 当日プランに入れる・外す */
  const setPlan = (key: string, ids: string[], on: boolean) => {
    const t = Date.now()
    setUser((u) => ({ ...u, plans: { ...u.plans, [key]: { ...u.plans[key], ...Object.fromEntries(ids.map((id) => [id, { on, t }])) } } }))
  }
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
    const officialIds = new Set([...official, ...food].map((g) => g.id))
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

  const syncLabel =
    sync.status === 'syncing' ? '同期中…' : sync.status === 'ok' ? `同期済み ${formatDateTime(sync.at).slice(-5)}` : sync.status === 'error' ? '同期エラー' : ''
  const showAnnouncements = announcements.length > 0 && filters.sale !== 'onsale' && filters.decision === 'all' && !filters.q && filters.kind !== 'food'

  const page = filters.day ? 'day' : filters.kind
  const openPage = (k: 'goods' | 'food' | 'day') => {
    window.scrollTo(0, 0)
    const kind = k === 'day' ? 'food' : k
    setFilters((f) => ({
      ...f,
      day: k === 'day',
      ...(f.kind === kind ? {} : { kind, category: 'all' as const, shop: 'all', decision: f.decision === 'eat' || f.decision === 'buy' ? (kind === 'food' ? ('eat' as const) : ('buy' as const)) : f.decision }),
    }))
  }
  const kindSwitch = (
    <div className="grid grid-cols-3 rounded-xl bg-soft p-1 sm:max-w-sm" role="group" aria-label="画面の切り替え">
      {([['goods', 'グッズ'], ['food', 'フード'], ['day', '当日プラン']] as const).map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={page === k}
          onClick={() => {
            openPage(k)
            // 「当日プラン」には種類の絞り込みがないので、メニューを閉じてすぐ見せる
            if (k === 'day') setCatOpen(false)
          }}
          className={`min-h-10 rounded-lg text-sm ${page === k ? 'bg-white font-bold text-buy shadow-sm' : ''}`}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const settings = (
    <div role="group" aria-labelledby="settings-title" className="mt-3 border-t border-line pt-3 text-base">
      <h2 id="settings-title" className="px-5 pb-1 text-xs text-sub">
        設定
      </h2>
      <div className="flex min-h-12 items-center justify-between px-5 sm:hidden" role="group" aria-label="横に並べる数">
        表示
        <span className="grid grid-cols-3 rounded-lg bg-soft p-1 text-sm">
          {([2, 3, 4] as const).map((n) => (
            <button key={n} type="button" aria-pressed={filters.cols === n} onClick={() => setF('cols', n)} className={`min-h-9 rounded-md px-3 ${filters.cols === n ? 'bg-white font-bold text-buy shadow-sm' : ''}`}>
              {n}列
            </button>
          ))}
        </span>
      </div>
      {([['sync', '端末間の同期'], ['backup', 'バックアップ']] as const).map(([tab, label]) => (
        <button
          key={tab}
          type="button"
          onClick={() => {
            setCatOpen(false)
            openData(tab)
          }}
          className="flex min-h-12 w-full items-center px-5 text-left"
        >
          {label}
        </button>
      ))}
    </div>
  )

  return (
    <div className="min-h-dvh pb-[calc(80px+env(safe-area-inset-bottom))]">
      {/* スクロールしても上に残す（横向きのスマホなど、画面が低いときは商品が隠れるので残さない） */}
      <div className="sticky top-0 z-30 bg-white [@media(height<30rem)]:static">
        <header className="mx-auto flex max-w-6xl items-center gap-3.5 px-3 pb-2 pt-[max(10px,env(safe-area-inset-top))] sm:px-4">
          <h1 className="sr-only">パークメモ</h1>
          <button type="button" aria-label="メニューを開く" aria-haspopup="dialog" onClick={() => setCatOpen(true)} className="-mx-2 grid size-11 shrink-0 place-items-center rounded-lg">
            <svg viewBox="0 0 22 16" className="w-5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M1 1h20M1 8h20M1 15h20" />
            </svg>
          </button>
          {filters.day ? (
            <h2 className="flex min-h-11 items-center text-base font-bold">当日プラン</h2>
          ) : (
            <>
              <label className="min-w-0 flex-1">
                <span className="sr-only">キーワード検索</span>
                <input id="q" type="search" value={filters.q} onChange={(e) => setF('q', e.target.value)} placeholder={filters.kind === 'goods' ? '名前・キャラでさがす' : '名前・お店でさがす'} className="min-h-11 w-full rounded-xl bg-soft px-3 text-base placeholder:text-sub" />
              </label>
              <FilterSelect
                id="park"
                label="エリア"
                value={filters.park}
                onChange={(v) => setFilters((f) => ({ ...f, park: v, shop: 'all' }))}
                options={[['all', 'すべて'], ['TDL', 'ランド'], ['TDS', 'シー']]}
                groups={([['TDL', 'ランドのエリア'], ['TDS', 'シーのエリア']] as const).map(([p, label]) => ({
                  label,
                  options: AREAS[p].map((a): Option => [`${p}/${a}`, a, areaCounts[`${p}/${a}`] ?? 0]).filter(([v, , n]) => n || v === filters.park),
                }))}
              />
              <FilterSelect id="shop" label="お店" value={filters.shop} onChange={(v) => setF('shop', v)} options={[['all', 'すべて']]} groups={shopGroups} narrow />
            </>
          )}
        </header>

        {!filters.day && <Summary totals={totals} food={filters.kind === 'food'} active={filters.decision} onPick={(d) => setF('decision', filters.decision === d ? 'all' : d)} />}
      </div>

      {filters.day ? (
        <DayPlan
          items={dayItems}
          pickOf={pickOf}
          hours={hours}
          souvenirs={souvenirs}
          areas={areaFile}
          plans={user.plans}
          onPlan={setPlan}
          onClearPlan={(key, ids) => {
            setPlan(key, ids, false)
            showToast({ text: 'プランを消しました', undo: () => setPlan(key, ids, true) })
          }}
          onOpenPlan={(d, p) => setFilters((f) => ({ ...f, visitDate: d, visitPark: p }))}
          date={visitDate}
          park={filters.visitPark}
          onDate={(d) => setF('visitDate', d)}
          onPark={(p) => setF('visitPark', p)}
          onPickFood={() => openPage('food')}
        />
      ) : (
      <main className="mx-auto max-w-6xl px-3 sm:px-4">
        <div className="flex min-h-11 items-center pt-1">
          <h2 className="text-base font-bold">
            {filters.kind === 'food' ? 'フード' : 'グッズ'}
            {filters.category !== 'all' && `：${categories.find((c) => c.key === filters.category)?.label}`}
          </h2>
          {filters.category !== 'all' && (
            <button type="button" onClick={() => setF('category', 'all')} className="ml-1 min-h-11 px-2 text-sm text-sub underline">
              すべてに戻す
            </button>
          )}
          {filters.kind === 'food' && (
            <button type="button" onClick={() => openPage('day')} className="ml-auto min-h-11 text-sm font-bold text-buy underline underline-offset-4">
              当日プラン
            </button>
          )}
        </div>
        <div className="flex items-center gap-4">
          <p className="mr-auto text-xs text-sub">
            {visible.length}件
            {syncLabel && (
              <button type="button" onClick={() => openData('sync')} className={`ml-3 min-h-11 ${sync.status === 'error' ? 'font-bold text-buy underline' : ''}`}>
                {syncLabel}
              </button>
            )}
          </p>
          <FilterSelect id="sale" label="発売時期" value={filters.sale} onChange={(v) => setF('sale', v as Filters['sale'])} options={[['all', 'すべて'], ['onsale', '販売中'], ['upcoming', '発売予定']]} />
          <FilterSelect
            id="decision"
            label="振り分け"
            value={filters.decision}
            onChange={(v) => setF('decision', v as Filters['decision'])}
            options={[['all', 'すべて', inKind.length], ...(filters.kind === 'food' ? [['eat', '食べる', totals.eat.count] as [string, string, number]] : []), ['buy', '買う', totals.buy.count], ['maybe', '検討', totals.maybe.count], ['none', '未分類', totals.none]]}
          />
          <FilterSelect id="sort" label="並び替え" value={filters.sort} onChange={(v) => setF('sort', v as Filters['sort'])} options={[['new', '新着順'], ['priceDesc', '高い順'], ['priceAsc', '安い順']]} />
        </div>

        {showAnnouncements && (
          <section className="mb-4 rounded-2xl bg-maybe-soft p-3" aria-labelledby="ann-h">
            <h2 id="ann-h" className="text-sm font-bold">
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

        {all.length === 0 ? (
          <div className="grid justify-items-center gap-3 rounded-3xl bg-soft px-4 py-12 text-center">
            <p className="text-lg font-bold">まだ商品がありません</p>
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
          <p className="py-16 text-center text-sub">条件に合うものがありません。</p>
        ) : (
          <div data-cols={filters.cols} className="grid grid-cols-3 gap-2 data-[cols='2']:grid-cols-2 data-[cols='2']:gap-2.5 data-[cols='4']:grid-cols-4 data-[cols='4']:gap-1.5 sm:grid-cols-4! sm:gap-4! lg:grid-cols-5!">
            {visible.map((g) => (
              <GoodsCard key={g.id} item={g} pick={pickOf(g.id)} onDecision={onDecision} onQuantity={onQuantity} onEdit={onEdit} />
            ))}
          </div>
        )}
        <p className="mt-8 text-xs text-sub">
          表示中の合計 {yen(visibleSum)}　商品データ更新 {formatDateTime(filters.kind === 'food' ? foodUpdatedAt : updatedAt)}{user.importedAt && `　最終取り込み ${formatDateTime(user.importedAt)}`}
        </p>
        <p className="mt-2 text-xs text-sub">
          価格は税込です。商品情報・画像の出典：東京ディズニーリゾート公式サイト。価格・発売日は変更されることがあります。最新情報は公式サイト・アプリでご確認ください。本アプリは個人用の非公式ツールです。
        </p>
      </main>
      )}

      {!filters.day && <TotalBar totals={totals} grandSum={grandSum} />}

      {toast && (
        <div role="status" className="fixed bottom-[calc(60px+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-sm text-white shadow-xl">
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

      <CategoryMenu
        open={catOpen}
        onClose={() => setCatOpen(false)}
        top={kindSwitch}
        bottom={settings}
        options={filters.day ? [] : categories}
        value={filters.category}
        onPick={(k) => {
          setF('category', k)
          setCatOpen(false)
          window.scrollTo(0, 0)
        }}
      />
      <ItemDialog open={editing.open} item={editing.item} food={filters.kind === 'food'} onClose={() => setEditing({ open: false, item: null })} onSave={saveItem} onDelete={deleteItem} />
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
