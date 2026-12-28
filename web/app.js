function wav(x) {
  const view = new DataView(new ArrayBuffer(44+x.length*2))
  const str = (at,s)=>[...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)))
  str(0,'RIFF'); str(8,'WAVEfmt '); str(36,'data')
  for (const [at,n] of [[4,36+x.length*2],[16,16],[24,rate],[28,rate*2],[40,x.length*2]]) view.setUint32(at,n,true)
  for (const [at,n] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(at,n,true)
  x.forEach((n,i)=>view.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(n*32768))),true))
  return new Blob([view],{type:'audio/wav'})
}
const $ = id => document.getElementById(id)
const labels = {ball_only:'Balle seule',light:'Gratte légère',heavy:'Gratte franche',unknown:'Incertain'}
const outcomes = {ground:'Gratte probable',ball_only:'Balle seule probable',uncertain:'Tapis incertain',unknown:'Indéterminé'}
function verdict(r){
  return r.prediction==='ball' ? (r.contact||'uncertain') : r.prediction
}
const groups = Object.keys(labels).filter(key=>key!=='unknown')
const measured = r => r.prediction!=='unknown' && (groups.includes(r.label)||r.label==='ball')
const correctShot = r => r.prediction===(['light','heavy'].includes(r.label)?'ground':'ball')
const ms = r => r.rise==null?'—':r.rise.toFixed(2).replace('.',',')+' ms'
const persistence = r => 'Aigus après impact · '+r.hf_ms.toFixed(2).replace('.',',')+' ms sur 12 ms'
function showRise(r,previous=false){
  $('rise').hidden=r?.rise==null
  $('rise').textContent=r?.rise==null?'':ms(r)
  $('rise').classList.toggle('previous',previous)
}
const el = (tag,text,parent) => {
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
let lastVerdict, id,rows=[],mode='blind',job,pending,rate,url,busy=false
const sessions=JSON.parse(localStorage.getItem('contact.sessions')||'{}')
const endpoint=()=>'/api/'+id
let database
const playbackUrls = new Set()

function openTakes(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('golfin.contact',1)
    request.onupgradeneeded=()=>{
      const db=request.result
      db.createObjectStore('results',{keyPath:'id'}).createIndex('session','session')
      db.createObjectStore('sounds')
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
function readTakes(session){
  return new Promise((resolve,reject)=>{
    const request=database.transaction('results').objectStore('results').index('session').getAll(session)
    request.onsuccess=()=>resolve(request.result.sort((a,b)=>a.time.localeCompare(b.time)))
    request.onerror=()=>reject(request.error)
  })
}
function storeTake(session,row,file){
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(['results','sounds'],'readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
    tx.objectStore('results').put({...row,session})
    tx.objectStore('sounds').put(file,row.id)
    tx.objectStore('sounds').delete('pending:'+session)
  })
}
function attachPlayback(details,audio,take){
  if(!database){
    audio.src=endpoint()+'/'+take+'.wav'
    return
  }
  details.ontoggle=()=>{
    if(!details.open || audio.src)return
    const request=database.transaction('sounds').objectStore('sounds').get(take)
    request.onsuccess=()=>{
      if(!audio.isConnected || !request.result)return
      audio.src=URL.createObjectURL(request.result)
      playbackUrls.add(audio.src)
    }
    request.onerror=()=>$('error').textContent='Lecture de la prise impossible.'
  }
}
function saveConfig(){
  sessions[id]={club:$('club').value.trim(),distance:Number($('distance').value),start:rows[0]?.time,count:rows.length}
  localStorage.setItem('contact.sessions',JSON.stringify(sessions))
  localStorage.setItem('contact.current',id)
  $('clubInfo').textContent=sessions[id].club+' · '+sessions[id].distance+' cm'
  history.replaceState(null,'','/#'+id)
}
async function load(key){
  $('error').textContent=''
  $('action').disabled=true
  try {
    const response=await fetch('/api/'+key,{cache:'no-store'})
    if(!response.ok) throw Error()
    if(response.headers.get('X-Golfin-Storage')==='browser'){
      database ??= await openTakes()
      rows=await readTakes(key)
    }else{
      database=null
      rows=await response.json()
    }
    $('storageInfo').textContent=database?'Les prises et résultats restent dans ce navigateur.':'Les prises sont conservées sur ton serveur local.'
    id=key
    const config=rows[0]||sessions[id]
    if(config){
      $('club').value=config.club
      $('distance').value=config.distance
    }
    saveConfig()
    showPage(false)
    idle()
    render()
    if(!rememberTraining)await resumeTraining()
    else rememberTraining()
  } catch {
    $('error').textContent='Séance inaccessible. Vérifie la connexion et le stockage du navigateur.'
  }
}
function goal(title,n,total,index,icons){
  const block=document.createElement('div')
  block.className='goal'
  const line=el('div','',block)
  line.className='row'
  const x=[null,15,7][index]
  if(icons) line.innerHTML='<svg viewBox="0 0 46 32"><circle cx="23" cy="15" r="8" fill="#f3f6eb" stroke="#234d41" stroke-width="1.7"/><path d="M1 25H45" stroke="#aec1ae" stroke-width="2"/><path d="M'+(x??0)+' 25h15" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M19 15q1 4 5 4" fill="none" stroke="#a9beb2" stroke-width="1.6"/></svg>'
  if(icons&&x===null)line.querySelector('path[stroke=currentColor]').remove()
  el('b',title,line)
  el('strong',n+' ',block)
  el('small','/ '+total,block)
  if(icons){
    const track=el('div','',block)
    track.className='track'
    for(let i=0;i<10;i++) el('span','',track).className=i<n?'filled':''
  }
  return block
}
function render(){
  const valid=rows.filter(measured)
  let count=0
  $('goals').replaceChildren()
  $('metrics').replaceChildren()
  groups.forEach((key,i)=>{
    const shots=valid.filter(r=>r.label===key)
    const good=shots.filter(correctShot)
    count+=Math.min(10,shots.length)
    $('goals').append(goal(labels[key],shots.length,10,i,true))
    const metric=goal(labels[key],good.length,shots.length,i,false)
    const values=shots.map(r=>r.rise).sort((a,b)=>a-b)
    const mid=Math.floor(values.length/2)
    if(values.length){
      const rise=values.length%2?values[mid]:(values[mid-1]+values[mid])/2
      el('div',ms({rise}),metric).className='median'
    }
    $('metrics').append(metric)
  })
  $('total').textContent=count+' / '+groups.length*10
  const correct=valid.filter(correctShot).length
  $('details').textContent=valid.length?'Accord avec tes observations · '+correct+' / '+valid.length+' · Hors bilan · '+(rows.length-valid.length):'Aucune frappe évaluée en aveugle pour le moment.'
  const solos=valid.filter(r=>r.label==='ball_only')
  if(solos.length)$('details').textContent+=' · Balles seules reconnues · '+solos.filter(r=>verdict(r)==='ball_only').length+' / '+solos.length
  const legacy=valid.filter(r=>r.label==='ball').length
  if(legacy)$('details').textContent+=' · Anciennes prises « Balle d’abord » incluses dans l’accord global uniquement ('+legacy+')'
  $('saved').textContent=rows.length
    ? '✓ '+rows.length+(rows.length===1?' frappe enregistrée':' frappes enregistrées')+(database?' dans ce navigateur · ':' sur le serveur · ')+new Date(rows[0].time).toLocaleDateString('fr-FR')
    : 'Sauvegarde automatique après annotation ou dès le verdict en entraînement.'
  for(const src of playbackUrls)URL.revokeObjectURL(src)
  playbackUrls.clear()
  $('history').replaceChildren()
  if(!rows.length) el('div','Tes frappes apparaîtront ici.',$('history')).className='empty'
  rows.slice().reverse().forEach((r,i)=>{
    const d=el('details','',$('history'))
    d.dataset.take=r.id
    const s=el('summary','',d)
    s.className='row'
    el('b','#'+(rows.length-i)+'  ·  '+outcomes[verdict(r)],s)
    el('small',(r.reanalysis?'Recalcul disponible':ms(r))+'  ⌄',s).className=r.rise==null?'':'reading'
    el('p',new Date(r.time).toLocaleString('fr-FR')+' · '+(r.label==='ball'?'Balle d’abord (ancien)':r.label==='ball_then_mat'?'Balle puis tapis (ancien)':labels[r.label]||'Entraînement')+(measured(r)?'':' · Hors bilan')+' '+(r.reanalysis?'Pic isolé après la mesure.':r.reason),d)
    if(r.hf_ms!=null)el('p',persistence(r),d)
    if(r.reanalysis){
      const a=r.reanalysis
      el('b','Recalcul · '+outcomes[verdict(a)]+' · '+ms(a),d)
      el('p','Limite atteinte '+a.late_peak_ms.toLocaleString('fr-FR')+' ms après la mesure. Verdict initial conservé hors bilan.',d)
    }else if(r.late_peak_ms){
      el('p','Pic isolé après la mesure, sans effet sur le verdict.',d)
    }
    const audio=el('audio','',d)
    audio.controls=true
    audio.preload='none'
    attachPlayback(d,audio,r.id)
  })
}
function showPage(results){
  $('training').hidden=results
  $('results').hidden=!results
  $('title').textContent=results?'Résultats':'Contact au sol'
  $('sessionTab').classList.toggle('selected',!results)
  $('resultsTab').classList.toggle('selected',results)
}
$('statsTab').onclick=()=>location.assign('/stats')
$('courseTab').onclick=()=>location.assign('/parcours')
$('sessionTab').onclick=()=>showPage(false)
$('resultsTab').onclick=()=>showPage(true)
function lock(value){
  $('repeat').disabled=value
  for(const name of ['courseTab','statsTab','settings','setup','new','live','blind','resultsTab','help']) $(name).disabled=value
}
function scene(status,message,guide,action){
  showRise(null)
  $('status').textContent=status
  $('message').textContent=message
  $('guide').textContent=guide
  $('actionName').textContent=action
  $('action').hidden=!action
  $('action').disabled=busy
}
const keepAwake=$('keepAwake')
const wakeStatus=$('wakeStatus')
let wake=null, requesting=false, autoWake=true, wakeRetry
async function syncWake(){
  clearTimeout(wakeRetry)
  if(!keepAwake.checked||document.hidden){
    const previous=wake
    wake=null
    wakeStatus.textContent=''
    previous?.release().catch(()=>{})
    return
  }
  if(wake||requesting)return
  if(!navigator.wakeLock){
    wakeStatus.textContent='Non pris en charge'
    return
  }
  requesting=true
  wakeStatus.textContent='Activation…'
  try{
    const token=await navigator.wakeLock.request('screen')
    if(!keepAwake.checked||document.hidden){
      token.release().catch(()=>{})
      return
    }
    if(token.released)throw Error()
    wake=token
    wakeStatus.textContent='Anti-veille active'
    token.addEventListener('release',()=>{
      if(wake!==token)return
      wake=null
      wakeStatus.textContent='Anti-veille suspendue'
      wakeRetry=setTimeout(syncWake,2000)
    },{once:true})
  }catch{
    if(keepAwake.checked&&!document.hidden)wakeStatus.textContent='Anti-veille refusée'
  }finally{requesting=false}
}
keepAwake.onchange=()=>{
  autoWake=false
  syncWake()
}
document.addEventListener('visibilitychange',syncWake)
window.addEventListener('pageshow',syncWake)
window.addEventListener('focus',syncWake)
function release(){
  if(!job)return
  clearTimeout(job.timer)
  job.stream?.getTracks().forEach(t=>t.stop())
  job.ctx.close()
  job=null
  $('scene').classList.remove('listening')
  $('meter').hidden=true
}
function idle(){
  lastVerdict=null
  $('answers').hidden=false
  $('review').querySelector('h3').textContent='Quel contact as-tu observé ?'
  $('review').querySelector('p').textContent='Balle seule = aucun contact du club avec le tapis. En cas de doute, choisis « Incertain ».'
  release()
  lock(false)
  pending=null
  $('audio').pause()
  if(url)URL.revokeObjectURL(url)
  url=null
  $('review').hidden=true
  $('error').textContent=''
  scene('Micro inactif','Prêt à frapper ?',mode==='blind'?'Active le micro, puis joue un coup. La capture se déclenche à l’impact.':'Joue un coup pour voir le verdict immédiat. Ces frappes restent hors bilan.','Activer le micro')
}
for(const name of ['blind','live']) $(name).onclick=()=>{
  mode=name
  for(const key of ['blind','live']) $(key).classList.toggle('active',key===mode)
  $('targets').hidden=mode==='live'
  $('continuous').hidden=mode!=='live'
  idle()
}
function fail(text){idle();$('error').textContent=text}
async function listen(){
  if(job)return idle()
  if(pending)return submit(pending.label)
  idle()
  lock(true)
  if(autoWake)keepAwake.checked=true
  syncWake()
  scene('Micro','Ouverture…','Autorise l’accès au microphone.','Annuler')
  let current
  try{
    current=job={ctx:new AudioContext()}
    const ctx=current.ctx
    await ctx.resume()
    if(job!==current)return
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,autoGainControl:false,noiseSuppression:false}})
    if(job!==current)return stream.getTracks().forEach(t=>t.stop())
    current.stream=stream
    const {deviceId,groupId,...settings}=stream.getAudioTracks()[0].getSettings()
    rate=ctx.sampleRate
    if(rate<32000||rate>96000)throw Error('Fréquence incompatible')
    await ctx.audioWorklet.addModule('/static/recorder.js')
    if(job!==current)return
    current.settings=JSON.stringify(settings)
    current.source=ctx.createMediaStreamSource(stream)
    arm(current)
  }catch(e){
    if(current&&job!==current)return
    fail('Micro indisponible. Vérifie HTTPS et les autorisations. '+e.message)
  }
}
function arm(current){
    const ctx=current.ctx
    const node=new AudioWorkletNode(ctx,'impact')
    scene('Micro actif','Prépare-toi…','Attends le signal avant de jouer.','Arrêter')
    showRise(current.last,true)
    $('scene').classList.add('listening')
    $('meter').hidden=false
    let ready=false
    node.port.onmessage=({data})=>{
      if(current!==job)return
      if(data==='hit'){
        scene('Impact détecté','Prise en cours…','Garde le téléphone immobile.','Annuler')
      }else if(data instanceof Float32Array){
        current.source.disconnect()
        node.disconnect()
        clearTimeout(current.timer)
        $('meter').hidden=true
        if(mode!=='live'||!$('repeat').checked)release()
        pending={file:wav(data),take:crypto.randomUUID(),settings:current.settings}
        if(mode==='live')return submit('unverified')
        cachePending()
        showReview()
        $('review').scrollIntoView({block:'nearest'})
      }else{
        if(data.ready&&!ready){
          ready=true
          scene('À l’écoute','À toi de jouer','Un seul swing. La capture s’arrête automatiquement après l’impact.','Arrêter')
          showRise(current.last,true)
        }
        $('meter').style.setProperty('--peak',Math.min(100,Math.sqrt(data.peak)*200)+'%')
      }
    }
    current.source.connect(node).connect(ctx.destination)
    current.timer=setTimeout(()=>fail('Aucun impact détecté en 60 secondes. Recommence ou rapproche le micro.'),60000)
}
function cue(ctx,prediction){
  const tones={ground:[280],ball_only:[660,330],uncertain:[520],unknown:[520,520]}
  for(const [index,frequency] of tones[prediction].entries()){
    const delay=index*.22
    const osc=ctx.createOscillator(), gain=ctx.createGain(), start=ctx.currentTime+delay
    osc.frequency.value=frequency
    gain.gain.setValueAtTime(.001,start)
    gain.gain.exponentialRampToValueAtTime(.25,start+.015)
    gain.gain.exponentialRampToValueAtTime(.001,start+.20)
    osc.connect(gain).connect(ctx.destination)
    osc.start(start)
    osc.stop(start+.21)
  }
}
$('action').onclick=listen
$('discard').onclick=()=>{idle();cachePending()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&job){
  if(busy)release()
  else fail('Capture interrompue. Garde cette page visible.')
}})
for(const [key,name] of Object.entries(labels)){
  el('button',name,$('answers')).onclick=()=>submit(key)
}
async function submit(label){
  if(busy||!pending)return
  busy=true
  pending.label=label
  cachePending()
  $('review').hidden=true
  $('audio').pause()
  $('error').textContent=''
  scene('Analyse','Un instant…','Mesure de la montée des aigus.','')
  const form=new FormData()
  for(const key of ['club','distance'])form.append(key,sessions[id][key])
  form.append('file',pending.file,'impact.wav')
  form.append('label',label)
  form.append('settings',pending.settings)
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),15000)
  try{
    const response=await fetch(endpoint()+'/'+pending.take,{method:'POST',body:form,signal:controller.signal})
    if(!response.ok)throw Error()
    const r=await response.json()
    if(database)await storeTake(id,r,pending.file)
    rows=rows.filter(row=>row.id!==r.id).concat(r)
    saveConfig()
    busy=false
    pending=null
    if(!job)idle()
    render()
    displayVerdict(r)
    rememberTraining?.()
    if(job){
      job.last=r
      const current=job
      current.timer=setTimeout(()=>{if(job===current)arm(current)},4000)
      cue(current.ctx,verdict(r))
    }
    $('scene').scrollIntoView({block:'nearest'})
  }catch(error){
    busy=false
    release()
    const issue=error?.name==='QuotaExceededError'?'Libère de la place dans le navigateur.':'Vérifie la connexion et le stockage disponible.'
    scene('Sauvegarde interrompue','Prise en attente',issue,'Réessayer')
    $('review').hidden=false
    $('answers').hidden=true
    $('review').querySelector('h3').textContent='Prise non confirmée'
    $('review').querySelector('p').textContent='Réessaie ou écarte cette prise.'
  }finally{clearTimeout(timer)}
}
function displayVerdict(r){
  lastVerdict=r.id
  const guidance={
    ball_only:'Les aigus retombent vite.',
    uncertain:'Pas de gratte détectée. Contact avec le tapis non confirmé.'
  }
  const text=r.reason||(r.hf_ms!=null?persistence(r):guidance[verdict(r)]||'Montée des aigus · seuil de gratte à 0,40 ms')
  scene(job?'Reprise dans 4 s':'Verdict expérimental',outcomes[verdict(r)],text,job?'Arrêter':'Frappe suivante')
  showRise(r)
}
function openModal(tips=false,fresh=false){
  $('tips').hidden=!tips
  $('config').hidden=tips
  $('config').dataset.fresh=fresh?'yes':'no'
  $('club').disabled=$('distance').disabled=!fresh&&rows.length>0
  $('notice').textContent=fresh?'La séance actuelle restera accessible dans les réglages.':rows.length?'Ouvre une nouvelle séance pour changer de club ou de position.':'Conserve ces réglages pendant toute la séance.'
  $('apply').textContent=fresh?'Commencer une nouvelle séance':rows.length?'Fermer':'Enregistrer'
  $('archives').replaceChildren()
  for(const [key,s] of Object.entries(sessions).reverse()){
    if(key===id||fresh)continue
    const when=s.start?new Date(s.start).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})+' · '+s.count+' coup'+(s.count>1?'s':''):key.slice(0,5)
    el('button','Reprendre · '+s.club+' · '+when,$('archives')).onclick=e=>{
      e.preventDefault()
      $('modal').close()
      load(key)
    }
  }
  $('modal').showModal()
}
$('settings').onclick=$('setup').onclick=()=>openModal()
$('help').onclick=()=>openModal(true)
$('new').onclick=()=>openModal(false,true)
document.querySelector('.close').onclick=()=>$('modal').close()
$('modal').onclose=()=>{
  if(id){
    $('club').value=sessions[id].club
    $('distance').value=sessions[id].distance
  }
}
$('config').onsubmit=e=>{
  e.preventDefault()
  if(!$('club').value.trim())return
  const fresh=$('config').dataset.fresh==='yes'
  if(fresh){id=crypto.randomUUID();rows=[]}
  saveConfig()
  $('modal').close()
  if(fresh){idle();render();showPage(false)}
}
let rememberTraining
function trainingView(){
  const view={id,mode,lastVerdict,results:!$('results').hidden,repeat:$('repeat').checked,
    expanded:Array.from(document.querySelectorAll('#history details[open]'),el=>el.dataset.take)}
  if($('modal').open){
    view.config={tips:!$('tips').hidden,fresh:$('config').dataset.fresh==='yes',
      club:$('club').value,distance:$('distance').value}
  }
  return view
}
function showReview(){
  lock(true)
  scene('Micro coupé','Coup capté','Vérifie la trace sur le tapis.','')
  $('review').hidden=false
  $('audio').src=url=URL.createObjectURL(pending.file)
}
function cachePending(){
  if(!database)return
  const tx=database.transaction('sounds','readwrite')
  tx.onabort=()=>$('error').textContent='Cette prise en attente ne pourra pas être récupérée après fermeture.'
  const store=tx.objectStore('sounds')
  if(pending)store.put(pending,'pending:'+id)
  else store.delete('pending:'+id)
}
async function resumeTraining(){
  const view=resume.state
  if(view.id===id){
    if(view.mode==='live')$('live').click()
    $('repeat').checked=!!view.repeat
    showPage(!!view.results)
    const previous=rows.find(r=>r.id===view.lastVerdict)
    if(previous)displayVerdict(previous)
    for(const entry of document.querySelectorAll('#history details')){
      entry.open=!!view.expanded?.includes(entry.dataset.take)
    }
  }
  if(database){
    const saved=await new Promise((resolve,reject)=>{
      const req=database.transaction('sounds').objectStore('sounds').get('pending:'+id)
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
    if(saved){
      pending=saved
      showPage(false)
      showReview()
      if(saved.label){
        $('answers').hidden=true
        scene('Prise en attente','Analyse interrompue','Réessaie ou écarte cette prise.','Réessayer')
      }
    }
  }
  if(!pending && view.id===id && view.dialog==='modal' && view.config){
    const config=view.config
    openModal(config.tips,config.fresh)
    if(!$('club').disabled){
      $('club').value=config.club
      $('distance').value=config.distance
    }
  }
  rememberTraining=resume.track(trainingView)
}
const hash=location.hash.slice(1)
if(!resume.redirect)load(/^[a-f0-9-]{36}$/.test(hash)?hash:localStorage.getItem('contact.current')||crypto.randomUUID())
