'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Arena } from '@/components/arena/Arena'
import { persisted } from '@/game/save'
import { showcase, type Game } from '@/game/engine'

export default function Match({params}:{params:{matchId:string}}) {
  const router=useRouter()
  const [initial,setInitial]=useState<Game|null>()
  useEffect(()=>{setInitial(params.matchId==='showcase'?showcase():persisted(params.matchId))},[params.matchId])
  if(initial?.id===params.matchId) return <Arena key={initial.id} initial={initial} navigate={url=>router.push(url)}/>
  return <main className="qc grid place-items-center"><div className="text-center p-6">
    <h1 className="text-3xl mb-5">{initial===null?'Match unavailable on this device':'Joining the broadcast'}</h1>
    {initial===null&&<><p className="mb-5">This browser keeps the eight most recent match replays.</p><Link className="qc-action" href="/">Back to play</Link></>}
  </div></main>
}
