import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { Peer, type DataConnection } from 'peerjs'
import { useCallback, useEffect, useRef, useState } from 'react'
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
  const [inviteLink, setInviteLink] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)

  const publish = useCallback(() => {
    const chess = gameRef.current
    setFen(chess.fen())
    setHistory(chess.history({ verbose: true }))
    setSelected(null)
    setPromo(null)
    setAdvice(null)
    setBar({ whiteShare: 0.5, evalLabel: '…' })
  }, [])

  function sendState() {
    const conn = connRef.current
    if (!conn || seatRef.current !== 'host') return
    const chess = gameRef.current
    conn.send({
      t: 'state',
      fen: chess.fen(),
      sans: chess.history(),
      host: hostColorRef.current,
    })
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
        publish()
        sendState()
        return
      }
      if (data.t !== 'move') return
      if (chess.turn() === hostColorRef.current || chess.isGameOver()) return
      try {
        chess.move({
          from: data.from,
          to: data.to,
          ...(data.promotion ? { promotion: data.promotion } : {}),
        })
      } catch {
        return
      }
      publish()
      sendState()
    },
    onGuest(data: unknown) {
      if (!isWire(data) || data.t !== 'state') return
      if (!loadSans(data.sans)) return
      const mine: HumanColor = data.host === 'w' ? 'b' : 'w'
      humanColorRef.current = mine
      hostColorRef.current = data.host
      setHumanColor(mine)
      setMode('local')
      seatRef.current = 'guest'
      setSeat('guest')
      setFriendStatus('connected')
      if (!guestPlaced.current) {
        setOrientation(mine === 'w' ? 'white' : 'black')
        guestPlaced.current = true
      }
      publish()
    },
  })

  function disconnect() {
    const peer = peerRef.current
    const conn = connRef.current
    peerRef.current = null
    connRef.current = null
    conn?.close()
    peer?.destroy()
    setInviteLink('')
    clearJoinParam()
  }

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
    const peer = new Peer()
    peerRef.current = peer
    let alive = true
    let conn: DataConnection | null = null
    peer.on('open', () => {
      if (!alive) return
      conn = peer.connect(joiningId, { reliable: true })
      connRef.current = conn
      conn.on('data', (data) => handlers.current.onGuest(data))
      conn.on('open', () => {
        if (alive) setFriendStatus('connected')
      })
      conn.on('close', () => {
        if (alive) setFriendStatus('closed')
      })
      conn.on('error', () => {
        if (alive) setFriendStatus('error')
      })
    })
    peer.on('error', () => {
      if (alive) setFriendStatus('error')
    })
    return () => {
      alive = false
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
    if (chess.isGameOver()) return false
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
    try {
      chess.move({ from, to, promotion })
    } catch {
      return false
    }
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
    publish()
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
        conn.close()
        return
      }
      connRef.current?.close()
      connRef.current = conn
      conn.on('open', () => {
        setFriendStatus('connected')
        sendState()
      })
      conn.on('data', (data) => handlers.current.onHost(data))
      conn.on('close', () => {
        if (connRef.current === conn) setFriendStatus('closed')
      })
      conn.on('error', () => setFriendStatus('error'))
    })
    peer.on('error', () => {
      if (peerRef.current === peer) setFriendStatus('error')
    })
  }

  function leaveFriend() {
    const wasGuest = seatRef.current === 'guest'
    disconnect()
    seatRef.current = 'solo'
    setSeat('solo')
    setFriendStatus('idle')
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

  const lastMove = history.at(-1) ?? null
  const engineTurn = mode === 'engine' && seat === 'solo' && gameRef.current.turn() !== humanColor
  const legalTargets =
    selected && canHumanMove()
      ? gameRef.current
          .moves({ square: selected, verbose: true })
          .map((move) => move.to)
      : []

  return {
    fen,
    history,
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
    result: gameResult(gameRef.current),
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
