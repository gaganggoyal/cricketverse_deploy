global.self=global
global.React=require('react')
const test=require('node:test')
const assert=require('node:assert/strict')
const {act,create}=require('react-test-renderer')
const {Arena}=require('../src/components/arena/Arena')
const {showcase}=require('../src/game/engine')

function mount(t,screen){
  const body={style:{overflow:'auto'}}
  global.document=Object.assign(new EventTarget(),{body,activeElement:body,fullscreenElement:null})
  global.window={screen,matchMedia:()=>({matches:true}),addEventListener(){},removeEventListener(){}}
  const control=()=>({
    focus(){document.activeElement=this},
    matches(selector){return selector===':disabled'&&!!this.disabled},
  })
  const panel=control(), toggle=control(), playback=control()
  panel.isConnected=true
  panel.contains=node=>[panel,toggle,playback].includes(node)
  let view
  act(()=>{view=create(React.createElement(Arena,{initial:showcase(),navigate(){}}),{
    createNodeMock(el){
      if(el.props['aria-label']==='Match broadcast')return panel
      if(el.props['aria-label']==='Toggle full screen')return toggle
      return null
    },
  })})
  const unmount=()=>{
    panel.isConnected=false
    act(()=>view.unmount())
  }
  t.after(unmount)
  const props=()=>view.root.findByProps({'aria-label':'Match broadcast'}).props
  const click=()=>act(()=>view.root.findByProps({'aria-label':'Toggle full screen'}).props.onClick())
  function key(key,extra={}){
    const event=Object.assign(new Event('keydown',{cancelable:true}),{key,...extra})
    act(()=>{document.dispatchEvent(event)})
    return event.defaultPrevented
  }
  return {panel,toggle,playback,click,key,props,unmount}
}

test('in-page full screen keeps Tab within the broadcast and releases focus and scroll on Escape',t=>{
  const {panel,toggle,playback,props,click,key}=mount(t)
  click()
  assert.equal(props().role,'dialog')
  assert.equal(props()['aria-modal'],true)
  assert.equal(document.body.style.overflow,'hidden')
  assert.equal(document.activeElement,toggle)
  assert.equal(key('Tab'),true)
  assert.equal(document.activeElement,panel)
  assert.equal(key('Tab',{shiftKey:true}),true)
  assert.equal(document.activeElement,toggle)
  assert.equal(key('Tab',{ctrlKey:true}),false)
  playback.focus()
  assert.equal(key('Tab'),false)
  assert.equal(key('Tab',{shiftKey:true}),false)
  // A focused replay seek button can disappear when playback resumes.
  document.activeElement=document.body
  assert.equal(key('Tab'),true)
  assert.equal(document.activeElement,panel)
  assert.equal(key('Escape'),true)
  assert.equal(props().role,'region')
  assert.equal(props()['aria-modal'],undefined)
  assert.equal(document.activeElement,toggle)
  assert.equal(document.body.style.overflow,'auto')
  assert.equal(key('Tab'),false)
  assert.equal(key('Escape'),false)
})

test('a denied native request retains the keyboard fallback and restores the invoking control',async t=>{
  const {panel,toggle,playback,props,key,click}=mount(t)
  panel.requestFullscreen=async()=>{throw new Error('denied')}
  playback.focus()
  act(()=>props().onKeyDown({key:'f',target:playback,currentTarget:panel,preventDefault(){}}))
  await Promise.resolve()
  assert.equal(props().role,'dialog')
  panel.focus()
  key('Escape')
  assert.equal(document.activeElement,playback)
  click()
  playback.disabled=true
  panel.focus()
  click()
  assert.equal(document.activeElement,toggle)
})

test('native full screen follows the browser through denied exits and browser Escape',async t=>{
  const {panel,props,key,click}=mount(t)
  window.CSS={supports:()=>true}
  const change=element=>{
    document.fullscreenElement=element
    document.dispatchEvent(new Event('fullscreenchange'))
  }
  panel.requestFullscreen=async()=>change(panel)
  document.exitFullscreen=async()=>{throw new Error('denied')}
  click()
  assert.equal(document.body.style.overflow,'auto')
  click()
  await Promise.resolve()
  assert.equal(props().role,'dialog')
  assert.equal(key('Escape'),false)
  assert.equal(props().role,'dialog')
  act(()=>change(null))
  assert.equal(props().role,'region')
  assert.equal(key('Tab'),false)
})

test('leaving a wide broadcast removes the keyboard handler and scroll lock',t=>{
  const {click,key,unmount}=mount(t)
  click()
  unmount()
  assert.equal(document.body.style.overflow,'auto')
  assert.equal(key('Tab'),false)
  assert.equal(key('Escape'),false)
})

test('only native touch fullscreen requests landscape and exit releases it even if entry was slow',async t=>{
  for(const mode of ['ok','pending','denied','desktop']){
    const calls=[]
    let finish
    const change=element=>{
      document.fullscreenElement=element
      document.dispatchEvent(new Event('fullscreenchange'))
    }
    const {panel,click,props,unmount}=mount(t,{orientation:{
      async lock(value){
        calls.push(value)
        if(mode==='pending')await new Promise(resolve=>{finish=resolve})
        if(mode==='denied')throw Error('Unsupported orientation')
      },
      unlock(){calls.push('release')},
    }})
    window.matchMedia=()=>({matches:mode!=='desktop'})
    panel.requestFullscreen=async()=>change(panel)
    document.exitFullscreen=async()=>change(null)
    click()
    await Promise.resolve()
    assert.equal(props().role,'dialog')
    assert.deepEqual(calls,mode==='desktop'?[]:['landscape'])
    click()
    finish?.()
    // Flush both the pending orientation request and its late cleanup.
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(props().role,'region')
    assert.deepEqual(calls,mode==='desktop'?[]:mode==='denied'?['landscape']:['landscape','release'])
    unmount()
  }
})
