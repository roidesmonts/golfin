// L'écran est propre au navigateur. Les cartes synchronisées peuvent évoluer
// sur un autre appareil sans déplacer l'utilisateur pendant sa lecture.
const resume = (() => {
  if(document.body.dataset.screen==='stats')history.replaceState(null,'','/stats')
  const section = location.pathname==='/stats' ? 'stats' :
    document.body.dataset.screen==='course' ? 'course' : 'training'
  function markSection(){
    localStorage.setItem('golfin.last',section)
    document.cookie='golfin_view='+section+'; Path=/; Max-Age=7776000; SameSite=Lax; Secure'
  }
  const key = 'golfin.screen.' + section
  let state = {}
  let redirect = false
  try {
    const last=localStorage.getItem('golfin.last')
    redirect = location.pathname==='/' && !location.hash && section==='training' &&
      ['course','stats'].includes(last)
    if(redirect)location.replace(last==='stats'?'/stats':'/parcours')
    else{
      if(location.pathname==='/' && section==='course')history.replaceState(null,'','/parcours')
      markSection()
      state = JSON.parse(localStorage.getItem(key)) || {}
    }
  } catch { /* L'application reste utilisable sans état de reprise. */ }

  function track(snapshot) {
    history.scrollRestoration = 'manual'
    function save() {
      if (document.hidden) return
      const dialog = document.querySelector('dialog[open]')
      const view = {...snapshot(), y:scrollY, dialog:dialog?.id, top:dialog?.scrollTop}
      try {
        localStorage.setItem(key, JSON.stringify(view))
        if(localStorage.getItem('golfin.last')!==section)markSection()
      } catch {
        document.getElementById('error').textContent = 'Reprise indisponible. Vérifie le stockage du navigateur.'
      }
    }
    // Ne pas dépendre de pagehide, qui peut manquer lors d'un arrêt sur iOS.
    for (const event of ['click','input','change','submit','focusin'])
      document.addEventListener(event, save)
    for (const event of ['close','toggle'])
      document.addEventListener(event, save, true)
    let timer
    document.addEventListener('scroll', () => {
      clearTimeout(timer)
      timer = setTimeout(save, 120)
    }, true)
    window.addEventListener('pageshow', event => { if (event.persisted) save() })
    window.addEventListener('focus', save)
    document.addEventListener('visibilitychange', save)
    const dialog = document.querySelector('dialog[open]')
    window.scrollTo(0, section==='course'?0:state.y || 0)
    if (dialog && dialog.id === state.dialog) dialog.scrollTop = state.top || 0
    save()
    return save
  }
  return {state, redirect, track}
})()
