'use strict'
const $ = id => document.getElementById(id)
const storageKey = 'golfin.rounds.v1'
function newRound(name, size, source) {
  return {
    id:crypto.randomUUID(), name, date: Date.now(), index: 0,
    holes: Array.from({length:size}, (_,i) => ({
      par:source?.holes[i%source.holes.length].par || null, green:source?.holes[i%source.holes.length].green || null,
      way:source?.holes[i%source.holes.length].way, shots:[]
    }))
  }
}
const lac = {name:'Lac au Duc · Ploërmel', holes:ploermel}
let rounds = [], cacheReadable = true
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]')
  if(!Array.isArray(saved))throw Error()
  rounds=saved
} catch {
  cacheReadable=false
  $('error').textContent = 'Impossible de lire les parties sur cet appareil.'
}
for(const card of rounds){
  card.id ??= crypto.randomUUID()
  card.version ??= crypto.randomUUID()
}
const previousView=resume.state
const activeCard=()=>rounds.find(r=>!r.done)
let round = rounds.find(r=>r.id===previousView.id && !r.manual) || activeCard() || newRound(lac.name,9,lac)
if((round.id===previousView.id || (!round.version && previousView.empty)) && round.holes[previousView.index])round.index=previousView.index
const current = () => round.holes[round.index]
// La copie locale inclut la dernière version confirmée par le serveur.
// Les modifications restent en attente lors d’une coupure ou sans Turso.
let storage, syncing=false, pendingSync=false, lastFetch=0
function cacheRounds(){
  if(!cacheReadable)return
  try {
    localStorage.setItem(storageKey,JSON.stringify(rounds))
    $('error').textContent=''
  } catch {
    $('error').textContent='Sauvegarde locale impossible. Garde cette page ouverte.'
  }
}
function save(updated=round){
  updated.version=crypto.randomUUID()
  rounds=[updated,...rounds.filter(r=>r.id!==updated.id)]
  cacheRounds()
  render()
  rememberCourse()
  syncRounds()
}
async function syncRounds(refresh=false){
  if(syncing){pendingSync=true;return}
  syncing=true
  try{
    if(!storage || refresh){
      const response=await fetch('/api/parties',{cache:'no-store'})
      if(!response.ok)throw Error()
      const data=await response.json()
      lastFetch=Date.now()
      storage=data.storage
      // Si la base vient d’être créée, importer aussi les anciennes cartes locales.
      if(storage!=='browser'){
        const ids=new Set(data.cards.map(card=>card.id))
        for(const card of rounds)if(!ids.has(card.id))delete card.confirmed
      }
      for(const remote of data.cards){
        const local=rounds.find(r=>r.id===remote.id)
        remote.confirmed=remote.version
        if(!local){
          rounds.push(remote)
        }else if(local.version===remote.version){
          local.confirmed=remote.version
        }else if(local.version===local.confirmed){
          const index=local.index
          Object.assign(local,remote)
          if(local===round && local.holes[index])local.index=index
        }
      }
      if(!round.version && activeCard())round=activeCard()
      cacheRounds()
      render()
    }
    if(storage==='browser')return
    for(const card of rounds){
      if(card.version===card.confirmed)continue

      const {confirmed,...snapshot}=card
      const response=await fetch('/api/parties'+(confirmed?'?previous='+confirmed:''),{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot)
      })
      if(response.status===409){
        // Ne pas écraser la carte distante. Conserver les deux pour vérification.
        card.id=crypto.randomUUID()
        card.name=card.name.slice(0,48)+' (copie)'
        delete card.confirmed
        cacheRounds()
        pendingSync=true
        continue
      }
      if(!response.ok)throw Error()
      card.confirmed=snapshot.version
      cacheRounds()
    }
    $('warning').textContent=''
  }catch{
    $('warning').textContent='Connexion interrompue. Tes modifications restent sur cet appareil.'
    storage=null
  }finally{
    syncing=false
    if(pendingSync){pendingSync=false;syncRounds(true)}
  }
}
window.addEventListener('online',()=>syncRounds(true))
document.addEventListener('visibilitychange',()=>{if(!document.hidden && Date.now()-lastFetch>60000)syncRounds(true)})
function button(parent, label, action) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = label
  b.onclick = action
  $(parent).append(b)
  return b
}
const holeScore=h=>h.score??h.shots.length
function scoreText(r){
  const played=r.holes.filter(holeScore)
  const diff=total(r)-played.reduce((n,h)=>n+h.par,0)
  return strokes(total(r)) + (played.length && played.every(h=>h.par)
    ? ' · '+(diff===0?'Par':(diff>0?'+':'')+diff) : '')
}
function total(r) {
  return r.holes.reduce((sum,h) => sum + holeScore(h),0)
}
const strokes = n => n+' coup'+(n>1?'s':'')
const clubs=['Driver','Fer 5','Fer 8','Sand wedge']
const clubName=name=>['SW','Fer S'].includes(name)?'Sand wedge':name
const dateOf=card=>new Date(card.date).toLocaleDateString('fr-FR')
const isStats=location.pathname==='/stats'
let card,cardIndex,ending,rememberCourse=()=>{}
function move(i){
  if(!round.holes[i] || round.done)return
  round.index=i
  render()
  rememberCourse()
}
const incidents={lost:'Hors limites / balle perdue',water:'Zone à pénalité',unplayable:'Balle injouable'}
const canReport=()=>!round.done && current().shots.length<99 && !!current().shots.length &&
  !['Putter','Pénalité'].includes(current().shots.at(-1).club)
function shotLabel(s){
  if(s.incident)return 'Pénalité · '+incidents[s.incident]
  if(s.firstPuttRange)return 'Putter · '+puttRanges.find(r=>r.id===s.firstPuttRange).label
  if(s.firstPuttM)return 'Putter · à '+s.firstPuttM.toLocaleString('fr-FR')+' m du trou'
  return clubName(s.club)
}
function openIncident(){
  if(!canReport())return
  $('incidentTitle').textContent='Incident · '+clubName(current().shots.at(-1).club)
  $('incidentDialog').showModal()
}
$('incident').onclick=openIncident
for(const [reason,label] of Object.entries(incidents)){
  button('incidentChoices',label,()=>{
    $('incidentDialog').close()
    if(!canReport())return
    // Le coup qui précède cette pénalité reste compté pour son club.
    current().shots.push({club:'Pénalité',incident:reason,time:Date.now()})
    save()
  }).className='pill'
}
// Carte Bluegreen du Lac au Duc, recto et verso liés dans le plan.
// Les positions sur le dessin sont en pixels et ne servent jamais au GPS.
const teeLengths={
  Blanc:[361,272,123,544,327,323,345,150,476],
  Jaune:[354,267,118,525,323,317,322,144,456],
  Bleu:[305,230,104,460,278,268,271,127,400],
  Rouge:[298,223,100,443,272,262,263,122,391],
  Violet:[250,205,80,380,272,262,263,115,310],
  Orange:[110,90,70,220,148,228,143,88,220]
}
const planPaths=[
  [[364,586],[378,539],[394,450]],[[433,447],[405,539]],
  [[449,508],[469,474]],[[501,451],[508,343],[510,253]],
  [[514,166],[505,117],[501,53]],[[455,92],[449,152],[473,195]],
  [[470,305],[466,365],[457,419]],[[430,383],[401,416]],
  [[368,446],[339,531],[313,631]]
]
const tee=$('tee')
for(const name of Object.keys(teeLengths))tee.add(new Option(name,name))
tee.value=Object.hasOwn(teeLengths,previousView.tee)?previousView.tee:'Jaune'
let previewHole=0, planMode='overview', focusMap='all', overlays=true
const teeColors={Blanc:'#fff',Jaune:'#ffda21',Bleu:'#2871d6',Rouge:'#d63c34',Violet:'#904fc3',Orange:'#ff8921'}
for(const [name,color] of Object.entries(teeColors)){
  const b=button('teeChoices','',()=>{tee.value=name;render()})
  b.className='teeRow'
  b.style.setProperty('--tee',color)
  b.innerHTML='<span><i></i>'+name+'</span><span></span><span></span>'
}
for(const mode of ['overview','detail','colors'])$(mode).onclick=()=>{planMode=mode;renderPlan()}
for(const b of $('focusMap').children)b.onclick=()=>{focusMap=b.dataset.focus;renderPlan()}
$('overlays').onclick=()=>{overlays=!overlays;renderPlan()}
$('planPrev').onclick=()=>{previewHole=(previewHole+8)%9;renderPlan()}
$('planNext').onclick=()=>{previewHole=(previewHole+1)%9;renderPlan()}
let aerialData,loadingMap=false
async function showAerial(){
  if(loadingMap)return
  if(!aerialData){
    loadingMap=true
    $('mapLoading').hidden=false
    $('mapLoading').textContent='Chargement de la vue aérienne…'
    try{
      const data=await (await fetch('/static/lac-detail.json')).json()
      data.tiles=await Promise.all(data.tiles.map(async ([x,y,bytes])=>{
        const img=new Image()
        img.src='data:image/jpeg;base64,'+bytes
        await img.decode()
        return [x,y,img]
      }))
      aerialData=data
      $('mapLoading').hidden=true
    }catch{
      $('mapLoading').textContent='Photo indisponible. Retouche Détail pour réessayer.'
      return
    }finally{loadingMap=false}
  }
  if(planMode!=='detail')return
  const canvas=$('holePhoto')
  const {line,tees}=aerialData.holes[previewHole+1]
  const [x,y]=line[0], [gx,gy]=line.at(-1)
  const dx=gx-x,dy=gy-y,len=Math.hypot(dx,dy)
  const t={all:.5,start:.1,middle:.5,green:.94}[focusMap]
  const height=focusMap==='all'?len+118:focusMap==='green'?145:focusMap==='start'?205:Math.min(300,len)
  const scale=1100/height
  canvas.width=760
  canvas.height=1100
  canvas.setAttribute('aria-label','Trou '+(previewHole+1)+' · vue aérienne orientée vers le green')
  const ctx=canvas.getContext('2d')
  ctx.translate(380,550)
  ctx.scale(scale,scale)
  ctx.rotate(-Math.PI/2-Math.atan2(dy,dx))
  ctx.translate(-x-dx*t,-y-dy*t)
  for(const [tx,ty,img] of aerialData.tiles)ctx.drawImage(img,tx,ty,128.15,128.15)
  if(!overlays)return
  function trace(points,color,width,fill){
    ctx.beginPath()
    for(const [px,py] of points)ctx.lineTo(px,py)
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
    ctx.strokeStyle=color
    ctx.lineWidth=width/scale
    ctx.stroke()
  }
  ctx.setLineDash([12/scale,12/scale])
  trace(line,'#ffffffc0',3)
  ctx.setLineDash([])
  for(const shape of aerialData.bunkers)trace(shape,'#ffb735',4,'#ffe29850')
  for(const shape of tees)trace(shape,'#69e7ff',5,'#009cce55')
  trace(aerialData.greens[ploermel[previewHole].way],'#c9ff54',6,'#acf43b40')
}

function renderPlan(){
  const lengths=teeLengths[tee.value]
  const lap=round.index>=9?9:0
  $('planHole').textContent='Trou '+(lap+previewHole+1)+' · Par '+ploermel[previewHole].par
  $('planLength').textContent=lengths[previewHole]+' m'
  $('planTotal').textContent=lengths.reduce((sum,n)=>sum+n,0)*round.holes.length/9+' m'
  Array.from($('planHoles').children).forEach((b,i)=>{
    b.firstElementChild.textContent=lap+i+1
    b.lastElementChild.textContent=lengths[i]+' m'
    b.setAttribute('aria-label','Aperçu trou '+(lap+i+1)+', '+lengths[i]+' m')
    b.setAttribute('aria-pressed',String(i===previewHole))
  })
  $('teeDot').style.setProperty('--tee',teeColors[tee.value])
  for(const mode of ['overview','detail','colors'])$(mode).setAttribute('aria-pressed',String(mode===planMode))
  document.querySelector('.planGrid').hidden=planMode!=='overview'
  $('colorGuide').hidden=planMode!=='colors'
  $('holeDetail').hidden=planMode!=='detail'
  if(planMode==='colors'){
    $('colorHole').textContent='Trou '+(lap+previewHole+1)
    $('colorTotal').textContent=round.holes.length+' trous'
    Object.entries(teeLengths).forEach(([name,dist],i)=>{
      const b=$('teeChoices').children[i]
      b.setAttribute('aria-pressed',String(name===tee.value))
      b.children[1].textContent=dist[previewHole]+' m'
      b.children[2].textContent=dist.reduce((s,n)=>s+n,0)*round.holes.length/9+' m'
    })
  }
  if(planMode==='detail'){
    for(const b of $('focusMap').children)b.setAttribute('aria-pressed',String(focusMap===b.dataset.focus))
    $('overlays').setAttribute('aria-pressed',String(overlays))
    showAerial()
  }
  const path=planPaths[previewHole]
  $('planLine').setAttribute('d','M'+path.join(' L'))
  for(const [id,[x,y]] of [['planStart',path[0]],['planGreen',path.at(-1)]]){
    $(id).setAttribute('cx',x)
    $(id).setAttribute('cy',y)
  }
}
function openPlan(i=round.index%9,view={}){
  planMode=view.planMode||'overview'
  focusMap=view.focusMap||'all'
  overlays=view.overlays??true
  previewHole=i
  if(!$('planImage').hasAttribute('src'))$('planImage').src='/static/lac-au-duc.jpg'
  if(!$('planHoles').children.length)planPaths.forEach((_,n)=>{
    const b=button('planHoles','',()=>{previewHole=n;renderPlan()})
    b.append(document.createElement('b'),document.createElement('span'))
  })
  renderPlan()
  $('plan').showModal()
}
$('planButton').onclick=()=>openPlan()
tee.onchange=()=>render()
function render(){
  if(isStats){renderStats();return}
  const h=current()
  $('name').textContent=round.name===lac.name?'Lac au Duc':round.name
  const localCourse=round.name===lac.name || h.way===ploermel[round.index%9].way
  $('planButton').hidden=!localCourse
  $('teeLength').textContent=localCourse?tee.value+' · '+teeLengths[tee.value][round.index%9]+' m':''
  if($('plan').open)renderPlan()
  $('hole').textContent='Trou '+(round.index+1)
  $('par').textContent=h.par?'Par '+h.par:''
  $('prev').disabled=round.done || round.index===0
  $('next').disabled=round.done || round.index===round.holes.length-1
  const last=h.shots.at(-1)
  $('count').textContent=round.done?scoreText(round):strokes(holeScore(h))+(last?' · '+clubName(last.club):'')
  $('incident').hidden=!canReport()
  $('undo').hidden=!last || round.done
  $('quickClubs').hidden=round.done
  $('endHole').textContent=round.done?'Nouvelle partie':'Fin du trou →'
  if($('scorecard').open)renderCard()
  if($('library').open)renderList()
  showGPS()
}
function addShot(club){
  if(round.done || current().shots.length>=99)return
  const shot={club,distance:distance(),time:Date.now()}
  if(freshPosition()){
    const {latitude,longitude,accuracy}=position.coords
    shot.point=[latitude,longitude]
    shot.accuracy=accuracy
  }
  current().shots.push(shot)
  save()
}
for(const club of clubs)button('quickClubs',club,()=>addShot(club))
$('undo').onclick=()=>{current().shots.pop();save()}
$('prev').onclick=()=>move(round.index-1)
$('next').onclick=()=>move(round.index+1)
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close())

const countClub=(h,name)=>h.shots.filter(s=>s.club===name).length
const firstPutt=h=>h.shots.find(s=>s.club==='Putter')
// Seuils métriques proches de 5, 10 et 20 pieds. La borne haute est incluse.
const puttRanges=[
  {id:'to1.5',max:1.5,label:'≤ 1,5 m'},
  {id:'1.5-3',max:3,label:'1,5 – 3 m'},
  {id:'3-6',max:6,label:'3 – 6 m'},
  {id:'over6',max:Infinity,label:'> 6 m'}
]
function puttRange(shot){
  if(shot?.firstPuttRange)return shot.firstPuttRange
  const meters=shot?.firstPuttM
  return meters>0?puttRanges.find(r=>meters<=r.max)?.id:null
}
for(const {id,label} of puttRanges){
  const b=button('puttRanges',label,()=>{
    ending.range=ending.range===id?null:id
    updateEnd()
  })
  b.dataset.range=id
}
function updateEnd(){
  const h=current()
  const base=h.shots.length-countClub(h,'Putter')
  $('endTitle').textContent='Fin du trou '+(round.index+1)
  $('endDetails').textContent=strokes(base)+' avant les putts'
  $('putts').textContent=ending.putts
  $('puttField').hidden=!ending.putts
  for(const b of $('puttRanges').children){
    b.setAttribute('aria-pressed',String(b.dataset.range===ending.range))
  }
  $('lessPutt').disabled=!ending.putts
  const n=base+ending.putts
  $('morePutt').disabled=n>=99
  $('endScore').textContent=strokes(n)+(h.par?' · Par '+h.par:'')
  $('confirmEnd').disabled=!n || n>99
  $('confirmEnd').textContent=round.index===round.holes.length-1?'Terminer la partie':'Valider et passer au trou suivant'
}
function endHole(saved){
  const h=current()
  const previous=saved?.distance!=null
    ? {firstPuttM:Number(saved.distance.replace(',','.'))} : firstPutt(h)
  ending={putts:saved?.putts??countClub(h,'Putter'),
    range:saved && 'range' in saved?saved.range:puttRange(previous)}
  updateEnd()
  $('ending').showModal()
}
$('lessPutt').onclick=()=>{ending.putts--;updateEnd()}
$('morePutt').onclick=()=>{ending.putts++;updateEnd()}
$('endHole').onclick=()=>round.done?openLibrary():endHole()
$('confirmEnd').onclick=()=>{
  const h=current()
  let delta=ending.putts-countClub(h,'Putter')
  while(delta<0){
    h.shots.splice(h.shots.findLastIndex(s=>s.club==='Putter'),1)
    delta++
  }
  for(let i=0;i<delta;i++)h.shots.push({club:'Putter'})
  const first=firstPutt(h)
  // Conserver les anciennes mesures exactes si la tranche reste inchangée.
  if(first && ending.range!==puttRange(first)){
    delete first.firstPuttM
    if(ending.range)first.firstPuttRange=ending.range
    else delete first.firstPuttRange
  }
  $('ending').close()
  if(round.index+1===round.holes.length)round.done=true
  else round.index++
  save()
  if(round.done)openCard(round)
}

function measured(shot,next){
  if(next?.incident || !shot.point || !next?.point || shot.club==='Putter' || shot.club==='Pénalité')return null
  return Math.round(metresBetween(shot.point,next.point))
}
function renderCard(){
  $('cardName').textContent=card.name+' · '+dateOf(card)
  $('score').textContent=scoreText(card)
  $('summary').textContent=card.holes.filter(holeScore).length+' / '+card.holes.length+' trous'
  $('holes').replaceChildren()
  card.holes.forEach((h,i)=>{
    const b=button('holes','',()=>{
      if(card===round && !round.done){
        $('scorecard').close()
        move(i)
      }else{
        cardIndex=i
        renderCard()
      }
    })
    const small=document.createElement('small')
    small.textContent='T'+(i+1)
    b.append(small,holeScore(h)||'–')
    b.setAttribute('aria-current',String(i===cardIndex))
    b.setAttribute('aria-label','Trou '+(i+1)+', '+strokes(holeScore(h)))
  })
  const h=card.holes[cardIndex]
  $('shots').replaceChildren()
  const title=document.createElement('b')
  title.textContent='Trou '+(cardIndex+1)+(h.par?' · Par '+h.par:'')
  $('shots').append(title)
  h.shots.forEach((s,i)=>{
    const line=document.createElement('div')
    const m=measured(s,h.shots[i+1])
    line.textContent=(i+1)+' · '+shotLabel(s)+(m==null?'':' · ≈ '+m+' m')+(s.distance==null?'':' · à '+s.distance+' m du green')
    $('shots').append(line)
  })
  if(h.score>h.shots.length)$('shots').append(document.createElement('br'),strokes(h.score-h.shots.length)+' sans détail')
  $('edit').hidden=!card.done
  $('finish').hidden=!!card.manual
  $('finish').disabled=card===round && !card.done && !total(card)
  $('finish').textContent=card===round && !card.done?'Terminer la partie':'Reprendre la partie'
}
function openCard(r,i=r.index){
  card=r
  cardIndex=i
  $('library').close()
  renderCard()
  $('scorecard').showModal()
}
$('cardButton').onclick=()=>openCard(round)
$('finish').onclick=()=>{
  $('scorecard').close()
  const finish=card===round && !card.done
  round=card
  round.index=cardIndex
  round.done=finish
  save()
}
$('edit').onclick=()=>{
  $('scorecard').close()
  editPast(card)
}
function renderList(){
  $('list').replaceChildren()
  rounds.slice().sort((a,b)=>b.date-a.date).forEach(r=>{
    const b=button('list',dateOf(r)+' · '+scoreText(r),()=>openCard(r))
    const info=document.createElement('small')
    info.textContent=r.name+' · '+r.holes.length+' trous'+(r.done?'':' · En cours')
    b.append(info)
  })
}
function openLibrary(){
  renderList()
  $('library').showModal()
}
$('rounds').onclick=openLibrary
$('create').onsubmit=e=>{
  e.preventDefault()
  round=newRound(lac.name,Number($('template').value),lac)
  $('library').close()
  save()
}

function renderPutting(){
  const ranges=puttRanges.map(r=>({...r,holes:0,total:0,one:0,three:0}))
  for(const r of rounds)for(const h of r.holes){
    const range=puttRange(firstPutt(h))
    const group=ranges.find(g=>g.id===range)
    if(!group)continue
    const n=countClub(h,'Putter')
    group.holes++
    group.total+=n
    if(n===1)group.one++
    if(n>=3)group.three++
  }
  const panel=$('puttingStats')
  panel.replaceChildren()
  for(const g of ranges){
    if(!g.holes)continue
    const row=document.createElement('div')
    const avg=(g.total/g.holes).toLocaleString('fr-FR',{maximumFractionDigits:2})
    row.textContent=g.label+' · '+g.holes+' trou'+(g.holes>1?'s':'')
    const detail=document.createElement('small')
    const rate=n=>Math.round(100*n/g.holes)+' %'
    detail.textContent=avg+' putt'+(g.total>g.holes?'s':'')+' en moyenne · '+rate(g.one)+' en 1 putt · '+rate(g.three)+' en 3 putts ou plus'
    row.append(detail)
    panel.append(row)
  }
  if(!panel.childElementCount)panel.textContent='Ajoute une distance dans « Fin du trou » pour commencer.'
}
function renderStats(){
  renderPutting()
  const groups=new Map()
  let n=0
  for(const r of rounds)for(const h of r.holes)h.shots.forEach((s,i)=>{
    const name=clubName(s.club)
    if(name==='Pénalité')return
    const group=groups.get(name)||{count:0,sum:0,measures:0,incidents:{}}
    const m=measured(s,h.shots[i+1])
    if(m!=null){group.sum+=m;group.measures++}
    const reason=h.shots[i+1]?.incident
    if(reason)group.incidents[reason]=(group.incidents[reason]||0)+1
    group.count++
    n++
    groups.set(name,group)
  })
  $('statsSummary').textContent=n?strokes(n)+' avec club renseigné':'Tes coups apparaîtront ici après ta première saisie.'
  $('clubStats').replaceChildren()
  for(const [name,g] of [...groups].sort((a,b)=>b[1].count-a[1].count)){
    const row=document.createElement('div')
    row.className='row'
    const club=document.createElement('strong')
    club.textContent=name
    const count=document.createElement('span')
    count.textContent=strokes(g.count)
    const avg=document.createElement('small')
    if(g.measures)avg.textContent=Math.round(g.sum/g.measures)+' m de moyenne · '+g.measures+' mes.'
    for(const [reason,n] of Object.entries(g.incidents)){
      const rate=Math.round(100*n/g.count)
      avg.textContent+=(avg.textContent?'\n':'')+incidents[reason]+' · '+n+' ('+rate+' %)'
    }
    row.append(club,count,avg)
    $('clubStats').append(row)
  }
}
function statsPage(general){
  $('analysisPanel').hidden=general
  $('generalPanel').hidden=!general
  $('analysis').classList.toggle('selected',!general)
  $('general').classList.toggle('selected',general)
}
$('analysis').onclick=()=>statsPage(false)
$('general').onclick=()=>statsPage(true)

// Saisie différée. Le score déclaré reste indépendant des clubs connus.
const dayString = d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
let draft, selected
function editPast(card, saved){
  $('library').close()
  draft=saved?.draft ?? (card ? structuredClone(card) : newRound(lac.name,9,lac))
  if(card && !saved && !draft.manual){
    draft.holes.forEach(h=>h.score=h.shots.length||null)
  }
  $('pastName').textContent=draft.name
  draft.manual=true
  draft.done=true
  $('pastTitle').textContent=card?'Modifier la partie':'Partie passée'
  $('pastDate').max=dayString(new Date())
  $('pastDate').value=saved?.date ?? (card?dayString(new Date(card.date)):'')
  $('pastSize').value=saved?.size ?? draft.holes.length
  $('pastSize').disabled=!!card
  $('pastError').textContent=''
  buildScores()
  if(saved){
    selectPast(saved.selected)
    Array.from($('pastScores').querySelectorAll('input')).forEach((el,i)=>el.value=saved.scores[i])
  }
  $('archive').showModal()
  $('archive').scrollTop=0
}
function buildScores(){
  $('pastScores').replaceChildren()
  draft.holes.slice(0,Number($('pastSize').value)).forEach((hole,i)=>{
    const label=document.createElement('label')
    label.textContent='T'+(i+1)+(hole.par?' · P'+hole.par:'')
    const input=document.createElement('input')
    input.inputMode='numeric'
    input.type='text'
    input.maxLength=2
    input.pattern='[1-9][0-9]?'
    input.setAttribute('aria-label','Score trou '+(i+1))
    input.placeholder='–'
    input.value=hole.score??''
    input.onfocus=()=>selectPast(i)
    input.oninput=()=>{
      hole.score=input.validity.valid && input.value?Number(input.value):null
      updateTotals()
    }
    label.append(input)
    $('pastScores').append(label)
  })
  selectPast(0)
}
function updateTotals(){
  const holes=draft.holes.slice(0,Number($('pastSize').value))
  const played=holes.filter(h=>h.score)
  $('pastTotal').textContent=scoreText({holes:played})
  $('pastProgress').textContent=played.length+' / '+holes.length+' trous'
  $('pastError').textContent=''
}
function selectPast(i){
  selected=i
  const h=draft.holes[i]
  $('pastHole').textContent='Clubs · Trou '+(i+1)
  $('pastNext').disabled=i+1===Number($('pastSize').value)
  Array.from($('pastScores').children).forEach((el,j)=>el.classList.toggle('current',i===j))
  $('chosen').replaceChildren()
  h.shots.forEach((s,j)=>{
    button('chosen',shotLabel(s)+' ×',()=>{
      // Retirer un club ne doit pas attribuer son incident au club précédent.
      if(h.shots[j+1]?.incident)delete h.shots[j+1].incident
      h.shots.splice(j,1)
      selectPast(i)
    })
  })
  updateTotals()
}
$('pastSize').onchange=()=>{
  if(draft.holes.length===9 && $('pastSize').value==='18')draft.holes.push(...newRound(lac.name,9,lac).holes)
  buildScores()
}
$('pastNext').onclick=()=>selectPast(selected+1)
for(const club of [...clubs,'Putter','Pénalité']){
  button('palette',club,()=>{
    const h=draft.holes[selected]
    if(h.shots.length>=(h.score??99)){
      $('pastError').textContent='Tous les coups de ce trou sont déjà renseignés.'
      return
    }
    h.shots.push({club})
    selectPast(selected)
  })
}
$('past').onclick=()=>editPast()
$('pastForm').onsubmit=e=>{
  e.preventDefault()
  const holes=draft.holes.slice(0,Number($('pastSize').value))
  const wrong=holes.findIndex(h=>h.shots.length>(h.score??0))
  if(wrong!==-1){
    selectPast(wrong)
    $('pastError').textContent='Vérifie le score du trou '+(wrong+1)+' et les clubs saisis.'
    return
  }
  if(!holes.some(h=>h.score)){
    $('pastError').textContent='Renseigne au moins un score.'
    return
  }
  if(draft.holes.slice(holes.length).some(h=>h.score||h.shots.length)){
    $('pastError').textContent='Des données existent sur le retour. Sélectionne 18 trous pour les conserver.'
    return
  }
  const original=rounds.find(r=>r.id===draft.id)
  if(!original || dayString(new Date(original.date))!==$('pastDate').value){
    draft.date=new Date($('pastDate').value+'T12:00:00').getTime()
  }
  // Une carte GPS dont tous les coups sont détaillés peut encore être reprise.
  if(original && !original.manual && holes.every(h=>(h.score??0)===h.shots.length)){
    draft.manual=false
    holes.forEach(h=>delete h.score)
  }
  draft.holes=holes
  draft.index=holes.findIndex(holeScore)
  $('archive').close()
  if(round.id===draft.id)round=draft.manual?newRound(lac.name,9,lac):draft
  save(draft)
  openCard(draft)
}

// Distance orthodromique en mètres. Aucun moteur de carte à télécharger.
function metresBetween(a,b){
  const rad=Math.PI/180
  const d=Math.sin((a[0]-b[0])*rad/2)**2+
    Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((a[1]-b[1])*rad/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,d)))
}
let watch=null, position=null, expiry, retry, gpsMessage='Recherche GPS…'
const freshPosition=()=>position && Date.now()-position.timestamp<=15000
function distanceToGreen(){
  if(!freshPosition() || !current().green)return null
  return metresBetween([position.coords.latitude,position.coords.longitude],current().green)
}
function distance(){
  const d=distanceToGreen()
  return d==null?null:Math.round(d)
}
// Intersections du contour avec la droite joueur-centre, en coordonnées
// locales. Le paramètre t vaut 0 au joueur et 1 au centre du green.
function edges(outline, center, meters) {
  const {latitude,longitude} = position.coords
  const dx = center[1]-longitude, dy = center[0]-latitude
  if (!dx && !dy) return null
  const hits = []
  for (let i=1;i<outline.length;i++) {
    const [y,x] = outline[i-1]
    const ex = outline[i][1]-x, ey = outline[i][0]-y
    const det = dx*ey-dy*ex
    if (!det) continue
    const u = ((x-longitude)*dy-(y-latitude)*dx)/det
    if (u>=0 && u<=1) hits.push(((x-longitude)*ey-(y-latitude)*ex)/det)
  }
  if (!hits.length) return null
  return [Math.max(0,Math.round(meters*Math.min(...hits))), Math.round(meters*Math.max(...hits))]
}
function mappedGreen() {
  return ploermel.find(h=>h.way===current().way)
}
function showGPS(){
  const meters=distanceToGreen()
  const mapped=mappedGreen()
  const range=mapped && meters!=null && meters<3000 ? edges(mapped.outline,mapped.green,meters) : null
  $('meters').textContent=meters==null?'—':meters>=10000?(meters/1000).toFixed(1).replace('.',','):Math.round(meters)
  $('meters').nextElementSibling.textContent=meters>=10000?'km':'m'
  $('meters').parentElement.classList.toggle('long',meters>=1000)
  $('front').textContent=range?range[0]+' m':'—'
  $('back').textContent=range?range[1]+' m':'—'
  $('gpsStatus').textContent=!current().green?'Green indisponible':freshPosition()?'GPS ± '+Math.ceil(position.coords.accuracy)+' m':gpsMessage
}
function pauseGPS(){
  clearTimeout(expiry)
  clearTimeout(retry)
  if(watch!==null)navigator.geolocation.clearWatch(watch)
  watch=position=null
  gpsMessage='Recherche GPS…'
  showGPS()
}
function startGPS(){
  if(document.hidden || watch!==null || isStats)return
  if(!navigator.geolocation){gpsMessage='GPS indisponible';showGPS();return}
  const id=navigator.geolocation.watchPosition(fix=>{
    if(watch!==id)return
    position=fix
    clearTimeout(expiry)
    expiry=setTimeout(()=>{pauseGPS();startGPS()},Math.max(1000,15000-(Date.now()-fix.timestamp)))
    showGPS()
  },err=>{
    if(watch!==id)return
    pauseGPS()
    gpsMessage=err.code===1?'Autorise la localisation dans Safari':'Signal GPS indisponible'
    if(err.code!==1)retry=setTimeout(startGPS,5000)
    showGPS()
  },{enableHighAccuracy:true,maximumAge:3000,timeout:12000})
  watch=id
}
document.addEventListener('visibilitychange',()=>document.hidden?pauseGPS():startGPS())
window.addEventListener('pagehide',pauseGPS)
window.addEventListener('pageshow',startGPS)

function courseView(){
  const view={id:round.id,index:round.index,empty:!round.version,tee:tee.value}
  if($('plan').open)Object.assign(view,{previewHole,planMode,focusMap,overlays})
  if($('archive').open){
    view.editor={draft,selected,date:$('pastDate').value,size:$('pastSize').value,
      editing:$('pastSize').disabled,scores:Array.from($('pastScores').querySelectorAll('input'),el=>el.value)}
  }else if($('library').open)view.size=$('template').value
  else if($('scorecard').open)view.card={id:card.id,index:cardIndex}
  else if($('ending').open)view.ending=ending
  return view
}
function restoreCourse(view){
  if(view.dialog==='plan' && !$('planButton').hidden)openPlan(planPaths[view.previewHole]?view.previewHole:round.index%9,view)
  else if(view.dialog==='archive' && view.editor){
    editPast(view.editor.editing?view.editor.draft:null,view.editor)
  }else if(view.dialog==='library'){
    $('template').value=view.size==='18'?'18':'9'
    openLibrary()
  }else if(view.dialog==='scorecard' && view.card){
    const r=rounds.find(r=>r.id===view.card.id)||round
    openCard(r,r.holes[view.card.index]?view.card.index:r.index)
  }else if(view.dialog==='incidentDialog')openIncident()
  else if(view.dialog==='ending' && view.ending && !round.done)endHole(view.ending)
}
function setupTopics(previous){
  const topics={putting:'showPutting',driver:'showDriver',irons:'showIrons',wedges:'showWedges',scoring:'showScoring'}
  function select(topic){
    $('generalPanel').dataset.topic=topic
    for(const [name,id] of Object.entries(topics)){
      $(name).hidden=name!==topic
      $(id).setAttribute('aria-pressed',String(name===topic))
    }
  }
  for(const [name,id] of Object.entries(topics))$(id).onclick=()=>select(name)
  select(Object.hasOwn(topics,previous.topic)?previous.topic:previous.driver?'driver':'putting')
}
$('play').hidden=isStats
$('stats').hidden=!isStats
const selectedTab=$(isStats?'statsTab':'courseTab')
selectedTab.classList.add('selected')
selectedTab.setAttribute('aria-current','page')
if(isStats){
  document.title='Golfin · Stats'
  renderBenchmarks(previousView.handicap)
  setupDriver(previousView)
  setupIrons(previousView)
  setupWedges(previousView)
  setupScoring(previousView)
  setupTopics(previousView)
  statsPage(!!previousView.general)
}else startGPS()
render()
if(!isStats)restoreCourse(previousView)
function statsView(){
  return {general:$('analysisPanel').hidden,handicap:$('generalPanel').dataset.handicap,
    topic:$('generalPanel').dataset.topic,ironIndex:$('irons').dataset.selected,
    scoreSize:$('scoring').dataset.size,scoreIndex:$('scoring').dataset.selected,
    wedgeIndex:$('wedges').dataset.selected,ironRange:$('ironRange').value,age:$('driverAge').value,group:$('driverGroup').value,
    driverIndex:$('driver').dataset.selected}
}
rememberCourse=resume.track(isStats?statsView:courseView)
syncRounds(true)
