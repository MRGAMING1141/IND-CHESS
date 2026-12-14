import { useMemo, useState } from 'react'
import { Chess, type Square } from 'chess.js'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeftRight, ChevronDown, CircleHelp, Crown, History, Menu, RotateCcw, Swords, Trophy, UserRound, Users, X } from 'lucide-react'
import { isSupabaseConfigured } from './lib/supabase'

const pieces: Record<string, string> = { wk:'♔', wq:'♕', wr:'♖', wb:'♗', wn:'♘', wp:'♙', bk:'♚', bq:'♛', br:'♜', bb:'♝', bn:'♞', bp:'♟' }
const letters = 'abcdefgh'

export default function App() {
  const [game, setGame] = useState(() => new Chess())
  const [selected, setSelected] = useState<Square | null>(null)
  const [orientation, setOrientation] = useState<'white'|'black'>('white')
  const [activeTab, setActiveTab] = useState('Play')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [mode, setMode] = useState('Play online')
  const [showModes, setShowModes] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [notice, setNotice] = useState('')

  const board = useMemo(() => {
    const ranks = orientation === 'white' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8]
    const cols = orientation === 'white' ? [...letters] : [...letters].reverse()
    return ranks.flatMap(rank => cols.map(file => ({ square: (file + rank) as Square, piece: game.get((file + rank) as Square) })))
  }, [game, orientation])
  const history = game.history()
  const targets = selected ? game.moves({ square: selected, verbose: true }).map(move => move.to) : []
  const lastMove = game.history({ verbose: true }).at(-1)
  const turn = game.turn() === 'w' ? 'White' : 'Black'
  const status = game.isCheckmate() ? `Checkmate · ${turn === 'White' ? 'Black' : 'White'} wins` : game.isDraw() ? 'Game drawn' : game.isCheck() ? `${turn} is in check` : `${turn} to move`

  function selectSquare(square: Square) {
    if (game.isGameOver()) return
    const piece = game.get(square)
    if (selected && targets.includes(square)) {
      const next = new Chess(game.fen())
      try {
        const move = next.move({ from: selected, to: square, promotion: 'q' })
        setGame(next); setSelected(null)
        if (move) setNotice(`${move.color === 'w' ? 'White' : 'Black'} played ${move.san}`)
      } catch { setSelected(null) }
      return
    }
    setSelected(piece && piece.color === game.turn() ? square : null)
  }
  function reset() { setGame(new Chess()); setSelected(null); setNotice('New game started') }
  function undo() {
    const next = new Chess()
    history.slice(0, -2).forEach(san => next.move(san))
    setGame(next); setSelected(null); setNotice('Last turn undone')
  }
  const pairs: string[][] = []
  for (let i = 0; i < history.length; i += 2) pairs.push([history[i], history[i + 1] ?? ''])
  const nav = [{label:'Play',icon:Swords},{label:'Puzzles',icon:CircleHelp},{label:'Ranking',icon:Trophy},{label:'History',icon:History}]
  const modes = [{title:'Play online',desc:'Find an opponent',icon:Users},{title:'Play computer',desc:'Practice against AI',icon:Crown},{title:'Play a friend',desc:'Create a private room',icon:UserRound},{title:'Two players',desc:'Play on this device',icon:ArrowLeftRight}]

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => setActiveTab('Play')} aria-label="IND Chess home"><span className="brand-mark">♞</span><span>IND <b>CHESS</b><small>PLAY · LEARN · IMPROVE</small></span></button>
      <nav className="desktop-nav">{nav.map(item => <button key={item.label} className={activeTab===item.label?'nav-link active':'nav-link'} onClick={() => setActiveTab(item.label)}><item.icon size={16}/>{item.label}</button>)}</nav>
      <div className="top-actions"><span className="free-pill"><i/>100% FREE</span><button className="login-btn" onClick={() => setShowLogin(true)}>Sign in <UserRound size={16}/></button><button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle menu">{mobileMenu?<X/>:<Menu/>}</button></div>
    </header>
    {mobileMenu && <nav className="mobile-nav">{nav.map(item=><button key={item.label} onClick={()=>{setActiveTab(item.label);setMobileMenu(false)}}><item.icon size={16}/>{item.label}</button>)}</nav>}
    <main className="main-content">
      <section className="welcome-row"><div><div className="eyebrow">— THE BOARD IS YOURS</div><h1>Make your <em>next move.</em></h1><p>A place to play sharper, learn faster and enjoy every game.</p></div><div className="welcome-stat"><ShieldIcon/><span><b>Fair play first</b><small>Built for everyone</small></span></div></section>
      <div className="play-layout">
        <section className="board-column">
          <div className="player-line"><div className="avatar dark-avatar">♟</div><div><b>Guest opponent</b><small>Unrated match</small></div><span className="rating">—</span><span className="turn-chip">{status}</span></div>
          <div className="board-frame"><div className="chessboard" role="grid" aria-label="Chess board">{board.map(({square,piece})=>{const rank=Number(square[1]), file=square.charCodeAt(0)-97, light=(rank+file)%2===0, recent=lastMove?.from===square||lastMove?.to===square;return <button role="gridcell" aria-label={`${square} ${piece?piece.color==='w'?'white':'black'+' '+piece.type:'empty'}`} key={square} className={`square ${light?'light':'dark'} ${recent?'last-move':''} ${selected===square?'selected':''}`} onClick={()=>selectSquare(square)}>{piece&&<span className={`piece ${piece.color==='w'?'white-piece':'black-piece'}`}>{pieces[piece.color+piece.type]}</span>}{targets.includes(square)&&<span className={piece?'capture-ring':'move-dot'}/ >}{file===0&&<small className="rank-label">{rank}</small>}{rank===(orientation==='white'?1:8)&&<small className="file-label">{square[0]}</small>}</button>})}</div></div>
          <div className="player-line bottom-player"><div className="avatar light-avatar">♙</div><div><b>You <small className="you-tag">YOU</small></b><small>Playing as {orientation}</small></div><span className="rating">—</span><div className="board-tools"><button onClick={()=>setOrientation(orientation==='white'?'black':'white')} title="Flip board"><ArrowLeftRight size={16}/></button><button onClick={undo} disabled={!history.length} title="Undo"><RotateCcw size={16}/></button><button onClick={reset}>New game <ChevronDown size={13}/></button></div></div>
          <AnimatePresence>{notice&&<motion.div className="notice" initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0}}>{notice}<button onClick={()=>setNotice('')}><X size={13}/></button></motion.div>}</AnimatePresence>
        </section>
        <aside className="side-column">
          <div className="panel mode-panel"><div className="panel-heading"><div className="eyebrow">YOUR NEXT GAME</div><h2>Choose your mode</h2></div><button className="mode-select" onClick={()=>setShowModes(!showModes)}><Swords size={19}/><span><b>{mode}</b><small>Ready when you are</small></span><ChevronDown size={16}/></button><AnimatePresence>{showModes&&<motion.div className="mode-menu" initial={{opacity:0,height:0}} animate={{opacity:1,height:'auto'}} exit={{opacity:0,height:0}}>{modes.map(m=><button key={m.title} onClick={()=>{setMode(m.title);setShowModes(false);setNotice(m.title==='Two players'?'Local two-player mode selected':m.title+' selected — online play is coming next')}}><m.icon size={17}/><span><b>{m.title}</b><small>{m.desc}</small></span></button>)}</motion.div>}</AnimatePresence><button className="primary-cta" onClick={()=>setNotice(mode==='Two players'?'Local game ready — make your move':'Online matchmaking is planned for the next phase')}>Start playing <span>↗</span></button><div className="panel-foot"><span>● No paywall. Ever.</span><span>All skill levels</span></div></div>
          <div className="panel moves-panel"><div className="moves-heading"><div className="eyebrow">THIS GAME</div><h3>Move history</h3></div><div className="moves-list">{pairs.length?pairs.map((pair,i)=><div className="move-row" key={i}><span>{i+1}.</span><b>{pair[0]}</b><b>{pair[1]}</b></div>):<div className="empty-moves"><span>♙</span><p>Your moves will appear here.</p><small>Every great game starts with one.</small></div>}</div><div className="panel-foot"><span>Standard chess</span><span>{game.isGameOver()?'Finished':'In progress'}</span></div></div>
          <div className="tip-panel"><span>✦</span><div><b>Small steps. Stronger play.</b><p>Practice regularly and review your games to spot new ideas.</p></div></div>
        </aside>
      </div>
      <div className="bottom-strip"><div><Crown size={18}/><span><b>One board. Endless possibilities.</b><small>Play free, improve together.</small></span></div><span className="build-status"><i/>{isSupabaseConfigured?'Backend connected':'Backend setup ready'}</span></div>
    </main>
    <footer><span>© 2026 IND Chess</span><span>Made for the love of the game.</span><button onClick={()=>setNotice('Help and support will be added soon')}>Help & support</button></footer>
    <AnimatePresence>{showLogin&&<motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setShowLogin(false)}><motion.div className="login-modal" initial={{y:18,opacity:0}} animate={{y:0,opacity:1}} exit={{y:18,opacity:0}} onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowLogin(false)}><X size={18}/></button><div className="modal-mark">♞</div><div className="eyebrow">WELCOME TO IND CHESS</div><h2>Your game. Your progress.</h2><p>Account registration and sign-in are being built in the next phase.</p><button className="primary-cta" onClick={()=>setShowLogin(false)}>Continue as guest</button></motion.div></motion.div>}</AnimatePresence>
  </div>
}
function ShieldIcon(){return <span className="shield-icon">✓</span>}
