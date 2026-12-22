/**
 * 週1回の自動更新：collect.js が集めた「違い」を確かめて、public/data に反映する。
 *
 *   npx tsx scripts/update/apply.ts <SHA-256>          確かめて反映
 *   npx tsx scripts/update/apply.ts <SHA-256> --check  確かめるだけ（書き込まない）
 *
 * データは、Claude の会話の記録に残った「TDRUP:…:END」の行から読む（長い文字を書き写して間違えないため）。
 * おかしなところがあれば何も書き換えずに、エラー（終了コード1）で終わる。
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { AREAS, type AreaFile } from '../../src/area.ts'
import { charsFrom } from './chars.ts'
import type { HoursFile } from '../../src/hours.ts'
import type { SouvenirFile } from '../../src/souvenir.ts'

type Kind = 'goods' | 'food'
type Item = Record<string, unknown> & { id: string; name: string; price: number; releaseDate: string; removedAt?: string }
interface Diff {
  v: 1
  at: string
  seen: Record<string, number>
  add: Record<Kind, Item[]>
  change: Record<Kind, (Partial<Item> & { id: string })[]>
  removed: Record<Kind, string[]>
  goodsShops: Record<string, string[]>
  goodsTags?: Record<string, string[]>
  shops: Record<string, string[]>
  hours?: HoursFile & { standbyOthers?: string[]; standbyRead?: boolean }
  souvenirs?: SouvenirFile
}

const [sha = '', flag] = process.argv.slice(2)
const problems: string[] = []
const fail = (m: string): never => {
  console.error(`中止：${m}\n（public/data は変えていません）`)
  process.exit(1)
}
if (!/^[0-9a-f]{64}$/.test(sha)) fail('SHA-256 を指定してください')

function findDiff(): Diff {
  const root = join(homedir(), '.claude/projects')
  const parts = new Map<string, string>()
  const read = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) read(p)
      else if (/\.(jsonl|txt|json)$/.test(e.name) && Date.now() - statSync(p).mtimeMs < 86400000) {
        for (const m of readFileSync(p, 'utf8').matchAll(/TDRUP:([0-9a-f]{12}):(\d+)\/(\d+):([A-Za-z0-9+/=]+):END/g)) if (m[1] === sha.slice(0, 12)) parts.set(`${m[2]}/${m[3]}`, m[4])
      }
    }
  }
  read(root)
  const n = Number([...parts.keys()][0]?.split('/')[1] ?? 0)
  const b64 = Array.from({ length: n }, (_, i) => parts.get(`${i + 1}/${n}`) ?? '').join('')
  let txt = ''
  try {
    txt = gunzipSync(Buffer.from(b64, 'base64')).toString('utf8')
  } catch {
    /* 下の照合で止まる */
  }
  if (!txt || createHash('sha256').update(txt).digest('hex') !== sha) fail(`集めたデータがそろっていません（${parts.size} / ${n || '?'}）`)
  return JSON.parse(txt) as Diff
}

const file = (n: string) => new URL(`../../public/data/${n}.json`, import.meta.url)
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8'))
const diff = findDiff()
const t = new Date()
const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
const places = new Set(Object.entries(AREAS).flatMap(([p, list]) => list.map((a) => `${p}/${a}`)))
const areas = load('areas') as AreaFile
const result: Record<string, { updatedAt: string; items: Item[] }> = {}
const lines: string[] = []

const IMG = /^https:\/\/media1\.tokyodisneyresort\.jp\//
const DATE = /^(\d{4}-\d{2}-\d{2})?$/
function checkItem(g: Item) {
  if (!g.name || typeof g.name !== 'string') problems.push(`名前がない：${g.id}`)
  if (!Number.isInteger(g.price) || g.price <= 0 || g.price > 1_000_000) problems.push(`値段がおかしい：${g.id} ${g.name} ${g.price}`)
  if (!IMG.test(String(g.imageUrl))) problems.push(`画像がない：${g.id} ${g.name}`)
  if (!DATE.test(String(g.releaseDate)) || !DATE.test(String(g.endDate ?? ''))) problems.push(`日付がおかしい：${g.id} ${g.name}`)
}

// 営業時間やスーベニアだけのデータ（add がない）のときは、商品には触らない
const partOnly = !diff.add
for (const kind of partOnly ? [] : (['goods', 'food'] as const)) {
  const data = load(kind) as { updatedAt: string; items: Item[] }
  const alive = data.items.filter((g) => !g.removedAt).length
  const map = new Map(data.items.map((g) => [g.id, g]))
  const { [kind]: add } = diff.add
  const { [kind]: change } = diff.change
  const { [kind]: removed } = diff.removed
  let priced = 0

  for (const c of change) {
    const g = map.get(c.id)
    if (!g) {
      problems.push(`知らない商品の変更：${c.id}`)
      continue
    }
    if (c.price !== undefined) {
      priced++
      lines.push(`値段　${g.name}　¥${g.price} → ¥${c.price}`)
    }
    if (g.removedAt) lines.push(`再掲載　${g.name}`)
    const { removedAt: _, ...rest } = g
    map.set(c.id, { ...rest, ...c } as Item)
    checkItem(map.get(c.id)!)
  }
  for (const g of add) {
    if (!(kind === 'goods' ? /^\d+$/ : /^food_\d+(_\d+)?$/).test(g.id)) {
      problems.push(`新しい商品の番号がおかしい：${g.id}`)
      continue
    }
    // 前の回の更新がまだ公開されていないと、手元にはもうあることがある。そのときは最初に見つけた日を残す
    const had = map.get(g.id)
    // 発売日も「NEW」もないグッズは前からある定番なので、新着順で先頭に来ないよう、見つけた日を付けない
    const standard = kind === 'goods' && !g.releaseDate && !g.isNew
    const num = g.id.split('_')[kind === 'food' ? 1 : 0]
    const item = { ...g, ...(kind === 'food' ? { kind: 'food' } : {}), officialUrl: `https://www.tokyodisneyresort.jp/${kind}/${num}/`, firstSeen: had?.firstSeen ?? (standard ? '' : today) } as Item
    checkItem(item)
    map.set(g.id, item)
    if (!had) lines.push(`新商品　${g.name}　¥${g.price}`)
  }
  for (const id of removed) {
    const g = map.get(id)
    if (!g) continue
    map.set(id, { ...g, removedAt: today })
    lines.push(`掲載終了　${g.name}`)
  }

  if (priced > alive * 0.2) problems.push(`${kind} の値段が ${priced}件も変わっている`)
  if (removed.length > alive * 0.2) problems.push(`${kind} が ${removed.length}件も掲載終了になっている`)
  if ((diff.seen[kind] ?? 0) < alive * 0.7) problems.push(`${kind} が ${alive}件から ${diff.seen[kind]}件に減っている`)
  if (kind === 'goods') for (const g of map.values()) g.saleStatus = g.releaseDate > today ? 'upcoming' : 'onsale'
  result[kind] = { ...data, updatedAt: diff.at, items: [...map.values()] }
  console.log(`${kind}：新商品 ${add.length}、変更 ${change.length}（うち値段 ${priced}）、掲載終了 ${removed.length}、全部で ${map.size}件`)
}

for (const [name, list] of Object.entries(diff.shops ?? {})) {
  const ok = list.filter((p) => places.has(p))
  if (ok.length < list.length) console.log(`注意：知らないエリア ${name} ${list.filter((p) => !places.has(p)).join('、')}`)
  if (ok.length) areas.shops[name] = ok
}
Object.assign(areas.goods, diff.goodsShops)
const known = new Set([...Object.values(areas.chars ?? {}).flat()])
for (const [id, tags] of Object.entries(diff.goodsTags ?? {})) (areas.chars ??= {})[id] = charsFrom(tags, Object.keys(areas.shops))
const fresh = [...new Set(Object.values(areas.chars ?? {}).flat())].filter((c) => !known.has(c))
if (fresh.length) console.log(`新しいキャラ・作品の名前：${fresh.join('、')}`)

/** 営業時間（hours.json）。おかしければ前のデータを残し、商品の更新は続ける */
function checkHours(h: NonNullable<Diff['hours']>): string {
  const n = Object.keys(h.shops).length
  let before = 0
  try {
    before = Object.keys((load('hours') as HoursFile).shops).length
  } catch {
    /* 初めてのとき */
  }
  if (h.dates.length < 7 || h.dates.some((d, i) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || (i > 0 && Date.parse(d) - Date.parse(h.dates[i - 1]) !== 86400000))) return `日付の並びがおかしい（${h.dates.length}日分）`
  if (h.dates[0] > today || h.dates[h.dates.length - 1] < today) return '今日の日付が入っていない'
  if (n < 60 || n < before * 0.7) return `お店が ${before}店から ${n}店に減っている`
  if (h.times[0] !== '' || h.times.slice(1).some((t) => !/^\d{1,2}:\d\d–\d{1,2}:\d\d( \/ \d{1,2}:\d\d–\d{1,2}:\d\d)*$/.test(t))) return '時間の形がおかしい'
  for (const [name, s] of Object.entries(h.shops)) {
    if (!name || !/^\/td[ls]\/restaurant\/detail\/\d+\/$/.test(s.url)) return `お店のページがおかしい：${name} ${s.url}`
    if (s.hours.length !== h.dates.length || s.hours.some((i) => !Number.isInteger(i) || i < -1 || i >= h.times.length)) return `時間の数が合わない：${name}`
  }
  const all = Object.values(h.shops).flatMap((s) => s.hours)
  if (all.filter((i) => i > 0).length < all.length * 0.5) return '半分以上が「営業予定なし」になっている'
  return ''
}
let hours: HoursFile | undefined
if (diff.hours) {
  const bad = checkHours(diff.hours)
  if (bad && partOnly) problems.push(`営業時間：${bad}`)
  else if (bad) console.log(`注意：営業時間は反映しません（前のまま）。${bad}`)
  else {
    const { standbyOthers, standbyRead, ...rest } = diff.hours
    hours = rest
    console.log(`営業時間：${Object.keys(rest.shops).length}店、${rest.dates[0]} から ${rest.dates[rest.dates.length - 1]} まで`)
    if (!standbyRead) console.log('注意：スタンバイパスのページを読み取れませんでした')
    if (standbyOthers?.length) console.log(`注意：一覧にないスタンバイパス対象のお店 ${standbyOthers.join('、')}`)
    const items = (result.food ?? load('food')).items as Item[]
    const missing = [...new Set(items.filter((g) => !g.removedAt).flatMap((g) => g.shops as string[]))].filter((s) => !rest.shops[s])
    if (missing.length) console.log(`注意：営業時間の見つからないお店 ${missing.join('、')}`)
  }
} else if (!partOnly) console.log('注意：営業時間のデータがありません（前のまま）')

/** スーベニアの対象フード（souvenirs.json）。おかしければ前のデータを残す */
function checkSouvenirs(v: SouvenirFile): string {
  const n = Object.keys(v.items).length
  let before = 0
  try {
    before = Object.keys((load('souvenirs') as SouvenirFile).items).length
  } catch {
    /* 初めてのとき */
  }
  if (!n || n < before * 0.4) return `スーベニアが ${before}件から ${n}件に減っている`
  const rows = Object.entries(v.items).flatMap(([id, x]) => x.shops.map((r) => ({ id, ...r })))
  for (const r of rows) if (!/^food_\d+$/.test(r.id) || !r.shop || !DATE.test(r.from) || !DATE.test(r.to)) return `お店や期間がおかしい：${r.id} ${r.shop}`
  for (const [id, f] of Object.entries(v.foods)) if (!/^\d+$/.test(id) || !f.name || !IMG.test(f.image) || !DATE.test(f.from) || !DATE.test(f.to)) return `フードの写真や期間がおかしい：${id} ${f.name}`
  const menus = rows.flatMap((r) => r.menus)
  // 名前の似た別の料理（ナッツ入りなど）の写真を付けてしまわないよう、最後にもう一度見る
  const risky = menus.find((m) => /アレルゲン/.test(m.name) && m.foods.length)
  if (risky) return `低アレルゲンのメニューに写真が付いている：${risky.name}`
  if (menus.some((m) => m.foods.some((id) => !v.foods[id]))) return '写真の番号が合わない'
  if (!menus.length || menus.filter((m) => m.foods.length).length < menus.length * 0.6) return '対象フードの写真がほとんど見つからない'
  return ''
}
let souvenirs: SouvenirFile | undefined
if (diff.souvenirs) {
  const bad = checkSouvenirs(diff.souvenirs)
  if (bad && partOnly) problems.push(`スーベニア：${bad}`)
  else if (bad) console.log(`注意：スーベニアの対象フードは反映しません（前のまま）。${bad}`)
  else {
    souvenirs = diff.souvenirs
    const none = [...new Set(Object.values(souvenirs.items).flatMap((x) => x.shops.flatMap((r) => r.menus.filter((m) => !m.foods.length).map((m) => m.name))))]
    console.log(`スーベニアの対象フード：${Object.keys(souvenirs.items).length}件${none.length ? `（写真なし：${none.join('、')}）` : ''}`)
  }
} else if (!partOnly) console.log('注意：スーベニアの対象フードのデータがありません（前のまま）')

if (problems.length) fail(`おかしなところが ${problems.length}件あります\n- ${problems.slice(0, 20).join('\n- ')}`)
for (const l of lines.slice(0, 60)) console.log(l)
if (lines.length > 60) console.log(`ほか ${lines.length - 60}件`)

if (flag === '--check') console.log('確認だけで終わりました（書き込んでいません）')
else {
  if (hours) writeFileSync(file('hours'), JSON.stringify(hours) + '\n')
  if (souvenirs) writeFileSync(file('souvenirs'), JSON.stringify(souvenirs) + '\n')
  if (!partOnly) {
    writeFileSync(file('goods'), JSON.stringify(result.goods, null, 1) + '\n')
    writeFileSync(file('food'), JSON.stringify(result.food, null, 2) + '\n')
  }
  if (!partOnly || diff.goodsTags) writeFileSync(file('areas'), JSON.stringify(areas) + '\n')
  console.log('public/data に反映しました')
}
