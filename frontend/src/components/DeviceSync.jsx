import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { X } from 'lucide-react'
import { exportSyncFile, mergeSyncFile, syncDevices } from '../lib/api'
import './DeviceSync.css'

function readInvitation() {
  const match = /^#sync=([a-f0-9-]{36})\.([\w-]{43})$/.exec(location.hash)
  return match ? { id: match[1], key: match[2] } : null
}

export default function DeviceSync({ account, onRefresh, onClose }) {
  const dialog = useRef(null)
  const task = useRef(null)
  const [invitation] = useState(readInvitation)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  const [file, setFile] = useState(null)

  useEffect(() => {
    if (location.hash.startsWith('#sync=')) history.replaceState(null, '', location.pathname + location.search)
    dialog.current.showModal()
    return () => task.current?.abort()
  }, [])

  async function start() {
    const controller = new AbortController()
    const { signal } = controller
    task.current = controller
    setBusy(true)
    setMessage('正在连接配对服务…')
    try {
      const result = await syncDevices({
        accountId: account.id, invitation, signal,
        onInvite(url) {
          setLink(url)
          setMessage('请用另一台设备的浏览器扫码，3 分钟内有效')
        },
        onTransfer() {
          setLink('')
          setMessage('正在合并题库，请保持两端页面打开…')
        }
      })
      if (signal.aborted) return
      await onRefresh(result.bootstrap)
      setMessage(`同步完成，本机新增 ${result.added} 道题。已有练习进度不变，新题可在新一轮练习中使用。`)
      setDone(true)
    } catch (error) {
      if (!signal.aborted) setMessage(error.message)
    } finally {
      if (!signal.aborted) {
        setLink('')
        setBusy(false)
      }
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setMessage('配对链接已复制，请只发给自己的另一台设备')
    } catch {
      setMessage('浏览器未允许复制，请用另一台设备扫码')
    }
  }

  async function transferFile(exporting) {
    setBusy(true)
    try {
      if (exporting) {
        const json = await exportSyncFile(account.id)
        const anchor = document.createElement('a')
        anchor.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
        anchor.download = 'tiku-sync.json'
        anchor.click()
        setTimeout(() => URL.revokeObjectURL(anchor.href), 30000)
        setMessage('请将同步文件传给自己的另一台设备，在那里选择「合并同步文件」。')
      } else {
        const result = await mergeSyncFile(account.id, file)
        await onRefresh(result.bootstrap)
        setMessage(`合并完成，本机新增 ${result.added} 道题。另一端如有缺题，请反向传一次。`)
        setDone(true)
      }
    } catch (error) {
      setMessage(error instanceof SyntaxError ? '请选择有效的题库同步文件' : error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog className="device-sync" ref={dialog} aria-labelledby="sync-title" onClose={onClose}>
      <div className="picker__head">
        <h2 id="sync-title">{invitation ? '加入同步' : '同步题库'}</h2>
        <button type="button" aria-label="关闭同步" onClick={() => dialog.current.close()}><X size={20} /></button>
      </div>
      {!done && <>
        <p>将「{account.label}」的所有非空题库与另一台设备双向合并。同名题库只补充新题，不同步错题和练习进度。</p>
        <p>{invitation ? '仅在这是你自己生成的邀请时确认。对方也会收到本空间的题目、答案和解析。' :
          '两端需同时在线。配对链接仅供自己使用，持有者可接收题目、答案和解析。'}</p>
      </>}
      {link && <QRCodeSVG value={link} size={208} marginSize={4} title="同步题库二维码" />}
      {message && <p role="status">{message}</p>}
      {link && <button type="button" onClick={copyLink}>复制配对链接</button>}
      {link && <details>
        <summary>手动复制链接</summary>
        <input type="text" aria-label="配对链接" readOnly value={link} onFocus={event => event.target.select()} />
      </details>}
      {!busy && !done && <button type="button" className="sync-primary" onClick={start}>
        {invitation ? '确认双向同步' : '生成配对二维码'}
      </button>}
      {!done && !invitation && <details hidden={busy}>
        <summary>无法配对？使用文件合并</summary>
        <p>同步文件含本空间的题目、答案和解析，仅发给自己的设备。合并不会清空已有内容。</p>
        <button type="button" onClick={() => transferFile(true)}>导出同步文件</button>
        <input type="file" aria-label="选择同步文件" accept=".json,application/json"
          onChange={event => setFile(event.target.files[0])} />
        <button type="button" disabled={!file} onClick={() => transferFile(false)}>合并同步文件</button>
      </details>}
      {(busy || done) && <button type="button" onClick={() => dialog.current.close()}>{done ? '完成' : '取消同步'}</button>}
    </dialog>
  )
}
