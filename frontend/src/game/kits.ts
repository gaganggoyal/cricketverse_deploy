import type { Franchise, MatchSetup } from '@/types'
import { FRANCHISES } from '@/data/teams'

export const kits = {
  Royal: '#004BA0', Gold: '#FFCB05', Scarlet: '#EC1C24', Jade: '#007D65',
  Violet: '#632C99', Orange: '#F26522', Pink: '#EA1A85', Sky: '#00A5E4',
} as const

const qualifiedName = (t:Franchise) => t.name+' ('+t.league+')'
export const franchise = (name:string) => FRANCHISES.find(t=>t.name===name||qualifiedName(t)===name)

// Preserve the short code and kit when a WPL side shares an IPL name.
export const franchiseName = (t:Franchise) => franchise(t.name)?.id===t.id ? t.name : qualifiedName(t)

function base(name:string|undefined, choice:string|undefined, fallback:string) {
  if(choice && Object.hasOwn(kits,choice))return kits[choice as keyof typeof kits]
  if(name==='Harbour Blues')return kits.Royal
  if(name==='Sun Kings')return kits.Gold
  return name && franchise(name)?.color || fallback
}

// Compare the base fabric in RGB. Keep the same team in the change strip
// during the chase, even though the batting and bowling roles swap.
function clash(a:string,b:string) {
  const distance=[1,3,5].map(i=>parseInt(a.slice(i,i+2),16)-parseInt(b.slice(i,i+2),16))
  return Math.hypot(...distance)<96
}

export function matchKits(m:Partial<MatchSetup>) {
  const A=base(m.team_a_name,m.kit_a,kits.Royal)
  const away=base(m.team_b_name,m.kit_b,kits.Gold)
  const changed=clash(A,away)
  const B=changed?(clash(A,kits.Gold)?kits.Royal:kits.Gold):away
  return {A,B,changed}
}
