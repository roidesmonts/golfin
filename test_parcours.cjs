// Exécuter avec Playwright et Chromium installés et le serveur local sur le port 8181.
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const test = require('node:test')

test('Partie, distance GPS et reprise après coupure', async () => {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({
      viewport:{width:375,height:810},
      geolocation:{latitude:47.9438163,longitude:-2.4116392,accuracy:4},
      permissions:['geolocation']
    })
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    const click = id => page.click('#'+id)
    const text = id => page.textContent('#'+id)
    await page.goto(process.env.PARCOURS_URL || 'http://localhost:8181/')
    await page.fill('input[name=code]', process.env.GOLFIN_PASSWORD)
    await page.click('button.primary')
    await page.waitForSelector('#resultsTab')
    await click('resultsTab')
    await click('courseTab')
    await page.waitForURL('**/parcours')
    await page.waitForSelector('text=GPS ±')
    assert.equal(await text('meters'),'361')
    assert.ok(parseInt(await text('front'))<361 && parseInt(await text('back'))>361)
    assert.deepEqual(await page.locator('#quickClubs button').allTextContents(),['Driver','Fer 5','Fer 8','Sand wedge'])
    for(const [i,par] of [4,4,3,5,4,4,4,3,5].entries()){
      if(i)await click('next')
      assert.equal(await text('par'),'Par '+par)
    }
    await click('rounds')
    await page.selectOption('#template','18')
    await page.click('#create button')
    await click('cardButton')
    await page.locator('#holes button').nth(9).click()
    assert.equal(await text('meters'),'361')
    await context.setOffline(true)
    await page.locator('#quickClubs button').first().click()
    for(const [width,height] of [[390,844],[390,664],[375,612],[320,568]]){
      await page.setViewportSize({width,height})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight &&
        document.documentElement.scrollWidth<=innerWidth && document.querySelector('#endHole').getBoundingClientRect().bottom<=innerHeight),width+'x'+height)
    }
    await click('undo')
    assert.equal(await text('count'),'0 coup')
    await page.locator('#quickClubs button').last().click()
    await context.setOffline(false)
    await page.reload()
    assert.equal(await text('hole'),'Trou 10')
    assert.equal(await text('count'),'1 coup · Sand wedge')
    await click('endHole')
    await click('morePutt')
    await click('morePutt')
    await click('morePenalty')
    await click('confirmEnd')
    assert.equal(await text('hole'),'Trou 11')
    await click('prev')
    await click('endHole')
    await click('confirmEnd')
    await click('cardButton')
    assert.equal(await text('score'),'4 coups · Par')
    await page.click('#scorecard .close')
    await click('statsTab')
    await page.waitForSelector('#clubStats strong')
    assert.match(await text('clubStats'),/Putter2 coups/)
    await click('general')
    await page.goto('http://localhost:8181/')
    await page.waitForSelector('#generalPanel')
  }finally{await browser.close()}
})
