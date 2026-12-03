import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { Peer, type DataConnection } from 'peerjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createClock,
  fromMsg,
  onPlayed,
  sample,
  timeResult,
  toMsg,
  type Clock,
} from './lib/clock.ts'
import { explain, isSquare, whiteScore, type CoachReport, type StoredEval } from './lib/coach.ts'
import { getEngine, type SearchResult } from './lib/engine.ts'
import {
  clearJoinParam,
  inviteUrl,
  isWire,
  joinIdFromLocation,
  type FriendStatus,
  type Seat,
} from './lib/friend.ts'
import {
  ANALYSIS,
  levelById,
  playUci,
  type Difficulty,
  type HumanColor,
  type PlayMode,
} from './lib/game.ts'

const STORAGE_KEY = 'sideline-table'
const joiningId = joinIdFromLocation()

export type TimePick = 'none' | '2' | '5' | '10' | 'custom'

type Saved = {
  fen: string
  mode: PlayMode
  humanColor: HumanColor
  difficulty: Difficulty
  coachOn: boolean
  orientation: 'white' | 'black'
}

export type Promo = {
  from: Square
  to: Square
}

function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Saved>
    if (!parsed.fen) return null
    new Chess(parsed.fen)
    if (parsed.mode !== 'engine' && parsed.mode !== 'local') return null
    if (parsed.humanColor !== 'w' && parsed.humanColor !== 'b') return null
    if (parsed.difficulty !== 'casual' && parsed.difficulty !== 'club' && parsed.difficulty !== 'strong') {
      return null
    }
    if (parsed.orientation !== 'white' && parsed.orientation !== 'black') return null
    return {
      fen: parsed.fen,
      mode: parsed.mode,
      humanColor: parsed.humanColor,
      difficulty: parsed.difficulty,
      coachOn: parsed.coachOn !== false,
      orientation: parsed.orientation,
    }
  } catch {
    return null
  }
}

const saved = joiningId ? null : readSaved()

function replay(moves: Move[], ply: number): Chess {
  const chess = new Chess()
  for (let index = 0; index < ply && index < moves.length; index += 1) chess.move(moves[index].san)
  return chess
}

function findKing(chess: Chess): Square | null {
  if (!chess.inCheck()) return null
  for (const row of chess.board()) {
    for (const piece of row) {
      if (piece?.type === 'k' && piece.color === chess.turn()) return piece.square
    }
  }
  return null
}

function gameResult(chess: Chess): string | null {
  if (!chess.isGameOver()) return null
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 'Black wins' : 'White wins'
  return 'Draw'
}

export function useChessTable() {
  const gameRef = useRef(new Chess(saved?.fen))
  const evals = useRef(new Map<string, StoredEval>())
  const seatRef = useRef<Seat>(joiningId ? 'guest' : 'solo')
  const humanColorRef = useRef<HumanColor>(saved?.humanColor ?? 'w')
  const hostColorRef = useRef<HumanColor>('w')
  const connRef = useRef<DataConnection | null>(null)
  const peerRef = useRef<Peer | null>(null)
  const guestPlaced = useRef(false)
  const [fen, setFen] = useState(gameRef.current.fen())
  const [history, setHistory] = useState<Move[]>(() => gameRef.current.history({ verbose: true }))
  const [mode, setMode] = useState<PlayMode>(saved?.mode ?? 'engine')
  const [humanColor, setHumanColor] = useState<HumanColor>(saved?.humanColor ?? 'w')
  const [difficulty, setDifficulty] = useState<Difficulty>(saved?.difficulty ?? 'club')
  const [coachOn, setCoachOn] = useState(saved?.coachOn ?? true)
  const [orientation, setOrientation] = useState<'white' | 'black'>(saved?.orientation ?? 'white')
  const [selected, setSelected] = useState<Square | null>(null)
  const [promo, setPromo] = useState<Promo | null>(null)
  const [advice, setAdvice] = useState<CoachReport | null>(null)
  const [bar, setBar] = useState({ whiteShare: 0.5, evalLabel: '0.0' })
  const [thinking, setThinking] = useState(false)
  const [engineReady, setEngineReady] = useState(false)
  const [engineError, setEngineError] = useState('')
  const [copied, setCopied] = useState(false)
  const [seat, setSeat] = useState<Seat>(joiningId ? 'guest' : 'solo')
  const [friendStatus, setFriendStatus] = useState<FriendStatus>(joiningId ? 'connecting' : 'idle')
  const friendStatusRef = useRef<FriendStatus>(joiningId ? 'connecting' : 'idle')
  const [inviteLink, setInviteLink] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  const [timePick, setTimePick] = useState<TimePick>('none')
  const [customMinutes, setCustomMinutes] = useState('15')
  const [clockView, setClockView] = useState<Clock | null>(null)
  const [viewPly, setViewPly] = useState<number | null>(null)
  const viewPlyRef = useRef<number | null>(null)
  viewPlyRef.current = viewPly
  const clockRef = useRef<Clock | null>(null)
  const turnStart = useRef<Clock | null>(null)
  const stamps = useRef<Clock[]>([])

  const publish = useCallback(() => {
    const chess = gameRef.current
    setFen(chess.fen())
    setHistory(chess.history({ verbose: true }))
    setSelected(null)
    setPromo(null)
    setAdvice(null)
    setBar({ whiteShare: 0.5, evalLabel: '…' })
    setViewPly((current) => (current !== null && current >= chess.history().length ? null : current))
  }, [])

  function sendState() {
    const conn = connRef.current
    if (!conn || seatRef.current !== 'host') return
    const chess = gameRef.current
    const packed = clockRef.current ? toMsg(clockRef.current, Date.now()) : null
    if (packed) {
      clockRef.current = packed.clock
      setClockView(packed.clock)
    }
    conn.send({
      t: 'state',
      fen: chess.fen(),
      sans: chess.history(),
      host: hostColorRef.current,
      ...(packed ? { clock: packed.msg } : {}),
    })
  }

  function commitClock(mover: HumanColor) {
    const clock = clockRef.current
    if (!clock || clock.flag) return
    const now = Date.now()
    const start = turnStart.current ?? sample(clock, now)
    stamps.current.push({ ...start })
    const next = onPlayed(sample(clock, now), mover, now)
    clockRef.current = next
    turnStart.current = next
    setClockView(next)
  }

  function restoreClock() {
    const stamp = stamps.current.pop()
    if (!stamp || !clockRef.current) return
    const restored = { ...stamp, markedAt: Date.now() }
    clockRef.current = restored
    turnStart.current = restored
    setClockView(restored)
  }

  function chosenMinutes(): number | null {
    if (timePick === 'none') return null
    if (timePick === 'custom') {
      const minutes = Number(customMinutes)
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) return null
      return minutes
    }
    return Number(timePick)
  }

  function loadSans(sans: string[]): boolean {
    const next = new Chess()
    for (const san of sans) {
      if (typeof san !== 'string') return false
      try {
        next.move(san)
      } catch {
        return false
      }
    }
    gameRef.current = next
    return true
  }

  const handlers = useRef({
    onHost(data: unknown) {
      if (!isWire(data) || seatRef.current !== 'host') return
      const chess = gameRef.current
      if (data.t === 'undo') {
        if (!chess.history().length) return
        chess.undo()
        restoreClock()
        publish()
        sendState()
        return
      }
      if (data.t !== 'move') return
      if (clockRef.current) {
        const sampled = sample(clockRef.current, Date.now())
        clockRef.current = sampled
        if (sampled.flag) {
          setClockView(sampled)
          sendState()
          return
        }
      }
      if (chess.turn() === hostColorRef.current || chess.isGameOver()) return
      const mover = chess.turn()
      try {
        chess.move({
          from: data.from,
          to: data.to,
          ...(data.promotion ? { promotion: data.promotion } : {}),
        })
      } catch {
        return
      }
      commitClock(mover)
      publish()
      sendState()
    },
    onGuest(data: unknown) {
      if (!isWire(data) || friendStatusRef.current === 'replaced') return
      if (data.t === 'end') {
        const next: FriendStatus = data.why === 'replaced' ? 'replaced' : 'closed'
        friendStatusRef.current = next
        setFriendStatus(next)
        connRef.current?.close()
        connRef.current = null
        return
      }
      if (data.t !== 'state') return
      const same = data.sans.join(' ') === gameRef.current.history().join(' ')
      if (!same && !loadSans(data.sans)) return
      const mine: HumanColor = data.host === 'w' ? 'b' : 'w'
      humanColorRef.current = mine
      hostColorRef.current = data.host
      if (!guestPlaced.current) {
        setHumanColor(mine)
        setMode('local')
        seatRef.current = 'guest'
        setSeat('guest')
        setFriendStatus('connected')
        setOrientation(mine === 'w' ? 'white' : 'black')
        guestPlaced.current = true
      }
      if (data.clock) {
        const view = fromMsg(data.clock, Date.now())
        clockRef.current = view
        setClockView(view)
      }
      if (!same) publish()
    },
  })

  function disconnect() {
    const peer = peerRef.current
    const conn = connRef.current
    peerRef.current = null
    connRef.current = null
    try {
      conn?.send({ t: 'end', why: 'closed' })
    } catch {
      // The previous guest is already gone.
    }
    conn?.close()
    peer?.destroy()
    setInviteLink('')
    clearJoinParam()
  }

  useEffect(() => {
    friendStatusRef.current = friendStatus
  }, [friendStatus])

  useEffect(() => {
    if (seat !== 'solo') return
    const data: Saved = { fen, mode, humanColor, difficulty, coachOn, orientation }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  }, [fen, mode, humanColor, difficulty, coachOn, orientation, seat])

  useEffect(() => {
    if (seat === 'solo') return
    setOrientation(humanColor === 'w' ? 'white' : 'black')
  }, [seat, humanColor])

  useEffect(() => {
    if (seat !== 'host') return
    const id = window.setInterval(() => {
      const clock = clockRef.current
      if (!clock?.running || clock.flag) return
      const next = sample(clock, Date.now())
      clockRef.current = next
      if (!next.flag) return
      setClockView(next)
      sendState()
    }, 200)
    return () => window.clearInterval(id)
  }, [seat])

  useEffect(() => {
    if (seatRef.current === 'guest') return
    const engine = getEngine()
    engine.whenReady().then(
      () => setEngineReady(true),
      (error: unknown) => {
        setEngineError(error instanceof Error ? error.message : 'Stockfish failed to load.')
      },
    )
  }, [])

  useEffect(() => {
    if (!joiningId) return
    const hostId = joiningId
    const peer = new Peer()
    peerRef.current = peer
    let alive = true
    let attempts = 0
    let conn: DataConnection | null = null
    let timer = 0

    function attach(next: DataConnection) {
      conn = next
      connRef.current = next
      next.on('data', (data) => {
        if (alive) handlers.current.onGuest(data)
      })
      next.on('open', () => {
        if (!alive) return
        friendStatusRef.current = 'connected'
        setFriendStatus('connected')
      })
      next.on('close', () => {
        if (!alive || connRef.current !== next || friendStatusRef.current === 'replaced') return
        setFriendStatus('closed')
      })
      next.on('error', () => {
        if (!alive || friendStatusRef.current === 'replaced' || friendStatusRef.current === 'connected') return
        schedule()
      })
    }

    function schedule() {
      attempts += 1
      if (attempts > 4) {
        setFriendStatus('error')
        return
      }
      friendStatusRef.current = 'connecting'
      setFriendStatus('connecting')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!alive) return
        try {
          conn?.close()
        } catch {
          // The failed attempt is already closed.
        }
        attach(peer.connect(hostId, { reliable: true }))
      }, 700)
    }

    peer.on('open', () => {
      if (!alive) return
      attach(peer.connect(hostId, { reliable: true }))
    })
    peer.on('error', (error: { type?: string }) => {
      if (!alive || friendStatusRef.current === 'replaced') return
      if (
        error.type === 'peer-unavailable' ||
        error.type === 'network' ||
        error.type === 'disconnected' ||
        error.type === 'socket-error'
      ) {
        schedule()
        return
      }
      setFriendStatus('error')
    })
    return () => {
      alive = false
      window.clearTimeout(timer)
      conn?.close()
      peer.destroy()
      if (peerRef.current === peer) peerRef.current = null
      if (connRef.current === conn) connRef.current = null
    }
  }, [])

  useEffect(() => {
    if (seat === 'guest') {
      setAdvice(null)
      setThinking(false)
      return
    }

    const chess = gameRef.current
    const fenNow = chess.fen()
    let cancelled = false
    setAdvice(null)

    const lastMove = chess.history({ verbose: true }).at(-1) ?? null
    const previous = lastMove ? evals.current.get(lastMove.before) ?? null : null

    if (chess.isGameOver()) {
      const report = explain({ fen: fenNow, lastMove, lines: [], previous })
      setAdvice(report)
      setBar({ whiteShare: report.whiteShare, evalLabel: report.evalLabel })
      setThinking(false)
      return
    }

    const engineTurn = mode === 'engine' && chess.turn() !== humanColor
    const level = levelById(difficulty)
    const options = engineTurn
      ? { skill: level.skill, depth: level.depth, moveTime: level.moveTime, multiPv: 1 }
      : ANALYSIS

    setThinking(true)
    getEngine()
      .search(fenNow, options)
      .then((result) => {
        if (cancelled || result.discarded || gameRef.current.fen() !== fenNow) return
        if (seatRef.current === 'guest') return
        remember(fenNow, result)
        if (engineTurn && seatRef.current === 'solo') {
          if (playUci(gameRef.current, result.bestmove)) publish()
          else setThinking(false)
          return
        }
        const report = explain({
          fen: fenNow,
          lastMove,
          lines: result.lines,
          previous,
        })
        setAdvice(report)
        setBar({ whiteShare: report.whiteShare, evalLabel: report.evalLabel })
        setThinking(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setThinking(false)
        setEngineError(error instanceof Error ? error.message : 'The engine stopped.')
      })

    return () => {
      cancelled = true
    }
  }, [fen, mode, humanColor, difficulty, publish, seat])

  function remember(position: string, result: SearchResult) {
    const line = result.lines[0]
    if (!line) return
    const turn = new Chess(position).turn()
    evals.current.set(position, { score: whiteScore(line.score, turn), depth: line.depth })
  }

  function canHumanMove(): boolean {
    const chess = gameRef.current
    if (viewPlyRef.current !== null) return false
    if (clockRef.current?.flag) return false
    if (chess.isGameOver()) return false
    if (seatRef.current === 'guest' && friendStatusRef.current !== 'connected') return false
    if (seatRef.current === 'host' || seatRef.current === 'guest') {
      return chess.turn() === humanColorRef.current
    }
    if (mode === 'engine' && chess.turn() !== humanColor) return false
    return true
  }

  function requestMove(from: Square, to: Square, promotion?: PieceSymbol): boolean {
    if (!canHumanMove()) return false
    const chess = gameRef.current
    const candidates = chess.moves({ square: from, verbose: true }).filter((move) => move.to === to)
    if (candidates.length === 0) return false
    if (candidates.some((move) => move.promotion) && !promotion) {
      setPromo({ from, to })
      setSelected(null)
      return false
    }
    const mover = chess.turn()
    try {
      chess.move({ from, to, promotion })
    } catch {
      return false
    }
    if (seatRef.current === 'host') commitClock(mover)
    publish()
    if (seatRef.current === 'host') sendState()
    if (seatRef.current === 'guest') {
      connRef.current?.send(promotion ? { t: 'move', from, to, promotion } : { t: 'move', from, to })
    }
    return true
  }

  function onSquareClick(square: string) {
    if (!isSquare(square) || !canHumanMove()) return
    if (promo) return
    if (selected && selected !== square) {
      const played = requestMove(selected, square)
      if (played) return
    }
    const piece = gameRef.current.get(square)
    if (piece && piece.color === gameRef.current.turn()) setSelected(square)
    else setSelected(null)
  }

  function startGame(nextMode: PlayMode, color: HumanColor) {
    if (seatRef.current !== 'solo') disconnect()
    seatRef.current = 'solo'
    setSeat('solo')
    setFriendStatus('idle')
    gameRef.current.reset()
    evals.current.clear()
    humanColorRef.current = color
    setMode(nextMode)
    setHumanColor(color)
    setOrientation(nextMode === 'engine' && color === 'b' ? 'black' : 'white')
    setAdvice(null)
    setBar({ whiteShare: 0.5, evalLabel: '0.0' })
    clearClock()
    publish()
  }

  function clearClock() {
    clockRef.current = null
    turnStart.current = null
    stamps.current = []
    setClockView(null)
  }

  function invite(color: HumanColor) {
    disconnect()
    gameRef.current.reset()
    evals.current.clear()
    guestPlaced.current = false
    humanColorRef.current = color
    hostColorRef.current = color
    seatRef.current = 'host'
    setSeat('host')
    setMode('local')
    setHumanColor(color)
    setOrientation(color === 'w' ? 'white' : 'black')
    setFriendStatus('connecting')
    setInviteLink('')
    const minutes = chosenMinutes()
    if (minutes) {
      const clock = createClock(minutes, Date.now())
      clockRef.current = clock
      turnStart.current = clock
      stamps.current = []
      setClockView(clock)
    } else {
      clearClock()
    }
    publish()

    const peer = new Peer()
    peerRef.current = peer
    peer.on('open', (id) => {
      if (peerRef.current !== peer) return
      setInviteLink(inviteUrl(id))
      setFriendStatus('waiting')
    })
    peer.on('connection', (conn) => {
      if (peerRef.current !== peer) {
        try {
          conn.send({ t: 'end', why: 'closed' })
        } catch {
          // This peer is already being replaced.
        }
        conn.close()
        return
      }
      const previous = connRef.current
      if (previous && previous !== conn) {
        try {
          previous.send({ t: 'end', why: 'replaced' })
        } catch {
          // The previous friend is already gone.
        }
        previous.close()
      }
      connRef.current = conn
      const current = () => connRef.current === conn
      const welcome = () => {
        if (!current()) {
          try {
            conn.send({ t: 'end', why: 'replaced' })
          } catch {
            // A newer friend already took the seat.
          }
          conn.close()
          return
        }
        setFriendStatus('connected')
        sendState()
      }
      conn.on('open', welcome)
      if (conn.open) welcome()
      conn.on('data', (data) => {
        if (current()) handlers.current.onHost(data)
      })
      conn.on('close', () => {
        if (current()) setFriendStatus('closed')
      })
      conn.on('error', () => {
        if (current()) setFriendStatus('error')
      })
    })
    peer.on('error', (error: { type?: string }) => {
      if (peerRef.current !== peer) return
      if (error.type === 'disconnected') {
        peer.reconnect()
        return
      }
      if (error.type === 'network' || error.type === 'socket-error' || error.type === 'socket-closed') return
      setFriendStatus('error')
    })
  }

  function leaveFriend() {
    const wasGuest = seatRef.current === 'guest'
    disconnect()
    seatRef.current = 'solo'
    setSeat('solo')
    setFriendStatus('idle')
    clearClock()
    if (wasGuest) startGame('engine', 'w')
    else setMode('local')
  }

  function undo() {
    if (seatRef.current === 'guest') {
      connRef.current?.send({ t: 'undo' })
      return
    }
    const chess = gameRef.current
    const moves = chess.history({ verbose: true })
    const last = moves.at(-1)
    if (!last) return
    chess.undo()
    if (seatRef.current === 'host') restoreClock()
    if (seatRef.current === 'solo' && mode === 'engine' && last.color !== humanColor) chess.undo()
    publish()
    if (seatRef.current === 'host') sendState()
  }

  function copyPgn() {
    const text = gameRef.current.pgn() || gameRef.current.fen()
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    })
  }

  function copyLink() {
    if (!inviteLink) return
    void navigator.clipboard.writeText(inviteLink).then(() => {
      setLinkCopied(true)
      window.setTimeout(() => setLinkCopied(false), 1600)
    })
  }

  function showPly(ply: number) {
    const length = gameRef.current.history().length
    const next = Math.max(0, Math.min(ply, length))
    setViewPly(next >= length ? null : next)
  }

  const ply = viewPly === null ? history.length : Math.min(viewPly, history.length)
  const reviewing = ply !== history.length
  const shown = replay(history, ply)
  const shownLast = ply > 0 ? history[ply - 1] : null

  const lastMove = history.at(-1) ?? null
  const engineTurn = mode === 'engine' && seat === 'solo' && gameRef.current.turn() !== humanColor
  const legalTargets =
    selected && canHumanMove()
      ? gameRef.current
          .moves({ square: selected, verbose: true })
          .map((move) => move.to)
      : []

  return {
    fen: reviewing ? shown.fen() : fen,
    history,
    ply,
    reviewing,
    showPly,
    displayLastMove: shownLast ? { from: shownLast.from, to: shownLast.to } : null,
    displayCheckSquare: findKing(shown),
    mode,
    humanColor,
    difficulty,
    setDifficulty,
    coachOn,
    setCoachOn,
    orientation,
    setOrientation,
    selected,
    promo,
    advice,
    bar,
    thinking,
    engineReady,
    engineError,
    copied,
    lastMove,
    engineTurn,
    legalTargets,
    inCheck: gameRef.current.inCheck(),
    checkSquare: findKing(gameRef.current),
    turn: gameRef.current.turn(),
    result: timeResult(clockView) ?? gameResult(gameRef.current),
    clock: clockView,
    timePick,
    setTimePick,
    customMinutes,
    setCustomMinutes,
    timeReady: chosenMinutes() !== null || timePick !== 'custom',
    seat,
    friendStatus,
    inviteLink,
    linkCopied,
    helped: seat !== 'guest',
    onSquareClick,
    requestMove,
    choosePromotion: (piece: PieceSymbol) => {
      if (!promo) return
      requestMove(promo.from, promo.to, piece)
    },
    cancelPromotion: () => setPromo(null),
    startGame,
    invite,
    leaveFriend,
    undo,
    copyPgn,
    copyLink,
    canDrag: (square: string | null, pieceType: string) => {
      if (!square || !canHumanMove() || promo) return false
      return pieceType.startsWith(gameRef.current.turn())
    },
  }
}
