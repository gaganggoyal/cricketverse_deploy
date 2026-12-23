'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { Brand } from '@/components/arena/Brand'
import { socketUrl } from '@/lib/socketUrl'
import { quickSetup } from '@/game/engine'
import { v4 as uuid } from 'uuid'
import { auth, type SessionUser } from '@/lib/api'

type RoomStatus = 'idle' | 'waiting' | 'drafting' | 'playing' | 'finished'

interface ChatMsg { from: string; message: string; ts: number }
interface Reaction { from: string; emoji: string; id: string }

const REACTIONS = ['🔥','💯','😤','🏏','👏','😭','🤯','⚡','🎯','💪']

export default function MultiplayerPage() {
  const params = useParams()
  const roomId = params?.roomId as string | undefined

  const ws            = useRef<WebSocket | null>(null)
  const [status,      setStatus]     = useState<RoomStatus>('idle')
  const [roomCode,    setRoomCode]   = useState('')
  const [joinCode,    setJoinCode]   = useState(roomId?.toUpperCase() ?? '')
  const [user,        setUser]       = useState<SessionUser|null>(null)
  const [scoreA,      setScoreA]     = useState({r:0,w:0,b:0})
  const [scoreB,      setScoreB]     = useState({r:0,w:0,b:0})
  const [lastBall,    setLastBall]   = useState<any>(null)
  const [chat,        setChat]       = useState<ChatMsg[]>([])
  const [reactions,   setReactions]  = useState<Reaction[]>([])
  const [chatInput,   setChatInput]  = useState('')
  const [opponents,   setOpponents]  = useState<{host:string,guest?:string}>({host:''})
  const [innings,     setInnings]    = useState(1)
  const [target,      setTarget]     = useState<number|null>(null)
  const [matchOver,   setMatchOver]  = useState<any>(null)
  const [autoOn,      setAutoOn]     = useState(false)

  const [problem,setProblem] = useState('')
  const [vote,setVote] = useState('')
  const [guest] = useState(() => uuid())
  const name = user?.email?.split('@')[0] || 'Guest ' + guest.slice(0,4)
  const uid = user?.id || guest
  const pending = useRef<AbortController | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [copy, setCopy] = useState('Copy code')

  useEffect(() => {
    auth.getUser().then(setUser)
    return () => {
      pending.current?.abort()
      ws.current?.close()
      ws.current = null
    }
  }, [])

  const handleServerMessage = useCallback((msg: any) => {
    switch (msg.type) {
      case 'room_created':
        setRoomCode(msg.room_id)
        setStatus('waiting')
        break
      case 'player_joined':
        setOpponents(msg.room)
        setStatus('drafting')
        break
      case 'error':
      case 'player_left':
        setProblem(msg.message || 'Your opponent left the room.')
        setStatus('idle')
        ws.current?.close()
        break
      case 'rematch_vote':
        setVote(msg.from+' requested a rematch')
        break
      case 'match_started':
        setVote('')
        setScoreA({r:0,w:0,b:0})
        setScoreB({r:0,w:0,b:0})
        setTarget(null)
        setInnings(1)
        setLastBall(null)
        setStatus('playing')
        setOpponents({host: msg.team_a_name, guest: msg.team_b_name})
        setAutoOn(true)
        break
      case 'ball':
        setLastBall(msg)
        setScoreA(msg.score_a)
        setScoreB(msg.score_b)
        setInnings(msg.innings)
        break
      case 'innings_break':
        setTarget(msg.target)
        break
      case 'match_over':
        setMatchOver(msg)
        setStatus('finished')
        break
      case 'chat':
        setChat(c => [msg, ...c].slice(0, 50))
        break
      case 'reaction':
        const id = Math.random().toString(36).slice(2)
        setReactions(r => [...r, { from: msg.from, emoji: msg.emoji, id }])
        setTimeout(() => setReactions(r => r.filter(x => x.id !== id)), 2500)
        break
    }
  }, [])

  const send = (msg: object) => ws.current?.readyState === 1 && ws.current.send(JSON.stringify(msg))

  function connect(code: string, host: boolean, settings?: object) {
    const socket = new WebSocket(socketUrl('mp', code))
    ws.current = socket
    setRoomCode(code)
    setCopy('Copy code')
    setChat([])
    setVote('')
    setProblem('')
    setConnecting(true)
    socket.onopen = () => {
      if (socket !== ws.current) return
      const { team_a, team_b } = quickSetup()
      socket.send(JSON.stringify({
        type: 'hello', user_id: uid, display_name: name, host,
        team: host ? team_a : team_b, settings,
      }))
    }
    socket.onmessage = e => {
      if (socket !== ws.current) return
      setConnecting(false)
      handleServerMessage(JSON.parse(e.data))
    }
    socket.onclose = () => {
      if (socket !== ws.current) return
      ws.current = null
      setConnecting(false)
      setStatus('idle')
      setProblem(p => p || 'Room disconnected. Check the code or start a new room.')
    }
  }

  async function createRoom() {
    if (pending.current || ws.current) return
    const controller = new AbortController()
    pending.current = controller
    setConnecting(true)
    setProblem('')
    try {
      const res = await fetch('/mp/room/create', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        redirect: 'error', signal: controller.signal,
        body: JSON.stringify({ user_id: uid, display_name: name, format: 'T20', total_overs: 20, pitch: 'flat', time_of_play: 'evening' }),
      })
      if (!res.ok) throw Error()
      const data = await res.json()
      if (!/^[A-F0-9]{8}$/.test(data.room_id)) throw Error()
      if (!controller.signal.aborted) connect(data.room_id, true, data.settings)
    } catch {
      if (controller.signal.aborted) return
      setProblem('Rooms are unavailable on this server. Try again later or play a solo match.')
      setConnecting(false)
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  function leave() {
    pending.current?.abort()
    pending.current = null
    ws.current?.close()
    ws.current = null
    setConnecting(false)
    setStatus('idle')
    setProblem('')
  }

  const sendChat = () => {
    if (!chatInput.trim()) return
    send({ type: 'chat', message: chatInput })
    setChatInput('')
  }

  const sendReaction = (emoji: string) => send({ type: 'reaction', emoji })
  const toggleAuto   = () => { send(autoOn ? {type:'pause'} : {type:'auto', speed_ms:1100}); setAutoOn(a=>!a) }

  const ov = (b: number) => `${Math.floor(b/6)}.${b%6}`

  if (status === 'idle' || status === 'waiting' || status === 'drafting') return (
    <div className="qc qc-home">
      <header className="qc-header"><div className="qc-wrap">
        <Brand /><Link href="/" className="qc-account">Back to play</Link>
      </div></header>
      <main className="mx-auto w-full max-w-md px-5 py-8">
        <div className="qc-kicker"><span className="qc-stripes" />Mumbai vs Chennai · T20</div>
        <h1 className="text-5xl mt-3 mb-6">Multiplayer</h1>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-7">
          {status === 'idle' ? <>
            <p className="text-[var(--muted)] mb-5">Invite a friend to watch a simulated match together. Both of you can control playback and chat.</p>
            {problem && <p role="alert" className="mb-4">{problem}</p>}
            {connecting ? <>
              <p role="status" className="mb-4">Connecting to the room…</p>
              <button className="qc-ghost w-full" onClick={leave}>Cancel</button>
            </> : <>
              <button onClick={createRoom} className="qc-action w-full">Create room</button>
              <form className="mt-6" onSubmit={e => {
                e.preventDefault()
                if (/^[A-F0-9]{8}$/.test(joinCode) && !ws.current && !pending.current) connect(joinCode, false)
              }}>
                <label className="text-sm font-semibold" htmlFor="roomCode">Or join with a room code</label>
                <div className="flex gap-2 mt-2">
                  <input id="roomCode" value={joinCode} onChange={e=>setJoinCode(e.target.value.trim().toUpperCase())}
                    autoComplete="off" spellCheck={false} placeholder="A3B2F129" maxLength={8}
                    className="min-w-0 flex-1 p-3 bg-[var(--dark)] border border-[var(--border-hi)] rounded-lg font-mono tracking-widest" />
                  <button type="submit" disabled={!/^[A-F0-9]{8}$/.test(joinCode)} className="qc-ghost">Join</button>
                </div>
              </form>
            </>}
          </> : <>
            <p role="status">{status === 'waiting' ? 'Waiting for a friend. Share this code to invite them.' : 'Starting the match…'}</p>
            <div className="font-mono text-3xl font-bold tracking-widest my-5 text-[var(--lime)]">{roomCode}</div>
            <button className="qc-action w-full" onClick={async () => {
              try { await navigator.clipboard.writeText(roomCode); setCopy('Copied') }
              catch { setCopy('Select the code to copy') }
            }}>{copy}</button>
            <button className="qc-ghost w-full mt-3" onClick={leave}>Leave room</button>
          </>}
        </div>
      </main>
    </div>
  )

  // ── MATCH OVER ────────────────────────────────────────────────
  if (status === 'finished' && matchOver) return (
    <div className="qc flex items-center justify-center px-6">
      <div className="text-center max-w-sm">
        <div className="text-6xl mb-4">🏆</div>
        <div className="text-3xl font-bold text-[var(--gold)] mb-1" style={{fontFamily:'Georgia,serif'}}>{matchOver.winner==='Match tied'?'Match tied':matchOver.winner+' wins!'}</div>
        <div className="text-lg text-[var(--cream)] mb-1">{matchOver.margin!=='tie'&&matchOver.margin}</div>
        {matchOver.man_of_match && <div className="text-sm text-[var(--muted)] mb-6">MoM: {matchOver.man_of_match}</div>}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 text-center">
            <div className="text-xs text-[var(--muted)]">{opponents.host}</div>
            <div className="font-mono text-xl text-[var(--cream)]">{scoreA.r}/{scoreA.w}</div>
            <div className="text-xs text-[var(--muted)]">{ov(scoreA.b)} ov</div>
          </div>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 text-center">
            <div className="text-xs text-[var(--muted)]">{opponents.guest}</div>
            <div className="font-mono text-xl text-[var(--cream)]">{scoreB.r}/{scoreB.w}</div>
            <div className="text-xs text-[var(--muted)]">{ov(scoreB.b)} ov</div>
          </div>
        </div>
        <p role="status">{vote}</p>
        <button onClick={() => send({type:'rematch'})} className="w-full py-3 bg-[var(--gold)] text-[var(--dark)] rounded-xl font-bold mb-3">REMATCH →</button>
        <button onClick={leave} className="qc-ghost w-full">Leave room</button>
      </div>
    </div>
  )

  // ── LIVE MATCH ────────────────────────────────────────────────
  return (
    <div className="qc px-4 py-4"><div className="flex flex-col max-w-lg mx-auto">

      {/* Scorebug */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 mb-3">
        <div className="flex items-center justify-between mb-3">
          <div className="text-center flex-1">
            <div className="text-xs uppercase tracking-widest text-[var(--muted)]">{opponents.host}</div>
            <div className="font-mono text-3xl font-medium text-[var(--cream)]">{scoreA.r}/{scoreA.w}</div>
            <div className="text-xs text-[var(--muted)]">{ov(scoreA.b)} ov</div>
          </div>
          <div className="px-3 flex flex-col items-center gap-1">
            <div className="flex items-center gap-1 bg-red-700 text-white text-xs font-bold tracking-widest px-2 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-white blink" />LIVE
            </div>
            <div className="text-xs text-[var(--muted)]">vs</div>
          </div>
          <div className="text-center flex-1">
            <div className="text-xs uppercase tracking-widest text-[var(--muted)]">{opponents.guest}</div>
            <div className="font-mono text-3xl font-medium text-[var(--cream)]">{scoreB.r}/{scoreB.w}</div>
            <div className="text-xs text-[var(--muted)]">{ov(scoreB.b)} ov</div>
          </div>
        </div>
        {target && innings===2 && (
          <div className="text-center text-xs text-[var(--gold)]">
            Need {target - scoreB.r} from {20*6 - scoreB.b} balls
          </div>
        )}
      </div>

      {/* Last ball */}
      {lastBall && (
        <div className={`rounded-xl p-3 mb-3 border ${
          lastBall.outcome==='6' ? 'border-green-700 bg-[rgba(60,160,60,0.1)]' :
          lastBall.outcome==='4' ? 'border-blue-700 bg-[rgba(60,120,200,0.1)]' :
          lastBall.outcome==='W' ? 'border-red-700 bg-[rgba(200,60,60,0.1)]' :
          'border-[var(--border)] bg-[var(--card)]'
        }`}>
          <div className="flex items-start gap-2">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 ${
              lastBall.outcome==='6' ? 'bg-green-900 text-green-300' :
              lastBall.outcome==='4' ? 'bg-blue-900 text-blue-300' :
              lastBall.outcome==='W' ? 'bg-red-900 text-red-300' :
              'bg-[var(--dark2)] text-[var(--muted)]'
            }`}>{lastBall.outcome==='W'?'W':lastBall.runs}</div>
            <div>
              <div className="text-xs font-mono text-[var(--muted)]">{lastBall.label} · {lastBall.speed_kmh}km/h · {lastBall.delivery}</div>
              <div className="text-sm text-[var(--cream)] leading-relaxed mt-0.5">{lastBall.commentary}</div>
            </div>
          </div>
        </div>
      )}

      {/* Reactions floating */}
      <div className="relative h-10 mb-2">
        {reactions.map(r => (
          <div key={r.id} className="absolute text-3xl animate-bounce" style={{left:`${Math.random()*80}%`}}>
            {r.emoji}
          </div>
        ))}
      </div>

      {/* Reaction bar */}
      <div className="flex gap-2 mb-3 overflow-x-auto pb-1">
        {REACTIONS.map(e => (
          <button key={e} onClick={() => sendReaction(e)} className="text-2xl flex-shrink-0 hover:scale-125 transition-transform active:scale-95">
            {e}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="flex gap-2 mb-3">
        <button onClick={() => send({type:'bowl'})} className="flex-1 py-2.5 bg-[var(--dark2)] border border-[var(--border)] text-[var(--muted)] rounded-lg text-xs font-medium hover:text-[var(--cream)] transition-all">
          Bowl ball
        </button>
        <button onClick={toggleAuto} className={`flex-1 py-2.5 rounded-lg text-xs font-medium border transition-all ${autoOn ? 'bg-[rgba(180,50,40,0.3)] border-[rgba(220,80,70,0.4)] text-[#e07060]' : 'bg-[rgba(22,115,199,0.12)] border-[var(--border-hi)] text-[var(--gold)]'}`}>
          {autoOn ? 'Pause ⏸' : 'Auto ▶'}
        </button>
      </div>

      {/* Chat */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl flex-1 flex flex-col p-3 min-h-[200px]">
        <div className="text-xs uppercase tracking-widest text-[var(--muted)] mb-2">Live chat</div>
        <div className="flex-1 overflow-y-auto space-y-1.5 mb-3 max-h-[160px]">
          {chat.slice(0,20).map((m,i) => (
            <div key={i} className="text-xs">
              <span className="text-[var(--gold)] font-medium">{m.from}: </span>
              <span className="break-words text-[var(--cream)]">{m.message}</span>
            </div>
          ))}
          {chat.length === 0 && <div className="text-xs text-[var(--muted)] text-center py-4">No messages yet</div>}
        </div>
        <div className="flex gap-2">
          <input
            value={chatInput} onChange={e=>setChatInput(e.target.value)}
            onKeyDown={e=>e.key==='Enter'&&sendChat()}
            placeholder="Say something..."
            aria-label="Message" className="min-w-0 flex-1 px-3 py-2 bg-[var(--dark2)] border border-[var(--border)] rounded-lg text-xs text-[var(--cream)] placeholder-[var(--muted)] outline-none focus:border-[var(--border-hi)]"
          />
          <button onClick={sendChat} className="px-3 py-2 bg-[var(--pitch)] border border-[var(--pitch-light)] text-green-200 rounded-lg text-xs">
            Send
          </button>
        </div>
      </div>
      <button className="qc-ghost mt-4" onClick={leave}>Leave room</button>
    </div></div>
  )
}
