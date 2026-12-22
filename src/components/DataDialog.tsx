import { useEffect, useMemo, useRef, useState } from 'react'
import { buildBookmarklet } from '../bookmarklet'
import { isImportPayload, parseUserData, today, yen, type ImportPayload, type UserData } from '../lib'
import { Modal, btn, field } from './Modal'
import { SyncPanel, type SyncProps } from './SyncPanel'

export type DataTab = 'import' | 'backup' | 'sync'

interface Props {
  open: boolean
  tab: DataTab
  onTab: (t: DataTab) => void
  pending: ImportPayload | null
  user: UserData
  onClose: () => void
  onImport: (p: ImportPayload) => void
  onDiscardPending: () => void
  onRestore: (d: UserData, mode: 'merge' | 'replace') => void
  syncProps: SyncProps
}

const OFFICIAL_LISTS = [
  { label: 'おすすめグッズ', url: 'https://www.tokyodisneyresort.jp/tdl/goods.html' },
  { label: 'おすすめメニュー（フード）', url: 'https://www.tokyodisneyresort.jp/tdl/food.html' },
]

export function DataDialog({ open, tab, onTab, pending, user, onClose, onImport, onDiscardPending, onRestore, syncProps }: Props) {
  const appUrl = typeof location !== 'undefined' ? location.origin + import.meta.env.BASE_URL : ''
  const bookmarklet = useMemo(() => buildBookmarklet(appUrl), [appUrl])
  const linkRef = useRef<HTMLAnchorElement>(null)
  const [paste, setPaste] = useState('')
  const [msg, setMsg] = useState('')
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const backupJson = useMemo(() => JSON.stringify(user, null, 2), [user])

  // React は javascript: URL を href に入れられないので、DOM に直接設定する
  useEffect(() => {
    linkRef.current?.setAttribute('href', bookmarklet)
  }, [bookmarklet, open, tab])
  useEffect(() => {
    if (open) setMsg('')
  }, [open, tab])

  const codeRef = useRef<HTMLTextAreaElement>(null)
  const [codeMsg, setCodeMsg] = useState('')
  useEffect(() => {
    if (open) setCodeMsg('')
  }, [open, tab])

  // ブックマークレットのコードをコピー。クリップボードAPIが使えない端末では、下の欄を選択してコピーする
  const copyCode = async () => {
    const ok = 'コピーしました。次はブックマークを作り、アドレス欄をこのコードに書き換えます（READMEの手順B・C）。'
    try {
      await navigator.clipboard.writeText(bookmarklet)
      setCodeMsg(ok)
      return
    } catch {
      /* 下の方法を試す */
    }
    const ta = codeRef.current
    if (ta) {
      ta.focus()
      ta.setSelectionRange(0, ta.value.length)
      try {
        if (document.execCommand('copy')) {
          setCodeMsg(ok)
          return
        }
      } catch {
        /* 手でコピーしてもらう */
      }
    }
    setCodeMsg('自動でコピーできませんでした。下の欄を長押し →「すべてを選択」→「コピー」でコピーしてください。')
  }

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setMsg(done)
    } catch {
      setMsg('コピーできませんでした。テキストを長押し（または選択）してコピーしてください。')
    }
  }

  const handlePaste = (text: string) => {
    let data: unknown
    try {
      data = JSON.parse(text.trim())
    } catch {
      return setMsg('JSONとして読み込めませんでした。コピーした内容をそのまま貼り付けてください。')
    }
    if (isImportPayload(data)) {
      onImport(data)
      setPaste('')
      return
    }
    if (data && typeof data === 'object' && (data as UserData).app === 'tdr-goods-list') {
      onRestore(parseUserData(data), mode)
      setPaste('')
      return
    }
    setMsg('このアプリのデータではないようです。')
  }

  const readFile = async (file?: File) => {
    if (!file) return
    handlePaste(await file.text())
  }

  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([backupJson], { type: 'application/json' }))
    a.download = `tdr-goods-backup-${today()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const tabBtn = (t: DataTab, label: string) => (
    <button type="button" role="tab" aria-selected={tab === t} onClick={() => onTab(t)} className={`min-h-11 flex-1 rounded-full text-sm font-bold ${tab === t ? 'bg-ink text-white' : 'bg-soft'}`}>
      {label}
    </button>
  )

  return (
    <Modal open={open} title={tab === 'import' ? '公式サイトから取り込み' : '同期・バックアップ'} onClose={onClose}>
      {tab !== 'import' && (
        <div className="flex gap-1.5" role="tablist">
          {tabBtn('sync', '同期')}
          {tabBtn('backup', 'バックアップ')}
        </div>
      )}

      {tab === 'import' && (
        <div className="grid gap-4">
          {pending && (
            <div className="grid gap-2 rounded-2xl border-2 border-buy bg-buy-soft p-3">
              <p className="font-bold">
                「{pending.title}」から {pending.items.length}件 を受け取りました
              </p>
              <ul className="max-h-40 overflow-auto text-sm">
                {pending.items.slice(0, 50).map((g, i) => (
                  <li key={i} className="flex justify-between gap-2 border-b border-line/70 py-0.5">
                    <span className="[overflow-wrap:anywhere]">{String(g.name ?? '')}</span>
                    <span className="shrink-0 tabular-nums">{yen(Number(String(g.price ?? 0).replace(/[^\d.]/g, '')) || 0)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn.primary} onClick={() => onImport(pending)}>
                  取り込む
                </button>
                <button type="button" className={btn.outline} onClick={onDiscardPending}>
                  取り込まない
                </button>
              </div>
            </div>
          )}

          <section className="grid gap-2">
            <h3 className="font-bold">1. ブックマークレットを登録（最初の1回だけ）</h3>
            <p className="text-sm text-sub">
              PCでは下のボタンをブックマークバーへドラッグ。スマホでは「コードをコピー」して、適当なページをブックマークしたあと、そのURL欄をこのコードに書き換えてください（手順はREADMEにあります）。
            </p>
            <div className="flex flex-wrap gap-2">
              <a ref={linkRef} className={`${btn.primary} cursor-grab`} onClick={(e) => { e.preventDefault(); setCodeMsg('このボタンはクリックではなく、PCのブックマークバーへドラッグして登録します。スマホでは「コードをコピー」を使ってください。') }}>
                パークメモに取り込む
              </a>
              <button type="button" className={btn.outline} onClick={copyCode}>
                コードをコピー
              </button>
            </div>
            {codeMsg && (
              <p role="status" className="rounded-xl bg-buy-soft px-3 py-2 text-sm font-bold">
                {codeMsg}
              </p>
            )}
            <label className="grid gap-1 text-xs text-sub">
              コード（自動でコピーできないときは、ここを長押しして「すべてを選択」→「コピー」）
              <textarea
                ref={codeRef}
                readOnly
                rows={3}
                value={bookmarklet}
                onFocus={(e) => e.currentTarget.setSelectionRange(0, e.currentTarget.value.length)}
                className={`${field} min-h-0 font-mono text-xs text-ink`}
              />
            </label>
          </section>

          <section className="grid gap-2">
            <h3 className="font-bold">2. 公式サイトのグッズ・フードのページで実行</h3>
            <p className="text-sm text-sub">
              <strong className="text-ink">まとめて取り込む：</strong>下の「おすすめグッズ」か「おすすめメニュー」を開いてブックマークレットを押すと、ランド・シーの特集ページとイベントページ（クリスマス、ダッフィーなど）、グッズの種類別の一覧を自動で順に読み、商品をそろえます（グッズは5分、フードは3分ほど。画面は開いたままにしてください）。終わったら「アプリを開く」を押してください。
              <br />
              <strong className="text-ink">1ページだけ：</strong>グッズやメニューの特集ページ、イベントのページ、グッズの商品ページで押すと、そのページの商品だけを取り込みます。
            </p>
            <div className="flex flex-wrap gap-2">
              {OFFICIAL_LISTS.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={btn.outline}>
                  {l.label}
                </a>
              ))}
            </div>
          </section>

          <section className="grid gap-2">
            <h3 className="font-bold">うまく開かないときは貼り付けて取り込む</h3>
            <textarea id="paste-import" className={`${field} min-h-24 font-mono text-xs`} placeholder="ブックマークレットがコピーした内容を貼り付け" value={paste} onChange={(e) => setPaste(e.target.value)} />
            <div>
              <button type="button" className={btn.primary} disabled={!paste.trim()} onClick={() => handlePaste(paste)}>
                貼り付けて取り込む
              </button>
            </div>
          </section>
        </div>
      )}

      {tab === 'backup' && (
        <div className="grid gap-4">
          <section className="grid gap-2">
            <h3 className="font-bold">書き出し（スマホ⇔PCの引き継ぎ用）</h3>
            <p className="text-sm text-sub">
              振り分け・個数・当日プラン・取り込んだ商品・手動追加した商品をまとめて書き出します（{Object.keys(user.picks).length}件の振り分け、取り込み{user.imported.length}件、手動{user.manual.length}件）。
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn.primary} onClick={() => copy(backupJson, 'バックアップをコピーしました。')}>
                コピー
              </button>
              <button type="button" className={btn.outline} onClick={download}>
                ファイルで保存
              </button>
            </div>
          </section>
          <section className="grid gap-2">
            <h3 className="font-bold">読み込み</h3>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="読み込み方法">
              {(
                [
                  ['merge', '今のデータに追加・上書き'],
                  ['replace', 'すべて置き換え'],
                ] as const
              ).map(([v, label]) => (
                <label key={v} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-sm font-bold ${mode === v ? 'border-ink bg-ink text-white' : 'border-line'}`}>
                  <input type="radio" name="restore-mode" value={v} checked={mode === v} onChange={() => setMode(v)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className={`${btn.outline} cursor-pointer`}>
                ファイルを選ぶ
                <input type="file" accept=".json,application/json,text/plain" hidden onChange={(e) => readFile(e.target.files?.[0])} />
              </label>
            </div>
            <textarea id="paste-backup" className={`${field} min-h-24 font-mono text-xs`} placeholder="またはバックアップJSONを貼り付け" value={paste} onChange={(e) => setPaste(e.target.value)} />
            <div>
              <button type="button" className={btn.primary} disabled={!paste.trim()} onClick={() => handlePaste(paste)}>
                読み込む
              </button>
            </div>
          </section>
        </div>
      )}
      {tab === 'sync' && <SyncPanel {...syncProps} />}

      {msg && (
        <p role="status" className="rounded-xl bg-soft px-3 py-2 text-sm font-bold">
          {msg}
        </p>
      )}
    </Modal>
  )
}
