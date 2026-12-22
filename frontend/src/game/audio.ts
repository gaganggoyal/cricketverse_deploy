import type { CommentaryLang } from '@/types'
import { batting, current, nextBowler, remaining, type Delivery, type Game } from './engine'
import { PLAYER_BY_ID } from '@/data/players'
import { SIGNATURE_LINES } from '@/data/commentary'
import { quietCrowd, setGroundLevel, unlockCrowd } from '@/lib/crowdSound'
import lines from '@/data/broadcast.json'
import type { Cue } from './showcase'
import { recordingId, recordingKeys, readVoice } from './recordings'

type Call = keyof typeof lines | `bat-${string}` | `bowl-${string}` | `last-${number}` | `chase-${number}` | `show-${Cue}`

export function leadIn(game:Game): Call | undefined {
  const f=current(game)
  if(game.showcase){
    if(f.balls===0)return 'show-start'
    if(f.balls===4)return 'show-pressure'
    if(f.balls===5)return 'show-last'
    return
  }
  if (!f.events.length) return game.mode==='daily'?'daily':f.target?'startChase':'open'
  if (f.freeHit)return 'free'
  const need=(f.target??0)-f.score
  if(remaining(game)===1)return need>0&&need<=6?`last-${need}`:'last'
  if(f.events.at(-1)?.over!==Math.floor(f.balls/6)){
    if(remaining(game)===6&&need>0&&need<=36)return `chase-${need}`
    const p=nextBowler(game)
    if(PLAYER_BY_ID[p.id]?.bowl_type)return `bowl-${p.id}`
  }
  if(need===1)return 'level'
  const p=batting(game.setup,f.side)[f.striker]
  if(f.batting[f.striker].balls===0&&PLAYER_BY_ID[p.id])return `bat-${p.id}`
  if(remaining(game)===3&&need>=3&&need<=9)return 'close'
}
const phrases = {
  hi: { '1':'एक रन।', '2':'दो रन।', '3':'तीन रन।', WD:'वाइड गेंद।', NB:'नो बॉल।', B:'एक बाई।', LB:'एक लेग बाई।',
    open:'मैच शुरू होने वाला है।', daily:'छह गेंदों में बारह रन चाहिए।', startChase:'लक्ष्य का पीछा शुरू।', tie:'मैच बराबर।', finish:'लक्ष्य हासिल कर लिया।', defend:'लक्ष्य का सफल बचाव।', innings:'पारी समाप्त।', free:'फ्री हिट।', last:'आखिरी गेंद।' },
  pa: { '1':'ਇੱਕ ਦੌੜ।', '2':'ਦੋ ਦੌੜਾਂ।', '3':'ਤਿੰਨ ਦੌੜਾਂ।', WD:'ਵਾਈਡ ਗੇਂਦ।', NB:'ਨੋ ਬਾਲ।', B:'ਇੱਕ ਬਾਈ।', LB:'ਇੱਕ ਲੈੱਗ ਬਾਈ।',
    open:'ਮੈਚ ਸ਼ੁਰੂ ਹੋਣ ਵਾਲਾ ਹੈ।', daily:'ਛੇ ਗੇਂਦਾਂ ਵਿੱਚ ਬਾਰਾਂ ਦੌੜਾਂ ਚਾਹੀਦੀਆਂ ਹਨ।', startChase:'ਟੀਚੇ ਦਾ ਪਿੱਛਾ ਸ਼ੁਰੂ।', tie:'ਮੈਚ ਬਰਾਬਰ।', finish:'ਟੀਚਾ ਹਾਸਲ ਕਰ ਲਿਆ।', defend:'ਟੀਚੇ ਦਾ ਸਫਲ ਬਚਾਅ।', innings:'ਪਾਰੀ ਸਮਾਪਤ।', free:'ਫ੍ਰੀ ਹਿੱਟ।', last:'ਆਖਰੀ ਗੇਂਦ।' },
}

export class Booth {
  private audio?: HTMLAudioElement
  private spoken = false
  private generation = 0
  private loadId=0
  private local=new Set<string>()
  private opening?: {id:string;audio:Blob}
  private objectURL?:string
  private seed=0
  private commentary=1
  private ground=1
  private disposed=false
  constructor(private error:(message:string)=>void) {}
  async loadVoices(first:Call='show-start',seed=0){
    if(this.disposed)return
    this.seed=seed>>>0
    const request=++this.loadId
    this.opening=undefined
    this.local.clear()
    // Keep only the first call ready for the Play gesture. A full session
    // can contain hundreds of large WAVs, so fetch later calls on demand.
    const saved=await recordingKeys().catch(()=>new Set<string>())
    if(this.disposed||this.loadId!==request)return
    this.local=saved
    const id=recordingId(this.stem(first))
    if(saved.has(id)){
      const audio=await readVoice(id).catch(()=>undefined)
      if(audio&&!this.disposed&&this.loadId===request)this.opening={id,audio}
    }
  }
  private stem(call:Call,event?:Delivery){
    if(event?.cue)return 'show-'+event.cue+'-0'
    const key=call.replace(' ','-')
    if(event)return key+'-'+event.variant
    // A single saved alternative should still be heard at match start.
    // Deliveries above always use the exact line on their scorecard.
    const variants=lines[call as keyof typeof lines]
    if(!variants)return key+'-0'
    const choices=variants.map((_,i)=>key+'-'+i).filter(id=>this.local.has(id))
    return choices.length?choices[this.seed%choices.length]:key+'-'+(this.seed%variants.length)
  }
  dispose(){
    this.disposed=true
    this.mute()
    this.opening=undefined
    this.local.clear()
  }
  unlock() { if(!this.disposed)unlockCrowd(this.ground) }
  levels(voice:number,ground:number) {
    if(this.disposed)return
    this.commentary=Math.max(0,Math.min(1,voice))
    this.ground=Math.max(0,Math.min(1,ground))
    setGroundLevel(this.ground)
    if(this.audio)this.audio.volume=this.commentary
    if(!this.commentary)this.stopCall()
  }
  stopCall() {
    this.generation++
    this.audio?.pause()
    if(this.objectURL)URL.revokeObjectURL(this.objectURL)
    this.objectURL=undefined
    if(this.spoken) window.speechSynthesis?.cancel()
    this.spoken=false
  }
  mute() {
    this.stopCall()
    quietCrowd()
  }
  say(lang: CommentaryLang, call: Call, event?:Delivery, speed=1) {
    if(this.disposed||!this.commentary)return
    const idx=event?.variant ?? 0
    this.stopCall()
    const generation=this.generation
    if(lang==='en'){
      if(typeof Audio==='undefined') return
      const audio=this.audio ??= new Audio()
      const stem=this.stem(call,event)
      const id=recordingId(stem)
      const play=async(blob?:Blob)=>{
        if(generation!==this.generation)return
        try {
          if(blob)this.objectURL=URL.createObjectURL(blob)
          audio.src=this.objectURL??'/commentary/'+stem+'.mp3'
          audio.volume=this.commentary
          audio.playbackRate=speed>1?1.22:1
          await audio.play()
        } catch {
          if(generation!==this.generation)return
          if(blob){
            this.local.delete(id)
            if(this.objectURL)URL.revokeObjectURL(this.objectURL)
            this.objectURL=undefined
            void play()
          } else this.error('Audio unavailable. Tap the speaker to retry.')
        }
      }
      if(!this.local.has(id))void play()
      else if(this.opening?.id===id)void play(this.opening.audio)
      else {
        // If local storage stalls, keep commentary in time with the play.
        let timer:ReturnType<typeof setTimeout>
        const timeout=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),250)})
        void Promise.race([readVoice(id).catch(()=>undefined),timeout]).then(blob=>{
          clearTimeout(timer)
          return play(blob)
        })
      }
      return
    }
    if(!window.speechSynthesis) {this.error('Device speech unavailable. English audio is built in.');return}
    const local:Record<string,string>=phrases[lang]
    const o=event?.outcome
    const kind = call==='hundred'?'century':call==='fifty'?'fifty':o==='W'?'wicket':o==='6'?'six':o==='4'?'four':'dot'
    const bank = SIGNATURE_LINES[lang][kind]
    const phrase=call==='show-start'?'daily':call==='show-last'?'last':call
    const text=local[o??(call.startsWith('last-')?'last':phrase)] ?? (event ? bank[idx%bank.length] : '')
    if(!text) return
    const utterance=new SpeechSynthesisUtterance(text)
    utterance.volume=this.commentary
    utterance.lang=lang+'-IN'
    utterance.onerror=()=>{if(generation===this.generation)this.error('Check the language voices installed on this device.')}
    this.spoken=true
    window.speechSynthesis.speak(utterance)
  }
}
