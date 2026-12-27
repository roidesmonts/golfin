'use strict'
const $ = id => document.getElementById(id)
const storageKey = 'golfin.rounds.v1'
function newRound(name, size, source) {
  return {
    name, date: Date.now(), index: 0,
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
let rounds = []
try {
  rounds = JSON.parse(localStorage.getItem(storageKey) || '[]')
} catch {
  $('error').textContent = 'Impossible de lire les parties sur cet appareil.'
}
let round = rounds[0] || newRound(lac.name,9,lac)
const current = () => round.holes[round.index]
function save() {
  rounds = [round,...rounds.filter(r => r !== round)]
  try {
    localStorage.setItem(storageKey,JSON.stringify(rounds))
    $('error').textContent = ''
  } catch {
    $('error').textContent = 'Sauvegarde impossible. Garde cette page ouverte.'
  }
  render()
}
function button(parent, label, action) {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = action
  $(parent).append(b)
  return b
}
function total(r) {
  return r.holes.reduce((sum,h) => sum + h.shots.length,0)
}
const strokes = n => n+' coup'+(n>1?'s':'')
function move(i) {
  if (!round.holes[i]) return
  round.index = i
  $('club').selectedIndex = 0
  save()
}
function render() {
  const h = current()
  $('name').textContent = round.name
  $('hole').textContent = 'Trou '+(round.index+1)+' / '+round.holes.length
  $('prev').disabled = round.index === 0
  $('next').disabled = round.index === round.holes.length-1
  $('par').value = h.par || ''
  $('count').textContent = strokes(h.shots.length)
  $('shots').replaceChildren()
  h.shots.forEach((s,i) => {
    const row = document.createElement('div')
    row.textContent = (i+1)+' · '+s.club+(s.distance == null?'':' · à '+s.distance+' m du green')
    $('shots').prepend(row)
  })
  $('undo').hidden = !h.shots.length || round.done
  $('green').textContent = h.green?'Modifier le green ↗':'Placer le green ↗'
  for (const id of ['add','club','par','green']) $(id).disabled = !!round.done
  $('holes').replaceChildren()
  round.holes.forEach((hole,i) => {
    const b = button('holes','',()=>move(i))
    const label = document.createElement('small')
    label.textContent = 'T'+(i+1)
    b.append(label,hole.shots.length || '–')
    b.setAttribute('aria-current',String(i===round.index))
    b.setAttribute('aria-label','Trou '+(i+1)+', '+strokes(hole.shots.length))
  })
  const played = round.holes.filter(h => h.shots.length)
  const diff = total(round)-played.reduce((n,h)=>n+h.par,0)
  $('score').textContent = strokes(total(round)) + (played.length && played.every(h=>h.par)
    ? ' · '+(diff===0?'Par':(diff>0?'+':'')+diff) : '')
  $('summary').textContent = played.length+' / '+round.holes.length+' trous renseignés'+
    (round.done?' · Partie terminée':played.some(h=>!h.par)?' · Indique le par de chaque trou joué pour voir l’écart.':'')
  $('finish').textContent = round.done?'Reprendre la partie':'Terminer la partie'
  $('finish').disabled = !played.length
  showGPS()
}
$('next').onclick = () => move(round.index+1)
$('prev').onclick = () => move(round.index-1)
$('par').onchange = () => { current().par = Number($('par').value)||null; save() }
$('add').onclick = () => {
  const club = $('club').value
  current().shots.push({club, distance:club==='Pénalité'?null:distance(), time:Date.now()})
  save()
}
$('undo').onclick = () => { current().shots.pop(); save() }
$('finish').onclick = () => {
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
  rounds.forEach((r,i) => {
    const title = r.name+' · '+new Date(r.date).toLocaleDateString('fr-FR')
    button('list', title+' · '+strokes(total(r))+(r.done?' · Terminée':''), () => {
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
    if ($('target').open) $('mapStatus').textContent = status
  },{enableHighAccuracy:true,maximumAge:0,timeout:20000})
  watch = id
  showGPS()
}
$('gps').onclick = () => watch===null?startGPS():stopGPS()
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
    map.on('click',e=>mark(e.latlng.wrap()))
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
render()
$('offline').textContent = 'Pour jouer sans serveur, ouvre cette page en HTTPS avec un certificat de confiance.'
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/parcours-sw.js',{scope:'/parcours'})
    .then(()=>navigator.serviceWorker.ready)
    .then(()=> $('offline').textContent='Score et distances disponibles hors connexion sur cet appareil. La vue satellite nécessite Internet.')
    .catch(()=> $('offline').textContent='Mode hors connexion indisponible. Vérifie le certificat HTTPS.')
}
