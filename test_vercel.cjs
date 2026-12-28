// Exécuter avec VERCEL=1 uvicorn main:app --port 8181 et Playwright.
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const test = require('node:test')

test('Impact simulé, analyse FastAPI, sauvegarde navigateur et réécoute',async()=>{
  const browser=await chromium.launch()
  try {
    const page=await browser.newPage()
    page.setDefaultTimeout(10000)
    // Injecter une brève impulsion après la phase de préparation du microphone.
    await page.addInitScript(()=>{
      navigator.mediaDevices.getUserMedia=async()=>{
        const ctx=new AudioContext()
        const sink=ctx.createMediaStreamDestination()
        const source=ctx.createBufferSource()
        source.buffer=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
        const samples=source.buffer.getChannelData(0)
        for(let i=0;i<1200;i++)samples[Math.round(1.5*ctx.sampleRate)+i]=
          .6*Math.sin(2*Math.PI*9000*i/ctx.sampleRate)*Math.exp(-i/120)
        source.connect(sink)
        source.start()
        return sink.stream
      }
    })
    await page.goto(process.env.PARCOURS_URL || 'http://localhost:8181/')
    await page.fill('input[name=code]', process.env.GOLFIN_PASSWORD)
    await page.click('button.primary')
    await page.waitForSelector('#resultsTab')
    await page.click('#action')
    await page.waitForSelector('#review')
    await page.reload()
    await page.waitForSelector('#review')
    assert.ok(await page.locator('#audio').getAttribute('src'))
    const result=page.waitForResponse(r=>r.request().method()==='POST')
    await page.locator('#answers button').first().click()
    const response=await result
    assert.equal(response.status(),200)
    const row=await response.json()
    assert.equal(row.prediction,'ball')
    await page.waitForSelector('#saved:text("dans ce navigateur")')
    const wav=await page.request.get(response.url()+'.wav')
    assert.equal(wav.status(),404)
    await page.reload()
    await page.waitForSelector('#status:text("Verdict expérimental")')
    await page.click('#resultsTab')
    await page.click('#history summary')
    await page.waitForSelector('#history audio[src^="blob:"]')
    const duration=await page.locator('#history audio').evaluate(async audio=>{
      await audio.play()
      return audio.duration
    })
    assert.ok(Math.abs(duration-1)<0.01)
    await page.click('#courseTab')
    await page.click('a.mode')
    await page.waitForSelector('#history summary')
    assert.equal(await page.locator('#history summary').count(),1)
  } finally {
    await browser.close()
  }
})
