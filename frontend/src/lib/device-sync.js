import { Peer } from 'peerjs'

const encoding = new TextEncoder()
const limit = 16 * 1024 * 1024

// The invitation key stays in the URL fragment, separate from the signaling ID.
async function seal(key, kind, value) {
  const bytes = encoding.encode(JSON.stringify(value))
  if (bytes.length > limit) throw new Error('当前空间超过 16 MB，请改用备份文件')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoding.encode(kind) }, key, bytes)
  return { iv: iv.buffer, data }
}

async function unseal(key, kind, message) {
  // PeerJS returns Uint8Array instead of ArrayBuffer after reassembling large messages.
  const binary = value => value instanceof ArrayBuffer || value instanceof Uint8Array
  if (!binary(message?.iv) || message.iv.byteLength !== 12 || !binary(message.data) || message.data.byteLength > limit + 16) {
    throw new Error('配对数据不正确，请重新配对')
  }
  const plain = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: message.iv, additionalData: encoding.encode(kind)
  }, key, message.data)
  return JSON.parse(new TextDecoder().decode(plain))
}

function openPeer(signal) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(crypto.randomUUID(), { secure: true })
    const timer = setTimeout(fail, 12000)
    function cleanup() {
      clearTimeout(timer)
      peer.off('error', fail)
      signal.removeEventListener('abort', fail)
    }
    function fail() {
      cleanup()
      peer.destroy()
      reject(new Error('无法访问配对服务，请更换网络或使用同步文件'))
    }
    signal.addEventListener('abort', fail)
    peer.once('error', fail)
    peer.once('open', () => {
      cleanup()
      resolve(peer)
    })
  })
}

export async function exchange({ library, accountId, invitation, onInvite, onTransfer, signal }) {
  const joining = Boolean(invitation)
  const key = joining
    ? await crypto.subtle.importKey('jwk', { kty: 'oct', k: invitation.key }, 'AES-GCM', false, ['encrypt', 'decrypt'])
    : await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  const secret = joining ? null : (await crypto.subtle.exportKey('jwk', key)).k
  const snapshot = await library.syncSnapshot(accountId)
  const outgoing = await seal(key, joining ? 'join' : 'host', snapshot)
  signal.throwIfAborted()
  const peer = await openPeer(signal).catch(() => {
    signal.throwIfAborted()
    return openPeer(signal)
  })
  let timeout
  try {
    return await new Promise((resolve, reject) => {
      let channel
      let result
      let phase = 'waiting'
      const fail = () => reject(new Error('未能完成连接。请让两台设备连接同一 Wi-Fi，再生成新的配对码。'))
      const abort = () => reject(signal.reason)
      signal.throwIfAborted()
      signal.addEventListener('abort', abort, { once: true })
      timeout = setTimeout(() => reject(new Error('配对已超时，请重新生成二维码')), 180000)
      peer.on('error', fail)
      peer.on('disconnected', () => { if (!channel?.open) fail() })

      function connect(connection) {
        if (channel) return connection.close()
        channel = connection
        channel.on('error', fail)
        channel.on('close', () => {
          if (joining && phase === 'acknowledged') resolve(result)
          else fail()
        })
        channel.on('open', () => {
          onTransfer()
          if (joining) Promise.resolve(channel.send(outgoing)).catch(reject)
        })
        channel.on('data', async message => {
          try {
            if (!joining && phase === 'sent') {
              if (await unseal(key, 'ack', message) !== true) return fail()
              resolve(result)
              return
            }
            if (phase !== 'waiting') return fail()
            phase = 'receiving'
            const incoming = await unseal(key, joining ? 'host' : 'join', message)
            signal.throwIfAborted()
            result = await library.mergeSnapshot(accountId, incoming)
            if (joining) {
              phase = 'acknowledged'
              await channel.send(await seal(key, 'ack', true))
            } else {
              phase = 'sent'
              await channel.send(outgoing)
            }
          } catch (error) {
            reject(error)
          }
        })
      }

      if (joining) connect(peer.connect(invitation.id, { reliable: true }))
      else {
        peer.on('connection', connect)
        onInvite(`${location.origin}${location.pathname}#sync=${peer.id}.${secret}`)
      }
    })
  } finally {
    clearTimeout(timeout)
    peer.destroy()
  }
}
