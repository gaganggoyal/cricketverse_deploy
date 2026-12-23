global.self = global
global.React = require('react')
const assert = require('node:assert/strict')
const test = require('node:test')
const { act, create } = require('react-test-renderer')
const { socketUrl } = require('../src/lib/socketUrl')
const Multiplayer = require('../src/app/multiplayer/page').default
const Login = require('../src/app/auth/login/page').default

async function lobby(t, createResponse) {
  global.window = { location: { origin: 'http://127.0.0.1:3621' } }
  const requests = [], sockets = []
  global.fetch = async (path, init) => {
    requests.push([path,init])
    if(path === '/api/auth/me') return Response.json({ user: null })
    assert.equal(path,'/mp/room/create')
    return createResponse()
  }
  global.WebSocket = class {
    constructor(url) { sockets.push(this); this.url = url }
    send(packet) { this.hello = JSON.parse(packet) }
    close() { this.closed = true }
  }
  let view
  await act(async () => { view = create(React.createElement(Multiplayer)) })
  t.after(() => act(() => view.unmount()))
  assert.deepEqual(requests.map(([path]) => path), ['/api/auth/me'])
  assert.equal(sockets.length, 0)
  const button = label => view.root.findAllByType('button').find(b => b.children.join('') === label)
  return {view, requests, sockets, button}
}

test('copied builds use the current origin and protocol for both sockets', () => {
  for(const origin of ['http://localhost:3000','http://127.0.0.1:3621','https://preview.example.invalid:9443']){
    global.window = {location:{origin}}
    assert.equal(socketUrl('mp','ABCD1234'),origin.replace('http','ws')+'/mp/room/ABCD1234/ws')
    assert.equal(socketUrl('sim','match 1'),origin.replace('http','ws')+'/sim/match/match%201/live')
  }
})

test('room creation ignores service URLs in a response and requires an explicit action', async t => {
  const {requests, sockets, button} = await lobby(t, () => Response.json({
    room_id:'1234ABCD',ws_url:'wss://different.example.invalid/',settings:{format:'T20'},
  }))
  await act(async () => {
    const createRoom = button('Create room').props.onClick
    await Promise.all([createRoom(),createRoom()])
  })
  assert.equal(requests.length,2)
  assert.equal(requests[1][0],'/mp/room/create')
  assert.equal(requests[1][1].redirect,'error')
  assert.equal(sockets.length,1)
  const [socket] = sockets
  assert.equal(socket.url,'ws://127.0.0.1:3621/mp/room/1234ABCD/ws')
  act(() => socket.onopen())
  assert.equal(socket.hello.host,true)
  assert.equal(socket.hello.team.length,11)
  act(() => socket.onmessage({data:JSON.stringify({type:'room_created',room_id:'1234ABCD'})}))
  act(() => button('Leave room').props.onClick())
  assert.ok(socket.closed)
})

test('a missing preview service fails locally with no fallback or retry',async t=>{
  const {view,requests,sockets,button}=await lobby(t,()=>new Response(null,{status:404}))
  await act(async()=>button('Create room').props.onClick())
  assert.match(view.root.findByProps({role:'alert'}).children.join(''), /unavailable on this server/)
  assert.equal(requests.length,2)
  assert.equal(sockets.length,0)
})

test('cancelling an in-flight create ignores late replies and lets the guest join another room',async t=>{
  let resolve
  const {view,requests,sockets,button}=await lobby(t,()=>new Promise(done=>{resolve=done}))
  let creation
  act(()=>{creation=button('Create room').props.onClick()})
  act(()=>button('Cancel').props.onClick())
  assert.equal(requests[1][1].signal.aborted,true)
  act(()=>view.root.findByType('input').props.onChange({target:{value:'deadc0de'}}))
  act(()=>view.root.findByType('form').props.onSubmit({preventDefault(){}}))
  await act(async()=>{
    resolve(Response.json({room_id:'FFFFFFFF'}))
    await creation
  })
  assert.equal(sockets.length,1)
  assert.equal(sockets[0].url,'ws://127.0.0.1:3621/mp/room/DEADC0DE/ws')
  act(()=>sockets[0].onopen())
  assert.equal(sockets[0].hello.host,false)
})

test('sign-in accepts only the account destinations',async()=>{
  global.fetch=async path=>{
    assert.equal(path,'/api/auth/login')
    return Response.json({user:{id:'test',email:'test@example.invalid'}})
  }
  for(const redirect of ['/leaderboard','/dashboard','//external.example.invalid','/billing','/\\external.example.invalid']){
    global.window={location:{search:'?redirect='+encodeURIComponent(redirect)}}
    let view
    act(()=>{view=create(React.createElement(Login))})
    act(()=>{
      view.root.findByProps({type:'email'}).props.onChange({target:{value:'test@example.invalid'}})
      view.root.findByProps({type:'password'}).props.onChange({target:{value:'example'}})
    })
    await act(async()=>view.root.findAllByType('button')[0].props.onClick())
    assert.equal(window.location.href,redirect==='/leaderboard'?redirect:'/dashboard')
    act(()=>view.unmount())
  }
})
