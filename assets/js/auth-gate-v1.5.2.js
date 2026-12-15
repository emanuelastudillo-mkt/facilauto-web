// The browser receives a single authorized model-year result per request.
(() => {
  const TOKEN_KEY = 'facilauto_session_v1';
  const REFERRAL_KEY = 'facilauto_referral_v1';
  const AUTH_API_BASE = 'https://facilauto-auth.emanuelmkt.workers.dev';
  const QUOTE_API = 'https://facilauto-valuaciones.emanuelmkt.workers.dev';
  const gate = window.FACIL_AUTO_GATE = {ownsConsultationFlow:true,authReady:true};
  const button = document.querySelector('#vehicle-form .calc-submit button[type="submit"]');
  let anonymousRemaining=null;
  let requestInFlight=false;
  let lastAttempt=null;
  let balanceVersion=0;

  function sessionToken() {
    return String(localStorage.getItem(TOKEN_KEY) || '').trim();
  }

  function clearSessionToken() {
    localStorage.removeItem(TOKEN_KEY);
  }

  function returnTo() {
    const params = new URLSearchParams(location.search);

    if (params.get('embed') === '1' && params.get('share_url')) {
      return params.get('share_url');
    }

    const url = new URL(location.href);
    url.searchParams.delete('login_ticket');
    url.searchParams.delete('login');
    return url.toString();
  }

  function referral() {
    const params = new URLSearchParams(location.search);
    const direct = String(params.get('ref') || '').trim();

    if (/^[A-Za-z0-9_-]{6,32}$/.test(direct)) {
      localStorage.setItem(REFERRAL_KEY, direct);
      return direct;
    }

    const stored = String(localStorage.getItem(REFERRAL_KEY) || '').trim();
    return /^[A-Za-z0-9_-]{6,32}$/.test(stored) ? stored : '';
  }

  function login() {
    const ref = referral();
    const target =
      `${AUTH_API_BASE}/auth/google?return_to=${encodeURIComponent(returnTo())}` +
      (ref ? `&ref=${encodeURIComponent(ref)}` : '');

    if (window.top !== window.self) window.top.location.href = target;
    else window.location.href = target;
  }


  function renderBalance(account) {
    if(!button)return;
    const signedIn=Boolean(sessionToken());
    const count=signedIn ? account?.available : anonymousRemaining;
    const note=document.getElementById('quote-limits');
    if(note)note.textContent=signedIn
      ? 'Tu cuenta incluye 10 consultas gratis por mes. Los créditos adicionales se suman a tu saldo.'
      : '2 consultas por IP al mes sin registro. Con tu cuenta tenés 10 gratis al mes.';
    let label='…';
    if(Number.isInteger(count))label=signedIn ? '('+count+')' : count ? count+' GRATIS' : 'INGRESAR';
    button.dataset.empty=count===0?'1':'0';
    button.innerHTML='CALCULAR OPERACIÓN <span>'+label+' →</span>';
    button.setAttribute('aria-label',!signedIn && count===0
      ? 'Ingresar con Google para seguir consultando'
      : 'Calcular operación'+(Number.isInteger(count)?'. Consultas disponibles: '+count:''));
  }

  function publicError(message){
    return Object.assign(new Error(message),{publicMessage:message});
  }

  async function refreshAnonymousStatus(){
    if(sessionToken())return;
    const version=++balanceVersion;
    try{
      const res=await fetch(QUOTE_API+'/api/status',{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!res.ok)return;
      const data=await res.json();
      if(version===balanceVersion && !sessionToken()){
        anonymousRemaining=data.remaining;
        renderBalance();
      }
    }catch{
      // A status lookup is informational. Only the quote endpoint grants access.
    }
  }

  function lockForm(){
    const form=document.querySelector('#vehicle-form');
    const active=[...form.querySelectorAll('input:enabled, select:enabled, button:enabled')];
    form.setAttribute('aria-busy','true');
    active.forEach(control=>control.disabled=true);
    return ()=>{
      active.forEach(control=>control.disabled=false);
      form.removeAttribute('aria-busy');
    };
  }

  async function quote(selection){
    if(requestInFlight)throw publicError('Hay una consulta en curso.');
    const token=sessionToken();
    const fingerprint=JSON.stringify(selection);
    if(!lastAttempt || lastAttempt.fingerprint!==fingerprint || lastAttempt.token!==token){
      lastAttempt={fingerprint,token,id:crypto.randomUUID()};
    }
    const headers={'Content-Type':'application/json',Accept:'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    requestInFlight=true;
    balanceVersion++;
    const unlock=lockForm();
    try{
      const res=await fetch(QUOTE_API+'/api/quote',{
        method:'POST',headers,cache:'no-store',redirect:'error',
        body:JSON.stringify({...selection,requestId:lastAttempt.id}),
        signal:AbortSignal.timeout(22000)
      });
      const data=await res.json();
      if(token!==sessionToken())throw publicError('Tu sesión cambió. Volvé a consultar.');
      if(!token && Number.isInteger(data.remaining)){
        anonymousRemaining=data.remaining;
        renderBalance();
      }
      if(token && data.account){
        window.dispatchEvent(new CustomEvent('facilauto:balance',{detail:data.account}));
        renderBalance(data.account);
      }
      if(res.status===401 || res.status===429){
        if(res.status===401)clearSessionToken();
        setTimeout(login,950);
        throw publicError(res.status===401?'Tu sesión venció. Volvé a ingresar.':'Ya usaste las 2 consultas de esta IP este mes. Ingresá con Google para tener 10 gratis.');
      }
      if(res.status===402)throw publicError('Agotaste tus consultas. Podés ver más opciones en Planes.');
      if(res.status===409)throw publicError('Se actualizó el catálogo. Recargá la página y volvé a elegir la versión.');
      if(res.status===422 || res.status===400)throw publicError('Revisá el vehículo, el año y los datos de la operación. Esta consulta no se descontó.');
      if(!res.ok || !data.quote || !Number.isFinite(data.quote.amountARS))throw new Error('No result');
      lastAttempt=null;
      return data.quote;
    }catch(error){
      if(error.publicMessage)throw error;
      throw publicError('No pudimos confirmar el resultado. Volvé a intentar la misma consulta.');
    }finally{
      unlock();
      requestInFlight=false;
    }
  }

  document.querySelector('[data-auth-entry]')?.addEventListener('click',event=>{
    event.preventDefault();
    login();
  });
  window.addEventListener('storage',event=>{
    if(event.key===TOKEN_KEY || event.key===null){
      lastAttempt=null;
      anonymousRemaining=null;
      document.querySelector('#resultados').hidden=true;
      renderBalance();
      refreshAnonymousStatus();
    }
  });
  Object.assign(gate,{login,quote,refreshAnonymousStatus,renderBalance});
  renderBalance();
  refreshAnonymousStatus();
})();
