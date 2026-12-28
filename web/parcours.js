'use strict'
const $ = id => document.getElementById(id)
const storageKey = 'golfin.rounds.v1'
function newRound(name, size, source) {
  return {
    id:crypto.randomUUID(), name, date: Date.now(), index: 0,
    holes: Array.from({length:size}, (_,i) => ({
      par:source?.holes[i].par || null, green:source?.holes[i].green || null,
      way:source?.holes[i].way, shots:[]
    }))
  }
}
const lac = {name:'Lac au Duc · Ploërmel', holes:ploermel}
const templates = {lac9:lac, lac18:{...lac, holes:ploermel.concat(ploermel)}}
function selectedSource() {
  const value = $('template').value
  return value.startsWith('copy') ? rounds[Number(value.slice(4))] : templates[value]
}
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
let round = rounds.find(r=>r.id===previousView.id) || rounds[0] || newRound(lac.name,9,lac)
if(round.id===previousView.id && round.holes[previousView.index])round.index=previousView.index
const current = () => round.holes[round.index]
// La copie locale inclut la dernière version confirmée par le serveur.
// Les modifications restent en attente lors d’une coupure ou sans Turso.
let storage, syncing=false, pendingSync=false
function cacheRounds(){
  if(!cacheReadable)return
  try {
    localStorage.setItem(storageKey,JSON.stringify(rounds))
    $('error').textContent=''
  } catch {
    $('error').textContent='Sauvegarde locale impossible. Garde cette page ouverte.'
  }
}
function save(){
  round.version=crypto.randomUUID()
  rounds=[round,...rounds.filter(r=>r.id!==round.id)]
  cacheRounds()
  render()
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
      if(!rounds.includes(round) && rounds.length)round=rounds[0]
      cacheRounds()
      render()
    }
    if(storage==='browser'){
      $('sync').textContent='Sur cet appareil uniquement'
      return
    }
    for(const card of rounds){
      if(card.version===card.confirmed)continue
      $('sync').textContent='Synchronisation…'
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
    $('sync').textContent=storage==='turso'?'Synchronisé avec Turso':'Enregistré dans SQLite'
  }catch{
    $('sync').textContent='Synchronisation en attente'
    storage=null
  }finally{
    syncing=false
    if(pendingSync){pendingSync=false;syncRounds(true)}
  }
}
window.addEventListener('online',()=>syncRounds(true))
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncRounds(true)})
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
function move(i) {
  if (!round.holes[i]) return
  round.index = i
  $('club').selectedIndex = 0
  if(round.done){
    rounds=[round,...rounds.filter(r=>r!==round)]
    cacheRounds()
    render()
  }else save()
}
function render() {
  const h = current()
  $('name').textContent = round.name
  $('scene').hidden=!!round.manual
  $('play').classList.toggle('manual',!!round.manual)
  $('controls').hidden=!!round.done
  $('entryDate').hidden=!round.manual
  $('entryDate').textContent='Partie du '+new Date(round.date).toLocaleDateString('fr-FR')
  $('hole').textContent = 'Trou '+(round.index+1)+' / '+round.holes.length
  $('prev').disabled = round.index === 0
  $('next').disabled = round.index === round.holes.length-1
  $('par').value = h.par || ''
  $('count').textContent = strokes(holeScore(h))
  $('shots').replaceChildren()
  h.shots.forEach((s,i) => {
    const row = document.createElement('div')
    row.textContent = (i+1)+' · '+s.club+(s.distance == null?'':' · à '+s.distance+' m du green')
    const next=h.shots[i+1]
    if(s.point && next?.point){
      const meters=Math.round(L.latLng(s.point).distanceTo(next.point))
      row.textContent+=' · ≈ '+meters+' m joués'
    }
    if(round.manual)$('shots').append(row)
    else $('shots').prepend(row)
  })
  if(round.manual){
    const missing=holeScore(h)-h.shots.length
    if(!h.score)$('shots').textContent='Score non renseigné'
    else if(missing)$('shots').append(strokes(missing)+' sans détail')
  }
  $('green').textContent = h.green?'Modifier le green ↗':'Placer le green ↗'
  for (const id of ['add','club','par','green']) $(id).disabled = !!round.done
  $('holes').replaceChildren()
  round.holes.forEach((hole,i) => {
    const b = button('holes','',()=>move(i))
    const label = document.createElement('small')
    label.textContent = 'T'+(i+1)
    b.append(label,holeScore(hole) || '–')
    b.setAttribute('aria-current',String(i===round.index))
    b.setAttribute('aria-label','Trou '+(i+1)+', '+strokes(holeScore(hole)))
  })
  const played = round.holes.filter(holeScore)
  $('score').textContent = scoreText(round)
  $('summary').textContent = played.length+' / '+round.holes.length+' trous renseignés'+
    (round.done?' · Partie terminée':played.some(h=>!h.par)?' · Indique le par de chaque trou joué pour voir l’écart.':'')
  $('finish').textContent = round.manual?'Modifier la carte':round.done?'Reprendre la partie':'Terminer la partie'
  $('finish').disabled = !played.length
  $('undo').hidden = !h.shots.length || round.done
  showGPS()
}
$('next').onclick = () => move(round.index+1)
$('prev').onclick = () => move(round.index-1)
$('par').onchange = () => { current().par = Number($('par').value)||null; save() }
function addShot(club){
  if(round.done)return
  const shot={club, distance:club==='Pénalité'?null:distance(), time:Date.now()}
  if(club!=='Pénalité' && position && Date.now()-position.timestamp<=30000){
    const {latitude,longitude,accuracy}=position.coords
    shot.point=[latitude,longitude]
    shot.accuracy=accuracy
  }
  current().shots.push(shot)
  save()
}
$('add').onclick=()=>addShot($('club').value)
for(const option of $('club').options){
  button('quickClubs',option.value,()=>addShot(option.value))
}
$('undo').onclick = () => { current().shots.pop(); save() }
$('finish').onclick = () => {
  if(round.manual)return editPast(round)
  round.done = !round.done
  if (round.done) stopGPS()
  save()
}
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close())
$('rounds').onclick = () => {
  $('list').replaceChildren()
  $('template').querySelectorAll('option[value^="copy"]').forEach(option=>option.remove())
  $('template').value = 'lac9'
  $('courseName').value = lac.name
  rounds.slice().sort((a,b)=>b.date-a.date).forEach(r => {
    const i=rounds.indexOf(r)
    const title = r.name+' · '+new Date(r.date).toLocaleDateString('fr-FR')
    button('list', title+' · '+scoreText(r)+(r.manual?' · Carte saisie':r.done?' · Terminée':''), () => {
      if(r.done)stopGPS()
      round = r
      $('library').close()
      move(r.index)
    })
    $('template').add(new Option('Rejouer '+title+' · '+r.holes.length+' trous','copy'+i))
  })
  $('library').showModal()
}
$('template').onchange = () => {
  const source = selectedSource()
  $('courseName').value = source?.name || ''
}
$('create').onsubmit = e => {
  e.preventDefault()
  const source = selectedSource()
  round = newRound($('courseName').value.trim(),source?.holes.length || Number($('template').value),source)
  $('library').close()
  $('create').reset()
  move(0)
}

// Saisie différée. Le score déclaré reste indépendant des clubs connus.
const dayString = d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
let draft, selected
function editPast(card, saved){
  $('library').close()
  draft=saved?.draft ?? (card ? structuredClone(card) : newRound(lac.name,9,lac))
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
    label.textContent='T'+(i+1)+' · P'+hole.par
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
    button('chosen',s.club+' ×',()=>{h.shots.splice(j,1);selectPast(i)})
  })
  updateTotals()
}
$('pastSize').onchange=()=>{
  if(draft.holes.length===9 && $('pastSize').value==='18')draft.holes.push(...newRound(lac.name,9,lac).holes)
  buildScores()
}
$('pastNext').onclick=()=>selectPast(selected+1)
for(const option of $('club').options){
  button('palette',option.value,()=>{
    const h=draft.holes[selected]
    if(h.shots.length>=(h.score??99)){
      $('pastError').textContent='Tous les coups de ce trou sont déjà renseignés.'
      return
    }
    h.shots.push({club:option.value})
    selectPast(selected)
  })
}
$('past').onclick=$('pastFromList').onclick=()=>editPast()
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
  draft.date=new Date($('pastDate').value+'T12:00:00').getTime()
  draft.holes=holes
  draft.index=holes.findIndex(h=>h.score)
  $('archive').close()
  stopGPS()
  round=draft
  save()
}

// Une position ancienne ne doit pas servir au coup suivant.
let watch = null, position = null, expiry, status = 'GPS inactif'
function distanceToGreen() {
  if (!position || Date.now()-position.timestamp>30000 || !current().green) return null
  return L.latLng(position.coords.latitude,position.coords.longitude).distanceTo(current().green)
}
function distance() {
  const d = distanceToGreen()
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
function showGPS() {
  const meters = distanceToGreen()
  const mapped = mappedGreen()
  const range = mapped && meters!=null ? edges(mapped.outline,mapped.green,meters) : null
  $('targetLabel').textContent = mapped?'Centre du green':'Distance au green'
  $('edges').hidden = !range
  if (range) {
    $('front').textContent = range[0]+' m'
    $('back').textContent = range[1]+' m'
  }
  $('meters').textContent = meters==null?'—':Math.round(meters)
  $('gpsLabel').textContent = watch===null?'Activer le GPS':'Arrêter le GPS'
  $('gpsStatus').textContent = position
    ? 'GPS ± '+Math.ceil(position.coords.accuracy)+' m'+(current().green?'':' · Green à placer') : status
}
function stopGPS(message='GPS inactif') {
  if (watch!==null) navigator.geolocation.clearWatch(watch)
  watch = position = null
  clearTimeout(expiry)
  status = message
  if (userDot) userDot.remove()
  showGPS()
}
function startGPS() {
  if (!navigator.geolocation) return stopGPS('GPS indisponible. Vérifie la connexion HTTPS.')
  status = 'Recherche du signal GPS…'
  const id = navigator.geolocation.watchPosition(fix => {
    if (watch!==id) return
    position = fix
    clearTimeout(expiry)
    // Certains téléphones ne publient aucun changement à l’arrêt.
    expiry = setTimeout(()=>{
      stopGPS()
      startGPS()
    },30000)
    showGPS()
    if ($('target').open) updateDot()
  },err => {
    if (watch!==id) return
    stopGPS(err.code===1?'GPS refusé. Autorise la localisation dans ton navigateur.':'Position indisponible. Réessaie dehors.')
    rememberCourse()
    if ($('target').open) $('mapStatus').textContent = status
  },{enableHighAccuracy:true,maximumAge:0,timeout:20000})
  watch = id
  showGPS()
}
$('gps').onclick = () => watch===null?startGPS():stopGPS()
// Reprendre une position fraîche au réveil, sans compter de coup.
let resumeGPS=false
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    resumeGPS=watch!==null
    if(resumeGPS)stopGPS()
  }else if(resumeGPS && !round.done && watch===null){
    resumeGPS=false
    startGPS()
  }
})
window.addEventListener('pagehide',()=>stopGPS())

let map, pin, userDot, centerOnFix, boundary
function updateDot() {
  if (!position) return
  const point = [position.coords.latitude,position.coords.longitude]
  userDot.setLatLng(point).addTo(map)
  if (centerOnFix) {
    map.setView(point,16)
    centerOnFix = false
    $('mapStatus').textContent = ''
  }
}
function mark(point) {
  pin.setLatLng(point).addTo(map)
  $('lat').value = point.lat.toFixed(7)
  $('lng').value = point.lng.toFixed(7)
  centerOnFix = false
}
$('green').onclick = () => {
  $('targetTitle').textContent = 'Green · Trou '+(round.index+1)
  $('target').showModal()
  $('coordinates').reset()
  $('mapStatus').textContent = ''
  if (!map) {
    map = L.map('map',{worldCopyJump:true})
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
      maxNativeZoom:19,maxZoom:21,attribution:'Images © Esri, Maxar, Earthstar Geographics et contributeurs'
    }).on('tileerror',()=> $('mapStatus').textContent='Image indisponible. Vérifie Internet ou saisis les coordonnées.').addTo(map)
    pin = L.circleMarker([0,0],{radius:9,color:'#fff',fillColor:'#f34d2c',fillOpacity:1})
    userDot = L.circleMarker([0,0],{radius:7,color:'#fff',fillColor:'#1474ec',fillOpacity:1})
    map.on('click',e=>{mark(e.latlng.wrap());rememberCourse()})
    map.on('moveend',()=>{if($('target').open)rememberCourse()})
    map.on('dragstart',()=>centerOnFix=false)
    $('coordinates').onchange = () => {
      const lat = $('lat').valueAsNumber, lng = $('lng').valueAsNumber
      pin.remove()
      if (Number.isFinite(lat) && Number.isFinite(lng) && $('coordinates').checkValidity()) {
        pin.setLatLng([lat,lng]).addTo(map)
        map.setView([lat,lng],17)
        centerOnFix = false
      }
    }
  }
  map.invalidateSize()
  pin.remove()
  boundary?.remove()
  const mapped = mappedGreen()
  if (mapped) boundary = L.polygon(mapped.outline,{color:'#d4fc78',weight:2,interactive:false}).addTo(map)
  const green = current().green
  const previous = round.holes[round.index-1]?.green
  centerOnFix = !green && !previous
  map.setView(green || previous || [20,0],green?18:previous?16:2,{animate:false})
  if (green) mark(L.latLng(green))
  updateDot()
}
$('locate').onclick = () => {
  centerOnFix = true
  if (watch===null) startGPS()
  if (position) updateDot()
  else $('mapStatus').textContent = status
}
$('coordinates').onsubmit = e => {
  e.preventDefault()
  const point = [$('lat').valueAsNumber,$('lng').valueAsNumber]
  if (current().green?.some((v,i)=>v!==point[i])) delete current().way
  current().green = point
  $('target').close()
  save()
}
let rememberCourse=()=>{}
function courseView(){
  const view={id:round.id,index:round.index,club:$('club').value,
    selection:$('selection').open,gps:watch!==null || resumeGPS}
  if($('archive').open){
    view.editor={draft,selected,date:$('pastDate').value,size:$('pastSize').value,
      editing:$('pastSize').disabled,scores:Array.from($('pastScores').querySelectorAll('input'),el=>el.value)}
  }else if($('library').open){
    view.create={name:$('courseName').value,template:$('template').value,source:selectedSource()?.id}
  }else if($('target').open && map?.getZoom()!=null){
    view.target={lat:$('lat').value,lng:$('lng').value,center:map.getCenter(),zoom:map.getZoom()}
  }
  return view
}
function restoreCourse(view){
  const same=round.id===view.id || !rounds.length
  if(same){
    $('selection').open=!!view.selection
    if(view.club)$('club').value=view.club
  }
  if(view.dialog==='archive' && view.editor){
    editPast(view.editor.editing?view.editor.draft:null,view.editor)
  }else if(view.dialog==='library' && view.create){
    $('rounds').click()
    const {template,name,source}=view.create
    const index=rounds.findIndex(r=>r.id===source)
    $('template').value=source ? (index<0?'lac9':'copy'+index) : template
    $('courseName').value=name
  }else if(same && view.dialog==='target' && view.target && !round.done){
    $('green').click()
    const {lat,lng,center,zoom}=view.target
    centerOnFix=false
    pin.remove()
    $('lat').value=lat
    $('lng').value=lng
    if(lat && lng && $('coordinates').checkValidity())pin.setLatLng([Number(lat),Number(lng)]).addTo(map)
    map.setView(center,zoom,{animate:false})
  }
  if(same && view.gps && !round.done){
    if(document.hidden)resumeGPS=true
    else startGPS()
  }
}
render()
restoreCourse(previousView)
rememberCourse=resume.track(courseView)
syncRounds(true)
$('offline').textContent = 'En cas de coupure, garde cette page ouverte. La vue satellite et la reconnexion nécessitent Internet.'
