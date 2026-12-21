import { type Category } from './category'

export type Decision = 'buy' | 'maybe'
export type Park = 'TDL' | 'TDS' | '共通' | ''
export type Source = 'official' | 'imported' | 'manual'

export interface Goods {
  id: string
  name: string
  price: number
  imageUrl: string
  officialUrl: string
  saleStatus: 'onsale' | 'upcoming'
  releaseDate: string
  park: Park
  series: string
  isNew?: boolean
  firstSeen?: string
  removedAt?: string
  memo?: string
  /** フードのときだけ付く。付いていなければグッズ */
  kind?: 'food'
  /** 値段が複数あるメニューの区別（例：単品、コーヒー付き） */
  option?: string
  /** 販売店舗 */
  shops?: string[]
  /** 販売終了日（すべての店舗で終わる日）。決まっていなければ空 */
  endDate?: string
  source: Source
  /** 最後に変更した時刻（ミリ秒）。端末間同期で新しい方を残すのに使う */
  t?: number
}

export interface Announcement {
  title: string
  url: string
  releaseDate: string
  park: Park
}

export interface GoodsFile {
  updatedAt: string | null
  items: Omit<Goods, 'source'>[]
  announcements: Announcement[]
}

/** public/data/food.json（形は goods.json と同じ。グッズの自動取得で消えないよう別ファイル） */
export type FoodFile = Omit<GoodsFile, 'announcements'>

export interface Pick {
  decision?: Decision
  quantity: number
  /** 最後に変更した時刻（ミリ秒） */
  t?: number
}

/** 当日プランに入れたかどうか。外したことも同期できるよう、外しても on: false で残す */
export interface PlanEntry {
  on: boolean
  t: number
}
/** 「日付/パーク」（2027-01-12/TDL） → 商品ID → 入れたかどうか */
export type Plans = Record<string, Record<string, PlanEntry>>

/** localStorage に保存するユーザーデータ（JSONバックアップ・端末間同期もこの形） */
export interface UserData {
  app: 'tdr-goods-list'
  version: 1
  picks: Record<string, Pick>
  plans: Plans
  imported: Goods[]
  manual: Goods[]
  /** 削除した商品ID → 削除した時刻。同期で別端末から復活しないようにする */
  deleted: Record<string, number>
  importedAt?: string
}

/** ブックマークレットが作る取り込みデータ */
export interface ImportPayload {
  type: 'tdr-goods-import'
  version: 1
  page: string
  title: string
  items: Partial<Goods>[]
}

/** 画面での振り分け。保存は buy / maybe の2つで、buy のうち料理や飲み物だけを「食べる」と呼ぶ */
export type Shown = Decision | 'eat'
export const SHOWN_LABEL: Record<Shown, string> = { eat: '食べる', buy: '買う', maybe: '検討' }
/** スーベニアだけの商品（カップ・ランチケースなど）は「買う」。「〜スーベニアケース付き」は中身が食べ物なので「食べる」 */
export function shownDecision(g: { name: string; kind?: 'food' }, d: Decision): Shown {
  if (d === 'maybe' || g.kind !== 'food') return d
  return /スーベニア/.test(g.name) && !/付き/.test(g.name) ? 'buy' : 'eat'
}
export const OFFICIAL_ORIGIN = 'https://www.tokyodisneyresort.jp'

const USER_KEY = 'tdrGoods.user.v1'
const FILTER_KEY = 'tdrGoods.filters.v1'

export const yen = (n: number) => '¥' + Math.round(n || 0).toLocaleString('ja-JP')
/** 2027-01-14 → 1/14 */
export const monthDay = (d: string) => d.split('-').slice(1).map(Number).join('/')
export const slashDate = (d: string) => d.replace(/-/g, '/')

/** 端末の現地日付（YYYY-MM-DD） */
export function today(): string {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '未取得'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '未取得'
  return d.toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** 画像の表示用URL。goods.json の相対パス（images/xxx.jpg）は GitHub Pages の base を付ける */
export function imageSrc(url: string): string {
  if (!url) return ''
  if (/^(https?:|data:|blob:)/.test(url)) return url
  return import.meta.env.BASE_URL + url.replace(/^\//, '')
}

/** 販売が終わったもの（公式から消えた、または販売終了日を過ぎた） */
export const isEnded = (g: Goods) => !!g.removedAt || (!!g.endDate && g.endDate < today())

/** 写真の角に出す札。販売中が大半なので、発売前・もうすぐ終わる・終わったときだけ出す */
export function statusLabel(g: Goods): string {
  if (g.removedAt) return '掲載終了'
  if (isEnded(g)) return '販売終了'
  if (g.saleStatus === 'upcoming') return g.releaseDate ? `${monthDay(g.releaseDate)} 発売` : '発売予定'
  if (g.endDate && (Date.parse(g.endDate) - Date.parse(today())) / 86400000 <= 14) return `${monthDay(g.endDate)}まで`
  return ''
}

const PARKS: Park[] = ['TDL', 'TDS', '共通', '']

/** 外部から来たデータ（取り込み・インポート）を安全な形にそろえる */
export function normalizeGoods(o: Partial<Goods> & Record<string, unknown>, source: Source): Goods | null {
  const name = String(o.name ?? '').replace(/\s+/g, ' ').trim()
  if (!name) return null
  const price = Math.max(0, Math.round(Number(String(o.price ?? 0).replace(/[^\d.]/g, '')) || 0))
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.releaseDate ?? '')) ? String(o.releaseDate) : ''
  const img = String(o.imageUrl ?? '')
  const safeImg = /^(https:\/\/|data:image\/|images\/)/.test(img) ? img : ''
  const url = String(o.officialUrl ?? '')
  return {
    id: String(o.id ?? '').trim() || `manual_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    price,
    imageUrl: safeImg,
    officialUrl: /^https:\/\//.test(url) ? url : '',
    saleStatus: date ? (date > today() ? 'upcoming' : 'onsale') : o.saleStatus === 'upcoming' ? 'upcoming' : 'onsale',
    releaseDate: date,
    park: PARKS.includes(o.park as Park) ? (o.park as Park) : '',
    series: String(o.series ?? '').trim(),
    isNew: !!o.isNew,
    firstSeen: /^\d{4}-\d{2}-\d{2}$/.test(String(o.firstSeen ?? '')) ? String(o.firstSeen) : today(),
    removedAt: o.removedAt ? String(o.removedAt) : undefined,
    memo: o.memo ? String(o.memo) : undefined,
    ...(o.kind === 'food' || String(o.id ?? '').startsWith('food_')
      ? {
          kind: 'food' as const,
          option: String(o.option ?? '').trim(),
          shops: Array.isArray(o.shops) ? o.shops.map((s) => String(s).trim()).filter(Boolean) : [],
          endDate: /^\d{4}-\d{2}-\d{2}$/.test(String(o.endDate ?? '')) ? String(o.endDate) : '',
        }
      : {}),
    source,
    t: stamp(o.t),
  }
}

const stamp = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

export function emptyUserData(): UserData {
  return { app: 'tdr-goods-list', version: 1, picks: {}, plans: {}, imported: [], manual: [], deleted: {} }
}

/**
 * 2つのユーザーデータを合わせる（端末間同期用）。
 * 振り分け・個数は商品ごとに、当日プランは日付と商品ごとに、商品は ID ごとに、変更時刻 t が新しい方を残す。
 * 削除した商品は、削除時刻より後に変更されていなければ消えたままにする。
 */
export function mergeUserData(a: UserData, b: UserData): UserData {
  const deleted: Record<string, number> = { ...a.deleted }
  for (const [id, t] of Object.entries(b.deleted)) deleted[id] = Math.max(deleted[id] ?? 0, t)

  const picks: Record<string, Pick> = { ...a.picks }
  for (const [id, p] of Object.entries(b.picks)) {
    const cur = picks[id]
    if (!cur || (p.t ?? 0) > (cur.t ?? 0)) picks[id] = p
  }

  const plans: Plans = { ...a.plans }
  for (const [key, entries] of Object.entries(b.plans)) {
    const cur = (plans[key] = { ...plans[key] })
    for (const [id, e] of Object.entries(entries)) if (!cur[id] || e.t > cur[id].t) cur[id] = e
  }

  const list = (x: Goods[], y: Goods[]) => {
    const m = new Map(x.map((g) => [g.id, g]))
    for (const g of y) {
      const cur = m.get(g.id)
      if (!cur || (g.t ?? 0) > (cur.t ?? 0)) m.set(g.id, g)
    }
    return [...m.values()].filter((g) => !((deleted[g.id] ?? 0) >= (g.t ?? 0) && deleted[g.id] !== undefined))
  }

  const importedAt = [a.importedAt, b.importedAt].filter(Boolean).sort().pop()
  return { app: 'tdr-goods-list', version: 1, picks, plans, imported: list(a.imported, b.imported), manual: list(a.manual, b.manual), deleted, importedAt }
}

/**
 * 「元に戻す」やバックアップの置き換えで、データを丸ごと差し替えるときに使う。
 * 差し替え後の内容がほかの端末より新しい扱いになるよう時刻を付け直し、
 * 差し替えで消える商品は削除扱いにする。
 */
export function replaceStamped(next: UserData, current: UserData): UserData {
  const now = Date.now()
  const keep = new Set([...next.imported, ...next.manual].map((g) => g.id))
  const deleted: Record<string, number> = { ...current.deleted, ...next.deleted }
  for (const g of [...current.imported, ...current.manual]) if (!keep.has(g.id)) deleted[g.id] = now
  for (const id of keep) delete deleted[id]
  const picks: Record<string, Pick> = {}
  for (const id of new Set([...Object.keys(current.picks), ...Object.keys(next.picks)])) {
    picks[id] = { ...(next.picks[id] ?? { quantity: 1 }), t: now }
  }
  const plans: Plans = {}
  for (const key of new Set([...Object.keys(current.plans), ...Object.keys(next.plans)])) {
    plans[key] = {}
    for (const id of new Set([...Object.keys(current.plans[key] ?? {}), ...Object.keys(next.plans[key] ?? {})])) plans[key][id] = { on: !!next.plans[key]?.[id]?.on, t: now }
  }
  return {
    ...next,
    picks,
    plans,
    imported: next.imported.map((g) => ({ ...g, t: now + 1 })),
    manual: next.manual.map((g) => ({ ...g, t: now + 1 })),
    deleted,
  }
}

export function parseUserData(raw: unknown): UserData {
  const d = emptyUserData()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Partial<UserData>
  if (r.picks && typeof r.picks === 'object') {
    for (const [id, p] of Object.entries(r.picks)) {
      const q = Math.max(1, Math.floor(Number((p as Pick)?.quantity) || 1))
      const dec = (p as Pick)?.decision
      d.picks[id] = { quantity: q, decision: dec === 'buy' || dec === 'maybe' ? dec : undefined, t: stamp((p as Pick)?.t) }
    }
  }
  if (r.plans && typeof r.plans === 'object') {
    for (const [key, entries] of Object.entries(r.plans)) {
      if (!/^\d{4}-\d{2}-\d{2}\/(TDL|TDS)$/.test(key) || !entries || typeof entries !== 'object') continue
      d.plans[key] = {}
      for (const [id, e] of Object.entries(entries)) d.plans[key][id] = { on: e?.on === true, t: stamp(e?.t) }
    }
  }
  if (r.deleted && typeof r.deleted === 'object') {
    for (const [id, t] of Object.entries(r.deleted)) if (stamp(t)) d.deleted[id] = stamp(t)
  }
  d.imported = (Array.isArray(r.imported) ? r.imported : []).map((g) => normalizeGoods(g as Goods & Record<string, unknown>, 'imported')).filter((g): g is Goods => !!g)
  d.manual = (Array.isArray(r.manual) ? r.manual : []).map((g) => normalizeGoods(g as Goods & Record<string, unknown>, 'manual')).filter((g): g is Goods => !!g)
  d.importedAt = typeof r.importedAt === 'string' ? r.importedAt : undefined
  return d
}

export function loadUserData(): UserData {
  try {
    const s = localStorage.getItem(USER_KEY)
    return s ? parseUserData(JSON.parse(s)) : emptyUserData()
  } catch {
    return emptyUserData()
  }
}

export function saveUserData(d: UserData): boolean {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(d))
    return true
  } catch {
    return false
  }
}

export interface Filters {
  kind: 'goods' | 'food'
  decision: 'all' | Shown | 'none'
  sale: 'all' | 'onsale' | 'upcoming'
  /** all / TDL / TDS / 「TDL/エリア名」（area.ts） */
  park: string
  /** お店の名前。all なら絞り込まない */
  shop: string
  category: 'all' | Category
  q: string
  sort: 'new' | 'priceDesc' | 'priceAsc'
  /** スマホで横に並べる数（パソコンは画面の幅で決まる） */
  cols: 2 | 3 | 4
  /** 「当日プラン」の画面を開いているか（中身はフード） */
  day: boolean
  /** 行く日（YYYY-MM-DD）。空なら今日 */
  visitDate: string
  visitPark: 'TDL' | 'TDS'
}
export const defaultFilters: Filters = { kind: 'goods', decision: 'all', sale: 'all', park: 'all', shop: 'all', category: 'all', q: '', sort: 'new', cols: 3, day: false, visitDate: '', visitPark: 'TDL' }

/** パークの絞り込み：ランドならランド＋共通、シーならシー＋共通。パーク不明の商品はどちらにも出す */
export function matchPark(p: Park, f: string) {
  return f === 'all' || !p || p === '共通' || p === f.split('/')[0]
}
export const PARK_LABEL: Record<Park, string> = { TDL: 'ランド', TDS: 'シー', 共通: 'ランド・シー', '': '' }

export function loadFilters(): Filters {
  try {
    const f: Filters = { ...defaultFilters, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') }
    // 以前あった「両方」を選んだまま保存されていたら、グッズに戻す
    if (f.visitDate && f.visitDate < today()) f.visitDate = ''
    return f.kind === 'food' ? f : { ...f, kind: 'goods', day: false }
  } catch {
    return defaultFilters
  }
}
export function saveFilters(f: Filters) {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(f))
  } catch {
    /* 保存できなくても動作は続ける */
  }
}

/** 画像ファイルを縮小して data URL にする（localStorage を圧迫しないよう 480px・JPEG） */
export function resizeImage(file: File, size = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('decode'))
      img.onload = () => {
        const s = Math.min(1, size / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * s)
        c.height = Math.round(img.height * s)
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL('image/jpeg', 0.82))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function isImportPayload(x: unknown): x is ImportPayload {
  return !!x && typeof x === 'object' && (x as ImportPayload).type === 'tdr-goods-import' && Array.isArray((x as ImportPayload).items)
}
