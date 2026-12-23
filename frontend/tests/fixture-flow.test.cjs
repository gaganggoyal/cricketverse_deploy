const test = require('node:test')
const assert = require('node:assert/strict')
global.self = global
global.React = require('react')
const h = React.createElement
const { act, create } = require('react-test-renderer')
const { renderToStaticMarkup } = require('react-dom/server')
const { AppRouterContext } = require('next/dist/shared/lib/app-router-context.shared-runtime')
const memory = new Map()
global.localStorage = global.sessionStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key),
}
global.window = { matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} }
const Home = require('../src/app/page').default
const Teams = require('../src/app/setup/teams/page').default
const { useSetupStore } = require('../src/lib/store')
const { persisted } = require('../src/game/save')
const { quickSetup } = require('../src/game/engine')
const { franchise } = require('../src/game/kits')
const { FRANCHISES } = require('../src/data/teams')
const { InningsScorecard } = require('../src/components/match/InningsScorecard')

function page(t, Page) {
  let view, route
  const dialog = { open: false, showModal() { this.open = true }, close() { this.open = false } }
  const router = { push(path) { route = path }, prefetch() {} }
  act(() => {
    view = create(h(AppRouterContext.Provider, { value: router }, h(Page)), {
      createNodeMock: el => el.type === 'dialog' ? dialog : null,
    })
  })
  t.after(() => act(() => view.unmount()))
  const button = text => view.root.findAllByType('button').find(b => b.children.includes(text))
  const click = text => {
    const control = button(text)
    assert.ok(control && !control.props.disabled, text)
    act(() => control.props.onClick())
  }
  return { root: view.root, click, button, dialog, route: () => route }
}

test('a duplicate team cannot replace the fixture and a corrected WPL choice launches', t => {
  const { root, click, button, dialog, route } = page(t, Home)
  const [bat, chase] = root.findAllByType('select')
  const blocked = select => select.findAllByType('option').filter(o => o.props.disabled).map(o => o.props.value)
  const choose = (select, value) => act(() => select.props.onChange({ target: { value } }))
  click('Match settings')
  assert.deepEqual(blocked(bat), ['CSK'])
  assert.deepEqual(blocked(chase), ['MI'])
  click('WPL')
  assert.deepEqual(blocked(bat), ['DCW'])
  assert.deepEqual(blocked(chase), ['MIW'])
  // Simulate a stale selection bypassing the native disabled option.
  choose(bat, 'DCW')
  assert.equal(button('Apply settings').props.disabled, true)
  const error = root.findByProps({role: 'alert'})
  for (const select of [bat, chase]) {
    assert.equal(select.props['aria-invalid'], true)
    assert.equal(select.props['aria-describedby'], error.props.id)
  }
  act(() => button('Apply settings').props.onClick())
  assert.equal(dialog.open, true)
  assert.equal(route(), undefined)
  choose(chase, 'GGW')
  assert.equal(root.findAllByProps({role: 'alert'}).length, 0)
  click('Apply settings')
  assert.equal(dialog.open, false)
  click('Play match')
  assert.match(route(), /^\/match\//)
  const { setup } = persisted(route().slice(7))
  assert.equal(franchise(setup.team_a_name).short_name, 'DC-W')
  assert.equal(franchise(setup.team_b_name).short_name, 'GG-W')
  const links = root.findByType('footer').findAllByType('a').map(a => a.props.href)
  assert.ok(links.includes('/terms') && links.includes('/privacy') && !links.includes('/studio'))
})

for (const [preset, a, b] of [['IPL · MI vs CSK', 'MI', 'CSK'], ['WPL · MI-W vs DC-W', 'MIW', 'DCW']]) {
  test(preset + ' uses the same names as Quick Match and counts specialist keepers', t => {
    useSetupStore.getState().reset()
    const { root, click } = page(t, Teams)
    click(preset)
    const { setup } = useSetupStore.getState()
    const quick = quickSetup(a, b)
    assert.equal(setup.team_a_name, quick.team_a_name)
    assert.equal(setup.team_b_name, quick.team_b_name)
    assert.doesNotMatch(setup.team_a_name, /\(IPL\)/)
    const hints = root.findAllByProps({className: 'setup-hint'}).map(p => p.children.join(''))
    assert.ok(hints.some(s => s.endsWith('1 specialist keeper')))
    assert.ok(hints.some(s => s.endsWith('2 specialist keepers')))
  })
}

test('all fixture names identify their original team, including legacy qualified drafts', () => {
  for (const team of FRANCHISES) {
    const away = FRANCHISES.find(t => t.league === team.league && t.id !== team.id)
    assert.equal(franchise(quickSetup(team.id, away.id).team_a_name).id, team.id)
    assert.equal(franchise(team.name + ' (' + team.league + ')').id, team.id)
  }
})

test('scorecards distinguish single extras, plural extras and old cards without a breakdown', () => {
  const scorecard = extras => renderToStaticMarkup(h(InningsScorecard, { card: {
    teamName: 'Home', score: 12, wickets: 0, overs: '1.0', batting: [], bowling: [], extras,
  }}))
  assert.match(scorecard({WD: 1, NB: 1, B: 1, LB: 1}), /Extras 4 · 1 wide · 1 no-ball · 1 bye · 1 leg bye</)
  assert.match(scorecard({WD: 0, NB: 2, B: 2, LB: 3}), /Extras 7 · 0 wides · 2 no-balls · 2 byes · 3 leg byes</)
  assert.doesNotMatch(scorecard(), /Extras/)
})

test('Quick Match and Daily give you one team by default and Quick Match can switch sides or control both', t => {
  const { root, click, route } = page(t, Home)
  const select = (label,value) => act(()=>root.findByProps({'aria-label':label}).props.onChange({target:{value}}))
  const open = () => persisted(route().slice(7))
  click('Play match')
  assert.deepEqual(open().captaincy,{side:'A',difficulty:'Standard'})
  click('Match settings')
  select('You captain','B')
  select('Computer difficulty','Easy')
  click('Apply settings')
  click('Play match')
  assert.deepEqual(open().captaincy,{side:'B',difficulty:'Easy'})
  click('Match settings')
  select('You captain','Both')
  assert.equal(root.findAllByProps({'aria-label':'Computer difficulty'}).length,0)
  click('Apply settings')
  click('Play match')
  assert.equal(open().captaincy,undefined)
  act(()=>root.findAllByProps({className:'qc-mode'})[0].props.onClick())
  assert.equal(open().mode,'daily')
  assert.deepEqual(open().captaincy,{side:open().innings[0].side,difficulty:'Standard'})
})
