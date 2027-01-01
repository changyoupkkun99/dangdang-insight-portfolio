// 체험판을 GitHub Pages에 올릴 때 쓴다. Pages는 주소에 맞는 파일만 보여 주므로
// 화면 주소마다 index.html을 복사해 두어, /diary 처럼 바로 열거나 새로 고쳐도 그 화면이 나오게 한다.
import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
for (const page of ['search', 'diary', 'ask', 'pipeline', '404']) copyFileSync(join(dir, 'index.html'), join(dir, `${page}.html`))
writeFileSync(join(dir, '.nojekyll'), '')
