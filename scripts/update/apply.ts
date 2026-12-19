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
import { AREAS } from '../../src/area.ts'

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
  shops: Record<string, string[]>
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
const areas = load('areas') as { shops: Record<string, string[]>; goods: Record<string, string[]> }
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

for (const kind of ['goods', 'food'] as const) {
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
    const num = g.id.split('_')[kind === 'food' ? 1 : 0]
    const item = { ...g, ...(kind === 'food' ? { kind: 'food' } : {}), officialUrl: `https://www.tokyodisneyresort.jp/${kind}/${num}/`, firstSeen: had?.firstSeen ?? today } as Item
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

for (const [name, list] of Object.entries(diff.shops)) {
  const ok = list.filter((p) => places.has(p))
  if (ok.length < list.length) console.log(`注意：知らないエリア ${name} ${list.filter((p) => !places.has(p)).join('、')}`)
  if (ok.length) areas.shops[name] = ok
}
Object.assign(areas.goods, diff.goodsShops)

if (problems.length) fail(`おかしなところが ${problems.length}件あります\n- ${problems.slice(0, 20).join('\n- ')}`)
for (const l of lines.slice(0, 60)) console.log(l)
if (lines.length > 60) console.log(`ほか ${lines.length - 60}件`)

if (flag === '--check') console.log('確認だけで終わりました（書き込んでいません）')
else {
  writeFileSync(file('goods'), JSON.stringify(result.goods, null, 1) + '\n')
  writeFileSync(file('food'), JSON.stringify(result.food, null, 2) + '\n')
  writeFileSync(file('areas'), JSON.stringify(areas) + '\n')
  console.log('public/data に反映しました')
}
