// La déconnexion ferme aussi les autres onglets sans effacer les séances.
async function checkSession(){
  try {
    const response=await fetch('/session',{cache:'no-store'})
    if(response.status===401)location.replace('/login?next='+location.pathname)
  } catch {
    // Une coupure de réseau ne doit pas interrompre une partie en cours.
  }
}
window.addEventListener('pageshow', event=>{if(event.persisted)checkSession()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession()})
window.addEventListener('storage',event=>{if(event.key==='golfin.logout')checkSession()})
document.querySelector('.logout').onsubmit=async event=>{
  event.preventDefault()
  try {
    const response=await fetch('/logout',{method:'POST'})
    if(!response.ok && response.status!==401)throw Error()
    localStorage.setItem('golfin.logout',String(Date.now()))
    location.replace('/login')
  } catch {
    alert('Déconnexion impossible. Vérifie ta connexion et réessaie.')
  }
}
