'use strict'
const $ = id => document.getElementById(id)
const storageKey = 'golfin.rounds.v1'
function newRound(name, size, source) {
  return {
    ...(source?.id?{courseId:source.id}:{}),
    id:crypto.randomUUID(), name, date: Date.now(), index: 0,
    holes: Array.from({length:size}, (_,i) => ({
      par:source?.holes[i%source.holes.length].par || null, green:source?.holes[i%source.holes.length].green || null,
      way:source?.holes[i%source.holes.length].way, shots:[],
      ...(source?.id?{start:source.holes[i].start,diameter:source.holes[i].diameter??4}:{})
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
// Seule une partie explicitement démarrée ou reprise ouvre le télémètre.
let round=rounds.find(r=>r.id===previousView.id && !r.done && !r.manual)??null
if(round?.holes[previousView.index])round.index=previousView.index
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
function persistRound(updated){
  updated.version=crypto.randomUUID()
  rounds=[updated,...rounds.filter(r=>r.id!==updated.id)]
  cacheRounds()
  syncRounds()
}
function save(updated=round){
  persistRound(updated)
  render()
  rememberCourse()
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
        if(data.deleted?.length)discardRounds(new Set(data.deleted))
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
          if(local===round)stopRefinement()
          Object.assign(local,remote)
          if(local===round && local.holes[index])local.index=index
        }
      }
      cacheRounds()
      render()
    }
    if(storage==='browser')return
    for(const card of rounds){
      if(card.test || card.version===card.confirmed)continue

      const {confirmed,...snapshot}=card
      const response=await fetch('/api/parties'+(confirmed?'?previous='+confirmed:''),{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot)
      })
      if(response.status===410){
        discardRounds(new Set([card.id]))
        cacheRounds()
        render()
        continue
      }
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
  const container=typeof parent==='string'?$(parent):parent
  container.append(b)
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
  stopRefinement()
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
    stopRefinement()
    delete current().validatedAt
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
// L’ancien champ tee mémorisait aussi le jaune automatique.
tee.value=Object.hasOwn(teeLengths,previousView.preferredTee)?previousView.preferredTee:'Rouge'
let previewHole=0, planMode='overview', overlays=true
const teeColors={Blanc:'#fff',Jaune:'#ffda21',Bleu:'#2871d6',Rouge:'#d63c34',Violet:'#904fc3',Orange:'#ff8921'}
for(const [name,color] of Object.entries(teeColors)){
  const b=button('teeChoices','',()=>{tee.value=name;render()})
  b.className='teeRow'
  b.style.setProperty('--tee',color)
  b.innerHTML='<span><i></i>'+name+'</span><span></span><span></span>'
}
for(const mode of ['overview','detail','colors'])$(mode).onclick=()=>{planMode=mode;renderPlan()}
$('overlays').onclick=()=>{overlays=!overlays;renderPlan()}
let planCourse=null, customMap, customPins
const planSize=()=>planCourse?.holes.length??9
function stepPlan(delta){
  previewHole=(previewHole+delta+planSize())%planSize()
  renderPlan()
}
$('planPrev').onclick=()=>stepPlan(-1)
$('planNext').onclick=()=>stepPlan(1)
$('togglePins').onclick=()=>{overlays=!overlays;renderPlan()}
// Les tuiles IGN de lac-detail.json utilisent le Web Mercator au zoom 18,
// avec 128 pixels par tuile dans le repère local de la mosaïque.
function lacPixels([lat,lng]){
  const world=128*2**18
  return [(lng+180)/360*world-16552192,
    (1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*world-11670144]
}
// Le dessin Bluegreen est déformé. Interpoler les écarts entre les
// extrémités des axes OSM et leurs repères sur le dessin, jamais les distances.
const lacAxes=[
  [[242.9,1682.1],[346.2,1242.1]],[[440.4,1145.5],[356.2,1470]],
  [[426.2,1437],[511.9,1308]],[[565.5,1410.3],[603.7,728.4]],
  [[614.5,566.5],[608.6,156.5]],[[538.5,129.5],[546.9,529.4]],
  [[552,741.6],[484.8,1171.4]],[[472.6,1022.5],[353.6,1168.8]],
  [[328.2,1114.5],[163.2,1688.8]]
]
function sketchPosition(x,y){
  let sx=0,sy=0,total=0
  lacAxes.forEach((axis,i)=>axis.forEach(([px,py],end)=>{
    const [u,v]=planPaths[i].at(end?-1:0)
    const weight=1/Math.max(1,(px-x)**2+(py-y)**2)
    sx+=(u+(x-px)*.35)*weight
    sy+=(v+(y-py)*.35)*weight
    total+=weight
  }))
  return [(sx/total-270)/345,sy/total/717]
}
let mapPlayer, accuracyRing, photoTransform
function updatePlanGPS(){
  if(!$('plan').open)return
  const active=!!round && !round.done && !$('library').open && planMode!=='colors'
  $('planGPS').hidden=!active
  $('playerDot').hidden=true
  $('centerPlayer').hidden=true
  const point=active && gpsPoint()
  if(!point || !planCourse){
    mapPlayer?.remove()
    accuracyRing?.remove()
  }
  if(!point){
    $('playerInfo').textContent=gpsMessage
    return
  }
  const accuracy=Math.ceil(position.coords.accuracy)
  const green=(planCourse?.holes??ploermel)[previewHole].green
  const distance=metresBetween(point,green)
  const label=distance<10000?Math.round(distance)+' m':(distance/1000).toFixed(1).replace('.',',')+' km'
  let visible=false
  if(planCourse && customMap?.getZoom()!=null){
    if(!mapPlayer){
      accuracyRing=L.circle(point,{color:'#146de2',weight:1,fillOpacity:.12,interactive:false})
      mapPlayer=L.circleMarker(point,{pane:'markerPane',radius:8,color:'white',weight:3,fillColor:'#146de2',fillOpacity:1,interactive:false})
    }
    accuracyRing.setLatLng(point).setRadius(accuracy).addTo(customMap)
    mapPlayer.setLatLng(point).addTo(customMap)
    visible=customMap.getBounds().contains(point)
    $('centerPlayer').hidden=false
  }else if(!planCourse){
    const [px,py]=lacPixels(point)
    const detail=planMode==='detail'
    if(detail && !photoTransform){
      $('playerInfo').textContent='GPS ± '+accuracy+' m'
      return
    }
    const p=detail?photoTransform.transformPoint({x:px,y:py}):null
    const [x,y]=detail?[p.x/760,p.y/1100]:sketchPosition(px,py)
    visible=x>=0 && x<=1 && y>=0 && y<=1
    if(visible){
      const dot=$('playerDot')
      const host=detail?$('holePhoto').parentElement:$('planMap')
      if(dot.parentElement!==host)host.append(dot)
      dot.style.left=x*100+'%'
      dot.style.top=y*100+'%'
      dot.hidden=false
    }
  }
  const status=!visible?'Hors cadre':!planCourse && planMode==='overview'?'Position approx.':'Ma position'
  $('playerInfo').textContent=status+' · ± '+accuracy+' m · Green à '+label
}
$('centerPlayer').onclick=()=>{
  const point=gpsPoint()
  if(point && customMap)customMap.panTo(point,{animate:false})
}

async function showCustomPlan(){
  const holes=planCourse.holes
  const h=holes[previewHole]
  const detail=planMode==='detail'
  $('planHole').textContent='Trou '+(previewHole+1)+' · Par '+h.par
  $('planLength').textContent=h.start?holeMetres(h)+' m':''
  $('customSummaryMap').textContent=detail
    ? 'Green Ø '+(h.diameter??4).toLocaleString('fr-FR')+' m'+(h.start?'':' · Départ non placé')
    : holeCount(planCourse)+(holes.every(h=>h.start)?' · '+holes.reduce((n,h)=>n+holeMetres(h),0)+' m':'')
  $('togglePins').setAttribute('aria-pressed',String(overlays))
  if(!await loadLeaflet('customNotice') || !$('plan').open || holes!==planCourse?.holes || holes[previewHole]!==h)return
  if(!customMap){
    customMap=photoMap('customMap','customNotice',{zoomSnap:0.1})
    customPins=L.layerGroup().addTo(customMap)
    customMap.on('moveend',updatePlanGPS)
  }
  customMap.invalidateSize()
  customPins.clearLayers()
  const bounds=L.latLngBounds([])
  holes.forEach((hole,i)=>{
    if(detail && i!==previewHole)return
    if(hole.start)bounds.extend(hole.start)
    bounds.extend(L.latLng(hole.green).toBounds(hole.diameter??4))
    if(overlays)drawHole(customPins,hole,i,i===previewHole,null)
  })
  customMap.fitBounds(bounds,{padding:[34,34],maxZoom:detail?22:20,animate:false})
  updatePlanGPS()
}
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
  if(planMode!=='detail' || planCourse)return
  const canvas=$('holePhoto')
  const {line,tees}=aerialData.holes[previewHole+1]
  const [x,y]=line[0], [gx,gy]=line.at(-1)
  const dx=gx-x,dy=gy-y,len=Math.hypot(dx,dy)
  const scale=1100/(len+118)
  canvas.width=760
  canvas.height=1100
  canvas.setAttribute('aria-label','Trou '+(previewHole+1)+' · vue aérienne orientée vers le green')
  const ctx=canvas.getContext('2d')
  ctx.translate(380,550)
  ctx.scale(scale,scale)
  ctx.rotate(-Math.PI/2-Math.atan2(dy,dx))
  ctx.translate(-(x+gx)/2,-(y+gy)/2)
  photoTransform=ctx.getTransform()
  updatePlanGPS()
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
  photoTransform=null
  updatePlanGPS()
  $('planTitle').textContent=planCourse?.name??lac.name
  $('colors').hidden=!!planCourse
  $('customPlan').hidden=!planCourse
  document.querySelector('.planControls').hidden=!!planCourse
  document.querySelector('#plan footer').hidden=!!planCourse
  $('planPrev').disabled=$('planNext').disabled=planSize()===1
  for(const mode of ['overview','detail','colors'])$(mode).setAttribute('aria-pressed',String(mode===planMode))
  document.querySelector('.planGrid').hidden=!!planCourse || planMode!=='overview'
  $('colorGuide').hidden=!!planCourse || planMode!=='colors'
  $('holeDetail').hidden=!!planCourse || planMode!=='detail'
  if(planCourse){showCustomPlan();return}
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
function openPlan(i=round.courseId?round.index:round.index%9,view={},source=round.courseId?round:null){
  planCourse=source
  planMode=source && view.planMode==='colors'?'overview':view.planMode||'overview'
  overlays=view.overlays??true
  previewHole=i>=0 && i<planSize()?i:0
  if(!source && !$('planImage').hasAttribute('src'))$('planImage').src='/static/lac-au-duc.jpg'
  if(!source && !$('planHoles').children.length)planPaths.forEach((_,n)=>{
    const b=button('planHoles','',()=>{previewHole=n;renderPlan()})
    b.append(document.createElement('b'),document.createElement('span'))
  })
  renderPlan()
  $('plan').showModal()
  updatePlanGPS()
}
$('planButton').onclick=()=>openPlan()
tee.onchange=()=>render()
function render(){
  if(isStats){renderStats();return}
  if(round?.done){
    round=null
    for(const id of ['ending','incidentDialog','plan'])$(id).close()
    showHomeIfIdle()
  }
  $('play').hidden=!round
  $('library').querySelector('.close').hidden=!round
  if($('scorecard').open)renderCard()
  if($('library').open)renderList()
  if(!round)return
  const h=current()
  $('name').textContent=round.name===lac.name?'Lac au Duc':round.name
  const localCourse=!round.courseId && (round.name===lac.name || h.way===ploermel[round.index%9].way)
  document.querySelector('.edges').hidden=!!round.courseId && !h.diameter
  $('planButton').hidden=!localCourse && !round.courseId
  $('teeLength').textContent=localCourse?tee.value+' · '+teeLengths[tee.value][round.index%9]+' m':h.start?'Départ · '+holeMetres(h)+' m':holeCount(round)
  if($('plan').open)renderPlan()
  $('hole').textContent='Trou '+(round.index+1)
  $('par').textContent=h.par?'Par '+h.par:''
  $('prev').disabled=round.index===0
  $('next').disabled=round.index===round.holes.length-1
  const last=h.shots.at(-1)
  $('count').textContent=strokes(holeScore(h))+(last?' · '+clubName(last.club):'')
  $('incident').hidden=!canReport()
  $('undo').hidden=!last
  showGPS()
}
// Seul le dernier coup saisi peut être affiné, sans jamais rouvrir cette
// fenêtre après une reprise de la page ou de la partie.
const refinementMs=15000
let refinement=null
function stopRefinement(){
  if(!refinement)return
  clearTimeout(refinement.timer)
  refinement=null
  showGPS()
}
function recordPoint(shot,fix){
  const {latitude,longitude,accuracy}=fix.coords
  shot.point=[latitude,longitude]
  shot.accuracy=accuracy
  const green=current().green
  shot.distance=green?Math.round(metresBetween(shot.point,green)):null
}
function refineShot(fix){
  if(!refinement)return
  const {shot,hole}=refinement
  if(document.hidden || round.done || current()!==hole || hole.shots.at(-1)!==shot ||
     Date.now()-shot.time>=refinementMs){
    stopRefinement()
    return
  }
  // Safari peut renvoyer une mesure en cache antérieure au toucher.
  if(fix.timestamp<shot.time || fix.timestamp<refinement.lastTime)return
  refinement.lastTime=fix.timestamp
  const {latitude,longitude,accuracy,speed}=fix.coords
  if(speed>=1){
    stopRefinement()
    return
  }
  if(shot.point){
    const shift=metresBetween(shot.point,[latitude,longitude])
    // Une position approximative peut se corriger de plusieurs mètres.
    // Ne pas suivre le joueur à pied si la vitesse GPS est indisponible.
    if(shift>Math.max(5,Math.min(15,shot.accuracy),accuracy)){
      stopRefinement()
      return
    }
    if(accuracy>=shot.accuracy)return
  }
  recordPoint(shot,fix)
  // Mettre à jour la carte sans réinitialiser le zoom du plan en cours.
  persistRound(round)
  if($('scorecard').open && card===round && cardIndex===round.index)renderCard()
}
function addShot(club){
  if(round.done || current().shots.length>=99)return
  stopRefinement()
  const shot={club,distance:null,time:Date.now()}
  if(freshPosition())recordPoint(shot,position)
  delete current().validatedAt
  current().shots.push(shot)
  refinement={shot,hole:current(),lastTime:position?.timestamp??0,timer:setTimeout(stopRefinement,refinementMs)}
  save()
}
for(const club of clubs)button('quickClubs',club,()=>addShot(club))
$('undo').onclick=()=>{stopRefinement();delete current().validatedAt;current().shots.pop();save()}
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
  $('endTitle').textContent='Fin du trou '+(round.index+1)+(h.par?' · Par '+h.par:'')
  $('endDetails').textContent=strokes(base)+' avant les putts'
  $('putts').textContent=ending.putts
  $('puttField').hidden=!ending.putts
  for(const b of $('puttRanges').children){
    b.setAttribute('aria-pressed',String(b.dataset.range===ending.range))
  }
  $('lessPutt').disabled=!ending.putts
  const n=base+ending.putts
  $('morePutt').disabled=n>=99
  $('endScore').textContent=strokes(n)+(n && h.par?' · '+holeResult(h.par,n):'')
  $('confirmEnd').disabled=!n || n>99
  $('confirmEnd').textContent=round.index===round.holes.length-1?'Valider et voir le bilan':'Valider et passer au trou suivant'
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
$('endHole').onclick=()=>endHole()
$('confirmEnd').onclick=()=>{
  stopRefinement()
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
  h.validatedAt??=Date.now()
  $('ending').close()
  const last=round.index===round.holes.length-1
  if(!last)round.index++
  save()
  if(last)openCard(round)
}

function measured(shot,next){
  if(next?.incident || !shot.point || !next?.point || shot.club==='Putter' || shot.club==='Pénalité')return null
  return Math.round(metresBetween(shot.point,next.point))
}
let expanded=false, mapView=false, shotMap, shotPins, selectedShot=null
function holeResult(par,n){
  if(!n || !par)return '—'
  const diff=n-par
  const label=({'-4':'Condor','-3':'Albatros','-2':'Eagle','-1':'Birdie',
    0:'Par',1:'Bogey',2:'Double bogey',3:'Triple bogey',4:'Quadruple bogey'})[diff]
  return label || (diff>0?'+'+diff:String(diff))
}
// Garder l'heure du terrain, y compris si la carte est relue depuis un autre fuseau.
const courseClock=new Intl.DateTimeFormat('fr-FR',{
  timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
})
function clockTime(timestamp,seconds=false){
  if(!Number.isFinite(timestamp) || timestamp>8640000000000000)return '—'
  const value=courseClock.format(timestamp)
  return seconds?value:value.slice(0,5)
}
function firstShotTime(h){
  return h.shots.find(s=>s.time!=null && s.club!=='Pénalité')?.time
}
function holeDuration(h){
  const start=firstShotTime(h)
  const end=h.validatedAt
  if(!Number.isFinite(start) || !Number.isFinite(end) || end<start)return null
  return Math.floor((end-start)/1000)
}
function durationText(seconds){
  if(seconds==null)return '—'
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')
}
function cardLine(parent,values){
  for(const value of values){
    const cell=document.createElement('span')
    cell.textContent=value
    parent.append(cell)
  }
}
function goToHole(i){
  $('scorecard').close()
  move(i)
}
function renderShots(parent,h,i){
  const detail=document.createElement('div')
  detail.id='shots'
  h.shots.forEach((s,j)=>{
    const line=document.createElement('div')
    const m=measured(s,h.shots[j+1])
    line.className='shotLine'
    line.textContent=(j+1)+' · '+shotLabel(s)+(m==null?'':' · ≈ '+m+' m')+(s.distance==null?'':' · à '+s.distance+' m du green')
    detail.append(line)
  })
  if(h.score>h.shots.length)detail.append(strokes(h.score-h.shots.length)+' sans détail')
  if(!holeScore(h))detail.append('Trou non joué')
  if(h.validatedAt!=null){
    const end=document.createElement('small')
    const start=firstShotTime(h)
    end.textContent=(start!=null?'Départ à '+clockTime(start,true)+' · ':'')+'Trou validé à '+clockTime(h.validatedAt,true)
    detail.append(end)
  }
  const actions=document.createElement('div')
  actions.className='row'
  if(card===round && !card.done)button(actions,'Aller au trou '+(i+1),()=>goToHole(i))
  if(h.shots.some(s=>s.point))button(actions,'Carte des coups',()=>setCardView(true))
  detail.append(actions)
  parent.append(detail)
}
let roundTimer
function renderRoundClock(r){
  clearInterval(roundTimer)
  const times=r.holes.map(firstShotTime).filter(Number.isFinite)
  const start=times.length?Math.min(...times):null
  const validations=r.holes.map(h=>h.validatedAt).filter(Number.isFinite)
  // Le temps passé à relire le bilan ne compte pas dans le parcours.
  const end=r.holes.at(-1).validatedAt!=null ? Math.max(...validations) : r.finishedAt
  const live=!r.done && end==null && start!=null
  const available=start!=null && (live || end>=start && end!=null)
  $('elapsed').classList.toggle('unknown',!available)
  if(!available){
    $('roundTimes').textContent=''
    $('elapsed').textContent=r.done?'Indisponible':'Au premier coup'
    return
  }
  $('roundTimes').textContent=clockTime(start)+' → '+(live?'En cours':clockTime(end))
  function tick(){
    const seconds=Math.max(0,Math.floor(((end??Date.now())-start)/1000))
    $('elapsed').textContent=String(Math.floor(seconds/3600)).padStart(2,'0')+':'+durationText(seconds%3600)
  }
  tick()
  if(live)roundTimer=setInterval(tick,1000)
}
$('scorecard').addEventListener('close',()=>clearInterval(roundTimer))
function renderCard(){
  const played=card.holes.filter(holeScore)
  $('cardName').textContent=card.name+' · '+dateOf(card)
  renderRoundClock(card)
  $('score').textContent=scoreText(card)
  $('summary').textContent=played.length+' / '+card.holes.length+' trous'
  $('scoreTitle').textContent=card.done?'Partie terminée':'Carte de score'
  $('scoreList').hidden=mapView
  $('shotView').hidden=!mapView
  $('showScores').setAttribute('aria-pressed',String(!mapView))
  $('showShotMap').setAttribute('aria-pressed',String(mapView))
  $('holes').replaceChildren()
  card.holes.forEach((h,i)=>{
    const n=holeScore(h)
    const jump=!n && card===round && !card.done
    const open=expanded && i===cardIndex
    const b=button('holes','',()=>{
      if(jump){goToHole(i);return}
      expanded=!open
      cardIndex=i
      selectedShot=null
      renderCard()
      const currentRow=$('holes').querySelectorAll('.scoreRow')[i]
      currentRow.focus({preventScroll:true})
      if(expanded)$('shots').scrollIntoView({block:'nearest'})
    })
    b.className='scoreRow'
    const time=durationText(holeDuration(h))
    cardLine(b,[i+1,h.par||'—',n||'—',holeResult(h.par,n),time,jump?'→':open?'−':'+'])
    if(n && h.par)b.dataset.result=n<h.par?'under':n===h.par?'par':'over'
    if(!jump)b.setAttribute('aria-expanded',String(open))
    b.setAttribute('aria-label',jump?'Aller au trou '+(i+1):
      'Trou '+(i+1)+', par '+h.par+', '+strokes(n)+', '+holeResult(h.par,n)+(time==='—'?'':', durée '+time)+', détail des coups')
    if(open)renderShots($('holes'),h,i)
  })
  $('cardTotals').replaceChildren()
  const par=card.holes.every(h=>h.par)?card.holes.reduce((n,h)=>n+h.par,0):'—'
  const durations=played.map(holeDuration)
  const sum=durations.length && durations.every(Number.isFinite)?durations.reduce((a,b)=>a+b,0):null
  cardLine($('cardTotals'),['Total',par,total(card)||'—',played.length===card.holes.length?'Complet':'Partiel',durationText(sum)])
  $('edit').hidden=!card.done
  $('backToGames').hidden=!card.done
  $('finish').hidden=!!card.done || mapView
  $('finish').disabled=!played.length
  if(mapView)renderShotMap()
}
function setCardView(map){
  mapView=map
  renderCard()
  $('scorecard').scrollTop=0
}
$('showScores').onclick=()=>setCardView(false)
$('showShotMap').onclick=()=>setCardView(true)
$('shotHole').onchange=()=>{
  cardIndex=Number($('shotHole').value)
  expanded=false
  selectedShot=null
  renderShotMap()
}
function highlightShot(i){
  selectedShot=i
  for(const b of $('shotLegend').children)b.setAttribute('aria-pressed',String(Number(b.dataset.shot)===i))
  shotPins?.eachLayer(layer=>{
    if(layer.options.shotIndex==null)return
    const active=layer.options.shotIndex===i
    layer.getElement()?.classList.toggle('selected',active)
    layer.setZIndexOffset(active?1000:0)
    if(!active){
      layer.unbindTooltip()
      return
    }
    const label=document.createElement('b')
    label.textContent=clubName(card.holes[cardIndex].shots[i].club)
    layer.unbindTooltip().bindTooltip(label,{permanent:true,direction:'top',offset:[0,-14]})
    shotMap.panInside(layer.getLatLng(),{padding:[60,60],animate:false})
  })
  rememberCourse()
}
async function renderShotMap(){
  const h=card.holes[cardIndex]
  $('shotHole').replaceChildren(...card.holes.map((hole,i)=>new Option('Trou '+(i+1)+(hole.par?' · Par '+hole.par:''),i)))
  $('shotHole').value=cardIndex
  $('shotResult').textContent=holeResult(h.par,holeScore(h))
  $('shotLegend').replaceChildren()
  const located=h.shots.filter(s=>s.point)
  $('shotMap').hidden=!located.length
  $('shotNotice').textContent=''
  $('shotHint').textContent=located.length
    ? 'Chaque numéro indique où le coup a été saisi. Touche un club pour retrouver sa position.'
    : 'Aucune position GPS enregistrée sur ce trou.'
  shotPins?.clearLayers()
  h.shots.forEach((s,i)=>{
    const entry=button('shotLegend','',()=>highlightShot(i))
    entry.dataset.shot=i
    entry.disabled=!s.point
    const accuracy=s.accuracy!=null?'± '+Math.ceil(s.accuracy)+' m':'GPS'
    cardLine(entry,[i+1,shotLabel(s),s.point?accuracy:'Sans GPS'])
  })
  if(h.score>h.shots.length)$('shotLegend').append(strokes(h.score-h.shots.length)+' sans détail')
  if(!located.length || !await loadLeaflet('shotNotice'))return
  if(!mapView || !$('scorecard').open || card.holes[cardIndex]!==h)return
  if(!shotMap){
    shotMap=photoMap('shotMap','shotNotice',{zoomSnap:0.1})
    shotPins=L.layerGroup().addTo(shotMap)
  }
  shotMap.invalidateSize()
  shotPins.clearLayers()
  const bounds=L.latLngBounds(located.map(s=>s.point))
  // Une simulation loin du parcours ne doit pas dézoomer jusqu'à couvrir toute la France.
  if(h.green && located.some(s=>metresBetween(s.point,h.green)<1000)){
    const outline=ploermel.find(g=>g.way===h.way)?.outline
    const style={weight:2,color:'#cbff65',fillOpacity:.35,interactive:false}
    const green=outline?L.polygon(outline,style):L.circle(h.green,{...style,radius:(h.diameter??4)/2})
    green.addTo(shotPins)
    bounds.extend(outline?green.getBounds():L.latLng(h.green).toBounds(h.diameter??4))
  }
  h.shots.forEach((s,i)=>{
    if(!s.point)return
    const icon=L.divIcon({className:'shotPin',html:String(i+1),iconSize:[28,28]})
    L.marker(s.point,{icon,shotIndex:i,title:(i+1)+' · '+clubName(s.club)})
      .on('click',()=>highlightShot(i)).addTo(shotPins)
  })
  shotMap.fitBounds(bounds,{paddingTopLeft:[55,60],paddingBottomRight:[55,30],maxZoom:21,animate:false})
  highlightShot(h.shots[selectedShot]?.point?selectedShot:h.shots.findIndex(s=>s.point))
}
function openCard(r,i=r.index,view={}){
  card=r
  cardIndex=i
  expanded=!!view.expanded
  mapView=!!view.mapView
  selectedShot=view.selectedShot??null
  $('library').close()
  renderCard()
  $('scorecard').showModal()
  $('scorecard').scrollTop=0
}
$('cardButton').onclick=()=>openCard(round)
$('finish').onclick=()=>{
  if(card.done || !total(card))return
  stopRefinement()
  card.finishedAt=Date.now()
  card.done=true
  expanded=false
  save(card)
  $('scorecard').scrollTop=0
}
$('backToGames').onclick=()=>{
  $('scorecard').close()
  openLibrary()
}
$('edit').onclick=()=>{
  $('scorecard').close()
  editPast(card)
}
const coursesKey='golfin.tests.v1'
let courses=[],design
try{
  courses=JSON.parse(localStorage.getItem(coursesKey)||'[]')
  if(!Array.isArray(courses))throw Error()
}catch{
  courses=[]
  $('newCourse').disabled=true
  $('newCourse').textContent='Parcours illisibles sur cet appareil'
}
function discardRounds(ids){
  rounds=rounds.filter(r=>!ids.has(r.id))
  if(round && ids.has(round.id)){
    stopRefinement()
    round=null
    if(!isStats){
      for(const id of ['ending','incidentDialog','plan'])$(id).close()
      if(!$('library').open)openLibrary()
    }
  }
  if(ids.has(card?.id))$('scorecard').close()
  if(ids.has(draft?.id))$('archive').close()
}
function askDelete(r){
  const local=r.test || storage==='browser'
  const version=r.version
  $('forgetInfo').textContent=r.name+' · '+dateOf(r)+' · '+scoreText(r)+
    (local?' — Suppression sur cet appareil.':' — Suppression sur tous les appareils.')+' Cette action est définitive.'
  $('forgetError').textContent=''
  $('forget').showModal()
  $('confirmForget').onclick=async()=>{
    if(r.version!==version || !rounds.includes(r)){
      $('forgetError').textContent='La carte a changé. Annule et vérifie la liste.'
      return
    }
    if(!local && (syncing || !r.confirmed || r.confirmed!==r.version)){
      $('forgetError').textContent='Attends la synchronisation, puis réessaie.'
      syncRounds(true)
      return
    }
    $('confirmForget').disabled=$('cancelForget').disabled=true
    try{
      if(!local){
        const res=await fetch('/api/parties/'+r.id+'?previous='+r.confirmed,{method:'DELETE'})
        if(res.status===409){
          $('forgetError').textContent='Carte modifiée ailleurs. Vérifie la nouvelle version avant de supprimer.'
          syncRounds(true)
          return
        }
        if(!res.ok)throw Error()
      }
      discardRounds(new Set([r.id]))
      cacheRounds()
      $('forget').close()
      render()
      rememberCourse()
    }catch{
      $('forgetError').textContent='Suppression non confirmée. Vérifie ta connexion puis réessaie.'
    }finally{
      $('confirmForget').disabled=$('cancelForget').disabled=false
    }
  }
}
$('cancelForget').onclick=()=>$('forget').close()
function renderList(){
  $('list').replaceChildren()
  $('activeList').replaceChildren()
  if(!activeCard())$('activeList').textContent='Aucune partie en cours.'
  if(!rounds.some(r=>r.done))$('list').textContent='Aucune partie terminée.'
  rounds.slice().sort((a,b)=>Number(!!a.done)-Number(!!b.done)||b.date-a.date).forEach(r=>{
    const row=document.createElement('article')
    const b=button(row,r.name+(r.test?' · Local · Hors stats':''),()=>openCard(r))
    const info=document.createElement('small')
    info.textContent=dateOf(r)+' · '+holeCount(r)+' · '+scoreText(r)+(r.done?'':' · Trou '+(r.index+1))
    b.append(info)
    const actions=document.createElement('div')
    actions.className='row'
    if(!r.done)button(actions,'Reprendre',()=>{
      round=r
      $('library').close()
      render()
    })
    button(actions,'Modifier',()=>editPast(r))
    row.append(actions)
    button(actions,'Supprimer',()=>askDelete(r)).className='deleteRound'
    $(r.done?'list':'activeList').append(row)
  })
}
const holeCount=c=>c.holes.length+(c.holes.length===1?' trou':' trous')
const chosenCourse=()=>courses.find(c=>c.id===$('courseChoice').value)
function showChoice(){
  const c=chosenCourse()
  $('template').hidden=!!c
  $('customInfo').hidden=!c
  $('customSummary').textContent=c?holeCount(c)+' · Par '+c.holes.reduce((n,h)=>n+h.par,0):''
}
$('courseChoice').onchange=showChoice
function showSection(catalog){
  $('catalog').hidden=!catalog
  $('games').hidden=catalog
  $('coursesTab').setAttribute('aria-pressed',String(catalog))
  $('gamesTab').setAttribute('aria-pressed',String(!catalog))
}
$('coursesTab').onclick=()=>showSection(true)
$('gamesTab').onclick=()=>showSection(false)
function prepareGame(id){
  $('courseChoice').value=id
  showChoice()
  showSection(false)
  $('launch').scrollIntoView({block:'nearest'})
}
$('playLac').onclick=()=>prepareGame('')
for(const name of Object.keys(teeLengths))$('homeTee').add(new Option(name,name))
function renderLac(){
  $('homeTee').value=tee.value
  $('lacInfo').textContent='9 trous · Par 36 · '+teeLengths[tee.value].reduce((a,b)=>a+b,0)+' m'
}
$('homeTee').onchange=()=>{
  tee.value=$('homeTee').value
  renderLac()
  render()
}
const holeMetres=h=>Math.round(metresBetween(h.start,h.green))
function renderCatalog(){
  renderLac()
  $('personalCourses').replaceChildren()
  for(const c of courses){
    const item=document.createElement('article')
    item.className='courseItem'
    const title=document.createElement('h3')
    title.textContent=c.name
    const info=document.createElement('small')
    info.textContent=holeCount(c)+' · Par '+c.holes.reduce((n,h)=>n+h.par,0)+
      (c.holes.every(h=>h.start)?' · '+c.holes.reduce((n,h)=>n+holeMetres(h),0)+' m':' · Départs à placer')
    const actions=document.createElement('div')
    actions.className='row'
    button(actions,'Plan',()=>openPlan(0,{},c)).className='pill coursePlan'
    button(actions,'Modifier',()=>editCourse(c)).className='pill modifyCourse'
    button(actions,'Jouer →',()=>prepareGame(c.id)).className='pill'
    item.append(title,info,actions)
    $('personalCourses').append(item)
  }
}
function showHomeIfIdle(){
  if(!isStats && !round && !document.querySelector('dialog[open]'))openLibrary()
}
for(const id of ['scorecard','archive','library'])$(id).addEventListener('close',showHomeIfIdle)
function openLibrary(id=round?.courseId||'',catalog=false){
  stopRefinement()
  if(round)cacheRounds()
  $('library').querySelector('.close').hidden=!round
  const choice=$('courseChoice')
  choice.replaceChildren(new Option(lac.name,''))
  for(const c of courses)choice.add(new Option(c.name,c.id))
  choice.value=courses.some(c=>c.id===id)?id:''
  showChoice()
  renderCatalog()
  showSection(catalog)
  renderList()
  $('library').show()
  window.scrollTo(0,0)
}
$('rounds').onclick=()=>openLibrary()
$('courseTab').onclick=e=>{
  if(isStats)return
  e.preventDefault()
  openLibrary(undefined,true)
}
$('create').onsubmit=e=>{
  e.preventDefault()
  const c=chosenCourse()
  round=c?newRound(c.name,c.holes.length,c):newRound(lac.name,Number($('template').value),lac)
  $('library').close()
  save()
}

let garden, pins, target=0, followFix=false, placing='green'
function gpsPoint(){
  return freshPosition()?[position.coords.latitude,position.coords.longitude]:null
}
function drawPins(){
  const hole=design.holes[target]
  $('placing').textContent=(placing==='start'?'Départ':'Green')+' du trou '+(target+1)
  $('placeStart').setAttribute('aria-pressed',String(placing==='start'))
  $('placeGreen').setAttribute('aria-pressed',String(placing==='green'))
  $('clearStart').hidden=!hole.start
  $('holeLength').textContent=hole.start && hole.green?'Départ → centre du green · '+holeMetres(hole)+' m':'Départ facultatif'
  if(!pins)return
  pins.clearLayers()
  design.holes.forEach((h,i)=>drawHole(pins,h,i,target===i,placing))
}
function drawHole(layer,h,i,selected,mode){
  if(h.green && h.start)L.polyline([h.start,h.green],{color:'white',weight:2,dashArray:'4 5',interactive:false}).addTo(layer)
  if(h.green)L.circle(h.green,{radius:(h.diameter??4)/2,color:'#d4fc78',weight:2,fillOpacity:selected ? .36 : .12,interactive:false}).addTo(layer)
  for(const key of ['green','start']){
    if(!h[key])continue
    const active=selected && (!mode || mode===key)
    const icon=L.divIcon({className:'gardenPin '+key+(active?' selected':''),html:(key==='start'?'D':'')+(i+1),iconSize:[26,26]})
    L.marker(h[key],{icon,interactive:false,keyboard:false,zIndexOffset:active?1000:0}).addTo(layer)
  }
}
function assignPoint(i,point){
  followFix=false
  design.holes[i][placing]=point
  $('designError').textContent=''
  const next=design.holes.findIndex(h=>!h[placing])
  target=next<0?i:next
  renderTargets()
  rememberCourse()
}
$('placeStart').onclick=()=>{placing='start';drawPins()}
$('placeGreen').onclick=()=>{placing='green';drawPins()}
$('clearStart').onclick=()=>{delete design.holes[target].start;drawPins()}
$('diameter').oninput=()=>{
  if(!$('diameter').validity.valid)return
  design.holes[target].diameter=$('diameter').valueAsNumber
  drawPins()
}
function selectTarget(i){
  target=i
  const h=design.holes[i]
  const point=h[placing]||h.green||h.start
  if(point)garden?.panTo(point)
  renderTargets()
}
$('holePicker').onchange=()=>selectTarget(Number($('holePicker').value))
let leafletReady
async function loadLeaflet(notice){
  $(notice).textContent='Chargement de la photo…'
  if(!leafletReady){
    leafletReady=importLeaflet()
  }
  try{
    await leafletReady
    $(notice).textContent=''
    return true
  }catch{
    leafletReady=null
    $(notice).textContent='Carte indisponible. Réessaie en ligne.'
    return false
  }
}
function importLeaflet(){
  return Promise.all(['css','js'].map(type=>new Promise((resolve,reject)=>{
    const asset=document.createElement(type==='css'?'link':'script')
    asset.onload=resolve
    asset.onerror=reject
    if(type==='css'){
      asset.rel='stylesheet'
      asset.href='/static/leaflet/leaflet.css'
    }else asset.src='/static/leaflet/leaflet.js'
    document.head.append(asset)
  })))
}
function photoMap(id,notice,options={}){
  const map=L.map(id,{maxZoom:22,minZoom:5,doubleClickZoom:false,zoomAnimation:false,...options})
  L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',{
    maxNativeZoom:19,maxZoom:22,attribution:'© <a href="https://geoservices.ign.fr/bdortho">IGN</a>'
  }).on('tileerror',()=>{$(notice).textContent='Photo indisponible ici. Vérifie la connexion ou dézoome.'})
    .on('tileload',()=>{$(notice).textContent=''}).addTo(map)
  return map
}
async function openGarden(){
  if(!await loadLeaflet('mapNotice'))return
  if(!$('designer').open)return
  if(!garden){
    garden=photoMap('gardenMap','mapNotice')
    pins=L.layerGroup().addTo(garden)
    garden.on('click',e=>assignPoint(target,[e.latlng.lat,e.latlng.lng]))
    garden.on('dragstart zoomstart',()=>{followFix=false})
  }
  garden.invalidateSize()
  const points=design.holes.flatMap(h=>[h.green,h.start]).filter(Boolean)
  if(points.length)garden.fitBounds(points,{padding:[26,26],maxZoom:20})
  else garden.setView(gpsPoint()||ploermel[0].green,gpsPoint()?20:14)
  followFix=!points.length && !gpsPoint()
  $('mapNotice').textContent=''
  drawPins()
}
$('locate').onclick=()=>{
  const here=gpsPoint()
  if(here)garden?.setView(here,20)
  else $('mapNotice').textContent=gpsMessage
}
$('findAddress').onclick=async()=>{
  const q=$('address').value.trim()
  if(!garden || !q)return
  const editing=design
  $('mapNotice').textContent='Recherche…'
  followFix=false
  try{
    const response=await fetch('https://data.geopf.fr/geocodage/search?limit=1&q='+encodeURIComponent(q))
    if(editing!==design)return
    const [result]=(await response.json()).features
    if(!result){$('mapNotice').textContent='Adresse introuvable.';return}
    const [lng,lat]=result.geometry.coordinates
    garden.setView([lat,lng],result.properties.type==='municipality'?15:19)
    $('mapNotice').textContent=''
  }catch{
    $('mapNotice').textContent='Recherche indisponible. Déplace la carte à la main.'
  }
}
$('address').onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();$('findAddress').click()}
}

const blankTarget=()=>({par:3,green:null,diameter:4})
function editCourse(c,state={}){
  design=c?structuredClone(c):{id:crypto.randomUUID(),name:'Jardin',holes:[blankTarget(),blankTarget()]}
  for(const h of design.holes)h.diameter??=4
  placing=state.placing==='start'?'start':'green'
  target=state.target??Math.max(0,design.holes.findIndex(h=>!h.green))
  $('address').value=''
  $('courseName').value=design.name
  $('designError').textContent=''
  renderTargets()
  $('designer').showModal()
  openGarden()
  showGPS()
}
$('newCourse').onclick=()=>editCourse()
$('addTarget').onclick=()=>{
  target=design.holes.length
  design.holes.push(blankTarget())
  renderTargets()
  $('addTarget').scrollIntoView({block:'nearest'})
}
$('removeTarget').onclick=()=>{
  design.holes.pop()
  target=Math.min(target,design.holes.length-1)
  renderTargets()
}
function renderTargets(){
  $('diameter').value=design.holes[target].diameter
  $('holePicker').replaceChildren(...design.holes.map((_,i)=>new Option('Trou '+(i+1),i)))
  $('holePicker').value=target
  $('targets').replaceChildren()
  design.holes.forEach((h,i)=>{
    const row=document.createElement('div')
    row.className='row'
    const par=document.createElement('select')
    par.setAttribute('aria-label','Par du trou '+(i+1))
    for(const n of [3,4,5])par.add(new Option('Par '+n,n))
    par.value=h.par
    par.onchange=()=>h.par=Number(par.value)
    const choose=button(row,'Trou '+(i+1)+(h.green?' ✓':''),()=>{
      selectTarget(i)
      $('gardenMap').scrollIntoView({block:'nearest'})
    })
    choose.className=h.green?'pill marked':'pill'
    choose.setAttribute('aria-pressed',String(i===target))
    row.append(par)
    button(row,'Ici',()=>{
      const here=gpsPoint()
      if(!here){
        $('designError').textContent='Position indisponible. '+gpsMessage
        return
      }
      garden?.setView(here,20)
      assignPoint(i,here)
    }).className='pill useGPS'
    $('targets').append(row)
  })
  drawPins()
  $('removeTarget').disabled=design.holes.length===1
  $('addTarget').disabled=design.holes.length===18
}
$('courseForm').onsubmit=e=>{
  e.preventDefault()
  const missing=design.holes.findIndex(h=>!h.green)
  if(missing!==-1){
    $('designError').textContent='Place le green du trou '+(missing+1)+' pour continuer.'
    return
  }
  design.name=$('courseName').value.trim()
  const updated=[design,...courses.filter(c=>c.id!==design.id)]
  try{localStorage.setItem(coursesKey,JSON.stringify(updated))}
  catch{
    $('designError').textContent='Enregistrement impossible sur cet appareil.'
    return
  }
  courses=updated
  $('designer').close()
  openLibrary(design.id)
}

function renderPutting(){
  const ranges=puttRanges.map(r=>({...r,holes:0,total:0,one:0,three:0}))
  for(const r of rounds.filter(r=>!r.test))for(const h of r.holes){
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
  for(const r of rounds.filter(r=>!r.test))for(const h of r.holes)h.shots.forEach((s,i)=>{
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
  const c=chosenCourse()||lac
  $('library').close()
  draft=saved?.draft ?? (card ? structuredClone(card) : newRound(c.name,c.holes.length,c))
  if(card && !saved && !draft.manual){
    draft.holes.forEach(h=>h.score=h.shots.length||null)
  }
  $('pastName').textContent=draft.name
  if(!card){
    draft.manual=true
    draft.done=true
  }
  $('clubHint').textContent=draft.done?'Clubs facultatifs · Touche un club ajouté pour le retirer.':'Ajoute ou retire les clubs pour corriger le score de la partie en cours.'
  $('pastSize').querySelector('[data-custom]')?.remove()
  if(draft.courseId){
    const option=new Option(holeCount(draft),draft.holes.length)
    option.dataset.custom=''
    $('pastSize').prepend(option)
  }
  $('pastTitle').textContent=card?'Modifier la partie':'Partie passée'
  $('pastDate').max=dayString(new Date())
  $('pastDate').value=saved?.date ?? (card?dayString(new Date(card.date)):'')
  $('pastSize').value=saved?.size ?? draft.holes.length
  $('pastSize').disabled=!!card || !!draft.courseId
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
    input.readOnly=!draft.done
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
  if(!draft.done){
    const h=draft.holes[i]
    h.score=h.shots.length||null
    $('pastScores').querySelectorAll('input')[i].value=h.score??''
  }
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
    if(h.shots.length>=(draft.done?(h.score??99):99)){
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
  if(draft.done && !holes.some(h=>h.score)){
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
  else if(draft.done)draft.manual=true
  draft.holes=holes
  if(draft.done)draft.index=holes.findIndex(holeScore)
  $('archive').close()
  if(round?.id===draft.id)round=draft.manual?null:draft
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
  updatePlanGPS()
  if(followFix && gpsPoint() && $('designer').open){
    followFix=false
    garden.setView(gpsPoint(),20)
  }
  $('fix').textContent=freshPosition()?'Précision GPS ± '+Math.ceil(position.coords.accuracy)+' m':gpsMessage
  if(!round)return
  const meters=distanceToGreen()
  const mapped=mappedGreen()
  const radius=current().diameter/2
  const range=meters==null?null:round.courseId && radius
    ? [Math.max(0,Math.round(meters-radius)),Math.round(meters+radius)]
    : mapped && meters<3000 ? edges(mapped.outline,mapped.green,meters) : null
  $('meters').textContent=meters==null?'—':meters>=10000?(meters/1000).toFixed(1).replace('.',','):Math.round(meters)
  $('meters').nextElementSibling.textContent=meters>=10000?'km':'m'
  $('meters').parentElement.classList.toggle('long',meters>=1000)
  $('front').textContent=range?range[0]+' m':'—'
  $('back').textContent=range?range[1]+' m':'—'
  $('gpsStatus').textContent=!current().green?'Green indisponible':freshPosition()?'GPS ± '+Math.ceil(position.coords.accuracy)+' m':gpsMessage
  if(refinement){
    const best=refinement.shot.accuracy
    $('gpsStatus').textContent+=best==null?' · Coup en attente GPS':' · Coup ± '+Math.ceil(best)+' m ↻'
  }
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
    if(document.hidden || (position && fix.timestamp<position.timestamp))return
    position=fix
    refineShot(fix)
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
function leaveGPS(){
  stopRefinement()
  pauseGPS()
}
document.addEventListener('visibilitychange',()=>document.hidden?leaveGPS():startGPS())
window.addEventListener('pagehide',leaveGPS)
window.addEventListener('pageshow',startGPS)

function courseView(){
  const view={id:round?.id,index:round?.index,preferredTee:tee.value}
  if($('plan').open)Object.assign(view,{previewHole,planMode,overlays,planId:planCourse?.id})
  if($('archive').open){
    view.editor={draft,selected,date:$('pastDate').value,size:$('pastSize').value,
      editing:!!draft.version,scores:Array.from($('pastScores').querySelectorAll('input'),el=>el.value)}
  }else if($('library').open){
    view.catalog=!$('catalog').hidden
    view.size=$('template').value
    view.courseId=$('courseChoice').value
    if($('designer').open)Object.assign(view,{design:{...design,name:$('courseName').value},target,placing})
  }
  else if($('scorecard').open)view.card={id:card.id,index:cardIndex,expanded,mapView,selectedShot}
  else if($('ending').open)view.ending=ending
  return view
}
function restoreCourse(view){
  if(round && view.dialog==='plan' && !$('planButton').hidden)openPlan(view.previewHole,view)
  else if(view.dialog==='archive' && view.editor){
    editPast(view.editor.editing?view.editor.draft:null,view.editor)
  }else if(view.dialog==='library'){
    $('template').value=view.size==='18'?'18':'9'
    openLibrary(view.courseId,view.catalog || !!view.design)
    const preview=courses.find(c=>c.id===view.planId)
    if(preview)openPlan(view.previewHole,view,preview)
    else if(view.design)editCourse(view.design,view)
  }else if(view.dialog==='scorecard' && view.card){
    const r=rounds.find(r=>r.id===view.card.id)
    if(r)openCard(r,r.holes[view.card.index]?view.card.index:r.index,view.card)
  }else if(round && view.dialog==='incidentDialog')openIncident()
  else if(round && view.dialog==='ending' && view.ending)endHole(view.ending)
  if(!round && !document.querySelector('dialog[open]'))openLibrary(undefined,!view.id && !view.card)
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
