import { spawn, ChildProcessWithoutNullStreams } from 'child_process'
import { EventEmitter } from 'events'
import { app } from 'electron'
import path from 'path'

interface PendingRequest {
  resolve: (data: unknown) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout
}

/**
 * Manages the Python sidecar process. Communication is newline-delimited JSON
 * over stdio: requests carry an `id` and get a matching `response`; everything
 * else the sidecar emits (amplitude, state, result, error, ...) is re-emitted
 * as an event on this class.
 */
export class Sidecar extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null
  private nextId = 1
  private pending = new Map<number, PendingRequest>()
  private buffer = ''
  private restarts = 0
  private stopping = false

  start(): void {
    const python =
      process.env.MURMUR_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
    const sidecarDir = app.isPackaged
      ? path.join(process.resourcesPath, 'sidecar')
      : path.join(app.getAppPath(), 'sidecar')
    const dataDir = app.getPath('userData')

    this.proc = spawn(python, ['-m', 'murmur', '--data-dir', dataDir], {
      cwd: sidecarDir,
      env: { ...process.env, PYTHONUNBUFFERED: '1' }
    })

    this.proc.stdout.on('data', (chunk: Buffer) => this.onData(chunk.toString('utf8')))
    this.proc.stderr.on('data', (chunk: Buffer) => {
      console.error('[sidecar]', chunk.toString('utf8').trimEnd())
    })
    this.proc.on('error', (err) => {
      console.error('[sidecar] failed to spawn:', err.message)
      this.emit('spawn-error', err)
    })
    this.proc.on('exit', (code) => {
      for (const [, req] of this.pending) {
        clearTimeout(req.timer)
        req.reject(new Error('sidecar exited'))
      }
      this.pending.clear()
      this.emit('exit', code)
      if (!this.stopping && this.restarts < 3) {
        const delay = 1000 * 2 ** this.restarts
        this.restarts += 1
        setTimeout(() => this.start(), delay)
      }
    })
  }

  private onData(text: string): void {
    this.buffer += text
    let idx: number
    while ((idx = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, idx).trim()
      this.buffer = this.buffer.slice(idx + 1)
      if (!line) continue
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(line)
      } catch {
        console.error('[sidecar] bad JSON line:', line.slice(0, 200))
        continue
      }
      if (msg.type === 'response' && typeof msg.id === 'number') {
        const req = this.pending.get(msg.id)
        if (req) {
          this.pending.delete(msg.id)
          clearTimeout(req.timer)
          if (msg.ok) req.resolve(msg.data)
          else req.reject(new Error(String(msg.error ?? 'sidecar error')))
        }
      } else if (typeof msg.type === 'string') {
        if (msg.type === 'ready') this.restarts = 0
        this.emit(msg.type, msg)
      }
    }
  }

  request<T = unknown>(type: string, payload: Record<string, unknown> = {}, timeoutMs = 15000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.proc || this.proc.killed) {
        reject(new Error('sidecar is not running'))
        return
      }
      const id = this.nextId++
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`sidecar request timed out: ${type}`))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolve as (d: unknown) => void, reject, timer })
      this.proc.stdin.write(JSON.stringify({ id, type, ...payload }) + '\n')
    })
  }

  stop(): void {
    this.stopping = true
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write(JSON.stringify({ type: 'shutdown' }) + '\n')
      } catch {
        // ignore — process may already be gone
      }
      const proc = this.proc
      setTimeout(() => {
        if (!proc.killed) proc.kill()
      }, 1500)
    }
  }
}
