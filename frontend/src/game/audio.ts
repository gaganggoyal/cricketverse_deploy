import type { CommentaryLang } from '@/types'
import { batting, current, nextBowler, remaining, result, type Delivery, type Game } from './engine'
import { PLAYER_BY_ID } from '@/data/players'
import { SIGNATURE_LINES } from '@/data/commentary'
import { duckCrowd, quietCrowd, setGroundLevel, unlockCrowd } from '@/lib/crowdSound'
import lines from '@/data/broadcast.json'
import type { Cue } from './showcase'
import { recordingId, recordingKeys, readVoice } from './recordings'

type Call = keyof typeof lines | `bat-${string}` | `bowl-${string}` | `last-${number}` | `chase-${number}` | `show-${Cue}`

export function resultCall(game:Game): 'tie'|'finish'|'defend'|undefined {
  const r=result(game)
  if(r)return !r.side?'tie':r.side===current(game).side?'finish':'defend'
}

export function leadIn(game:Game): Call | undefined {
  if(game.state!=='playing')return
  const f=current(game)
  if(game.showcase){
    if(f.balls===0)return 'show-start'
    if(f.balls===4)return 'show-pressure'
    if(f.balls===5)return 'show-last'
    return
  }
  if (!f.events.length) return game.mode==='daily'?'daily':f.target?'startChase':'open'
  if (f.freeHit)return 'free'
  const need=(f.target??0)-f.score, left=remaining(game)
  if(left===1)return need>0&&need<=6?`last-${need}`:'last'
  if(left===6&&need>0&&need<=36)return `chase-${need}`
  if(need===1)return 'level'
  if(left===3&&need>=3&&need<=9)return 'close'
  const previous=f.events.at(-1)!
  if(previous.over!==Math.floor(f.balls/6)){
    const p=nextBowler(game)
    if(PLAYER_BY_ID[p.id]?.bowl_type)return `bowl-${p.id}`
  }
  const p=batting(game.setup,f.side)[f.striker]
  if(previous.batter!==p.name&&f.batting[f.striker].balls===0&&PLAYER_BY_ID[p.id])return `bat-${p.id}`
}
type DeviceLang = Exclude<CommentaryLang,'en'>
const phrases:Record<DeviceLang,Record<string,string>> = {
  hi: { '1':'एक रन।', '2':'दो रन।', '3':'तीन रन।', WD:'वाइड गेंद।', NB:'नो बॉल।', B:'एक बाई।', LB:'एक लेग बाई।',
    dot:'कोई रन नहीं।', four:'चौका!', six:'छक्का!',
    Bowled:'बोल्ड! गिल्लियाँ बिखर गईं!', Caught:'कैच लपका! आउट!', LBW:'ज़ोरदार अपील! एलबीडब्ल्यू!', Stumped:'तेज़ी से गिल्लियाँ उड़ाईं! स्टंप आउट!', 'Run out':'क्रीज़ से दूर! रन आउट!',
    hat:'तीन गेंदों पर तीन विकेट! हैट्रिक!', first:'शुरुआत में ही विकेट!', maiden:'गेंदबाज़ के खाते में मेडन ओवर!', expensive:'महँगा साबित हुआ ये ओवर।',
    over:'ओवर समाप्त।', level:'स्कोर बराबर। बस एक रन चाहिए।', close:'तीन गेंदें बची हैं। दबाव बढ़ता हुआ।', partnership:'पचास रन की साझेदारी!',
    yorker:'पैरों पर यॉर्कर। कोई रन नहीं।', shortSix:'छोटी गेंद का फ़ायदा उठाया। छक्का!', fullFour:'फुल लेंथ गेंद और शानदार चौका!',
    'show-pressure':'नए बल्लेबाज़ पर दबाव।', 'show-last':'आखिरी गेंद पर छह रन चाहिए।',
    'show-drive':'एक्स्ट्रा कवर के पार! चौका!', 'show-square':'स्क्वेयर लेग पर एक रन।', 'show-single':'मिड ऑन पर एक रन।',
    'show-win':'छक्का! आखिरी गेंद पर जीत!', 'show-catch':'सीमा रेखा के पास कैच! मैच खत्म!', 'show-saved':'बाउंड्री बचा ली! सिर्फ़ दो रन।',
    open:'मैच शुरू होने वाला है।', daily:'छह गेंदों में बारह रन चाहिए।', startChase:'लक्ष्य का पीछा शुरू।', tie:'मैच बराबर।', finish:'लक्ष्य हासिल कर लिया।', defend:'लक्ष्य का सफल बचाव।', innings:'पारी समाप्त।', free:'फ्री हिट।', last:'आखिरी गेंद।' },
  pa: { '1':'ਇੱਕ ਦੌੜ।', '2':'ਦੋ ਦੌੜਾਂ।', '3':'ਤਿੰਨ ਦੌੜਾਂ।', WD:'ਵਾਈਡ ਗੇਂਦ।', NB:'ਨੋ ਬਾਲ।', B:'ਇੱਕ ਬਾਈ।', LB:'ਇੱਕ ਲੈੱਗ ਬਾਈ।',
    dot:'ਕੋਈ ਦੌੜ ਨਹੀਂ।', four:'ਚੌਕਾ!', six:'ਛੱਕਾ!',
    Bowled:'ਬੋਲਡ! ਗਿੱਲੀਆਂ ਉੱਡ ਗਈਆਂ!', Caught:'ਕੈਚ ਫੜ ਲਿਆ! ਆਊਟ!', LBW:'ਅਪੀਲ! ਐੱਲ ਬੀ ਡਬਲਯੂ!', Stumped:'ਕੀਪਰ ਨੇ ਗਿੱਲੀਆਂ ਉਡਾਈਆਂ! ਸਟੰਪ ਆਊਟ!', 'Run out':'ਕ੍ਰੀਜ਼ ਤੋਂ ਬਾਹਰ! ਰਨ ਆਊਟ!',
    hat:'ਤਿੰਨ ਗੇਂਦਾਂ ਤੇ ਤਿੰਨ ਵਿਕਟਾਂ! ਹੈਟ੍ਰਿਕ!', first:'ਪਹਿਲੀ ਵਿਕਟ ਡਿੱਗੀ!', maiden:'ਮੇਡਨ ਓਵਰ।', expensive:'ਮਹਿੰਗਾ ਓਵਰ।',
    over:'ਓਵਰ ਸਮਾਪਤ।', level:'ਸਕੋਰ ਬਰਾਬਰ। ਸਿਰਫ਼ ਇੱਕ ਦੌੜ ਚਾਹੀਦੀ ਹੈ।', close:'ਤਿੰਨ ਗੇਂਦਾਂ ਬਾਕੀ। ਦਬਾਅ ਵਧ ਰਿਹਾ ਹੈ।', partnership:'ਪੰਜਾਹ ਦੌੜਾਂ ਦੀ ਸਾਂਝੇਦਾਰੀ!',
    yorker:'ਯਾਰਕਰ! ਕੋਈ ਦੌੜ ਨਹੀਂ।', shortSix:'ਛੋਟੀ ਗੇਂਦ ਤੇ ਛੱਕਾ!', fullFour:'ਫੁੱਲ ਲੈਂਥ ਗੇਂਦ ਤੇ ਚੌਕਾ!',
    'show-pressure':'ਨਵੇਂ ਬੱਲੇਬਾਜ਼ ਤੇ ਦਬਾਅ।', 'show-last':'ਆਖਰੀ ਗੇਂਦ ਤੇ ਛੇ ਦੌੜਾਂ ਚਾਹੀਦੀਆਂ ਹਨ।',
    'show-drive':'ਐਕਸਟਰਾ ਕਵਰ ਤੋਂ ਪਾਰ! ਚੌਕਾ!', 'show-square':'ਸਕਵੇਅਰ ਲੈੱਗ ਤੇ ਇੱਕ ਦੌੜ।', 'show-single':'ਮਿਡ ਆਨ ਤੇ ਇੱਕ ਦੌੜ।',
    'show-win':'ਛੱਕਾ! ਆਖਰੀ ਗੇਂਦ ਤੇ ਜਿੱਤ!', 'show-catch':'ਬਾਊਂਡਰੀ ਕੋਲ ਕੈਚ! ਮੈਚ ਖ਼ਤਮ!', 'show-saved':'ਬਾਊਂਡਰੀ ਬਚਾ ਲਈ! ਸਿਰਫ਼ ਦੋ ਦੌੜਾਂ।',
    open:'ਮੈਚ ਸ਼ੁਰੂ ਹੋਣ ਵਾਲਾ ਹੈ।', daily:'ਛੇ ਗੇਂਦਾਂ ਵਿੱਚ ਬਾਰਾਂ ਦੌੜਾਂ ਚਾਹੀਦੀਆਂ ਹਨ।', startChase:'ਟੀਚੇ ਦਾ ਪਿੱਛਾ ਸ਼ੁਰੂ।', tie:'ਮੈਚ ਬਰਾਬਰ।', finish:'ਟੀਚਾ ਹਾਸਲ ਕਰ ਲਿਆ।', defend:'ਟੀਚੇ ਦਾ ਸਫਲ ਬਚਾਅ।', innings:'ਪਾਰੀ ਸਮਾਪਤ।', free:'ਫ੍ਰੀ ਹਿੱਟ।', last:'ਆਖਰੀ ਗੇਂਦ।' },
}

const positions:Record<DeviceLang,Record<string,string>>={
  hi:{'long off':'लॉन्ग ऑफ़','extra cover':'एक्स्ट्रा कवर',point:'पॉइंट',third:'थर्ड मैन',
    'fine leg':'फ़ाइन लेग','square leg':'स्क्वेयर लेग',midwicket:'मिडविकेट','long on':'लॉन्ग ऑन'},
  pa:{'long off':'ਲੌਂਗ ਆਫ਼','extra cover':'ਐਕਸਟਰਾ ਕਵਰ',point:'ਪੁਆਇੰਟ',third:'ਥਰਡ ਮੈਨ',
    'fine leg':'ਫਾਈਨ ਲੈੱਗ','square leg':'ਸਕਵੇਅਰ ਲੈੱਗ',midwicket:'ਮਿਡਵਿਕਟ','long on':'ਲੌਂਗ ਆਨ'},
}

function scoreLine(lang:DeviceLang,score:number,wickets:number) {
  return lang==='hi'?`${score} पर ${wickets} विकेट।`:`${score} ਤੇ ${wickets} ${wickets===1?'ਵਿਕਟ':'ਵਿਕਟਾਂ'}।`
}

function chaseLine(lang:DeviceLang,left:number,need:number) {
  if(lang==='hi'){
    const balls=left===1?'आखिरी गेंद पर':`${left===6?'छह':left} गेंदों में`
    return `${balls} ${need} रन चाहिए।`
  }
  const balls=left===1?'ਆਖਰੀ ਗੇਂਦ ਤੇ':`${left===6?'ਛੇ':left} ਗੇਂਦਾਂ ਵਿੱਚ`
  return `${balls} ${need} ${need===1?'ਦੌੜ ਚਾਹੀਦੀ ਹੈ':'ਦੌੜਾਂ ਚਾਹੀਦੀਆਂ ਹਨ'}।`
}

// Lead-ins use the position before the ball. A result or a skip uses the
// settled innings, even when a wide or no-ball ended the chase.
function gameLine(lang:DeviceLang,call:Call,game:Game) {
  const f=current(game), left=remaining(game), local=phrases[lang], hindi=lang==='hi'
  if(call==='innings'||call==='over')return local[call]+' '+scoreLine(lang,f.score,f.wickets)
  if(!f.target)return deviceLine(lang,call)
  const need=f.target-f.score
  if(call==='startChase'||call==='close'||call==='last'||(call==='free'&&left<=6)){
    const intro=call==='free'?local.free+' ':''
    return intro+chaseLine(lang,left,need)
  }
  const last=f.events.at(-1)
  if(last&&(call==='finish'||call==='defend'||call==='tie')){
    const shot=last.outcome==='4'?local.four:last.outcome==='6'?local.six:
      last.outcome==='0'?local.dot:local[last.wicket_type??last.outcome]
    if(call==='tie')return shot+' '+(hindi?'मैच टाई!':'ਮੈਚ ਟਾਈ!')
    if(call==='finish'){
      const wickets=10-f.wickets
      const when=left===0?(hindi?'आखिरी गेंद पर ':'ਆਖਰੀ ਗੇਂਦ ਤੇ '):''
      return shot+' '+when+(hindi?`${wickets} विकेट से जीत!`:`${wickets} ${wickets===1?'ਵਿਕਟ':'ਵਿਕਟਾਂ'} ਨਾਲ ਜਿੱਤ!`)
    }
    // One run short of the target is a tie.
    const runs=need-1
    return shot+' '+(hindi?`${runs} रन से हार।`:`${runs} ${runs===1?'ਦੌੜ':'ਦੌੜਾਂ'} ਨਾਲ ਹਾਰ।`)
  }
  return deviceLine(lang,call)
}

function deviceLine(lang:DeviceLang,call:Call,event?:Delivery) {
  const local=phrases[lang], hindi=lang==='hi'
  if(call==='show-start')return local.daily
  if(call.startsWith('last-')||call.startsWith('chase-'))
    return chaseLine(lang,call.startsWith('last-')?1:6,Number(call.split('-')[1]))
  if(call.startsWith('bat-')||call.startsWith('bowl-')){
    const name=PLAYER_BY_ID[call.slice(call.indexOf('-')+1)]?.name
    if(!name)return
    return call.startsWith('bat-')?(hindi?`स्ट्राइक पर ${name}।`:`ਸਟਰਾਈਕ ਤੇ ${name}।`):
      (hindi?`अगला ओवर ${name} का।`:`ਅਗਲਾ ਓਵਰ ${name} ਦਾ।`)
  }
  if(event?.cue&&local['show-'+event.cue])return local['show-'+event.cue]
  // Match the scored call first. A single can bring up a hundred and a
  // run-out must never trigger a random caught or bowled exclamation.
  if(event?.free_hit && (call==='0'||call==='yorker'))
    return hindi?'फ्री हिट पर भी कोई रन नहीं।':'ਫ੍ਰੀ ਹਿੱਟ ਤੇ ਵੀ ਕੋਈ ਦੌੜ ਨਹੀਂ।'
  if(event?.ball===6 && (call==='0'||call==='1') && Number.isInteger(event.score) && Number.isInteger(event.wickets)){
    const shot=call==='1'?local['1']:local.dot
    return shot+' '+scoreLine(lang,event.score,event.wickets)
  }
  if(event&&(call==='4'||call==='6'||call==='fullFour'||call==='shortSix')){
    const shot=event.outcome==='4'?local.four:local.six
    if(event.winningBoundary)return shot+(hindi?' और जीत!':' ਤੇ ਜਿੱਤ!')
    if(event.free_hit)return (hindi?'फ्री हिट पर ':'ਫ੍ਰੀ ਹਿੱਟ ਤੇ ')+shot
    const area=positions[lang][event.sector]
    if(area&&(call==='4'||call==='6')){
      const direction=area+(hindi?' की तरफ़':' ਵੱਲ')
      return event.variant%2?`${shot} ${direction}।`:`${direction}, ${shot}`
    }
  }
  if(call==='0'&&event&&event.pressure_index>=.9)
    return hindi?'डॉट बॉल! दबाव बढ़ा।':'ਡਾਟ ਬਾਲ! ਦਬਾਅ ਵਧਿਆ।'
  if(call==='1'&&event){
    if(event.pressure_index>=.9)return hindi?'सिर्फ़ एक रन।':'ਸਿਰਫ਼ ਇੱਕ ਦੌੜ।'
    const singles=hindi?[local['1'],'स्कोर में एक और।','एक रन मिला।']:[local['1'],'ਸਕੋਰ ਵਿੱਚ ਇੱਕ ਹੋਰ।','ਇੱਕ ਦੌੜ ਮਿਲੀ।']
    return singles[event.variant%singles.length]
  }
  if(local[call])return local[call]
  const kind=call==='hundred'?'century':call==='fifty'?'fifty':event?.outcome==='6'?'six':event?.outcome==='4'?'four':event?.outcome==='0'?'dot':undefined
  if(!kind)return event&&local[event.wicket_type??event.outcome]
  const bank=SIGNATURE_LINES[lang][kind]
  return bank[(event?.variant??0)%bank.length]
}

function deliveryMix(call:Call,event?:Delivery) {
  const major=event?.is_wicket||event?.outcome==='W'||event?.outcome==='6'||event?.winningBoundary||event?.cue==='saved'||
    ['Bowled','LBW','Caught','Run out','Stumped','first','hat','6','shortSix','fifty','hundred','finish','defend','tie',
      'show-bowled','show-win','show-catch','show-saved'].includes(call)
  if(major)return {gain:1,rate:1.04}
  if(['4','fullFour','show-drive'].includes(call))return {gain:.88,rate:1}
  if(['0','1','2','3','WD','NB','B','LB','yorker','show-single','show-square','show-yorker'].includes(call))return {gain:.68,rate:1}
  return {gain:1,rate:1}
}

export class Booth {
  private audio?: HTMLAudioElement
  private spoken?: SpeechSynthesisUtterance
  private restoreCrowd?: ()=>void
  private callGain=1
  private pending = false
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
  unlock() {
    if(this.disposed)return
    // A manually started clip may have no lead-in to replace a stale call.
    this.stopCall()
    unlockCrowd(this.ground)
  }
  levels(voice:number,ground:number) {
    if(this.disposed)return
    this.commentary=Math.max(0,Math.min(1,voice))
    this.ground=Math.max(0,Math.min(1,ground))
    setGroundLevel(this.ground)
    if(this.audio)this.audio.volume=this.commentary*this.callGain
    if(this.spoken)this.spoken.volume=this.commentary*this.callGain
    if(!this.commentary)this.stopCall()
  }
  // The next ball can have no lead-in. Discard an old call still waiting
  // for storage, media or speech, but let an audible call finish.
  dropPending() {
    if(this.pending)this.stopCall()
  }
  private voiceStarted() {
    this.pending=false
    this.restoreCrowd??=duckCrowd()
  }
  private voiceStopped() {
    this.restoreCrowd?.()
    this.restoreCrowd=undefined
  }
  stopCall() {
    this.generation++
    this.pending=false
    this.voiceStopped()
    if(this.audio){
      this.audio.onended=this.audio.onpause=this.audio.onwaiting=this.audio.onplaying=this.audio.onerror=null
      this.audio.pause()
    }
    if(this.objectURL)URL.revokeObjectURL(this.objectURL)
    this.objectURL=undefined
    if(this.spoken){
      try { window.speechSynthesis?.cancel() } catch { /* Device speech service disconnected. */ }
    }
    this.spoken=undefined
  }
  mute() {
    this.stopCall()
    quietCrowd()
  }
  say(lang: CommentaryLang, call: Call, context?:Delivery|Game, speed=1, onEnd?:()=>void) {
    if(this.disposed||!this.commentary)return
    this.stopCall()
    const generation=this.generation
    const event=context&&'innings' in context?undefined:context
    const mix=deliveryMix(call,event)
    this.callGain=mix.gain
    if(lang==='en'){
      // Only a delivery chooses the saved variant on the scorecard. Lead-ins
      // and results retain their seeded English recordings.
      const stem=this.stem(call,event)
      const id=recordingId(stem)
      this.pending=true
      const play=async(blob?:Blob)=>{
        if(generation!==this.generation)return
        try {
          const audio=this.audio ??= new Audio()
          if(blob)this.objectURL=URL.createObjectURL(blob)
          audio.src=this.objectURL??'/commentary/'+stem+'.mp3'
          audio.volume=this.commentary*this.callGain
          // Let pitch rise with the small pace lift on big English calls.
          // Preserve studio performances and keep fast playback intelligible.
          const fast=speed>1
          audio.preservesPitch=fast||!!blob||mix.rate===1
          audio.playbackRate=fast?1.22:blob?1:mix.rate
          await audio.play()
          if(generation!==this.generation)return
          if(!audio.paused)this.voiceStarted()
          audio.onpause=()=>{
            if(generation===this.generation&&audio.paused!==false)this.voiceStopped()
          }
          audio.onwaiting=()=>{
            if(generation!==this.generation||audio.readyState>=audio.HAVE_FUTURE_DATA)return
            this.voiceStopped()
            this.pending=true
          }
          audio.onplaying=()=>{
            if(generation===this.generation&&!audio.paused)this.voiceStarted()
          }
          audio.onended=()=>{
            if(generation!==this.generation||audio.ended===false)return
            this.stopCall()
            onEnd?.()
          }
          audio.onerror=()=>{
            if(generation!==this.generation)return
            this.stopCall()
            this.error('Audio unavailable. Tap the speaker to retry.')
          }
        } catch {
          if(generation!==this.generation)return
          if(blob){
            this.local.delete(id)
            if(this.objectURL)URL.revokeObjectURL(this.objectURL)
            this.objectURL=undefined
            void play()
          } else {
            this.stopCall()
            this.error('Audio unavailable. Tap the speaker to retry.')
          }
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
    const text=context&&'innings' in context?gameLine(lang,call,context):deviceLine(lang,call,context)
    if(!text) return
    const failed=()=>{
      if(generation!==this.generation)return
      this.spoken=undefined
      this.stopCall()
      this.error('Check the '+(lang==='hi'?'Hindi':'Punjabi')+' voice on this device. English audio is built in.')
    }
    try {
      const synth=typeof window!=='undefined'&&window.speechSynthesis
      if(!synth||typeof SpeechSynthesisUtterance==='undefined'){
        this.error('Device speech unavailable. English audio is built in.')
        return
      }
      const utterance=new SpeechSynthesisUtterance(text)
      utterance.volume=this.commentary*this.callGain
      utterance.rate=speed>1?1.22:mix.rate
      utterance.lang=lang+'-IN'
      // Some engines read an unsupported script with their default voice.
      // An empty list is normal while the device is discovering voices.
      const voices=synth.getVoices?.()??[]
      if(voices.length){
        const candidates=voices.filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===lang)
        const voice=candidates.find(v=>v.lang.replace('_','-').toLowerCase()===lang+'-in')??candidates[0]
        if(!voice)return failed()
        utterance.voice=voice
      }
      utterance.onstart=utterance.onresume=()=>{if(generation===this.generation)this.voiceStarted()}
      utterance.onpause=()=>{if(generation===this.generation)this.voiceStopped()}
      utterance.onend=()=>{
        if(generation!==this.generation)return
        this.spoken=undefined
        this.stopCall()
      }
      utterance.onerror=failed
      this.pending=true
      this.spoken=utterance
      synth.speak(utterance)
    } catch { failed() }
  }
}
