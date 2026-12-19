/**
 * 端末間同期：ユーザーデータを GitHub の非公開 Gist に保存して、各端末から読み書きする。
 *
 * - 各端末で一度だけ、Gist の読み書きだけを許可した GitHub のトークンを登録する
 * - トークンと Gist の ID はその端末の localStorage にだけ保存する（リポジトリには入らない）
 * - 保存先の Gist は説明文で見分け、なければ非公開で作る
 */
import { parseUserData, type UserData } from './lib'

const CFG_KEY = 'tdrGoods.sync.v1'
const FILE = 'tdr-goods-list-data.json'
// 同期データを探す目印。変えると登録済みの Gist が見つからなくなるので、アプリ名が変わってもこのままにする
const DESC = 'tdr-goods-list sync（パークグッズ買い物リストの同期データ）'
const API = 'https://api.github.com'

export interface SyncConfig {
  token: string
  gistId: string
}

export function loadSyncConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null')
    return c && typeof c.token === 'string' && typeof c.gistId === 'string' ? c : null
  } catch {
    return null
  }
}

export function saveSyncConfig(c: SyncConfig | null) {
  try {
    if (c) localStorage.setItem(CFG_KEY, JSON.stringify(c))
    else localStorage.removeItem(CFG_KEY)
  } catch {
    /* 保存できない環境では毎回の登録が必要 */
  }
}

export class SyncError extends Error {}

function message(status: number): string {
  if (status === 401) return 'トークンが正しくないか、期限が切れています。新しいトークンを登録してください。'
  if (status === 403) return 'トークンに Gist の読み書きの権限がありません（Gists: Read and write を許可してください）。'
  if (status === 404) return '同期用の Gist が見つかりません。一度「同期をやめる」を押してから登録し直してください。'
  if (status === 422) return 'データが大きすぎて保存できませんでした。写真を減らしてください。'
  return `GitHub との通信に失敗しました（${status}）。しばらくしてから試してください。`
}

async function api<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(API + path, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new SyncError('インターネットに接続できません。電波の良いところで試してください。')
  }
  if (!res.ok) throw new SyncError(message(res.status))
  return res.json() as Promise<T>
}

interface GistFile {
  content?: string
  truncated?: boolean
  raw_url?: string
}
interface Gist {
  id: string
  description: string | null
  files: Record<string, GistFile>
}

/** トークンを確かめ、同期用の Gist を探す（なければ非公開で作る） */
export async function connect(token: string, initial: UserData): Promise<SyncConfig> {
  const t = token.trim()
  if (!t) throw new SyncError('トークンを入力してください。')
  for (let page = 1; page <= 5; page++) {
    const list = await api<Gist[]>(t, `/gists?per_page=100&page=${page}`)
    const found = list.find((g) => g.description === DESC && g.files[FILE])
    if (found) return { token: t, gistId: found.id }
    if (list.length < 100) break
  }
  const created = await api<Gist>(t, '/gists', {
    method: 'POST',
    body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content: JSON.stringify(initial) } } }),
  })
  return { token: t, gistId: created.id }
}

/** Gist に保存されているデータを読む */
export async function pull(cfg: SyncConfig): Promise<UserData | null> {
  const g = await api<Gist>(cfg.token, `/gists/${encodeURIComponent(cfg.gistId)}`)
  const f = g.files[FILE]
  if (!f) return null
  let text = f.content ?? ''
  if (f.truncated && f.raw_url) {
    try {
      text = await (await fetch(f.raw_url, { cache: 'no-store' })).text()
    } catch {
      throw new SyncError('同期データを読み込めませんでした。')
    }
  }
  try {
    return parseUserData(JSON.parse(text))
  } catch {
    return null
  }
}

/** Gist にデータを書き込む */
export async function push(cfg: SyncConfig, data: UserData): Promise<void> {
  await api(cfg.token, `/gists/${encodeURIComponent(cfg.gistId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(data) } } }),
  })
}
