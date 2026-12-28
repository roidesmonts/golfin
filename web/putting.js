// Les valeurs publiées sont en pourcentage. Les cinq colonnes suivent
// toujours le même ordre, y compris pour le tableau transposé du nº 90.
function renderBenchmarks(previous){
  const indices=['0','5','10','15','20']
  const panel=document.getElementById('generalPanel')
  function highlight(index){
    panel.dataset.handicap=index
    for(const cell of panel.querySelectorAll('#putting [data-index]')){
      const active=cell.dataset.index===index
      cell.classList.toggle('highlight',active)
      cell.querySelector('button')?.setAttribute('aria-pressed',String(active))
    }
  }
  const meters=ft=>(ft*0.3048).toFixed(1).replace('.',',')
  function table(id,rows){
    const grid=document.getElementById(id)
    const head=grid.createTHead().insertRow()
    const heading=document.createElement('th')
    heading.scope='col'
    heading.textContent=id==='roundRates'?'Trous':'Distance (m)'
    head.append(heading)
    for(const index of indices){
      const th=document.createElement('th')
      th.scope='col'
      th.dataset.index=index
      const b=document.createElement('button')
      b.textContent=index
      b.setAttribute('aria-label','Index '+index)
      b.onclick=()=>highlight(panel.dataset.handicap===index?'':index)
      th.append(b)
      head.append(th)
    }
    const body=grid.createTBody()
    for(const [key,...rates] of rows){
      const row=body.insertRow()
      const label=document.createElement('th')
      label.scope='row'
      label.textContent=Array.isArray(key)?key.map(meters).join('–'):key
      row.append(label)
      rates.forEach((value,i)=>{
        const cell=row.insertCell()
        cell.dataset.index=indices[i]
        cell.textContent=value.toFixed(id==='riskRates'?1:0).replace('.',',')+'%'
        const scale=id==='riskRates'?50:id==='roundRates'?36:70
        cell.style.setProperty('--intensity',value/scale)
      })
    }
  }
  table('roundRates',[
    ['0',36,26,17,11,7],
    ['1',30,29,24,19,14],
    ['2',18,21,22,21,18],
    ['3',9,13,16,18,18],
    ['4',4,7,10,13,15],
    ['5 et +',4,6,11,19,28]
  ])
  table('riskRates',[
    [[10],1.7,2.5,3.3,5.3,8.4],
    [[11,15],2.6,3.8,4.9,7.6,11.0],
    [[16,20],4.9,7.7,9.5,13.0,16.7],
    [[21,25],8.4,12.9,15.3,19.5,23.5],
    [[26,30],13.7,19.7,23.1,27.0,30.8],
    [[31,35],19.7,26.9,31.3,37.1,43.3],
    [[36,40],25.3,33.8,38.6,43.5,48.3]
  ])
  table('makeRates',[
    [[3,5],69,63,55,47,43],
    [[6,9],39,34,32,28,26],
    [[10,14],22,20,20,18,17]
  ])
  highlight(indices.includes(previous)?previous:'')
}
