import { useState } from 'react'
import type { SyncState } from '../App'
import { formatDateTime } from '../lib'
import { btn, field } from './Modal'

export interface SyncProps {
  sync: SyncState
  connected: boolean
  onConnect: (token: string) => Promise<void>
  onDisconnect: () => void
  onSyncNow: () => void
}

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new'

/** 端末間同期の設定（GitHub の非公開 Gist に保存） */
export function SyncPanel({ sync, connected, onConnect, onDisconnect, onSyncNow }: SyncProps) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await onConnect(token)
      setToken('')
    } catch (x) {
      setErr(x instanceof Error ? x.message : '登録できませんでした。')
    } finally {
      setBusy(false)
    }
  }

  if (connected) {
    return (
      <div className="grid gap-3">
        <p className="rounded-2xl bg-buy-soft p-3 text-sm">
          <strong className="block text-base">この端末は同期中です</strong>
          振り分け・個数・取り込んだ商品・手動で追加した商品が、同じトークンを登録したすべての端末で同じになります。
        </p>
        <p className="text-sm">
          状態：
          {sync.status === 'syncing' && '同期中…'}
          {sync.status === 'ok' && `同期済み（${formatDateTime(sync.at)}）`}
          {sync.status === 'error' && <strong className="text-buy">{sync.error}</strong>}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn.primary} onClick={onSyncNow} disabled={sync.status === 'syncing'}>
            今すぐ同期
          </button>
          <button type="button" className={btn.danger} onClick={onDisconnect}>
            この端末の同期をやめる
          </button>
        </div>
        <p className="text-xs text-sub">同期をやめても、この端末のデータは消えません。ほかの端末の同期も続きます。</p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <p className="text-sm">
        iPhone・Mac など、どの端末で開いても同じリストになるようにします。データはあなたの GitHub アカウントの<strong>非公開の Gist</strong>
        （GitHub 上の小さなメモ）に保存されます。端末ごとに1回、同じトークンを登録してください。
      </p>
      <details className="rounded-2xl bg-soft p-3 text-sm">
        <summary className="cursor-pointer font-bold">トークンの作り方（最初の1回だけ）</summary>
        <ol className="mt-2 grid list-decimal gap-1.5 pl-5">
          <li>
            <a href={TOKEN_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-buy underline">
              GitHub のトークン作成ページ
            </a>
            を開きます（GitHub にログインした状態で）。
          </li>
          <li>
            <b>Token name</b> に「グッズリスト同期」などと入れます。
          </li>
          <li>
            <b>Expiration</b> で期限を選びます（<b>No expiration</b> を選ぶと期限切れがありません）。
          </li>
          <li>
            <b>Repository access</b> は <b>Public repositories</b> のままで大丈夫です。
          </li>
          <li>
            <b>Permissions</b> の <b>Account</b> タブで <b>Add permissions</b> を押して <b>Gists</b> を選び、<b>Access</b> を <b>Read and write</b> にします。
          </li>
          <li>
            一番下の <b>Generate token</b> を押し、表示された <code>github_pat_</code> から始まる文字をコピーします（この画面を閉じると二度と表示されないので、メモアプリなどに保存しておくと別の端末で使えます）。
          </li>
        </ol>
      </details>
      <label className="grid gap-1 text-sm font-bold">
        トークン
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          className={`${field} font-mono`}
          placeholder="github_pat_..."
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      {err && <p className="text-sm font-bold text-buy">{err}</p>}
      <div>
        <button type="submit" className={btn.primary} disabled={busy || !token.trim()}>
          {busy ? '確認中…' : '登録して同期を始める'}
        </button>
      </div>
      <p className="text-xs text-sub">
        トークンはこの端末のブラウザの中にだけ保存され、リポジトリや公開ページには入りません。Gist の読み書き以外の権限は付けないでください。
        共用の端末では登録しないでください。
      </p>
    </form>
  )
}
