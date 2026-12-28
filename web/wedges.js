function setupWedges(previous){
  // Shot Scope via MyGolfSpy, portées en yards par index [PW, SW].
  const carry={0:[141,105],5:[126,86],10:[127,98],15:[121,84],20:[108,85],25:[90,80]}
  // Lou Stagner nº 126. Pour chaque tranche de 5 yards, taux depuis
  // le fairway, le rough et le sable aux index 0, 5, 10, 15 et 20.
  const saves=[
    [10,[59,53,46,38,32],[58,49,41,35,30],[36,30,24,20,17]],
    [15,[52,44,35,29,26],[48,40,32,27,23],[37,27,21,17,14]],
    [20,[44,36,30,24,20],[41,32,26,21,18],[32,23,18,14,11]],
    [25,[37,30,24,19,15],[34,27,21,17,14],[28,20,15,11,9]],
    [30,[32,25,20,16,13],[29,23,17,14,12],[19,16,11,9,7]],
    [35,[30,22,17,14,11],[24,19,15,11,9],[18,14,10,8,6]]
  ]
  // Lou Stagner nº 33, lignes PW uniquement [yards, % sur le green, pieds restants].
  const chips={
    5:[[15,97,12.4],[20,96,13.5],[25,95,16.4]],
    10:[[15,96,13.3],[20,95,15.8],[25,95,18.5]],
    15:[[15,95,15.7],[20,95,17.7],[25,94,20.5]]
  }
  const decimal=n=>n.toFixed(1).replace('.',',')
  const meters=yards=>decimal(yards*0.9144)
  function addRow(id,label,values){
    const row=$(id).tBodies[0].insertRow()
    const heading=document.createElement('th')
    heading.scope='row'
    heading.textContent=label
    row.append(heading)
    for(const [text,intensity] of values){
      const cell=row.insertCell()
      cell.textContent=text
      cell.style.setProperty('--intensity',intensity)
    }
    return row
  }
  function select(index){
    $('wedges').dataset.selected=index
    for(const row of $('wedgeCarry').tBodies[0].rows){
      const selected=row.dataset.index===index
      row.classList.toggle('marked',selected)
      row.querySelector('button').setAttribute('aria-pressed',String(selected))
    }
    $('saveRates').hidden=index==='25'
    $('saveRates').tBodies[0].replaceChildren()
    $('saveIndex').textContent=index==='25'?'Données disponibles pour les index 0 à 20.':'Index '+index
    if(index!=='25'){
      for(const [start,...surfaces] of saves){
        addRow('saveRates',meters(start)+'–'+meters(start+4),surfaces.map(rates=>{
          const rate=rates[index/5]
          return [rate+' %',rate/60]
        }))
      }
    }
    $('chipRates').hidden=!chips[index]
    $('chipRates').tBodies[0].replaceChildren()
    $('chipIndex').textContent=chips[index]?'Index '+index:'Données disponibles pour les index 5, 10 et 15.'
    for(const [start,green,feet] of chips[index]||[]){
      addRow('chipRates',meters(start)+' m',[[green+' %',(green-90)/10],[decimal(feet*0.3048)+' m',0]])
    }
  }
  for(const [index,[pw,sw]] of Object.entries(carry)){
    const row=addRow('wedgeCarry','',[[pw, pw/141],[sw, sw/141],[pw-sw,0]].map(([yards,color])=>[meters(yards)+' m',color]))
    row.dataset.index=index
    const button=document.createElement('button')
    button.textContent=index
    button.setAttribute('aria-label','Index '+index)
    row.cells[0].append(button)
    row.onclick=()=>select(index)
  }
  select([previous.wedgeIndex,previous.ironIndex,previous.handicap,'10'].find(i=>Object.hasOwn(carry,i)))
}
