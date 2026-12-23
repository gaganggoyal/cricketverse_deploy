import type { Game } from '@/game/engine'

type Props = {
  a: string
  b: string
  value: Game['captaincy']
  onChange: (value: Game['captaincy']) => void
}

export function Captaincy({a,b,value,onChange}: Props) {
  return <div className="qc-captaincy">
    <label>You captain
      <select aria-label="You captain" value={value?.side ?? 'Both'} onChange={e=>{
        const side=e.target.value
        onChange(side==='A'||side==='B'?{side,difficulty:value?.difficulty??'Standard'}:undefined)
      }}>
        <option value="A">{a}</option>
        <option value="B">{b}</option>
        <option value="Both">Control both teams</option>
      </select>
    </label>
    {value&&<label>Computer difficulty
      <select aria-label="Computer difficulty" value={value.difficulty} onChange={e=>{
        const difficulty=e.target.value
        if(difficulty==='Easy'||difficulty==='Standard'||difficulty==='Hard')onChange({...value,difficulty})
      }}>
        <option>Easy</option><option>Standard</option><option>Hard</option>
      </select>
    </label>}
  </div>
}
