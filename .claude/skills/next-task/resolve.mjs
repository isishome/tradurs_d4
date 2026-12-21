// Read-only. Resolve paths from this project skill, independent of the caller's cwd.
import { readFileSync } from 'node:fs'

const docs = new URL('../../../../query/d4/docs/', import.meta.url)
const read = file => readFileSync(new URL(file, docs), 'utf8')

function resolveTask(args) {
  if (args.length > 1 || (args.length && !/^\d+$/.test(args[0]))) {
    throw new Error('작업 번호를 숫자 하나로 지정하세요. Codex에서는 $next-task 049, Claude Code에서는 /next-task 049를 사용합니다.')
  }
  const registry = read('tasks/README.md')
  let target
  if (!args.length) {
    const pointers = [...read('handoffs/next-task.md').matchAll(/^- 다음 작업 *[:：] *(.*)$/gm)]
    if (pointers.length !== 1) throw new Error('다음 작업 지정을 한 곳으로 정리하세요.')
    const link = pointers[0][1].trim()
    if (link === '없음') return '다음 작업 없음. 인계 문서에서 재개 조건을 확인하세요.'
    target = link.match(/^\[(task-[\w-]+-\d+)\]\(\.\.\/tasks\/\1\.md\)$/)?.[1]
    if (!target) throw new Error('다음 작업 링크를 확인하세요.')
  }
  const rows = [...registry.matchAll(/^\| *\[(task-[\w-]+-(\d+))\]\(\1\.md\) *\| *([^|]+)\|/gm)]
    .filter(([, name, number]) => target ? name === target : number === args[0].padStart(3, '0'))
  if (rows.length !== 1) throw new Error((target ?? args[0]) + '의 등록 행을 확인하세요.')
  const [, name, , registered] = rows[0]
  const file = 'tasks/' + name + '.md'
  const task = read(file)
  const status = task.match(/^- (?:상태|Status):?\s+(todo|in-progress|blocked|done)\b/m)?.[1]
  if (!status || status !== registered.trim()) {
    throw new Error(file + '와 작업 목록의 상태를 확인하세요.')
  }
  if (status === 'done' || status === 'blocked') {
    throw new Error(file + ' (' + status + ')의 완료 기록 또는 재개 조건을 확인하세요.')
  }
  return file + ' (' + status + ')\n' + task.split(/\r?\n/)[0]
}

try {
  console.log(resolveTask(process.argv.slice(2)))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
