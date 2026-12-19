import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { READER_SOURCE } from './src/bookmarklet.ts'

// GitHub Actions 上では GITHUB_REPOSITORY（例: yourname/tdr-goods-app）が自動で入る。
// これを使って GitHub Pages 用の base パスを自動設定する。
const repoName = (process.env.GITHUB_REPOSITORY ?? '').split('/')[1] ?? ''
const isUserSite = /\.github\.io$/i.test(repoName)
const base = repoName && !isUserSite ? `/${repoName}/` : '/'

/** 週1回の自動更新で、公式サイトのページの中で動かす読み取りプログラム（collect.js）を一緒に公開する */
const collector: Plugin = {
  name: 'collector',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'collect.js', source: `${READER_SOURCE};\n${readFileSync('scripts/update/collect.js', 'utf8')}` })
  },
}

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), collector],
})
