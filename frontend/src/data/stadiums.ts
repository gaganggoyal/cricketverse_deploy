import type { Stadium } from '@/types'
export const FALLBACK_STADIUMS: Stadium[] = [
  { id:'s1', name:'Narendra Modi Stadium', city:'Ahmedabad', country:'India', capacity:132000, pitch_bias:'flat', avg_first_innings_score:175, dew_factor:true, altitude:53 },
  { id:'s2', name:'Melbourne Cricket Ground', city:'Melbourne', country:'Australia', capacity:100024, pitch_bias:'bouncy', avg_first_innings_score:165, dew_factor:false, altitude:31 },
  { id:'s3', name:"Lord's", city:'London', country:'England', capacity:31100, pitch_bias:'seam', avg_first_innings_score:155, dew_factor:false, altitude:12 },
  { id:'s4', name:'Eden Gardens', city:'Kolkata', country:'India', capacity:68000, pitch_bias:'spin', avg_first_innings_score:170, dew_factor:true, altitude:6 },
  { id:'s5', name:'Wankhede Stadium', city:'Mumbai', country:'India', capacity:33108, pitch_bias:'flat', avg_first_innings_score:180, dew_factor:true, altitude:11 },
  { id:'s6', name:'Newlands', city:'Cape Town', country:'South Africa', capacity:25000, pitch_bias:'seam', avg_first_innings_score:160, dew_factor:false, altitude:24 },
]
