// Arccos Annual Driving Distance Report 2026, p. 8, 11, 15, 18 et 21.
// Lignes par index croissant, colonnes par âge. Distances en yards.
function setupDriver(previous){
  const pdf='https://uploads.mygolfspy.com/uploads/2026/05/ArccosDrivingDistanceReport_2026Edition.pdf#page='
  const indices=['0–4,9','5–9,9','10–14,9','15–19,9','20–24,9','25–29,9','30+']
  const groups={
    men:{
      ages:[15,20,30,40,50,60,70],pages:[8,11],
      yards:[
        [259,263,259,253,239,227,209],
        [247,250,247,239,230,218,206],
        [237,239,236,230,220,206,194],
        [221,233,224,221,208,195,185],
        [204,219,216,204,193,188,168],
        [207,209,206,198,188,183,166],
        [190,193,197,193,176,165,155]
      ],
      fairways:[
        [48,42,43,47,51,57,60],
        [44,40,41,45,51,53,57],
        [42,38,39,42,47,52,57],
        [40,37,38,41,45,51,55],
        [39,36,37,40,45,50,54],
        [33,36,36,38,42,47,54],
        [29,35,36,38,42,49,54]
      ]
    },
    women:{
      ages:[20,30,40,50,60],pages:[18,21],
      yards:[
        [244,237,232,201,184],
        [227,229,212,195,167],
        [217,209,195,180,176],
        [187,194,182,173,152],
        [194,174,166,155,148],
        [169,163,152,145,140],
        [168,151,144,134,127]
      ],
      fairways:[
        [55,46,50,60,65],
        [44,46,50,57,64],
        [41,48,51,58,63],
        [44,49,51,57,63],
        [48,47,49,55,60],
        [42,47,48,59,59],
        [48,46,51,59,58]
      ]
    }
  }
  const trouble=[
    [4.4,7.6,12],[5.6,11.3,16.9],[6.9,15.7,22.6],[8,20.2,28.2],
    [9.3,24.2,33.5],[10.4,27.8,38.2],[11.9,33.2,45.1]
  ]
  const panel=$('driver'),group=$('driverGroup'),age=$('driverAge')
  const decimal=value=>value.toFixed(1).replace('.',',')
  function highlight(index){
    panel.dataset.selected=index
    for(const row of panel.querySelectorAll('tr[data-band]')){
      const active=row.dataset.band===index
      row.classList.toggle('marked',active)
      row.querySelector('button').setAttribute('aria-pressed',String(active))
    }
  }
  function populate(id,values){
    const body=$(id).tBodies[0]
    body.replaceChildren()
    indices.forEach((band,i)=>{
      const row=body.insertRow()
      row.dataset.band=band
      const th=document.createElement('th')
      th.scope='row'
      const button=document.createElement('button')
      button.textContent=band
      button.setAttribute('aria-label','Index '+band)
      th.append(button)
      row.append(th)
      row.onclick=()=>highlight(panel.dataset.selected===band?'':band)
      for(const [text,intensity] of values(i)){
        const cell=row.insertCell()
        cell.textContent=text
        cell.style.setProperty('--intensity',intensity)
      }
    })
  }
  function refresh(){
    const data=groups[group.value]
    const col=data.ages.indexOf(Number(age.value))
    populate('driveRates',i=>{
      const yards=data.yards[i][col],hit=data.fairways[i][col]
      return [[decimal(yards*0.9144)+' m',(yards-120)/150],[hit+' %',(hit-25)/40]]
    })
    $('driverDistanceSource').href=pdf+data.pages[0]
    $('driverFairwaySource').href=pdf+data.pages[1]
    $('driverDistanceSource').textContent='Distances · p. '+data.pages[0]+' ↗'
    $('driverFairwaySource').textContent='Fairways · p. '+data.pages[1]+' ↗'
    highlight(panel.dataset.selected)
  }
  function setAges(value){
    const ages=groups[group.value].ages
    age.replaceChildren(...ages.map(a=>new Option(a+'–'+(a===15?19:a+9)+' ans',String(a))))
    age.value=ages.includes(Number(value))?value:'40'
    refresh()
  }
  // Lou Stagner nº 40 : index et écart-type latéral du driver en yards.
  const dispersion=[[0,21.9],[5,22.2],[10,22.7],[15,22.9]]
  // Quantiles normaux Φ⁻¹((1 + p) / 2) pour les intervalles centraux du tableau.
  const quantiles=[0.674490,0.994458,1.281552,1.644854]
  const table=$('driveDispersion'),body=table.tBodies[0]
  const width=$('sightWidth'),range=$('sightRange'),arm=$('sightArm')
  function updateSight(){
    const valid=[width,range,arm].every(input=>input.validity.valid)
    // Triangles semblables : largeur au niveau de la main, en cm.
    const span=width.valueAsNumber*arm.valueAsNumber/range.valueAsNumber
    $('sightResult').value=valid && Number.isFinite(span)
      ? decimal(span)+' cm entre les doigts · '+decimal(span/2)+' cm de chaque côté'
      : 'Indique trois mesures positives.'
  }
  function selectWidth(button){
    for(const cell of body.querySelectorAll('button')){
      cell.setAttribute('aria-pressed',String(cell===button))
    }
    updateSight()
  }
  body.replaceChildren()
  for(const [index,deviation] of dispersion){
    const row=body.insertRow()
    const heading=document.createElement('th')
    heading.scope='row'
    heading.textContent=index
    row.append(heading)
    quantiles.forEach((z,i)=>{
      const metres=Math.round(2*z*deviation*0.9144)
      const button=document.createElement('button')
      button.textContent=metres+' m'
      button.setAttribute('aria-label','Index '+index+', '+table.tHead.rows[0].cells[i+1].textContent+' des drives dans '+metres+' m')
      button.onclick=()=>{
        width.value=metres
        selectWidth(button)
      }
      row.insertCell().append(button)
    })
  }
  width.oninput=()=>selectWidth(null)
  range.oninput=arm.oninput=updateSight
  selectWidth(null)
  $('driverMethod').href=pdf+5
  group.value=previous.group==='women'?'women':'men'
  group.onchange=()=>setAges(age.value)
  age.onchange=refresh
  populate('troubleRates',i=>trouble[i].map(n=>[decimal(n)+' %',n/46]))
  panel.dataset.selected=previous.driverIndex??''
  setAges(previous.age)
}
