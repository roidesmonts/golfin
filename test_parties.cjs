// Exécuter sur un serveur local avec GOLFIN_DB pointant vers une base de test vide.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const test=require('node:test')

test('Quatre cartes papier, clubs incomplets, correction et synchronisation',async()=>{
  const browser=await chromium.launch()
  const baseURL='http://localhost:8182/'
  async function connect(){
    const page=await browser.newPage({baseURL,permissions:["geolocation"],geolocation:{latitude:47.946,longitude:-2.41,accuracy:4},viewport:{width:375,height:812}})
    page.setDefaultTimeout(5000)
    assert.equal((await page.request.get('/api/parties')).status(),401)
    await page.goto('/parcours')
    await page.fill('input[name=code]',process.env.GOLFIN_PASSWORD)
    const sync=page.waitForResponse('**/api/parties')
    await page.click('button.primary')
    assert.equal((await sync).status(),200)
    return page
  }
  try{
    const p=await connect()
    for(let i=1;i<=4;i++){
      await p.click('#rounds')
      await p.click('#past')
      await p.fill('#pastDate','2025-05-0'+i)
      if(i===4)await p.selectOption('#pastSize','18')
      await p.fill('[aria-label="Score trou 1"]','5')
      for(const club of ['Fer 8','Putter','Putter']){
        await p.locator('#palette').getByText(club,{exact:true}).click()
      }
      await p.fill('[aria-label="Score trou 2"]','4')
      if(i===4)await p.fill('[aria-label="Score trou 18"]','6')
      const put=p.waitForResponse(r=>r.request().method()==='PUT')
      await p.click('#pastForm button[type=submit]')
      assert.equal((await put).status(),200)
      await p.click("#scorecard .close")
    }
    const mobile=await connect()
    await mobile.click('#rounds')
    await mobile.locator('#list button').first().click()
    assert.equal(await mobile.textContent('#score'),'15 coups · +2')
    assert.match(await mobile.textContent('#shots'),/2 coups sans détail/)
    await mobile.click('#scorecard .close')
    await mobile.click('#rounds')
    assert.equal(await mobile.locator('#list button').count(),4)
    await mobile.locator('#list button').last().click()
    await mobile.click('#edit')
    await mobile.fill('[aria-label="Score trou 1"]','2')
    await mobile.click('#pastForm button[type=submit]')
    await mobile.waitForSelector('#pastError:text("Vérifie")')
    await mobile.fill('[aria-label="Score trou 1"]','4')
    const put=mobile.waitForResponse(r=>r.request().method()==='PUT')
    await mobile.click('#pastForm button[type=submit]')
    assert.equal((await put).status(),200)
    const {cards}=await (await mobile.request.get('/api/parties')).json()
    assert.equal(cards.length,4)
    const corrected=cards.at(-1)
    assert.equal(corrected.holes[0].score,4)
    assert.deepEqual(corrected.holes[0].shots,[{club:'Fer 8'},{club:'Putter'},{club:'Putter'}])
    assert.equal((await mobile.request.put('/api/parties',{data:{...corrected,version:crypto.randomUUID()}})).status(),409)
    await mobile.click('#scorecard .close')
    await mobile.click('#rounds')
    await mobile.click('#create button')
    await mobile.waitForSelector('text=GPS ±')
    const recorded=mobile.waitForResponse(r=>r.request().method()==='PUT' && r.request().postDataJSON().holes[0].shots.length===1)
    await mobile.locator('#quickClubs button').first().click()
    assert.equal((await recorded).status(),200)
    const live=(await (await mobile.request.get('/api/parties')).json()).cards[0]
    assert.deepEqual(live.holes[0].shots[0].point,[47.946,-2.41])
    await mobile.click('#incident')
    const saved=mobile.waitForResponse(r=>r.request().method()==='PUT')
    await mobile.locator('#incidentChoices button').first().click()
    assert.equal((await saved).status(),200)
    const updated=(await (await mobile.request.get('/api/parties')).json()).cards[0]
    assert.equal(updated.holes[0].shots[1].incident,'lost')
  }finally{await browser.close()}
})
