// Recorded T20 terraces and synthetic contact effects. See public/arena/credits.txt.
type Track = {source: AudioBufferSourceNode; level: GainNode}
type Mix = {
  ctx: AudioContext
  output: GainNode
  recordings: GainNode
  voice?: symbol
  bed?: Track
  swell?: Track
  stopBed?: ReturnType<typeof setTimeout>
  active: boolean
  take: number
}
let mix: Mix | undefined
let terrace: Promise<AudioBuffer> | undefined
let surge: Promise<AudioBuffer> | undefined
let cheer: AudioBuffer | undefined

async function decode(ctx:AudioContext,name:string) {
  const res=await fetch('/arena/'+name+'.mp3')
  if(!res.ok) throw Error('Crowd track unavailable')
  return ctx.decodeAudioData(await res.arrayBuffer())
}

// Both ends of the 18-second recording are faded. Skip those fades and
// blend 400 ms of the head into the tail once, before the first loop.
const trim=.35, overlap=.4
function joinLoop(buffer:AudioBuffer) {
  const rate=buffer.sampleRate
  const first=Math.round(trim*rate), count=Math.round(overlap*rate)
  const last=buffer.length-first-count
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const samples=buffer.getChannelData(ch)
    for(let i=0;i<count;i++){
      const a=Math.PI*.5*i/(count-1)
      samples[last+i]=Math.cos(a)*samples[last+i]+Math.sin(a)*samples[first+i]
    }
  }
  return buffer
}

function track(bus:Mix,buffer:AudioBuffer) {
  const source=bus.ctx.createBufferSource(),level=bus.ctx.createGain()
  source.buffer=buffer
  source.connect(level)
  level.connect(bus.recordings)
  level.gain.value=0
  source.onended=()=>{
    source.disconnect()
    level.disconnect()
    if(bus.swell?.source===source)bus.swell=undefined
  }
  return {source,level}
}

function fade(level:GainNode,to:number,seconds:number) {
  const now=level.context.currentTime, gain=level.gain, current=gain.value
  gain.cancelScheduledValues(now)
  gain.setValueAtTime(current,now)
  gain.linearRampToValueAtTime(to,now+seconds)
}

function retireSurge(bus:Mix) {
  if(!bus.swell)return
  fade(bus.swell.level,0,.095)
  bus.swell.source.stop(bus.ctx.currentTime+.1)
  bus.swell=undefined
}

function ambience(bus:Mix,buffer:AudioBuffer) {
  if(bus!==mix||!bus.active)return
  if(!bus.bed){
    const {source}=bus.bed=track(bus,buffer)
    source.loop=true
    source.loopStart=trim+overlap
    source.loopEnd=buffer.duration-trim
    source.start(0,source.loopStart+Math.random()*(source.loopEnd-source.loopStart))
  }
  fade(bus.bed.level,.18,.26)
}

export function setGroundLevel(volume:number) {
  if(mix)fade(mix.output,Math.max(0,Math.min(1,volume)),.055)
}

// Lower only the recorded terraces and cheers while a voice is audible.
// Bat and stump sounds keep their transients. The user's stadium slider
// remains upstream of the speakers and never needs to be restored.
export function duckCrowd() {
  const bus=mix
  if(!bus)return
  const voice=bus.voice=Symbol()
  fade(bus.recordings,.54,.065)
  return ()=>{
    if(bus!==mix||bus.voice!==voice)return
    bus.voice=undefined
    fade(bus.recordings,1,.26)
  }
}

export function unlockCrowd(volume=1) {
  try {
    if(!mix||mix.ctx.state==='closed'){
      const ctx=new AudioContext()
      const output=ctx.createGain()
      output.gain.value=volume
      output.connect(ctx.destination)
      const recordings=ctx.createGain()
      recordings.connect(output)
      mix={ctx,output,recordings,active:false,take:0}
    }
    const bus=mix
    // Let a big finish ring out until the next manual ball or replay.
    retireSurge(bus)
    bus.active=true
    clearTimeout(bus.stopBed)
    void bus.ctx.resume().catch(()=>{})
    // A missing recording must not silence the other channel.
    terrace??=decode(bus.ctx,'terrace').then(joinLoop)
    void terrace.then(buffer=>ambience(bus,buffer)).catch(()=>{terrace=undefined})
    surge??=decode(bus.ctx,'surge')
    void surge.then(buffer=>{cheer=buffer}).catch(()=>{surge=undefined})
  } catch { /* Web Audio may be unavailable. The voice channel is independent. */ }
}

export function endCrowd() {
  const bus=mix
  if(!bus||!bus.active)return
  bus.active=false
  if(!bus.bed)return
  // Keep the same loop across short gaps between manually advanced balls.
  fade(bus.bed.level,0,.8)
  bus.stopBed=setTimeout(()=>{
    if(bus.active)return
    bus.bed?.source.stop()
    bus.bed=undefined
  },850)
}

export function quietCrowd() {
  const bus=mix
  if(!bus)return
  mix=undefined
  bus.active=false
  clearTimeout(bus.stopBed)
  const close=()=>{
    bus.output.disconnect()
    if(bus.ctx.state!=='closed')void bus.ctx.close().catch(()=>{})
  }
  if(bus.ctx.state!=='running'){close();return}
  // Fade the entire mix, including ringing impacts and any outgoing swell.
  // Retire only this context if the user immediately unmutes.
  fade(bus.output,0,.012)
  setTimeout(close,20)
}

function knock(bus:Mix,frequency:number,volume:number,delay=0) {
  const {ctx}=bus
  const start=ctx.currentTime+delay
  const osc=ctx.createOscillator(),level=ctx.createGain()
  osc.type='triangle'
  osc.frequency.setValueAtTime(frequency,start)
  osc.frequency.exponentialRampToValueAtTime(frequency*.38,start+.075)
  level.gain.setValueAtTime(volume,start)
  level.gain.exponentialRampToValueAtTime(.001,start+.105)
  osc.connect(level)
  level.connect(bus.output)
  osc.start(start)
  osc.stop(start+.11)
}

// A suspended context has a frozen clock. Scheduling one-shots while it
// is interrupted would stack several balls' effects at the same instant.
export function playContact(outcome:string,dismissal?:string) {
  if(!mix?.active||mix.ctx.state!=='running')return
  if(Number(outcome)>=0||dismissal==='Caught'||dismissal==='Run out'){
    const strength=outcome==='6'?1.15:outcome==='4'?1.08:outcome==='0'?.47:.82
    knock(mix,830*strength,.22*strength)
  }
}

export function playBounce(speed:number,surface?:string) {
  if(!mix?.active||mix.ctx.state!=='running')return
  const strength=Math.max(.4,Math.min(1,speed/150))
  knock(mix,surface==='bouncy'?183:surface==='damp'?121:153,.067*strength)
}

export function playCrowdReaction(outcome:string,dismissal?:string,pressure=0,cue?:string,alternate=false) {
  const bus=mix
  if(!bus?.active||bus.ctx.state!=='running')return
  if(dismissal==='Bowled'||dismissal==='Stumped'||dismissal==='Run out'){
    knock(bus,245,.16)
    knock(bus,357,.12,.031)
    knock(bus,277,.09,.079)
  }
  const tension=Number.isFinite(pressure)?Math.max(0,Math.min(1,pressure)):0
  const tightDot=outcome==='0'&&tension>=.9
  if(alternate||!cheer||(!tightDot&&!['6','4','W'].includes(outcome)&&cue!=='saved'))return

  const now=bus.ctx.currentTime
  retireSurge(bus)
  const {source,level}=bus.swell=track(bus,cheer)
  const final=cue==='saved'||cue==='win'||cue==='catch'
  // Vary the excerpt, rise and decay. Keep the same pitch as the recording.
  // The loudest 250 ms of the surge measures -15.5 dBFS before gain.
  const variation=[0,.61,.28,1,.43][bus.take++%5]
  const offset=(outcome==='4'?.65:cue==='saved'?.35:0)+variation*.41
  const peak=tightDot?.11:(outcome==='6'?.31:outcome==='4'?.2:cue==='saved'?.24:.26)+.08*tension
  const duration=tightDot?1.2:(final?3.9:outcome==='6'?3.1:outcome==='W'?2.55:1.9)+.35*variation+.35*tension
  level.gain.setValueAtTime(0,now)
  level.gain.linearRampToValueAtTime(peak,now+.115+.12*variation)
  level.gain.linearRampToValueAtTime(peak*.74,now+duration*.48)
  level.gain.linearRampToValueAtTime(0,now+duration)
  source.start(now,offset)
  source.stop(now+duration)
}
