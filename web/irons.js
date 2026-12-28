function setupIrons(previous){
  // Shot Scope via MyGolfSpy. Distances P-Avg en yards du fer 4 au fer 9.
  const yards={
    0:[223,200,185,178,166,155],
    5:[201,183,172,164,153,139],
    10:[199,187,171,161,150,140],
    15:[186,169,162,154,146,136],
    20:[169,162,151,146,138,129],
    25:[151,143,137,132,122,108]
  }
  // Arccos via Lou Stagner nº 23. Borne haute en yards puis taux par
  // index (0, 5, 10, 15, 20), depuis le fairway puis depuis le rough.
  const approaches=[
    [55,[86,80,76,72,68],[75,68,66,64,60]],
    [60,[84,78,74,70,65],[73,66,63,60,56]],
    [65,[84,76,72,67,63],[73,64,59,56,52]],
    [70,[84,77,72,66,60],[70,62,59,56,51]],
    [75,[82,75,70,63,57],[69,62,57,52,47]],
    [80,[81,74,68,63,58],[70,62,58,53,48]],
    [85,[80,72,67,61,55],[67,60,56,51,46]],
    [90,[77,70,64,59,54],[67,59,54,50,46]],
    [95,[78,70,63,57,52],[68,59,54,48,43]],
    [100,[77,68,61,55,50],[66,57,50,45,41]],
    [105,[76,67,60,53,49],[65,56,49,44,39]],
    [110,[75,65,58,50,44],[62,54,48,42,36]],
    [115,[74,64,56,48,43],[61,53,46,40,35]],
    [120,[73,62,55,48,44],[59,51,45,40,35]],
    [125,[70,60,53,47,40],[57,48,43,39,35]],
    [130,[69,58,51,43,37],[56,47,42,37,31]],
    [135,[67,56,49,42,35],[51,45,40,34,29]],
    [140,[65,55,48,40,34],[51,44,39,33,28]],
    [145,[63,52,44,37,32],[49,42,37,30,26]],
    [150,[61,50,42,35,29],[48,40,35,29,24]],
    [155,[59,48,40,33,28],[45,38,33,27,23]],
    [160,[54,43,36,31,26],[43,36,30,25,22]],
    [165,[52,42,34,27,21],[41,33,28,24,20]],
    [170,[51,41,33,25,20],[41,33,27,22,18]],
    [175,[47,37,29,23,19],[38,30,24,20,17]],
    [180,[46,35,27,21,18],[37,28,21,17,15]],
    [185,[38,29,24,19,16],[34,24,20,17,15]],
    [190,[36,28,23,18,14],[29,21,18,16,14]],
    [195,[36,27,21,15,11],[29,21,16,13,10]],
    [200,[31,24,18,13,10],[24,20,15,11,9]],
    [205,[28,23,17,13,9],[19,16,14,10,9]],
    [210,[29,20,14,10,7],[19,15,11,8,7]],
    [215,[26,17,11,8,5],[18,13,9,7,6]],
    [220,[25,17,11,8,6],[16,12,9,7,6]],
    [225,[20,13,8,6,4],[12,9,7,5,4]]
  ]
  const meters=y=>(y*0.9144).toFixed(1).replace('.',',')
  const distance=y=>meters(y)+' m'
  const range=$('ironRange')
  function addRow(body,name,values){
    const row=body.insertRow()
    const heading=document.createElement('th')
    heading.scope='row'
    heading.textContent=name
    row.append(heading)
    for(const [text,intensity] of values){
      const cell=row.insertCell()
      cell.textContent=text
      cell.style.setProperty('--intensity',intensity)
    }
  }
  function showApproaches(){
    const index=$('irons').dataset.selected
    const body=$('approachRates').tBodies[0]
    body.replaceChildren()
    $('approachData').hidden=index==='25'
    $('noApproach').hidden=index!=='25'
    if(index==='25')return
    const start=Number(range.value)
    for(const [end,...lies] of approaches.slice(start,start+10)){
      const label=meters(end===55?50:end-4)+'–'+meters(end)
      addRow(body,label,lies.map(values=>{
        const rate=values[index/5]
        return [rate+' %',rate/86]
      }))
    }
  }
  function select(index){
    $('irons').dataset.selected=index
    for(const b of $('ironIndices').children)b.setAttribute('aria-pressed',String(b.textContent===index))
    const body=$('ironDistances').tBodies[0]
    body.replaceChildren()
    const clubs=yards[index]
    clubs.forEach((y,i)=>addRow(body,'Fer '+(i+4),[
      [distance(y),y/223],[i===5?'—':distance(y-clubs[i+1]),0]
    ]))
    $('ironGap').textContent='Index '+index+' · '+distance(clubs[1]-clubs[4])+' d’écart entre le fer 5 et le fer 8.'
    showApproaches()
  }
  for(const index of Object.keys(yards)){
    const b=button('ironIndices',index,()=>select(index))
    b.setAttribute('aria-label','Index '+index)
  }
  range.value=previous.ironRange??'20'
  range.onchange=showApproaches
  select([previous.ironIndex,previous.handicap,'10'].find(i=>Object.hasOwn(yards,i)))
}
