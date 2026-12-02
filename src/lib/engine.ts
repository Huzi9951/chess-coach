export type CpScore =
  | { kind: 'cp'; value: number }
  | { kind: 'mate'; value: number }

export type EngineLine = {
  multipv: number
  depth: number
  score: CpScore
  pv: string[]
}

export type SearchResult = {
  bestmove: string
  lines: EngineLine[]
  discarded: boolean
}

export type SearchOptions = {
  skill: number
  depth: number
  moveTime: number
  multiPv: number
}

const DISCARD: SearchResult = { bestmove: '', lines: [], discarded: true }

type Job = {
  id: number
  fen: string
  options: SearchOptions
  resolve: (result: SearchResult) => void
  lines: Map<number, EngineLine>
  settled: boolean
}

function engineScriptUrl(): string {
  const path = window.location.pathname
  const dir = path.endsWith('/') ? path : path.replace(/[^/]*$/, '')
  return `${dir}engine/stockfish-19-lite-single.js`
}

function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || line.includes(' currmove ')) {
    return null
  }
  const depth = Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0)
  const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1)
  const mate = line.match(/\bscore mate (-?\d+)/)
  const cp = line.match(/\bscore cp (-?\d+)/)
  if (!mate && !cp) return null
  const pv = line.slice(line.indexOf(' pv ') + 4).trim().split(/\s+/)
  if (pv.length === 0 || pv[0].length < 4) return null
  return {
    depth,
    multipv,
    pv,
    score: mate
      ? { kind: 'mate', value: Number(mate[1]) }
      : { kind: 'cp', value: Number(cp?.[1] ?? 0) },
  }
}

export class StockfishClient {
  private worker: Worker
  private readyPromise: Promise<void>
  private resolveReady: (() => void) | null = null
  private rejectReady: ((error: Error) => void) | null = null
  private sawUciOk = false
  private ready = false
  private failed = false
  private active: 'idle' | 'running' | 'stopping' = 'idle'
  private current: Job | null = null
  private seq = 0
  private startTimer = 0

  constructor() {
    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve
      this.rejectReady = reject
    })
    this.worker = new Worker(engineScriptUrl())
    this.worker.onmessage = (event: MessageEvent<string>) => {
      const text = typeof event.data === 'string' ? event.data : ''
      for (const line of text.split('\n')) {
        const trimmed = line.trim()
        if (trimmed) this.onLine(trimmed)
      }
    }
    this.worker.onerror = () => {
      this.fail('Stockfish failed to load. Refresh the page and try again.')
    }
    this.startTimer = window.setTimeout(() => {
      this.fail('Stockfish did not start. Refresh the page and try again.')
    }, 20000)
    this.worker.postMessage('uci')
  }

  whenReady(): Promise<void> {
    return this.readyPromise
  }

  search(fen: string, options: SearchOptions): Promise<SearchResult> {
    const id = ++this.seq
    return this.readyPromise.then(
      () =>
        new Promise((resolve) => {
          if (this.failed) {
            resolve(DISCARD)
            return
          }
          if (this.current && this.current.id !== id) {
            this.finish(this.current, DISCARD)
          }
          this.current = {
            id,
            fen,
            options,
            resolve,
            lines: new Map(),
            settled: false,
          }
          if (this.active === 'running') {
            this.active = 'stopping'
            this.worker.postMessage('stop')
            return
          }
          if (this.active === 'stopping') return
          this.startCurrent()
        }),
    )
  }

  private startCurrent() {
    const job = this.current
    if (!job || job.settled) return
    this.active = 'running'
    job.lines.clear()
    this.worker.postMessage(`setoption name Skill Level value ${job.options.skill}`)
    this.worker.postMessage(`setoption name MultiPV value ${job.options.multiPv}`)
    this.worker.postMessage(`position fen ${job.fen}`)
    this.worker.postMessage(`go depth ${job.options.depth} movetime ${job.options.moveTime}`)
  }

  private onLine(line: string) {
    if (line === 'uciok') {
      this.sawUciOk = true
      this.worker.postMessage('isready')
      return
    }
    if (line === 'readyok' && this.sawUciOk && !this.ready) {
      this.ready = true
      window.clearTimeout(this.startTimer)
      this.resolveReady?.()
      return
    }
    if (line.startsWith('info ') && this.active === 'running' && this.current) {
      const info = parseInfo(line)
      if (!info) return
      const previous = this.current.lines.get(info.multipv)
      if (!previous || info.depth >= previous.depth) {
        this.current.lines.set(info.multipv, info)
      }
      return
    }
    if (!line.startsWith('bestmove')) return
    if (this.active === 'stopping') {
      this.active = 'idle'
      this.startCurrent()
      return
    }
    if (this.active !== 'running' || !this.current) return
    const bestmove = line.split(/\s+/)[1] ?? '(none)'
    const job = this.current
    this.current = null
    this.active = 'idle'
    const lines = [...job.lines.values()].sort((a, b) => a.multipv - b.multipv)
    this.finish(job, { bestmove, lines, discarded: false })
  }

  private finish(job: Job, result: SearchResult) {
    if (job.settled) return
    job.settled = true
    job.resolve(result)
  }

  private fail(message: string) {
    if (this.failed) return
    this.failed = true
    window.clearTimeout(this.startTimer)
    this.rejectReady?.(new Error(message))
    if (this.current) this.finish(this.current, DISCARD)
  }
}

let client: StockfishClient | null = null

export function getEngine(): StockfishClient {
  if (!client) client = new StockfishClient()
  return client
}
