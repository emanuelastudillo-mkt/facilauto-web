const $=s=>document.querySelector(s);
let config, catalogData, vehicleSearchIndex;
const catalogById=new Map();
const fmtARS=n=>Number.isFinite(n)?new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(n):'—';
const fmtUSD=n=>Number.isFinite(n)?new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD',currencyDisplay:'narrowSymbol',maximumFractionDigits:0}).format(n).replace('$','US$ '):'—';
const fmtPct=n=>Number.isFinite(n)?`${n.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})}%`:'—';
function uniqueSorted(a){
  return [...new Set(a)].sort((x,y)=>{
    const xn=Number(x),yn=Number(y);
    if(Number.isFinite(xn)&&Number.isFinite(yn))return xn-yn;
    return String(x).localeCompare(String(y),'es',{numeric:true});
  });
}
function escapeHtml(s=''){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
function setOptions(el,items,placeholder){el.innerHTML=`<option value="">${placeholder}</option>`+items.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');el.disabled=!items.length;}
async function fetchJson(path,label){
  let response;
  try{
    // Revalidar permite reutilizar los archivos que no cambiaron entre visitas.
    response=await fetch(new URL(path,document.baseURI),{cache:'no-cache',headers:{'Accept':'application/json'}});
  }catch(err){
    throw new Error(`No se pudo conectar con ${label} (${path}). ${err.message||''}`.trim());
  }
  if(!response.ok)throw new Error(`${label}: ${path} respondió HTTP ${response.status}.`);
  const type=response.headers.get('content-type')||'';
  try{
    const text=await response.text();
    if(!text.trim())throw new Error('archivo vacío');
    return JSON.parse(text);
  }catch(err){
    throw new Error(`${label}: ${path} no contiene JSON válido. ${err.message||''}`.trim());
  }
}

function showLoadError(err){
  console.error(err);
  const brand=$('#brand');
  if(brand){brand.innerHTML='<option value="">Error al cargar marcas</option>';brand.disabled=true;}
  ['#model','#variant','#year'].forEach(id=>{const el=$(id);if(el)el.disabled=true;});
  const status=$('#data-status');
  if(!status)return;
  const local=location.protocol==='file:';
  status.dataset.state='error';
  status.textContent=local
    ? 'FACIL AUTO necesita ejecutarse desde HTTP/HTTPS. Abrí la carpeta con un servidor local o desde tu hosting.'
    : `Error de datos: ${err.message||'no se pudieron cargar las fuentes.'}`;
}

async function loadData(){
  if(location.protocol==='file:')throw new Error('La página fue abierta con file:// y el navegador bloquea los archivos JSON.');
  [catalogData,config]=await Promise.all([
    fetchJson('data/catalog.json','modelos disponibles'),
    fetchJson('data/config.json','parámetros de la operación')
  ]);
  if(!catalogData.generated_at || !Array.isArray(catalogData.entries))throw new Error('No se pudo leer el catálogo de modelos.');
  const publicCatalogEntries=catalogData.entries.filter(entry=>entry.public!==false);
  vehicleSearchIndex=window.FACIL_AUTO_SEARCH.buildIndex(publicCatalogEntries);
  for(const entry of publicCatalogEntries)catalogById.set(entry.id,entry);

  setOptions($('#brand'),uniqueSorted(publicCatalogEntries.map(entry=>entry.brand)),'Elegí una marca');
  $('#fx-rate').value=config.exchange_rate_ars_per_usd||'';
  const publicCount=Number(catalogData.stats.public_entries)||publicCatalogEntries.length;
  $('#data-status').textContent=`${publicCount.toLocaleString('es-AR')} versiones de autos y utilitarios listas para cotizar`;
  $('#source-market-date').textContent=$('#hero-market-date').textContent=catalogData.market_report;
  $('#source-dnrpa-date').textContent=$('#hero-dnrpa-date').textContent=catalogData.dnrpa_valid_from;
  $('#source-rates-date').textContent='Actualizable';
  $('#hero-rates-count').textContent=catalogData.rate_count+' alternativas';
  window.FACIL_AUTO_PICKER_DATA=vehicleSearchIndex;
  $('#vehicle-form').dataset.catalogRevision=catalogData.generated_at || '';
  window.dispatchEvent?.(new CustomEvent('facilauto:catalog-ready'));
}

$('#brand').addEventListener('change',()=>{
  const groups=(vehicleSearchIndex?.groups||[]).filter(g=>g.brand===$('#brand').value);
  const select=$('#model');
  select.innerHTML='<option value="">Elegí un modelo</option>'+groups.sort((a,b)=>a.label.localeCompare(b.label,'es',{numeric:true})).map(g=>`<option value="${escapeHtml(g.model)}">${escapeHtml(g.label)}</option>`).join('');select.disabled=!groups.length;
  setOptions($('#variant'),[],'Primero elegí el año');setOptions($('#year'),[],'Primero elegí el modelo');updateCoverageNote();
});
$('#model').addEventListener('change',()=>{
  const group=currentModelGroup();
  const years=group?.years||[];
  const el=$('#year');el.innerHTML='<option value="">Elegí el año</option>'+years.map(y=>`<option value="${y}">${y==='0km'?'0 km':y}</option>`).join('');el.disabled=!years.length;
  setOptions($('#variant'),[],'Primero elegí el año');updateCoverageNote();
});
$('#variant').addEventListener('change',()=>{
  updateCoverageNote();
});
$('#year').addEventListener('change',()=>{refreshVersions();updateCoverageNote();});

function currentModelGroup(){
  return vehicleSearchIndex?.byId.get(window.FACIL_AUTO_SEARCH.familyKey($('#brand').value,$('#model').value))||null;
}
function refreshVersions(){
  const previous=$('#variant').value;
  const entries=window.FACIL_AUTO_SEARCH.versions(currentModelGroup(),$('#year').value);
  setVariantOptions(entries);
  if(entries.some(e=>e.id===previous))$('#variant').value=previous;
  else if(entries.length===1)$('#variant').value=entries[0].id;
}

function setVariantOptions(entries){
  const el=$('#variant');
  if(!entries.length){setOptions(el,[],'Sin versiones');return;}
  const sorted=entries;
  let html='<option value="">Elegí una versión</option>';
  html+=`<optgroup label="Versiones disponibles">${sorted.map(e=>`<option value="${e.id}">${escapeHtml(window.FACIL_AUTO_SEARCH.versionLabel(e))}</option>`).join('')}</optgroup>`;
  el.innerHTML=html;el.disabled=false;
}
function currentEntry(){
  const entry=catalogById.get($('#variant').value)||null;
  if(!entry)return null;
  if(entry.brand!==$('#brand').value)return null;
  if(!currentModelGroup()?.entries.some(e=>e.id===entry.id))return null;
  return entry;
}
function setCalculationStatus(message,state='error'){
  const status=$('#data-status');
  if(!status)return;
  status.dataset.state=state;
  status.textContent=message;
}
function resetInvalidVehicleSelection(){
  refreshVersions();
}
function validatedSelection(){
  const brand=$('#brand').value;
  const model=$('#model').value;
  const variantId=$('#variant').value;
  const year=$('#year').value;

  if(!brand)return {ok:false,message:'Elegí una marca para continuar.'};
  if(!model)return {ok:false,message:'Elegí un modelo para continuar.'};
  if(!year)return {ok:false,message:'Elegí el año de tu vehículo para continuar.'};

  const entry=catalogById.get(variantId)||null;

  if(!entry||entry.brand!==brand||!currentModelGroup()?.entries.some(e=>e.id===entry.id)){
    return {
      ok:false,
      repair:true,
      message:'Elegí la versión de tu vehículo para continuar.'
    };
  }

  if(!year||!(entry.years||[]).includes(year)){
    return {
      ok:false,
      message:'Elegí un año disponible para esta versión.'
    };
  }

  return {ok:true,entry,year};
}
function updateCoverageNote(){
  const el=$('#catalog-coverage');if(!el)return;const e=currentEntry();
  if(!e){el.textContent=$('#year').value?'Elegí la versión que figura en la documentación de tu vehículo.':'Buscá tu modelo y elegí el año para ver las versiones compatibles.';el.dataset.tone='neutral';return;}
  const hasM=e.hasMarket,hasD=e.hasRegistry;
  if(hasM&&hasD){el.textContent='Cobertura combinada: referencia de mercado + coincidencia DNRPA.';el.dataset.tone='good';}
  else if(hasM){el.textContent='Disponible en la guía de mercado. DNRPA se buscará automáticamente al calcular.';el.dataset.tone='neutral';}
  else{el.textContent='Versión incorporada desde DNRPA. Si falta precio de mercado exacto, se estimará con referencias cercanas.';el.dataset.tone='estimate';}
}

function mileageFactor(year,km){
  if(!km||year==='0km')return 1;
  const mileage=Math.max(0,Number(km)||0);
  const normal=Math.max(1,Number(config.market.km_curve_normal_km)||100000);
  const maxKm=Math.max(normal+1,Number(config.market.km_curve_max_km)||400000);
  const lowBonus=Math.max(0,Number(config.market.km_curve_low_km_bonus)??0.04);
  const maxPenalty=Math.max(0,Math.min(.6,Number(config.market.km_curve_max_penalty)??0.30));
  const curve=Math.max(.1,Number(config.market.km_curve_exponent)||1.4);

  // 0–100.000 km: conserva el valor normal de usado. Solo reconoce, de forma suave,
  // unidades excepcionalmente poco caminadas (máximo +4% a kilometraje cero).
  if(mileage<=normal){
    const t=1-(mileage/normal);
    return 1+(lowBonus*t*t);
  }

  // 100.000–400.000 km: depreciación progresiva/exponencial hasta un máximo del 30%.
  const t=Math.min(1,(mileage-normal)/(maxKm-normal));
  const expNorm=(Math.exp(curve*t)-1)/(Math.exp(curve)-1);
  return 1-(maxPenalty*expNorm);
}
function literalMarketValue(price){return price.currency==='USD'?fmtUSD(price.amount):fmtARS(price.amount);}
function compactARS(value){
  if(!Number.isFinite(value))return 'Sin dato';
  if(Math.abs(value)>=1000000)return `$${(value/1000000).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} M`;
  return fmtARS(value);
}
function shortHistoryLabel(period){
  const [year,month]=String(period.key).split('-').map(Number);
  if(!year||!month)return period.label||period.key;
  // El día 15 evita que UTC se convierta en el mes anterior en zonas horarias negativas.
  const label=new Intl.DateTimeFormat('es-AR',{month:'short'}).format(new Date(Date.UTC(year,month-1,15)));
  return `${label.replace('.','')} ${String(year).slice(-2)}`;
}
function renderVehicleHistory(history,factor,expectedCurrency){
  const panel=$('#vehicle-history-panel'),svg=$('#vehicle-history-chart'),periodsEl=$('#vehicle-history-periods');
  if(!panel||!svg||!periodsEl)return;
  const periods=history;
  const currentKey=periods.at(-1).key;
  const points=periods.map((period,index)=>({
    period,index,kind:period.kind,basisCount:period.basisCount,
    value:Number.isFinite(period.value)?period.value*factor:NaN
  }));
  const available=points.filter(point=>Number.isFinite(point.value));
  panel.hidden=false;

  const width=680,height=116,padX=28,padY=14;
  const values=available.map(point=>point.value);
  let min=Math.min(...values),max=Math.max(...values);
  if(!Number.isFinite(min)||!Number.isFinite(max)){min=0;max=1;}
  if(min===max){const spread=Math.max(1,min*.03);min-=spread;max+=spread;}
  else{const spread=(max-min)*.18;min-=spread;max+=spread;}
  const x=index=>periods.length<=1?width/2:padX+index*((width-padX*2)/(periods.length-1));
  const y=value=>padY+(max-value)*(height-padY*2)/(max-min);
  const path=available.map((point,index)=>`${index?'L':'M'} ${x(point.index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(' ');
  const grid=[.2,.5,.8].map(position=>`<line class="history-grid" x1="${padX}" y1="${(padY+(height-padY*2)*position).toFixed(1)}" x2="${width-padX}" y2="${(padY+(height-padY*2)*position).toFixed(1)}"></line>`).join('');
  const marks=available.map(point=>`<circle class="history-point${point.period.key===currentKey?' is-current':''}" cx="${x(point.index).toFixed(1)}" cy="${y(point.value).toFixed(1)}" r="6"></circle>`).join('');
  svg.innerHTML=`${grid}${available.length>1?`<path class="history-line" d="${path}"></path>`:''}${marks}`;
  svg.setAttribute('aria-label',available.length>1
    ? `Evolución de ${available.map(point=>`${point.period.label}: ${fmtARS(point.value)}`).join(', ')}`
    : 'Todavía no hay suficientes meses comparables para dibujar una evolución.');

  const kindLabel=point=>point.kind==='direct'?'Misma versión':point.kind==='comparable'?`${point.basisCount} comparables`:point.kind==='current-estimate'?'Estimación actual':'Sin referencia comparable';
  periodsEl.innerHTML=points.map(point=>`<div class="vehicle-history-period${point.period.key===currentKey?' is-current':''}"><span>${escapeHtml(shortHistoryLabel(point.period))}${point.period.key===currentKey?' · actual':''}</span><strong>${escapeHtml(compactARS(point.value))}</strong><small>${escapeHtml(kindLabel(point))}</small></div>`).join('');

  const first=available[0],last=available[available.length-1],change=$('#vehicle-history-change');
  change.classList.remove('is-up','is-down');
  if(available.length>1&&first.value>0){
    const pct=(last.value-first.value)/first.value*100;
    change.textContent=`${pct>=0?'+':''}${pct.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})}% desde ${shortHistoryLabel(first.period)}`;
    change.classList.add(pct>=0?'is-up':'is-down');
  }else change.textContent='Historial en formación';

  const directCount=points.filter(point=>point.kind==='direct').length;
  $('#vehicle-history-note').textContent=available.length>1
    ? `Valores mensuales comparables ajustados al kilometraje ingresado${expectedCurrency?'; se comparan referencias en la misma moneda de origen':''}. ${directCount} período${directCount===1?'':'s'} con coincidencia de la misma versión; la cotización principal siempre usa el último mes disponible.`
    : 'La serie comenzó a guardarse en agosto de 2026. Este vehículo todavía no tiene dos meses comparables; la cotización actual no se completa con datos inventados.';
}

function monthlyPayment(principal,months,rate){if(principal<=0)return 0;if(rate<=0)return principal/months;const p=Math.pow(1+rate,months);return principal*rate*p/(p-1);}
function financeOffers(principal,months,products){return products.map(p=>{const cftMonthly=Math.pow(1+p.cft_tea/100,1/12)-1,tnaMonthly=p.tna/100/12,payment=monthlyPayment(principal,months,tnaMonthly),cftReferencePayment=monthlyPayment(principal,months,cftMonthly);return {...p,payment,cftReferencePayment,total:payment*months,cftReferenceTotal:cftReferencePayment*months};}).sort((a,b)=>a.cft_tea-b.cft_tea||a.payment-b.payment);}
function renderBanks(offers,months){const list=$('#bank-list');if(!offers.length){list.innerHTML='<div class="bank-row"><div class="bank-name"><b>Sin alternativas para este plazo</b><span>Actualizá la base de tasas o elegí otro plazo.</span></div></div>';return;}list.innerHTML=offers.slice(0,6).map((o,i)=>`<div class="bank-row"><div class="bank-name"><b>${escapeHtml(o.bank)}${i===0?'<span class="best-tag">MENOR CFT</span>':''}</b><span>${escapeHtml(o.product)}${o.requires_client?' · requiere cliente':''}</span></div><div class="bank-cell"><b>${fmtPct(o.tna)}</b></div><div class="bank-cell"><b>${fmtPct(o.cft_tea)}</b></div><div class="bank-cell bank-total"><b>${fmtARS(o.total)}</b></div><div class="bank-cell bank-payment"><b>${fmtARS(o.payment)}</b></div></div>`).join('');}

function opportunityState(price,guide){
  if(!price||!guide)return null;
  const offset=Number(config.opportunity?.market_offset_percent??15);
  const rawPct=(price-guide)/guide*100;
  // La lectura de oportunidad usa un corrimiento comercial sobre la guía, sin modificar la valuación mostrada.
  // Con offset=15, un precio idéntico al valor guía se presenta como -15% en la lectura.
  const pct=rawPct-offset,abs=Math.abs(pct),commercialReference=guide*(1+offset/100),difference=price-commercialReference;
  const strong=Number(config.opportunity?.strong_below_percent??-15),good=Number(config.opportunity?.good_below_percent??-7),band=Number(config.opportunity?.market_band_percent??7),high=Number(config.opportunity?.high_above_percent??15);
  let rating,klass;
  if(pct<=strong){rating='Oportunidad fuerte';klass='is-good';}
  else if(pct<=good){rating='Buena oportunidad';klass='is-good';}
  else if(pct<band){rating='En precio de mercado';klass='is-neutral';}
  else if(pct<high){rating='Precio exigente';klass='is-bad';}
  else{rating='Muy por encima del mercado';klass='is-bad';}
  return {pct,abs,rawPct,offset,commercialReference,difference,rating,klass};
}
function renderOpportunity(op,hasEnteredPrice){
  const panel=$('#opportunity-panel');panel.classList.remove('is-good','is-bad','is-neutral');
  if(!hasEnteredPrice||!op){
    const offset=Number(config.opportunity?.market_offset_percent??15);
    $('#opportunity-rating').textContent='Ingresá un precio para comparar';$('#opportunity-pct').textContent='—';$('#opportunity-direction').textContent='vs. mercado ajustado';
    $('#opportunity-text').textContent=`La lectura aplica un margen comercial de ${offset.toLocaleString('es-AR')}% sobre la guía sin modificar el valor de valuación.`;
    $('#opportunity-marker').style.left='50%';return;
  }
  panel.classList.add(op.klass);$('#opportunity-rating').textContent=op.rating;$('#opportunity-pct').textContent=`${op.abs.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})}%`;
  $('#opportunity-direction').textContent=op.pct<0?'debajo del mercado ajustado':op.pct>0?'arriba del mercado ajustado':'en mercado ajustado';
  $('#opportunity-text').textContent=`Lectura ajustada ${op.offset.toLocaleString('es-AR')} p.p. sobre la guía. La referencia comercial equivale a ${fmtARS(op.commercialReference)} y la diferencia monetaria es ${fmtARS(Math.abs(op.difference))} ${op.difference<=0?'a favor del comprador':'por encima de esa referencia'}.`;
  const clamped=Math.max(-20,Math.min(20,op.pct));$('#opportunity-marker').style.left=`${((clamped+20)/40)*100}%`;
}

$('#vehicle-form').addEventListener('invalid',e=>{
  const field=e.target;
  const label=field?.closest('label')?.querySelector('span')?.textContent?.trim()||'los datos obligatorios';
  setCalculationStatus(`Revisá ${label.toLowerCase()} antes de calcular.`);
},true);

let quoteInProgress=false;
$('#vehicle-form').addEventListener('submit',async e=>{
  e.preventDefault();
  if(quoteInProgress)return;
  quoteInProgress=true;

  try{
    const resultSection=$('#resultados');
    if(resultSection)resultSection.hidden=true;

    const selection=validatedSelection();

    if(!selection.ok){
      if(selection.repair)resetInvalidVehicleSelection();
      setCalculationStatus(selection.message);
      return;
    }

    const {entry,year}=selection;
    const km=Number($('#km').value)||0,fx=Number($('#fx-rate').value)||config.exchange_rate_ars_per_usd;
    const months=Number($('#term').value);
    const gate=window.FACIL_AUTO_GATE;
    if(!gate?.quote){
      setCalculationStatus('El servicio de consultas no está disponible. Recargá la página.');
      return;
    }
    setCalculationStatus('Consultando la valuación…','loading');
    const mestimate=await gate.quote({id:entry.id,year,fx,months,revision:catalogData.generated_at});
    const dmatch=mestimate.registry;
    const ratesData=mestimate.financing;

  const factor=mileageFactor(year,km),guideARS=mestimate.amountARS,adjustedARS=guideARS*factor,adjustedUSD=adjustedARS/fx;
  const buyARS=adjustedARS*config.market.purchase_factor,saleARS=adjustedARS*config.market.sale_factor;
  const typedPrice=Number($('#operation-price').value)||0,hasEnteredPrice=typedPrice>0,operationPrice=hasEnteredPrice?typedPrice:adjustedARS;
  const defaultDown=operationPrice*config.financing.default_down_payment_percent,down=Math.min(operationPrice,Number($('#down-payment').value)||defaultDown),principal=Math.max(0,operationPrice-down),offers=financeOffers(principal,months,ratesData.products),bestOffer=offers[0]||null;
  const opp=opportunityState(hasEnteredPrice?typedPrice:null,adjustedARS);renderOpportunity(opp,hasEnteredPrice);

  const drow=dmatch,dval=dmatch?.value,registryFee=Number.isFinite(dval)?dval*config.transfer.registry_percent:0,juris=$('#jurisdiction').value,buyer=$('#buyer-type').value,stampRate=juris==='pba'?(buyer==='habitualist'?config.transfer.pba_stamp_habitualist_percent:config.transfer.pba_stamp_particular_percent):0,stampBase=Number.isFinite(dval)?Math.max(dval,operationPrice):operationPrice,stampFee=stampBase*stampRate,fixed=Number(config.transfer.fixed_fees_ars)||0,transferTotal=registryFee+stampFee+fixed,cashClose=operationPrice+transferTotal,financeClose=down+(bestOffer?bestOffer.total:principal)+transferTotal;

  $('#result-unit').textContent=`${entry.brand} ${entry.model} · ${entry.variant} · ${year==='0km'?'0 km':year}${km?` · ${km.toLocaleString('es-AR')} km`:''}`;
  $('#market-value').textContent=fmtARS(adjustedARS);const factorPct=(factor-1)*100;$('#market-adjustment').textContent=factor===1?`Equivale a ${fmtUSD(adjustedUSD)} al dólar configurado`:`${factorPct>0?'+':''}${factorPct.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})}% por kilometraje · ${fmtUSD(adjustedUSD)}`;
  if(mestimate.exactPrice){$('#market-pdf-value').textContent=literalMarketValue(mestimate.exactPrice);$('#market-pdf-unit').textContent='Según datos oficiales y relevamientos.';}else{$('#market-pdf-value').textContent='Sin valor exacto';$('#market-pdf-unit').textContent='Se usa una estimación, no una cifra literal del PDF';}
  $('#market-confidence').textContent=mestimate.confidence;$('#market-method').textContent=mestimate.method;$('#buy-value').textContent=fmtARS(buyARS);$('#sale-value').textContent=fmtARS(saleARS);
  $('#market-source').textContent='Datos oficiales + relevamientos del mercado automotor.';
  renderVehicleHistory(mestimate.history,factor,mestimate.exactPrice?.currency);

  $('#dnrpa-value').textContent=Number.isFinite(dval)?fmtARS(dval):year==='0km'?'No aplica a 0 km':'Sin referencia';
  const dstate=dmatch?(dmatch.kind==='exact'?'Exacta':dmatch.kind==='interpolated'?'Estimada entre años':dmatch.kind==='extrapolated'?'Proyectada desde año cercano':'Aproximada'):'Sin coincidencia';
  $('#dnrpa-status').textContent=dstate;
  $('#dnrpa-match').textContent=drow?`${drow.model} · coincidencia ${Math.max(0,Math.min(99,Math.round(dmatch.score*100)))}%${dmatch.kind!=='exact'?' · valor estimado':''}`:year==='0km'?'Consultar alta / patentamiento':'No se encontró versión oficial equivalente';
  $('#registry-fee').textContent=Number.isFinite(dval)?fmtARS(registryFee):'—';$('#stamp-fee').textContent=stampRate?fmtARS(stampFee):'No modelado';$('#fixed-fees').textContent=fmtARS(fixed);$('#transfer-total').textContent=fmtARS(transferTotal);$('#dnrpa-source').textContent='Datos oficiales vigentes.';

  $('#loan-amount').textContent=fmtARS(principal);renderBanks(offers,months);$('#finance-source').textContent=`${ratesData.source} · actualización ${ratesData.updated_at}. ${ratesData.calculation_note}`;$('#cash-close').textContent=fmtARS(cashClose);$('#finance-close').textContent=fmtARS(financeClose);$('#finance-close-bank').textContent=bestOffer?`${bestOffer.bank} · ${months} cuotas de ${fmtARS(bestOffer.payment)}`:'Sin financiación seleccionable';$('#operation-used').textContent=hasEnteredPrice?fmtARS(operationPrice):`${fmtARS(operationPrice)} · referencia estimada`;

  if(resultSection)resultSection.hidden=false;
  setCalculationStatus('Consulta calculada con los datos más recientes.','ready');
  $('#resultados').scrollIntoView({behavior:'smooth',block:'start'});
  }catch(err){
    setCalculationStatus(err.publicMessage || 'No se pudo completar la consulta. Volvé a intentar.');
  }finally{
    quoteInProgress=false;
  }
});

loadData().catch(showLoadError);
