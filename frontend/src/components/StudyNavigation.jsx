import { useEffect, useRef, useState } from 'react'
import { BookOpenCheck, BookX, FileUp, Library, X } from 'lucide-react'

const links = [
  ['practice-stage', '练习', BookOpenCheck],
  ['settings-library', '题库', Library],
  ['import-panel', '导入', FileUp],
  ['wrong-panel', '错题', BookX]
]

export function StudyNavigation() {
  return (
    <nav className="study-nav" aria-label="学习快捷入口">
      {links.map(([id, label, Icon]) => (
        <a key={id} href={`#${id}`}><Icon size={20} aria-hidden="true" />{label}</a>
      ))}
    </nav>
  )
}

const pageSize = 60

export function QuestionPicker({ ids, currentId, onPick, onClose }) {
  const dialog = useRef(null)
  const [page, setPage] = useState(() => Math.max(0, Math.floor(ids.indexOf(currentId) / pageSize)))
  const start = page * pageSize

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="picker" aria-labelledby="picker-title" onClose={onClose}>
      <div className="picker__head">
        <h2 id="picker-title">选择题目 · {ids.length} 题</h2>
        <button type="button" aria-label="关闭选题" onClick={() => dialog.current.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <p>点题号回看，不改变本轮练习进度</p>
      {ids.length > pageSize && (
        <select aria-label="题号范围" value={page} onChange={event => setPage(Number(event.target.value))}>
          {Array.from({ length: Math.ceil(ids.length / pageSize) }, (_, i) => (
            <option key={i} value={i}>#{ids[i * pageSize]} 至 #{ids[Math.min((i + 1) * pageSize, ids.length) - 1]}</option>
          ))}
        </select>
      )}
      <div key={page} className="picker__grid">
        {ids.slice(start, start + pageSize).map(id => (
          <button type="button" key={id} aria-current={id === currentId ? 'true' : undefined}
            onClick={() => { dialog.current.close(); onPick(id) }}>
            {id}
          </button>
        ))}
      </div>
    </dialog>
  )
}
