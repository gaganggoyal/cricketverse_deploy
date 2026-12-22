import { ALL_PLAYERS } from '@/data/players'
import broadcast from '@/data/broadcast.json'
import showcase from '@/data/showcase.json'
import { recordingId, type Recording } from '@/game/recordings'

const names=['Opening','Yorker','Cover drive','Mid-on','Bowled','New batter','Square leg','Last ball','In the air','Six','Catch','Saved']
const labels:Record<keyof typeof broadcast,string>={
  open:'Opening',last:'Last delivery',finish:'Chase won',defend:'Score defended',tie:'Tie',startChase:'Chase begins',
  fifty:'Fifty',hundred:'Century','0':'Dot ball','1':'Single','2':'Two runs','3':'Three runs','4':'Four','6':'Six',
  WD:'Wide',NB:'No ball',B:'Bye',LB:'Leg bye',Bowled:'Bowled',Caught:'Caught',LBW:'LBW',Stumped:'Stumped',
  'Run out':'Run out',over:'Over ends',hat:'Hat-trick',daily:'Daily challenge',free:'Free hit',maiden:'Maiden over',
  yorker:'Yorker',shortSix:'Short ball for six',fullFour:'Full ball for four',first:'First wicket',expensive:'Expensive over',
  level:'Scores level',close:'Tight finish',innings:'Innings ends',partnership:'Fifty partnership',
}

export type Line={
  id:string
  stem:string
  label:string
  group:'Showcase'|'Match calls'|'Batters'|'Bowlers'|'Chase'
  speaker:'caller'|'analyst'
  text:string
  seconds:number
}
function script(){
  const result:Line[]=[]
  function add(stem:string,label:string,group:Line['group'],text:string,analyst:boolean,seconds=4){
    result.push({id:recordingId(stem),stem,label,group,text,speaker:analyst?'analyst':'caller',seconds})
  }
  showcase.forEach((cue,i)=>add('show-'+cue.id+'-0',names[i],'Showcase',cue.text,cue.speaker==='analyst',cue.seconds))
  for(const [key,lines] of Object.entries(broadcast)){
    const name=labels[key as keyof typeof broadcast]
    lines.forEach((text,i)=>add(key.replace(' ','-')+'-'+i,lines.length===1?name:name+' · '+(i+1),'Match calls',text,i%2===1))
  }
  // Mirror the authoring recipe in generate_commentary.py. A parity test
  // checks the full roster, speakers and lines against the session sheet.
  ALL_PLAYERS.forEach(({id,name,bowl_type},i)=>{
    const bat=[name+' takes guard.',"Here's "+name+' on strike.',name+' at the crease.']
    const bowl=["Here's "+name+' to bowl.','The ball goes to '+name+'.',name+' starts the over.']
    add('bat-'+id+'-0',name,'Batters',bat[i%3],i%2===1)
    if(bowl_type)add('bowl-'+id+'-0',name,'Bowlers',bowl[i%3],i%2===0)
  })
  for(let n=1;n<=36;n++){
    add('chase-'+n+'-0',n+' off six','Chase',n+' to win from the final over.',n%2===1)
    if(n<=6)add('last-'+n+'-0',n+' off one','Chase',n+' needed off the last ball!',n%2===1)
  }
  return result
}

export const catalog=script()
const byStem=new Map(catalog.map(line=>[line.stem,line]))

export const sheet='data:text/csv;charset=utf-8,'+encodeURIComponent([
  'File,Role,Studio limit (seconds),Script',
  ...catalog.map(line=>[line.stem+'.wav',line.speaker,line.seconds,'"'+line.text.replace(/"/g,'""')+'"'].join(',')),
].join('\n'))

export async function durationOf(audio:Blob,decoder:OfflineAudioContext) {
  if(!audio.size||audio.size>5*1024*1024)throw new Error('Choose a non-empty file up to 5 MB.')
  const decoded=await decoder.decodeAudioData(await audio.arrayBuffer()).catch(()=>undefined)
  if(!decoded||!Number.isFinite(decoded.duration))throw new Error('Cannot play this file. Try WAV or MP3.')
  if(decoded.duration<.25)throw new Error('Read for at least a quarter second.')
  if(decoded.numberOfChannels){
    let silent=true
    for(let c=0;c<decoded.numberOfChannels&&silent;c++){
      silent=!decoded.getChannelData(c).some(sample=>Math.abs(sample)>.001)
    }
    if(silent)throw new Error('No clear sound detected. Check your recording level.')
  }
  return decoded.duration
}

export type Pack={accepted:Recording[];issues:string[]}
export async function checkPack(files:File[],progress:(n:number)=>boolean):Promise<Pack> {
  const accepted:Recording[]=[],issues:string[]=[]
  const decoder=new OfflineAudioContext(1,1,48000)
  const seen=new Set<string>()
  // Only retain the source Files. Decode one at a time even for a full pack.
  for(let i=0;i<files.length;i++){
    const file=files[i]
    if(!progress(i+1))break
    const line=byStem.get(file.name.replace(/\.[^.]+$/,''))
    if(!line){issues.push(file.name+' — unknown filename');continue}
    if(seen.has(line.id)){issues.push(file.name+' — duplicate cue');continue}
    try{
      const duration=await durationOf(file,decoder)
      if(duration>line.seconds)throw new Error('Longer than '+line.seconds+' seconds.')
      accepted.push({id:line.id,audio:file})
      seen.add(line.id)
    }catch(error){
      issues.push(file.name+' — '+(error instanceof Error?error.message:'Cannot play this file.'))
    }
  }
  return {accepted,issues}
}
