'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, X } from 'lucide-react'
import { useSetupStore } from '@/lib/store'
import { WizardHeader, WizardFooter } from '@/components/setup/WizardShell'
import { SearchDropdown } from '@/components/setup/SearchDropdown'
import { TeamShirt } from '@/components/setup/TeamShirt'
import { franchise, franchiseName, kits, matchKits } from '@/game/kits'
import { editXI, fillLineups, squadIssue } from '@/components/setup/plan'
import { ALL_PLAYERS, PLAYER_BY_ID } from '@/data/players'
import { FRANCHISES, FRANCHISE_BY_ID } from '@/data/teams'
import type { Player, Franchise } from '@/types'

const roster = (f: Franchise) => f.playerIds.slice(0, 11).map(id => PLAYER_BY_ID[id])

function PlayerProfile({ player }: { player: Player }) {
  return <details className="setup-profile">
    <summary>{player.name}<small>{player.role}{player.bowl_type && ' · ' + player.bowl_type}</small></summary>
    <dl aria-label="In-game player statistics">
      <div><dt>Batting avg</dt><dd>{player.bat_avg}</dd></div>
      <div><dt>Strike rate</dt><dd>{player.bat_sr}</dd></div>
      {player.bowl_avg != null && <div><dt>Bowling avg</dt><dd>{player.bowl_avg}</dd></div>}
      {player.bowl_economy != null && <div><dt>Economy</dt><dd>{player.bowl_economy}</dd></div>}
      <div><dt>Form</dt><dd>{player.form}</dd></div>
      <div><dt>Stamina</dt><dd>{player.stamina}</dd></div>
    </dl>
  </details>
}

function TeamPicker({ side }: { side: 'a' | 'b' }) {
  const { setup, setTeamA, setTeamB, setKit, clearToss } = useSetupStore()
  const players = (side === 'a' ? setup.team_a : setup.team_b) ?? []
  const strip = matchKits(setup)
  const colour = side === 'a' ? strip.A : strip.B
  const opponents = (side === 'a' ? setup.team_b : setup.team_a) ?? []
  const teamName = (side === 'a' ? setup.team_a_name : setup.team_b_name) ?? ''
  const setTeam = side === 'a' ? setTeamA : setTeamB
  const label = side === 'a' ? 'Your XI' : 'Opposition'
  const [custom, setCustom] = useState(() => !!(players.length || teamName) && !FRANCHISES.some(f =>
    (f.name === teamName || franchise(teamName)?.id === f.id) &&
    players.length === 11 && players.every((p, i) => f.playerIds[i] === p.id)))
  const unavailable = (p: Player) => opponents.some(x => p.name === x.name || p.id === x.id)
  const disabled = (p: Player) => unavailable(p) || players.some(x => x.name === p.name || x.id === p.id)
  const bowling = players.filter(p => p.role === 'Bowler' || p.role === 'All-rounder').length
  const keepers = players.filter(p => p.role === 'WK-Batter').length

  function replaceTeam(next: Player[], name: string) {
    const unchanged = next.length === players.length && next.every(p => players.some(x => x.id === p.id))
    if (unchanged && name === teamName) return
    if (!unchanged && setup.toss_winner) clearToss()
    setTeam(next, name)
    setKit(side)
  }

  return <section className="setup-card">
    <h2>{label}<span>{players.length} / 11</span></h2>
    <div className="setup-switch">
      <button aria-pressed={!custom} onClick={() => setCustom(false)}>IPL / WPL</button>
      <button aria-pressed={custom} onClick={() => setCustom(true)}>Custom XI</button>
    </div>
    {custom ? <>
      <label className="setup-label">{label} name
        <input value={teamName} maxLength={40} placeholder={label}
          onChange={e => useSetupStore.setState({setup: {...setup, [side === 'a' ? 'team_a_name' : 'team_b_name']: e.target.value}})} />
      </label>
      {players.length < 11 ? <SearchDropdown
        items={ALL_PLAYERS} getKey={p => p.id} getLabel={p => p.name}
        getSubLabel={p => p.role + ' · ' + p.country} label={label + ' player search'} placeholder="Search by player, role or country"
        renderIcon={p => <span>{p.flag_emoji}</span>}
        onSelect={p => useSetupStore.setState({setup: editXI(setup, side, [...players, p], teamName || label)})}
        isDisabled={disabled} /> :
        <p className="setup-hint">Remove a player to make a substitution.</p>}
    </> : <SearchDropdown
      items={FRANCHISES} getKey={f => f.id} getLabel={f => f.name}
      getSubLabel={f => f.league + ' · ' + f.short_name}
      label={label + ' team search'} placeholder="Select an IPL or WPL team"
      renderIcon={f => <span className="setup-colour" style={{ background: f.color }} />}
      onSelect={f => replaceTeam(roster(f), franchiseName(f))}
      isDisabled={f => roster(f).some(unavailable)}
      disabledLabel="Player overlap" />}
    {players.length > 0 && <>
      <div className="setup-roster">
        <strong>{teamName || label}</strong>
        <button onClick={() => replaceTeam([], '')}>Clear XI</button>
      </div>
      <div className="setup-kit">
        <TeamShirt colour={colour} />
        <label>{label} kit
          <select value={(side === 'a' ? setup.kit_a : setup.kit_b) ?? ''}
            onChange={e => setKit(side, e.target.value || undefined)}>
            <option value="">Team colours</option>
            {Object.keys(kits).map(key => <option key={key} value={key}
              disabled={side === 'b' && matchKits({...setup, kit_b:key}).changed}>{key}</option>)}
          </select>
        </label>
      </div>
      {side === 'b' && strip.changed && <p className="setup-hint" role="status">
        Wearing {colour === kits.Gold ? 'gold' : 'royal blue'} to distinguish the two sides.
      </p>}
      <p className="setup-hint">{bowling} bowling option{bowling === 1 ? '' : 's'} · {keepers} specialist keeper{keepers === 1 ? '' : 's'}</p>
      <p className="setup-hint">Select a player to see their in-game stats.</p>
      {players.length === 11 && bowling < 5 && <p className="setup-hint">Part-time bowlers will be needed to cover all overs.</p>}
      <ol className="setup-list">
        {players.map((p, i) => <li key={p.id}>
          <span>{i + 1}</span>
          <PlayerProfile player={p} />
          <button aria-label={'Remove ' + p.name} onClick={() => {
            useSetupStore.setState({setup: editXI(setup, side, players.filter(x => x.id !== p.id), teamName)})
            setCustom(true)
          }}><X size={16} /></button>
        </li>)}
      </ol>
    </>}
  </section>
}

export default function TeamsPage() {
  const { setup, setTeamA, setTeamB } = useSetupStore()
  const router = useRouter()
  const issue = squadIssue(setup)
  const empty = !setup.team_a?.length && !setup.team_b?.length
  function preset(a: string, b: string) {
    const home = FRANCHISE_BY_ID[a], away = FRANCHISE_BY_ID[b]
    setTeamA(roster(home), franchiseName(home))
    setTeamB(roster(away), franchiseName(away))
  }
  function review() {
    useSetupStore.setState({setup: fillLineups(setup)})
    router.push('/setup/review')
  }
  return <>
    <WizardHeader stepIndex={1} title="Build your teams" subtitle="Pick a squad or mix players from different teams. Each player can represent one side." />
    <div className="setup-wrap setup-content">
      {empty && <div className="setup-banner">
        <strong>Load a fixture</strong>
        <div className="setup-presets">
          <button onClick={() => preset('MI', 'CSK')}>IPL · MI vs CSK</button>
          <button onClick={() => preset('MIW', 'DCW')}>WPL · MI-W vs DC-W</button>
        </div>
      </div>}
      {!issue && <div className="setup-banner">
        <div><strong>Both XIs are ready</strong>
          <p>Auto-fill captains, deputies, keepers and orders. You can edit every pick before the toss.</p>
        </div>
        <button className="qc-ghost" onClick={review}>Auto-fill & review <ArrowRight size={17} /></button>
      </div>}
      {issue && !empty && <p role="status" className="setup-message">{issue}</p>}
      <div className="setup-grid"><TeamPicker side="a" /><TeamPicker side="b" /></div>
      {!issue && <button className="qc-ghost mx-auto mt-5" onClick={review}>Auto-fill & review <ArrowRight size={17} /></button>}
    </div>
    <WizardFooter backHref="/setup" nextHref="/setup/captain" nextDisabled={!!issue} nextLabel="Choose roles" />
  </>
}
