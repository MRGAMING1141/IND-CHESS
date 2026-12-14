import { useMemo, useState } from 'react'
import { Chess, type Square } from 'chess.js'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeftRight, Check, ChevronDown, CircleHelp, Crown, History, Menu, RotateCcw, Swords, Trophy, UserRound, Users, X } from 'lucide-react'
import './styles.css'

const glyphs: Record<string, string> = {
  wk:'♔', wq:'♕', wr:'♖', wb:'♗', wn:'♘', wp:'♙',
  bk:'♚', bq:'♛', br:'♜', bb:'♝', bn:'♞', bp:'♟',
}
const files = 'abcdefgh'
type Mode = 'Local game' | 'Play online' | 'Play computer' | 'Play a friend'

export default function App() {
  const [game, setGame] = useState(() => new Chess())
  const [selected, setSelected] = useState<Square | null>(null)
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const [mode, setMode] = useState<Mode>('Local game')
  const [modeOpen, setModeOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const legalMoves = selected ? game.moves({ square: selected, verbose: true }) : []
  const targets = legalMoves.map(move => move.to)
  const lastMove = game.history({ verbose: true }).at(-1)
  const history = game.history()
  const movePairs = useMemo(() => {
    const rows: { number: number; white: string; black: string }[] = []
    for (let i = 0; i < history.length; i += 2) rows.push({ number: i / 2 + 1, white: history[i], black: history[i + 1] ?? '' })
    return rows
  }, [history.join('|')])
  const squares = useMemo(() => {
    const ranks = orientation === 'white' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8]
    const columns = orientation === 'white' ? [...files] : [...files].reverse()
    return ranks.flatMap(rank => columns.map(file => {
      const square = (file + rank) as Square
      return { square, rank, file, piece: game.get(square) }
    }))
  }, [game, orientation])

  const sideToMove = game.turn() === 'w' ? 'White' : 'Black'
  const winner = game.turn() === 'w' ? 'Black' : 'White'
  const gameStatus = game.isCheckmate() ? `Checkmate · ${winner} wins`
    : game.isStalemate() ? 'Draw · stalemate'
    : game.isThreefoldRepetition() ? 'Draw · repetition'
    : game.isInsufficientMaterial() ? 'Draw · insufficient material'
    : game.isDraw() ? 'Game drawn'
    : game.isCheck() ? `${sideToMove} is in check`
    : `${sideToMove} to move`

  function playMove(from: Square, to: Square) {
    const next = new Chess(game.fen())
    try {
      const moving = next.get(from)
      const move = next.move({ from, to, promotion: moving?.type === 'p' && (to.endsWith('8') || to.endsWith('1')) ? 'q' : undefined })
      setGame(next)
      setSelected(null)
      setNotice(move ? `${move.color === 'w' ? 'White' : 'Black'} · ${move.san}` : '')
    } catch {
      setSelected(null)
    }
  }

  function selectSquare(square: Square) {
    if (game.isGameOver()) return
    const piece = game.get(square)
    if (selected && targets.includes(square)) {
      playMove(selected, square)
      return
    }
    if (piece && piece.color === game.turn()) {
      setSelected(square)
      return
    }
    setSelected(null)
  }

  function resetGame() {
    setGame(new Chess())
    setSelected(null)
    setNotice('Fresh board · White to move')
  }

  function undoMove() {
    if (!history.length) return
    const next = new Chess(game.fen())
    next.undo()
    setGame(next)
    setSelected(null)
    setNotice('Last move undone')
  }

  const modes: { name: Mode; detail: string; icon: typeof Users; ready: boolean }[] = [
    { name: 'Local game', detail: 'Two players · same device', icon: Users, ready: true },
    { name: 'Play online', detail: 'Live matchmaking', icon: Swords, ready: false },
    { name: 'Play computer', detail: 'Practice against Stockfish', icon: Crown, ready: false },
    { name: 'Play a friend', detail: 'Private room invite', icon: UserRound, ready: false },
  ]

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={resetGame} aria-label="IND Chess home">
        <span className="brand-mark">♞</span>
        <span className="brand-copy">IND <b>CHESS</b><small>PLAY · LEARN · IMPROVE</small></span>
      </button>
      <nav className="desktop-nav" aria-label="Main navigation">
        <span className="nav-current"><Swords size={16}/> Play</span>
        <span className="nav-muted"><CircleHelp size={16}/> Learn</span>
        <span className="nav-muted"><Trophy size={16}/> Leaderboard</span>
        <span className="nav-muted"><History size={16}/> Games</span>
      </nav>
      <div className="top-actions">
        <span className="free-pill"><i/>100% FREE</span>
        <button className="login-btn" onClick={() => setLoginOpen(true)}>Sign in <UserRound size={16}/></button>
        <button className="mobile-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu">{menuOpen ? <X/> : <Menu/>}</button>
      </div>
    </header>
    {menuOpen && <div className="mobile-menu"><span>Play</span><span>Learn · Coming soon</span><span>Leaderboard · Coming soon</span></div>}

    <main className="main-content">
      <section className="intro">
        <div className="eyebrow">THE BOARD IS YOURS</div>
        <h1>Think clearly.<br/><em>Move boldly.</em></h1>
        <p>A focused chess space to play, learn and improve. No paywalls. Just chess.</p>
      </section>

      <div className="game-grid">
        <section className="board-section" aria-label="Chess game">
          <div className="player-card opponent">
            <div className="player-avatar dark-avatar">♟</div>
            <div className="player-info"><b>{mode === 'Local game' ? 'Black' : 'Guest opponent'}</b><small>{mode === 'Local game' ? 'Local player' : 'Unrated match'}</small></div>
            <span className="player-rating">—</span>
            <span className={game.turn() === 'b' && !game.isGameOver() ? 'turn-indicator active-turn' : 'turn-indicator'}>{game.turn() === 'b' && !game.isGameOver() ? 'YOUR TURN' : 'BLACK'}</span>
          </div>

          <div className="board-shell">
            <div className="chessboard" role="grid" aria-label="Interactive chessboard">
              {squares.map(({ square, rank, file, piece }) => {
                const isLight = (rank + files.indexOf(file)) % 2 === 0
                const isLast = lastMove?.from === square || lastMove?.to === square
                const isTarget = targets.includes(square)
                const label = piece ? `${piece.color === 'w' ? 'White' : 'Black'} ${piece.type === 'n' ? 'knight' : ({ p:'pawn', r:'rook', b:'bishop', q:'queen', k:'king' } as Record<string,string>)[piece.type]}` : 'empty'
                return <button
                  key={square}
                  role="gridcell"
                  aria-label={`${square}, ${label}`}
                  aria-selected={selected === square}
                  className={['square', isLight ? 'light' : 'dark', isLast ? 'last-move' : '', selected === square ? 'selected' : '', isTarget ? 'legal-target' : ''].filter(Boolean).join(' ')}
                  onClick={() => selectSquare(square)}
                >
                  {piece && <span className={`piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}`}>{glyphs[piece.color + piece.type]}</span>}
                  {isTarget && <span className={piece ? 'capture-ring' : 'move-dot'}/>}
                  {file === (orientation === 'white' ? 'a' : 'h') && <small className="rank-label">{rank}</small>}
                  {rank === (orientation === 'white' ? 1 : 8) && <small className="file-label">{file}</small>}
                </button>
              })}
            </div>
          </div>

          <div className="board-controls">
            <div className="player-card you-card">
              <div className="player-avatar light-avatar">♙</div>
              <div className="player-info"><b>{mode === 'Local game' ? 'White' : 'You'} <span className="you-tag">YOU</span></b><small>Playing as {orientation}</small></div>
              <span className="player-rating">—</span>
            </div>
            <div className="control-actions">
              <button className="icon-control" onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')} aria-label="Flip board" title="Flip board"><ArrowLeftRight size={18}/></button>
              <button className="icon-control" onClick={undoMove} disabled={!history.length} aria-label="Undo last move" title="Undo last move"><RotateCcw size={18}/></button>
              <button className="new-game" onClick={resetGame}>New game <RotateCcw size={14}/></button>
            </div>
          </div>
          <AnimatePresence>{notice && <motion.div className="notice" initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} exit={{opacity:0}}>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14}/></button></motion.div>}</AnimatePresence>
        </section>

        <aside className="side-column">
          <section className="panel mode-panel">
            <div className="panel-kicker">START A GAME</div>
            <h2>Choose how to play</h2>
            <button className="mode-select" onClick={() => setModeOpen(!modeOpen)} aria-expanded={modeOpen}>
              <span className="mode-icon"><Swords size={19}/></span>
              <span className="mode-copy"><b>{mode}</b><small>{modes.find(item => item.name === mode)?.detail}</small></span>
              <ChevronDown size={17}/>
            </button>
            <AnimatePresence>{modeOpen && <motion.div className="mode-menu" initial={{opacity:0,height:0}} animate={{opacity:1,height:'auto'}} exit={{opacity:0,height:0}}>
              {modes.map(item => <button key={item.name} className="mode-option" onClick={() => {
                setModeOpen(false)
                if (item.ready) { setMode(item.name); resetGame() }
                else setNotice(`${item.name} is not online yet. Local chess is ready to play.`)
              }}><item.icon size={18}/><span><b>{item.name}</b><small>{item.detail}</small></span>{item.ready ? <Check size={16}/> : <span className="soon">SOON</span>}</button>)}
            </motion.div>}</AnimatePresence>
            <div className="mode-summary"><span className="summary-dot"/> {mode === 'Local game' ? 'Ready · no account required' : 'Feature in development'}</div>
            <div className="panel-divider"/>
            <div className="game-status"><span className="status-label">GAME STATUS</span><b>{gameStatus}</b><small>{game.isGameOver() ? 'Start a new game to play again.' : 'Select a piece to see every legal move.'}</small></div>
          </section>

          <section className="panel history-panel">
            <div className="history-title"><div><div className="panel-kicker">MOVE-BY-MOVE</div><h3>Game history</h3></div><span>{history.length} plies</span></div>
            <div className="history-list">
              {movePairs.length ? movePairs.map(row => <div className="move-row" key={row.number}><span>{row.number}.</span><b>{row.white}</b><b>{row.black}</b></div>) : <div className="empty-history"><span>♙</span><b>Your game starts here</b><small>Moves appear here as you play.</small></div>}
            </div>
            <div className="history-footer"><span>STANDARD CHESS</span><span>{game.isGameOver() ? 'COMPLETED' : 'IN PROGRESS'}</span></div>
          </section>
          <div className="fair-play"><span>✦</span><div><b>Fair play. Always free.</b><small>One board, endless ways to improve.</small></div></div>
        </aside>
      </div>
    </main>
    <footer><span>© 2026 IND CHESS</span><span>Built for the love of chess.</span><button onClick={() => setNotice('Support centre is coming soon.')}>Help & support</button></footer>

    <AnimatePresence>{loginOpen && <motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={() => setLoginOpen(false)}><motion.section className="login-modal" initial={{y:18,opacity:0}} animate={{y:0,opacity:1}} exit={{y:18,opacity:0}} onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setLoginOpen(false)} aria-label="Close"><X size={18}/></button><div className="modal-mark">♞</div><div className="panel-kicker">IND CHESS ACCOUNT</div><h2>Your chess journey starts here.</h2><p>Account registration and cloud game saving are being built. You can play a complete local game without signing in.</p><button className="primary-action" onClick={() => setLoginOpen(false)}>Continue as guest</button></motion.section></motion.div>}</AnimatePresence>
  </div>
}
