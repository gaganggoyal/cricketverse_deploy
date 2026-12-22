import { kits } from '@/game/kits'

export function TeamShirt({colour}:{colour:string}) {
  const gold=colour===kits.Gold
  const trim=gold?'#fff9cb':'#ffc350'
  return <svg className="setup-shirt" viewBox="0 0 80 80" fill="none" aria-hidden>
    <path d="M30 7Q40 11 50 7L66 13 78 33 64 42 59 33 61 72Q40 76 19 72L21 33 16 42 2 33 14 13Z"
      fill={colour} stroke="#ffffff61" strokeWidth="1.5" strokeLinejoin="round"/>
    <path d="M30 8 15 14 3 33 16 41 21 32 20 42Q26 18 34 14ZM50 8 65 14 77 33 64 41 59 32 60 42Q54 18 46 14Z" fill="#0b1b36"/>
    <path d="M4 30 18 38M76 30 62 38M30 7 40 17 50 7" stroke={trim} strokeWidth="2.5"/>
    <path d="M21 34 26 70 20 71ZM59 34 54 70 60 71Z" fill="#000a2080"/>
    <path d="M25 55 40 64 55 55M25 49 40 58 55 49" stroke="#ffffff35" strokeWidth="2"/>
    <path d="M29 25H36V31L32.5 33 29 31Z" fill={trim} stroke="#132a49"/>
    <text x="40" y="47" textAnchor="middle" fontSize="14" fontWeight="900" fill={gold?'#112f54':'white'}>QC</text>
  </svg>
}
