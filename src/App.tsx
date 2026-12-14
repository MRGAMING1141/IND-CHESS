import { useEffect, useMemo, useState } from 'react'
import { Chess, type Square } from 'chess.js'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeftRight, BookOpen, Bot, Check, ChevronRight, CircleHelp, Clock3,
  Crown, Gamepad2, History, Home, Menu, Puzzle, RotateCcw, Settings2,
  ShieldCheck, Swords, Trophy, UserRound, Users, X, Zap
} from 'lucide-react'
import './styles.css'

const files = 'abcdefgh'
const glyphs: Record<string, string> = { wk:'♔',wq:'♕',wr:'♖',wb:'♗',wn:'♘',wp:'♙',bk:'♚',bq:'♛',br:'♜',bb:'♝',bn:'♞',bp:'♟' }
type Page = 'Home' | 'Play' | 'Learn' | 'Puzzles' | 'Leaderboard' | 'History' | 'Profile'
type Mode = 'AI' | 'Local' | 'Online' | 'Custom'
type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced'

const material: Record<string, number> = { p:100,n:320,b:330,r:500,q:900,k:0 }
function evaluate(game: Chess) {
  let score = 0
  for (const row of game.board()) for (const piece of row) if (piece) score += (piece.color === 'b' ? 1 : -1) * material[piece.type]
  return score
}
function chooseAiMove(position: Chess, difficulty: Difficulty) {
  const moves = position.moves({ verbose: true })
  if (!moves.length) return null
  const scored = moves.map(move => {
    const next = new Chess(position.fen())
    next.move(move)
    let score = evaluate(next)
    if (next.isCheckmate()) score += 100000
    else if (next.isCheck()) score += 24
    const center = ['d4','e4','d5','e5']
    if (center.includes(move.to)) score += difficulty === 'Beginner' ? 6 : 14
    if (move.captured) score += material[move.captured] * .7
    if (difficulty !== 'Beginner' && !next.isGameOver()) {
      const replies = next.moves({ verbose: true })
      let worst = Infinity
      for (const reply of replies) {
        const response = new Chess(next.fen())
        response.move(reply)
        worst = Math.min(worst, evaluate(response))
      }
      if (Number.isFinite(worst)) score = difficulty === 'Advanced' ? worst : (score + worst) / 2
    }
    if (difficulty === 'Beginner') score += Math.random() * 150 - 75
    return { move, score }
  })
  scored.sort((a,b) => b.score - a.score)
  const pool = difficulty === 'Beginner' ? scored.slice(0, Math.min(4, scored.length)) : scored.slice(0, Math.min(2, scored.length))
  return pool[Math.floor(Math.random() * pool.length)].move
}

export default function App() {
  const [page, setPage] = useState<Page>('Home')
  const [gameStarted, setGameStarted] = useState(false)
  const [mode, setMode] = useState<Mode>('Local')
  const [game, setGame] = useState(() => new Chess())
  const [selected, setSelected] = useState<Square | null>(null)
  const [orientation, setOrientation] = useState<'white'|'black'>('white')
  const [playerColor, setPlayerColor] = useState<'white'|'black'>('white')
  const [difficulty, setDifficulty] = useState<Difficulty>('Intermediate')
  const [timeControl, setTimeControl] = useState('10 + 0')
  const [customOpen, setCustomOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [notice, setNotice] = useState('')
  const [puzzleHint, setPuzzleHint] = useState(false)
  const [puzzleSolved, setPuzzleSolved] = useState(false)
  const [onlinePanel, setOnlinePanel] = useState(false)

  const history = game.history()
  const verboseHistory = game.history({ verbose: true })
  const lastMove = verboseHistory.at(-1)
  const targets = selected ? game.moves({ square: selected, verbose: true }).map(m => m.to) : []
  const squares = useMemo(() => {
    const ranks = orientation === 'white' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8]
    const columns = orientation === 'white' ? [...files] : [...files].reverse()
    return ranks.flatMap(rank => columns.map(file => {
      const square = (file + rank) as Square
      return { square, rank, file, piece: game.get(square) }
    }))
  }, [game, orientation])
  const movePairs = useMemo(() => {
    const rows: {number:number;white:string;black:string}[] = []
    for (let i=0;i<history.length;i+=2) rows.push({number:i/2+1,white:history[i],black:history[i+1] ?? ''})
    return rows
  }, [history.join('|')])

  const side = game.turn() === 'w' ? 'White' : 'Black'
  const winner = game.turn() === 'w' ? 'Black' : 'White'
  const status = game.isCheckmate() ? `Checkmate · ${winner} wins` : game.isStalemate() ? 'Draw · stalemate' : game.isDraw() ? 'Game drawn' : game.isCheck() ? `${side} is in check` : `${side} to move`

  useEffect(() => {
    if (mode !== 'AI' || game.isGameOver()) return
    const aiTurn = playerColor === 'white' ? 'b' : 'w'
    if (game.turn() !== aiTurn) return
    const next = new Chess(game.fen())
    const move = chooseAiMove(next, difficulty)
    if (move) {
      next.move(move)
      setGame(next)
      setSelected(null)
      setNotice(`IND AI played ${move.san}`)
    }
  }, [game, mode, playerColor, difficulty])

  function startGame(nextMode: Mode, color: 'white'|'black' = 'white') {
    setMode(nextMode)
    setPlayerColor(color)
    setOrientation(color)
    setGame(new Chess())
    setSelected(null)
    setNotice('')
    setPage('Play')
    setGameStarted(true)
    setCustomOpen(false)
    setOnlinePanel(nextMode === 'Online')
    if (nextMode === 'Online') setNotice('Online matchmaking needs the multiplayer service. This lobby is a preview for now.')
  }
  function resetGame() { setGame(new Chess()); setSelected(null); setNotice('New game started') }
  function undoMove() {
    if (!history.length) return
    const next = new Chess(game.fen())
    next.undo()
    if (mode === 'AI' && next.history().length) next.undo()
    setGame(next); setSelected(null); setNotice('Move undone')
  }
  function makeMove(from: Square, to: Square) {
    const next = new Chess(game.fen())
    try {
      const moving = next.get(from)
      const move = next.move({ from, to, promotion: moving?.type === 'p' && (to.endsWith('8') || to.endsWith('1')) ? 'q' : undefined })
      setGame(next); setSelected(null); setNotice(move ? `${move.color === 'w' ? 'White' : 'Black'} · ${move.san}` : '')
    } catch { setSelected(null) }
  }
  function selectSquare(square: Square) {
    if (game.isGameOver() || (mode === 'AI' && game.turn() !== (playerColor === 'white' ? 'w' : 'b'))) return
    const piece = game.get(square)
    if (selected && targets.includes(square)) { makeMove(selected,square); return }
    if (piece && piece.color === game.turn()) { setSelected(square); return }
    setSelected(null)
  }
  function navigate(next: Page) { setPage(next); if (next === 'Play') setGameStarted(false); setMobileNav(false); setNotice('') }

  const navItems: {name:Page;icon:typeof Home}[] = [
    {name:'Home',icon:Home},{name:'Play',icon:Gamepad2},{name:'Learn',icon:BookOpen},
    {name:'Puzzles',icon:Puzzle},{name:'Leaderboard',icon:Trophy},{name:'History',icon:History},{name:'Profile',icon:UserRound}
  ]

  const board = <section className="board-area">
    <div className="player-line">
      <div className="avatar avatar-dark">{mode === 'AI' ? '♞' : '♟'}</div>
      <div className="player-label"><b>{mode === 'AI' ? 'IND Chess AI' : mode === 'Online' ? 'Online opponent' : 'Black player'}</b><small>{mode === 'AI' ? difficulty + ' level' : mode === 'Online' ? 'Waiting for connection' : 'Opponent'}</small></div>
      <span className="rating-placeholder">{mode === 'AI' ? 'BOT' : '—'}</span>
      <span className={game.turn() === 'b' ? 'turn-chip active' : 'turn-chip'}>{game.turn() === 'b' ? 'TO MOVE' : 'BLACK'}</span>
    </div>
    <div className="board-frame"><div className="chessboard" role="grid" aria-label="Chess board">
      {squares.map(({square,rank,file,piece}) => {
        const light = (rank + files.indexOf(file)) % 2 === 0
        const last = lastMove?.from === square || lastMove?.to === square
        const isTarget = targets.includes(square)
        const pieceName = piece ? ({p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'} as Record<string,string>)[piece.type] : 'empty'
        return <button key={square} role="gridcell" aria-label={square + ' ' + pieceName} className={['square',light?'light':'dark',last?'last-move':'',selected===square?'selected':''].filter(Boolean).join(' ')} onClick={() => selectSquare(square)}>
          {piece && <span className={`piece ${piece.color === 'w' ? 'white-piece':'black-piece'}`}>{glyphs[piece.color+piece.type]}</span>}
          {isTarget && <span className={piece?'capture-ring':'move-dot'}/>}
          {file === (orientation==='white'?'a':'h') && <small className="rank-label">{rank}</small>}
          {rank === (orientation==='white'?1:8) && <small className="file-label">{file}</small>}
        </button>
      })}
    </div></div>
    <div className="player-line bottom-player">
      <div className="avatar avatar-light">♙</div>
      <div className="player-label"><b>{mode === 'AI' ? 'You' : mode === 'Online' ? 'You' : 'White player'} <i>YOU</i></b><small>Playing as {orientation}</small></div>
      <span className="rating-placeholder">—</span>
      <span className={game.turn() === 'w' ? 'turn-chip active' : 'turn-chip'}>{game.turn() === 'w' ? 'TO MOVE' : 'WHITE'}</span>
    </div>
    <div className="board-toolbar">
      <button className="square-action" onClick={() => setOrientation(orientation==='white'?'black':'white')} title="Flip board"><ArrowLeftRight size={17}/></button>
      <button className="square-action" onClick={undoMove} disabled={!history.length} title="Undo move"><RotateCcw size={17}/></button>
      <button className="soft-action" onClick={resetGame}>New game <RotateCcw size={14}/></button>
      <span className="game-state">{status}</span>
    </div>
    {notice && <div className="notice-bar">{notice}<button onClick={() => setNotice('')}><X size={14}/></button></div>}
  </section>

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => navigate('Home')}><span className="brand-mark">♞</span><span className="brand-copy">IND <b>CHESS</b><small>PLAY · LEARN · IMPROVE</small></span></button>
      <nav className="desktop-nav">{navItems.slice(0,5).map(item => <button key={item.name} className={page===item.name?'nav-active':''} onClick={() => navigate(item.name)}><item.icon size={16}/>{item.name}</button>)}</nav>
      <div className="top-actions"><span className="free-pill"><i/>100% FREE</span><button className="login-btn" onClick={() => setLoginOpen(true)}>Sign in <UserRound size={15}/></button><button className="mobile-toggle" onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation">{mobileNav?<X/>:<Menu/>}</button></div>
    </header>
    {mobileNav && <nav className="mobile-nav">{navItems.map(item=><button key={item.name} className={page===item.name?'nav-active':''} onClick={()=>navigate(item.name)}><item.icon size={17}/>{item.name}</button>)}</nav>}

    <main className="main-content">
      {page === 'Home' && <div className="home-page">
        <section className="hero">
          <div className="hero-copy"><div className="eyebrow"><span/> YOUR NEXT MOVE STARTS HERE</div><h1>Play smarter.<br/><em>Every single move.</em></h1><p>Challenge yourself, sharpen your skills and enjoy chess. Completely free, always.</p><div className="hero-buttons"><button className="primary-btn" onClick={()=>navigate('Play')}>Play chess <ChevronRight size={17}/></button><button className="outline-btn" onClick={()=>navigate('Learn')}>Learn chess <BookOpen size={16}/></button></div><div className="hero-proof"><span><ShieldCheck size={15}/> Free to play</span><span><Zap size={15}/> Instant local games</span></div></div>
          <div className="hero-art"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-king">♞</div><div className="hero-caption">THINK AHEAD · PLAY YOUR GAME</div><div className="hero-mini">♜　♝　♛　♚</div></div>
        </section>
        <section className="section-block"><div className="section-heading"><div><div className="eyebrow">CHOOSE YOUR ARENA</div><h2>How do you want to play?</h2></div><button className="text-link" onClick={()=>navigate('Play')}>All game modes <ChevronRight size={15}/></button></div>
          <div className="mode-cards">
            <button className="mode-card featured" onClick={()=>startGame('AI')}><span className="mode-card-icon"><Bot/></span><span className="mode-tag">PLAY NOW</span><b>Play vs AI</b><small>Practice against IND Chess AI. Pick your level.</small><span className="card-arrow"><ChevronRight/></span></button>
            <button className="mode-card" onClick={()=>startGame('Online')}><span className="mode-card-icon"><Swords/></span><b>Online 1v1</b><small>Find an opponent and play in real time.</small><span className="card-arrow"><ChevronRight/></span></button>
            <button className="mode-card" onClick={()=>startGame('Local')}><span className="mode-card-icon"><Users/></span><b>Two players</b><small>Play together on the same device.</small><span className="card-arrow"><ChevronRight/></span></button>
            <button className="mode-card" onClick={()=>setCustomOpen(true)}><span className="mode-card-icon"><Settings2/></span><b>Custom game</b><small>Choose your side and time control.</small><span className="card-arrow"><ChevronRight/></span></button>
          </div>
        </section>
        <section className="home-lower"><button className="feature-tile" onClick={()=>navigate('Puzzles')}><span className="tile-icon"><Puzzle/></span><span><b>Daily chess puzzle</b><small>Train your pattern recognition.</small></span><ChevronRight/></button><button className="feature-tile" onClick={()=>navigate('Learn')}><span className="tile-icon"><BookOpen/></span><span><b>Learn the game</b><small>Build your chess fundamentals.</small></span><ChevronRight/></button><button className="feature-tile" onClick={()=>navigate('Leaderboard')}><span className="tile-icon"><Trophy/></span><span><b>Leaderboard</b><small>Rankings arrive with online accounts.</small></span><ChevronRight/></button></section>
      </div>}

      {page === 'Play' && !gameStarted && <div className="play-page">
        <div className="page-heading"><div><div className="eyebrow">GAME LOBBY</div><h1>Choose your game</h1><p>Pick a mode and get to the board.</p></div></div>
        <div className="lobby-grid">
          <button className="lobby-card ai-lobby" onClick={()=>startGame('AI')}><Bot/><b>Play vs AI</b><small>Challenge IND Chess AI at three difficulty levels.</small><span>START GAME <ChevronRight size={15}/></span></button>
          <button className="lobby-card" onClick={()=>startGame('Online')}><Swords/><b>Online 1v1</b><small>Matchmaking and rated games.</small><span>OPEN LOBBY <ChevronRight size={15}/></span></button>
          <button className="lobby-card" onClick={()=>startGame('Local')}><Users/><b>Local 2 players</b><small>Take turns on one device.</small><span>START GAME <ChevronRight size={15}/></span></button>
          <button className="lobby-card" onClick={()=>setCustomOpen(true)}><Settings2/><b>Custom game</b><small>Set your side and preferred time control.</small><span>SET UP <ChevronRight size={15}/></span></button>
        </div>
        {onlinePanel && <div className="panel online-notice"><div className="online-dot"/><div><b>Online lobby preview</b><p>Matchmaking is not connected yet. Supabase Realtime game rooms, player presence and move validation must be added before real opponents can join.</p></div><button onClick={()=>setOnlinePanel(false)}><X size={16}/></button></div>}
        <div className="play-info"><ShieldCheck/><span><b>Free games. No paywall.</b><small>Local and AI modes run in your browser. Online play activates after multiplayer setup.</small></span></div>
      </div>}

      {page === 'Learn' && <div className="content-page"><div className="page-heading"><div><div className="eyebrow">CHESS SCHOOL</div><h1>Learn chess</h1><p>Start with the basics and build your understanding one lesson at a time.</p></div></div><div className="lesson-grid">{[{n:'01',t:'The chessboard',d:'Files, ranks, squares and board setup.',ic:'▦'},{n:'02',t:'How pieces move',d:'Learn the movement of all six pieces.',ic:'♞'},{n:'03',t:'Check & checkmate',d:'Understand threats and how games end.',ic:'♚'},{n:'04',t:'Opening principles',d:'Develop pieces and control the centre.',ic:'♟'},{n:'05',t:'Tactics',d:'Forks, pins, skewers and discovered attacks.',ic:'⚔'},{n:'06',t:'Endgames',d:'Convert an advantage into a win.',ic:'♕'}].map(x=><article className="lesson-card" key={x.n}><span>{x.n}</span><i>{x.ic}</i><b>{x.t}</b><small>{x.d}</small><button onClick={()=>setNotice(`Lesson “${x.t}” content is being prepared.`)}>Open lesson <ChevronRight size={14}/></button></article>)}</div></div>}

      {page === 'Puzzles' && <div className="content-page"><div className="page-heading"><div><div className="eyebrow">DAILY TRAINING</div><h1>Chess puzzles</h1><p>Look for forcing moves. Find the best continuation.</p></div><span className="daily-pill">DAILY CHALLENGE</span></div><div className="puzzle-feature"><div className="puzzle-symbol">♛</div><div><div className="eyebrow">PUZZLE 001 · BEGINNER</div><h2>Find the winning move</h2><p>White to move. Find the strongest move for White.</p><div className="puzzle-actions"><button className="primary-btn" onClick={()=>setPuzzleHint(!puzzleHint)}>{puzzleHint?'Hide hint':'Show hint'} <CircleHelp size={15}/></button><button className="outline-btn" onClick={()=>setPuzzleSolved(!puzzleSolved)}>{puzzleSolved?'Hide answer':'Reveal answer'}</button></div>{puzzleHint&&<small className="puzzle-answer">Hint: Look for a forcing queen move near the enemy king.</small>}{puzzleSolved&&<small className="puzzle-answer">Puzzle board and verified answer will be added with the puzzle set.</small>}</div></div><p className="muted-note">Puzzle content is a UI preview; verified puzzle positions are not loaded yet.</p></div>}

      {page === 'Leaderboard' && <div className="content-page"><div className="page-heading"><div><div className="eyebrow">THE TOP PLAYERS</div><h1>Leaderboard</h1><p>Player ratings will appear when ranked online games go live.</p></div><span className="daily-pill">SEASON 01</span></div><div className="empty-state"><Trophy/><h2>Rankings are coming</h2><p>Play online, complete rated matches and climb the IND Chess leaderboard.</p><button className="primary-btn" onClick={()=>navigate('Play')}>Explore game modes <ChevronRight size={15}/></button></div></div>}

      {page === 'History' && <div className="content-page"><div className="page-heading"><div><div className="eyebrow">YOUR MATCHES</div><h1>Game history</h1><p>Moves from your current local game are shown below.</p></div></div><div className="history-panel-full"><div className="history-head"><b>Current game · {mode}</b><span>{history.length} half-moves</span></div>{movePairs.length?movePairs.map(row=><div className="move-row" key={row.number}><span>{row.number}.</span><b>{row.white}</b><b>{row.black}</b></div>):<div className="empty-state compact"><History/><b>No moves yet</b><p>Start a game and your move list will appear here.</p><button className="primary-btn" onClick={()=>navigate('Play')}>Start playing</button></div>}</div></div>}

      {page === 'Profile' && <div className="content-page"><div className="page-heading"><div><div className="eyebrow">PLAYER PROFILE</div><h1>Your chess profile</h1><p>Sign in when accounts are available to save your progress across devices.</p></div></div><div className="profile-card"><div className="profile-avatar">♘</div><div><h2>Guest player</h2><span>Unrated · Playing locally</span></div><button className="primary-btn" onClick={()=>setLoginOpen(true)}>Sign in <UserRound size={15}/></button></div><div className="stats-grid"><div><small>RATING</small><b>—</b></div><div><small>GAMES PLAYED</small><b>Local only</b></div><div><small>WIN RATE</small><b>—</b></div></div></div>}

      {page === 'Play' && gameStarted && <div className="active-game">
        <div className="game-topline"><button className="back-link" onClick={()=>navigate('Play')}><ChevronRight className="back-chevron" size={15}/> Game lobby</button><span className="mode-label">{mode==='AI'?'VS IND AI':mode==='Online'?'ONLINE 1V1':mode==='Custom'?'CUSTOM GAME':'LOCAL 2 PLAYERS'}</span></div>
        <div className="game-layout">{board}<aside className="game-sidebar">
          <div className="panel"><div className="eyebrow">GAME DETAILS</div><h2>{mode==='AI'?'Play vs IND AI':mode==='Online'?'Online match':mode==='Custom'?'Custom game':'Two players'}</h2>{mode==='AI'&&<div className="setting-row"><span>AI difficulty</span><select value={difficulty} onChange={e=>{setDifficulty(e.target.value as Difficulty);resetGame()}}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></div>}<div className="setting-row"><span>Time control</span><b>{timeControl}</b></div><div className="setting-row"><span>Game status</span><b>{status}</b></div><button className="wide-outline" onClick={resetGame}>Restart game <RotateCcw size={15}/></button></div>
          <div className="panel"><div className="history-head"><div><div className="eyebrow">MOVE LIST</div><h3>Moves</h3></div><span>{history.length}</span></div><div className="history-scroll">{movePairs.length?movePairs.map(row=><div className="move-row" key={row.number}><span>{row.number}.</span><b>{row.white}</b><b>{row.black}</b></div>):<div className="empty-moves">Moves will appear here.</div>}</div><button className="wide-outline" onClick={undoMove} disabled={!history.length}>Undo last turn <RotateCcw size={14}/></button></div>
        </aside></div>
      </div>}
    </main>
    <footer><span>© 2026 IND CHESS</span><span>Play · Learn · Improve</span><span>100% FREE</span></footer>

    <AnimatePresence>{customOpen&&<motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setCustomOpen(false)}><motion.div className="setup-modal" initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} exit={{y:20,opacity:0}} onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setCustomOpen(false)}><X/></button><div className="eyebrow">MAKE IT YOUR GAME</div><h2>Custom game setup</h2><p>Choose your side and time control.</p><label>Play as</label><div className="choice-row"><button className={playerColor==='white'?'choice selected-choice':'choice'} onClick={()=>setPlayerColor('white')}>♔ White</button><button className={playerColor==='black'?'choice selected-choice':'choice'} onClick={()=>setPlayerColor('black')}>♚ Black</button><button className="choice" onClick={()=>setPlayerColor(Math.random()>.5?'white':'black')}>Random</button></div><label>Time control</label><div className="time-grid">{['1 + 0','3 + 0','5 + 0','10 + 0','15 + 10','30 + 0'].map(t=><button key={t} className={timeControl===t?'time-choice selected-choice':'time-choice'} onClick={()=>setTimeControl(t)}>{t}<small>{t.includes('1 +')?'Bullet':t.includes('3 +')||t.includes('5 +')?'Blitz':'Rapid'}</small></button>)}</div><button className="primary-btn full-btn" onClick={()=>startGame('Custom',playerColor)}>Create game <ChevronRight size={16}/></button></motion.div></motion.div>}</AnimatePresence>
    <AnimatePresence>{loginOpen&&<motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setLoginOpen(false)}><motion.div className="setup-modal login-modal" initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} exit={{y:20,opacity:0}} onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setLoginOpen(false)}><X/></button><div className="modal-mark">♞</div><div className="eyebrow">IND CHESS ACCOUNT</div><h2>Save your chess journey.</h2><p>Secure username login, profiles and cloud saves will be enabled with the account backend. Guest play is available now.</p><button className="primary-btn full-btn" onClick={()=>setLoginOpen(false)}>Continue as guest</button></motion.div></motion.div>}</AnimatePresence>
  </div>
}
