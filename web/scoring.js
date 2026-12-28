function setupScoring(previous){
  // Moyennes publiées sur 18 trous. Les deux études ont des échantillons distincts.
  const greens=[[0,10.8,16.8],[5,9.1,15.8],[10,7.5,14.7],[15,6.3,13.2],[20,5.3,11.8]]
  // Shot Scope : index, birdies, bogeys, doubles ou pire.
  const scores=[[0,2.34,3.87,0.27],[5,1.26,6.12,1.44],[10,0.72,7.20,2.88],
    [15,0.36,8.10,4.68],[20,0.36,7.38,6.66],[25,0.18,6.12,9.18]]
  const panel=$('scoring')
  function mark(index){
    panel.dataset.selected=index
    for(const row of panel.querySelectorAll('tbody tr')){
      const active=row.dataset.scoreBand===index
      row.classList.toggle('marked',active)
      row.querySelector('button').setAttribute('aria-pressed',String(active))
    }
  }
  function populate(id,data,format){
    const body=$(id).tBodies[0]
    body.replaceChildren()
    for(const [index,...values] of data){
      const row=body.insertRow()
      const band=String(index)
      row.dataset.scoreBand=band
      const th=document.createElement('th')
      th.scope='row'
      const button=document.createElement('button')
      button.textContent=band
      button.setAttribute('aria-label','Index '+band)
      th.append(button)
      row.append(th)
      row.onclick=()=>mark(panel.dataset.selected===band?'':band)
      for(const [label,intensity] of format(...values)){
        const cell=row.insertCell()
        cell.textContent=label
        cell.style.setProperty('--intensity',intensity)
      }
    }
  }
  function show(size){
    panel.dataset.size=size
    const half=size==='9'
    $('scoreNine').setAttribute('aria-pressed',String(half))
    $('scoreFull').setAttribute('aria-pressed',String(!half))
    $('scoreBasis').textContent=half?'Estimations sur 9 trous, obtenues en divisant les moyennes sur 18 trous par deux.':'Moyennes sur 18 trous. Les pourcentages sont calculés avant arrondi.'
    const count=(n,digits)=> (half?n/2:n).toLocaleString('fr-FR',{minimumFractionDigits:digits,maximumFractionDigits:digits})
    populate('girRates',greens,(gir,plus)=>[gir,plus].flatMap(n=>[
      [count(n,1),n/18],[Math.round(n/18*100)+' %',n/18]
    ]))
    populate('scoreDistribution',scores,(birdies,bogeys,doubles)=>{
      const pars=18-birdies-bogeys-doubles
      return [birdies,pars,bogeys,doubles].map(n=>[count(n,2),n/12])
    })
    mark(panel.dataset.selected)
  }
  panel.dataset.selected=previous.scoreIndex??previous.handicap??''
  $('scoreNine').onclick=()=>show('9')
  $('scoreFull').onclick=()=>show('18')
  show(previous.scoreSize==='18'?'18':'9')
}
