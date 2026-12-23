import portraits from '@/data/portraits.json'
import { unit } from '@/game/flight'

// The open rim of every fitted head is at least 105 mm below the gaze
// pivot, within 46 mm of its axis. Anchor it to the spine and blend out
// across the throat, keeping the jaw, chin and ears rigid with the head.
export function throatWeight(x:number,y:number,z:number){
  if(y>=-.054)return 0
  const w=unit((-.054-y)/.051)*unit((.075-Math.hypot(x,z))/.029)
  // Snap roundoff at both ends before the GLB packs the skin into floats.
  return w<.0001?0:w>.9999?1:w*w*(3-2*w)
}

// Left and right iris centres in the six texture atlases, in head-space
// millimetres. The last pair samples a neutral highlight in each 1k atlas.
const eyes=[
  [31.5,31.5,15.5,243.5,455.5], [32,32.5,15,785.5,12.5],
  [35.5,35,15.5,238.5,196.5], [35,36,15,259.5,236.5],
  [31,31.5,16,981.5,188.5], [34,33.5,15,16.5,188.5]
]

// In a smile, the lip corners travel back towards the cheekbones while
// the cheeks round forward. The centre of the lip follows gently, keeping
// a smooth arc across the midline even on the coarsest textured heads.
// Each player favours one side slightly, shared by skin and facial hair.
const bias=[.11,-.05,.08,-.12,.04,-.09]
export function cheekLift(x:number,y:number,z:number,index:number) {
  if(z<=.077||y>=-.005||y<=-.091)return
  const side=Math.abs(x)
  const lip=Math.exp(-(((side-.027)/.021)**2+((y+.051)/.02)**2))
  const cheek=Math.exp(-(((side-.042)/.021)**2+((y+.023)/.018)**2))
  const weight=unit((z-.077)/.024)*unit((-.005-y)/.015)*(1+bias[index]*Math.tanh(x/.018))
  if(weight*(lip+cheek)<.002)return
  const corner=lip*(1-Math.exp(-((side/.018)**2)))
  return {
    dx:Math.sign(x)*(.0049*corner+.0009*cheek)*weight,
    dy:(.0046*corner+.002*lip+.0039*cheek)*weight,
    dz:(.0026*cheek-.0023*corner)*weight,
  }
}

// Move the small patch of textured skin carrying each iris. Pin the
// outer corners, with more travel in the upper lid than in the lower.
export function eyeMotion(index:number,x:number,y:number,z:number,eyeSpacing?:number) {
  if(z<=.096||y<-.004||y>.055)return
  const profile=eyes[index],side=Math.abs(x),centre=eyeSpacing??profile[x<0?0:1]*.001
  const dx=Math.abs(side-centre),dy=y-(eyeSpacing?.016:profile[2]*.001)
  const lid=unit((.023-dx)/.011)*unit((.018-Math.abs(y-.014))/.011)
  const look=.0026*unit((.016-dx)/.011)*unit((.012-Math.abs(dy))/.007)
  const brow=unit((.035-dx)/.018)*unit((.018-Math.abs(y-.033))/.01)
  if(!(lid||brow||look))return
  const frown=brow*unit((.048-side)/.032)
  return {
    blink:-(eyeSpacing?1:.975)*(dy+.00165)*lid,
    // The open sockets on the MakeHuman rig have separate moving irises.
    look:eyeSpacing?0:look,
    narrow:-(dy+.0004)*lid,
    // Smile lines move with the raised lower lid. Keep this independent
    // of the downward squint as a player concentrates on a delivery.
    raise:.0011*lid,
    gather:-.00145*Math.sign(x)*frown,
    furrow:-.0035*frown,
    lift:.0019*brow*unit((side-.02)/.02),
  }
}

// Find the front of the eye using the actual decimated triangles. Each
// corneal reflection is embedded in the head mesh, sharing its draw call,
// lighting, eyelid closure and gaze. No extra eye texture or child nodes.
export function reflections(index:number,positions:number[],indices:number[],uvs:number[],normals:number[],tangents:number[]) {
  const source=portraits[index]
  const [left,right,y,u,v]=eyes[index]
  for(const centre of [-left,right]){
    const cx=(centre+1.45)*.001,cy=(y+1.3)*.001
    let depth=0
    for(let i=0;i<source.indices.length;i+=3){
      const a=3*source.indices[i],b=3*source.indices[i+1],c=3*source.indices[i+2]
      if(positions[a+2]<.09)continue
      const x0=positions[a],y0=positions[a+1]
      const ax=positions[b]-x0,ay=positions[b+1]-y0,bx=positions[c]-x0,by=positions[c+1]-y0
      const det=ax*by-bx*ay
      if(det>=0)continue
      const s=((cx-x0)*by-(cy-y0)*bx)/det,t=(ax*(cy-y0)-ay*(cx-x0))/det
      if(s<0||t<0||s+t>1)continue
      depth=Math.max(depth,(1-s-t)*positions[a+2]+s*positions[b+2]+t*positions[c+2])
    }
    if(depth<=.096)continue
    const start=positions.length/3
    for(let k=0;k<8;k++){
      const angle=-k*Math.PI/4
      positions.push(cx+.00118*Math.cos(angle),cy+.00079*Math.sin(angle),depth+.00124)
      normals.push(0,0,1)
      tangents.push(1,0,0,1)
      uvs.push(u/1024,v/1024)
      if(k>=2)indices.push(start,start+k-1,start+k)
    }
  }
}
