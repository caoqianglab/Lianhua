'use strict';
const $ = id => document.getElementById(id);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
const available = Number.isFinite;
const number = (v,n=3) => available(v) ? v.toFixed(n) : '—';
const signed = (v,n=3) => available(v) ? (v>0?'+':'') + v.toFixed(n) : '—';
const percent = (v,n=1) => available(v) ? (100*v).toFixed(n)+'%' : '—';
const count = v => available(v) ? v.toLocaleString('en-US') : '—';
const prob = v => available(v) ? (v<.001?'&lt;0.001':v.toFixed(3)) : '—';
const pp = v => available(v) ? signed(100*v,1)+' pp' : '—';
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#'+name+'"/></svg>';
const sideNames = {both:'Both',rna:'RNA only',protein:'Protein only',neither:'Neither'};
const colors = {both:'#1d6651',rna:'#bc5839',protein:'#52718d',neither:'#b4bfb5'};
const stats = ['total','n','missingRna','missingProtein','labeled','positive','rho','aucRna','aucProtein','delta','lo','hi','p','q','k','rnaCount','proteinCount','both','retention','jaccard','expected','enrichment','stratExpected','excess','identityP','identityQ','minRetention','maxRetention'];
const state = {
  csv:'', file:'', synthetic:false, fraction:.2, data:null, group:null,
  view:'transfer', side:'all', query:'', page:0, focus:'all', busy:false
};
const models = {deepseek:'deepseek-flash',openai:'gpt-4.1-mini',gemini:'gemini-4-carbon'};
const rowsPerPage = 25;
const unavailable = message => '<div class="empty">'+message+'</div>';
const block = (title,description,contents) =>
  '<article class="sheet"><h2>'+title+'</h2><p>'+description+'</p>'+contents+'</article>';
const readings = (items,layout='readout') =>
  '<dl class="'+layout+'">'+items.map(([k,v])=>'<div'+(layout==='readout'?'':' class="detailLine"')+'><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>';
const options = (id,values,selected) => {
  $(id).replaceChildren(...values.map(value=>new Option(value,value,false,value===selected)));
};
function setBusy(active, message='Analyzing paired measurements…') {
  state.busy=active;
  $('status').hidden=!active;
  $('status').textContent=active?message:'';
  $('main').setAttribute('aria-busy', String(active));
  $$('[data-upload], #example, #cohort, #marker, #fraction, #report, #reset, [data-dialog="assistant"]').forEach(el=>el.disabled=active);
}
async function post(endpoint,body) {
  const response=await fetch(endpoint,{
    method:'POST', headers:{'Content-Type':'application/json','X-Lianhua':'1'}, body:JSON.stringify(body)
  });
  let data;
  try {data=await response.json()} catch {throw Error('The local service returned an unreadable response.')}
  if (!response.ok || data.error) throw Error(data.error || 'The request could not be completed.');
  return data;
}
function errorMessage(message) {
  $('problem').hidden=!message;
  $('problem').textContent=message||'';
  if(message) $('problem').scrollIntoView({block:'nearest'});
}
function showResults(loaded) {
  document.body.classList.toggle('loaded',loaded);
  $('intro').hidden=$('welcome').hidden=loaded;
  $('results').hidden=$('source').hidden=!loaded;
}
function resetFilters() {
  state.page=0;
  state.query='';
  state.side='all';
  state.focus='all';
  $('tooltip').hidden=true;
}
function choice(group) {
  state.group=group;
  resetFilters();
  options('cohort',Array.from(new Set(state.data.groups.map(g=>g.cohort))),group.cohort);
  options('marker',state.data.groups.filter(g=>g.cohort===group.cohort).map(g=>g.marker),group.marker);
  render();
}
function setView(name) {
  state.view=name;
  $('tooltip').hidden=true;
  $$('#views button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===name)));
  $$('.pane').forEach(el=>el.hidden=el.id!==name);
}
function setFraction(value) {
  $('fraction').value=Math.round(value*100);
  $('fractionText').textContent=percent(value,0);
  $('fraction').setAttribute('aria-valuetext',percent(value,0));
}
async function analyze({file=null,example=false,fraction=.2}={}) {
  if(state.busy) return;
  const replace=!!file || example;
  setBusy(true);
  errorMessage('');
  try {
    let source=state.csv;
    if(file){
      if(file.size>8000000)throw Error('Choose a CSV file of 8 MB or less.');
      try {source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
      catch {throw Error('The file could not be read as UTF-8. Save the data as a UTF-8 CSV and try again.')}
    }
    if(example){
      const response=await fetch('/example.csv',{cache:'no-store'});
      if(!response.ok) throw Error('The synthetic example is unavailable.');
      source=await response.text();
    }
    const data=await post('/analyze',{csv:source.replace(/^\uFEFF/,''),fraction});
    if(!Array.isArray(data.groups) || !data.groups.length) throw Error('No cohort and marker combinations were found.');
    const current=state.group;
    if(replace){
      state.file=example?'example.csv':file.name;
      state.synthetic=example;
      setView('transfer');
    }
    Object.assign(state,{data,csv:source,fraction});
    $('filename').textContent=$('filename').title=state.file;
    $('synthetic').hidden=!state.synthetic;
    $('dataSize').textContent=count(data.rows)+' rows · '+count(data.groups.length)+' '+(data.groups.length===1?'group':'groups');
    $('printedFile').textContent='Source file '+state.file+(state.synthetic?' (synthetic)':'')+' · '+$('dataSize').textContent;
    setFraction(fraction);
    showResults(true);
    const chosen=!replace && current && data.groups.find(g=>g.cohort===current.cohort && g.marker===current.marker);
    choice(chosen||data.groups[0]);
    if(replace) window.scrollTo(0,0);
  }catch(error) {
    setFraction(state.fraction);
    errorMessage(error.message+(state.data?' The previous analysis is still displayed.':''));
  }finally{setBusy(false)}
}
function openFile(file) {
  if(file) analyze({file});
  $('uploadFile').value='';
}
$('uploadFile').addEventListener('change',e=>openFile(e.target.files[0]));
$('example').addEventListener('click',()=>analyze({example:true}));
$('reset').addEventListener('click',()=>{
  Object.assign(state,{csv:'',file:'',synthetic:false,group:null,data:null,fraction:.2});
  showResults(false); resetFilters(); errorMessage(''); setFraction(.2);
  $$('.pane, #metrics, #filename, #printedFile, #dataSize, #cohort, #marker, #reportSelection, #tooltip').forEach(el=>el.replaceChildren());
  window.scrollTo(0,0);
});
$('cohort').addEventListener('change',()=>{
  const inCohort=state.data.groups.filter(g=>g.cohort===$('cohort').value);
  choice(inCohort.find(g=>g.marker===state.group.marker)||inCohort[0]);
});
$('marker').addEventListener('change',()=>choice(state.data.groups.find(
  g=>g.cohort===$('cohort').value && g.marker===$('marker').value)));
$('fraction').addEventListener('input',e=>setFraction(+e.target.value/100));
$('fraction').addEventListener('change',e=>analyze({fraction:+e.target.value/100}));
$('report').addEventListener('click',()=>window.print());
let dragDepth=0;
document.addEventListener('dragenter',e=>{
  if(!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();
  if(!state.busy && !document.querySelector('dialog[open]')){dragDepth++;$('drop').hidden=false}
});
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
document.addEventListener('dragleave',()=>{
  dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)$('drop').hidden=true;
});
document.addEventListener('drop',e=>{
  e.preventDefault();dragDepth=0;$('drop').hidden=true;
  if(state.busy||document.querySelector('dialog[open]'))return;
  if(e.dataTransfer.files.length!==1)errorMessage('Choose one CSV file at a time.');
  else openFile(e.dataTransfer.files[0]);
});
function download(name,header,rows) {
  function cell(v) {
    if(v===null || v===undefined) return '';
    if(typeof v==='number') return String(v);
    let text=String(v);
    if(/^[\s\u0000-\u001f]*[=+@\-]|^[\t\r\n]/u.test(text)) text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  }
  const csv=[header.join(','),...rows.map(row=>row.map(cell).join(','))].join('\r\n')+'\r\n';
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function template(){download('lianhua-template.csv',['cohort','id','marker','rna','protein','label'],[])}
$('template').onclick=$('template2').onclick=template;
function exportSummary(){
  const keys=['cohort','marker','fraction',...stats];
  download('lianhua-summary.csv',keys,state.data.groups.map(g=>keys.map(k=>k==='fraction'?state.fraction:g[k])));
}
function exportPoints(){
  const g=state.group;
  download('lianhua-pairs.csv',['cohort','marker','id','rna','protein','label','rnaPercentile','proteinPercentile','fraction','selected'],
    filtered().map(pt=>[g.cohort,g.marker,pt.id,pt.rna,pt.protein,pt.label,pt.x,pt.y,state.fraction,pt.side]));
}
function render() {
  const g=state.group;
  $('reportSelection').textContent=g.cohort+' · '+g.marker+' · Top '+percent(state.fraction,0)+' · '+new Date().toLocaleDateString();
  $('metrics').innerHTML=[
    ['Complete pairs',count(g.n),count(g.total-g.n)+' excluded of '+count(g.total)+' rows'],
    ['RNA patients retained',percent(g.retention),count(g.both)+' of '+count(g.rnaCount)+' also selected by protein'],
    ['Rank correlation',number(g.rho),'Spearman ρ across pairs'],
    ['RNA / protein AUC',number(g.aucRna)+' <em>/</em> '+number(g.aucProtein),count(g.labeled)+' labeled pairs']
  ].map(([title,value,detail])=>'<div><dt>'+title+'</dt><dd>'+value+'<small>'+detail+'</small></dd></div>').join('');
  const details=readings([['RNA selected',count(g.rnaCount)],['Protein selected',count(g.proteinCount)],['Jaccard',percent(g.jaccard)]]);
  const foot='<div class="row chartFoot"><p>Higher ranks indicate larger measurements.</p><button class="link" data-view="patients">Inspect patients '+icon('right')+'</button></div>';
  $('transfer').innerHTML='<div class="group">'+
    block('Paired ranks','Each point represents a patient. Select a legend item to highlight a subset.',scatter(g)+foot)+
    block('Beyond shared pathology','How many RNA-selected patients would also be selected by protein under different matching rules?',identity(g))+
    '</div><div class="group">'+
    block('Cutoff sensitivity','Patient overlap at top fractions from 5% to 50%. Select a point to change the cutoff.',sensitivity(g))+
    block('Selection counts','Top '+percent(state.fraction,0)+' of '+count(g.n)+' complete pairs. Include ties at each boundary.',details+
      '<div class="note">'+(g.n?
        'The nominal list size is <strong>'+count(g.k)+'</strong>. '+count(g.both)+' patients appear in both lists and '+count(g.rnaCount+g.proteinCount-g.both)+' appear in at least one.':
        'There are no complete pairs in this group.')+'</div>'+
      '<p>Jaccard overlap is the shared count divided by the count in either list. Retention uses the RNA list as its denominator.</p>')+'</div>';
  renderPathology(g); renderValidation(); renderPatients();
  setView(state.view);
}
function startChart(w,h,title) {
  return '<svg class="chart" viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="'+esc(title)+'">';
}
function textAt(x,y,content,anchor='middle',className=''){
  return '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" class="'+className+'">'+content+'</text>';
}
function line(x1,y1,x2,y2,name='axis'){
  return '<line x1="'+x1+'" x2="'+x2+'" y1="'+y1+'" y2="'+y2+'" class="'+name+'"/>';
}
function tip(text,keyboard=false) {
  return ' data-tip="'+esc(text)+'" aria-label="'+esc(text)+'"'+(keyboard?' tabindex="0"':'');
}
function mark(name,color,attrs='') {
  return attrs?'<button class="mark" '+attrs+' style="--mark:'+color+'">'+name+'</button>':
    '<span class="mark" style="--mark:'+color+'">'+name+'</span>';
}
function scatter(g) {
  if(!g.n)return unavailable('No complete pairs to rank.');
  const x=v=>65+v*468,y=v=>300-v*276;
  const left=x(1-g.rnaCount/g.n),top=y(1-g.proteinCount/g.n);
  const ticks=[0,.25,.5,.75,1];
  let svg=startChart(560,365,'Percentile rank of RNA versus protein in the selected group');
  svg+='<rect x="'+left+'" y="24" width="'+(533-left)+'" height="276" fill="#bf6541" opacity=".06"/>'+
    '<rect x="65" y="24" width="468" height="'+(top-24)+'" fill="#447389" opacity=".055"/>'+
    '<rect x="'+left+'" y="24" width="'+(533-left)+'" height="'+(top-24)+'" fill="#d4e6da"/>';
  ticks.forEach(t=>{
    svg+=line(x(t),24,x(t),300)+line(65,y(t),533,y(t))+
      textAt(x(t),324,percent(t,0))+textAt(53,y(t)+4,percent(t,0),'end');
  });
  svg+=textAt(299,354,'RNA percentile','middle','axisTitle')+
    '<text transform="translate(15 162) rotate(-90)" text-anchor="middle" class="axisTitle">Protein percentile</text>';
  svg+=line(left,24,left,300,'guide')+line(65,top,533,top,'guide');
  const sizes={both:g.both,rna:g.rnaCount-g.both,protein:g.proteinCount-g.both,neither:g.n-g.rnaCount-g.proteinCount+g.both};
  const cap=4000;
  const pts=g.points.length<=cap?g.points.slice():Array.from({length:cap},(_,i)=>g.points[Math.floor(i*g.points.length/cap)]);
  const order=['neither','protein','rna','both'];
  pts.sort((a,b)=>order.indexOf(a.side)-order.indexOf(b.side));
  const radius=pts.length>1800?1.8:pts.length>500?2.6:pts.length>180?3.2:4.2;
  for(const pt of pts){
    const label=pt.id+' · '+sideNames[pt.side]+'\nRNA '+pt.rna+' ('+percent(pt.x)+')\nProtein '+pt.protein+' ('+percent(pt.y)+')\nPathology '+(pt.label??'unknown');
    svg+='<circle cx="'+x(pt.x).toFixed(2)+'" cy="'+y(pt.y).toFixed(2)+'" r="'+radius+'" fill="'+colors[pt.side]+
      '" data-point="'+pt.side+'" opacity="'+(pt.side==='neither'?.69:.88)+'"'+tip(label,pts.length<35)+'/>';
  }
  const legend='<div class="legend">'+Object.entries(sideNames).map(([side,label])=>
    mark(label+' · '+count(sizes[side]),colors[side],'data-highlight="'+side+'" aria-pressed="false"')).join('')+'</div>';
  return legend+svg+'</svg>'+(g.n>cap?'<p>Showing '+count(cap)+' evenly sampled pairs. All statistics use the full group.</p>':'');
}
function highlight(name) {
  state.focus=state.focus===name?'all':name;
  $$('[data-highlight]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.highlight===state.focus)));
  $$('[data-point]').forEach(p=>{
    p.style.opacity=state.focus==='all'?'':p.dataset.point===state.focus?'1':'.09';
  });
}
function compareBars(rows,title) {
  const x=15,width=398;
  let svg=startChart(430,rows.length*62+32,title);
  const axisY=rows.length*62+5;
  [0,.25,.5,.75,1].forEach(t=>{
    svg+=textAt(x+width*t,axisY+12,percent(t,0));
  });
  rows.forEach(([label,value,color,display],i)=>{
    const y=i*62+6;
    svg+=textAt(x,y+12,label,'start','axisTitle')+textAt(x+width,y+12,display||percent(value),'end','axisTitle');
    svg+='<rect x="'+x+'" y="'+(y+23)+'" width="'+width+'" height="12" rx="3" fill="#edf1eb"/>';
    if(available(value))svg+='<rect x="'+x+'" y="'+(y+23)+'" width="'+value*width+'" height="12" rx="3" fill="'+color+'"/>';
  });
  return svg+'</svg>';
}
function identity(g) {
  if(!available(g.retention))return unavailable('Overlap requires complete RNA and protein pairs.');
  const conditional=available(g.stratExpected);
  const bars=[['Unrestricted chance',g.expected,'#a5b5a8']];
  if(conditional)bars.push(['Within pathology classes',g.stratExpected,'#738fa2']);
  bars.push(['Observed retention',g.retention,colors.both]);
  const chart=compareBars(bars,'Expected and observed retention');
  const fold=available(g.enrichment)?number(g.enrichment,2)+'×':'—';
  if(!conditional)return chart+'<p>Observed retention relative to unrestricted chance is <strong>'+fold+'</strong>.</p>'+
    '<div class="note">The within-class test requires a pathology label for every complete pair, with both positive and negative patients represented. Only unrestricted chance is shown.</div>';
  const bounds=available(g.minRetention)&&available(g.maxRetention)?
    '<div class="note">Keeping both AUCs fixed, reassigning protein measurements within pathology classes allows retention from <strong>'+
    percent(g.minRetention)+' to '+percent(g.maxRetention)+'</strong>.</div>':'';
  return chart+readings([['Excess',pp(g.excess)],['One-sided p',prob(g.identityP)],['Adjusted q',prob(g.identityQ)]])+
    '<p>Observed retention is <strong>'+fold+'</strong> the unrestricted chance rate. Excess is the difference in percentage points from the within-class expectation.</p>'+bounds;
}

function sensitivity(g) {
  if(!g.n || !g.curve?.length)return unavailable('No cutoff estimates available.');
  const x=v=>52+(v-.05)/.45*480, y=v=>190-v*171;
  const points=g.curve.filter(p=>available(p.retention) && available(p.jaccard)).slice();
  if(!points.some(p=>Math.abs(p.fraction-state.fraction)<.0001)){
    points.push({fraction:state.fraction,retention:g.retention,jaccard:g.jaccard});
    points.sort((a,b)=>a.fraction-b.fraction);
  }
  let svg=startChart(560,226,'Retention and Jaccard overlap at different top fractions');
  [0,.25,.5,.75,1].forEach(t=>{svg+=line(52,y(t),532,y(t))+textAt(42,y(t)+4,percent(t,0),'end')});
  for(let i=1;i<=10;i++)svg+=textAt(x(i/20),213,percent(i/20,0));
  svg+=line(x(state.fraction),18,x(state.fraction),190,'guide');
  for(const [field,color] of [['jaccard',colors.rna],['retention',colors.both]]){
    svg+='<polyline fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round" points="'+points.map(p=>x(p.fraction)+','+y(p[field])).join(' ')+'"/>';
    for(const p of points){
      const active=Math.abs(p.fraction-state.fraction)<.0001;
      const label='Top '+percent(p.fraction,0)+'\nRetention '+percent(p.retention)+'\nJaccard '+percent(p.jaccard);
      svg+='<circle cx="'+x(p.fraction)+'" cy="'+y(p[field])+'" r="'+(active?6.5:4.8)+'" stroke="white" stroke-width="1.5" fill="'+color+
        '" role="button" data-cutoff="'+p.fraction+'"'+tip(label,field==='retention')+'/>';
    }
  }
  return '<div class="legend">'+mark('Retention',colors.both)+mark('Jaccard',colors.rna)+'</div>'+svg+'</svg>';
}
function interval(g) {
  if(![g.lo,g.hi,g.delta].every(available))return unavailable('The paired confidence interval is unavailable for this group.');
  const extent=Math.max(.05,Math.ceil(Math.max(Math.abs(g.lo),Math.abs(g.hi))*20)/20);
  const x=v=>215+v/extent*171;
  let svg=startChart(430,133,'Protein minus RNA AUC, paired 95% confidence interval');
  svg+=line(44,86,386,86)+line(215,10,215,87,'guide');
  for(const v of [-extent,-extent/2,0,extent/2,extent])svg+=textAt(x(v),105,v===0?'0':signed(v,3));
  svg+=line(x(g.lo),48,x(g.hi),48,'line')+line(x(g.lo),38,x(g.lo),58,'line')+line(x(g.hi),38,x(g.hi),58,'line');
  svg+='<circle cx="'+x(g.delta)+'" cy="48" r="6" fill="'+colors.both+'"/>';
  svg+=textAt(44,128,'Higher RNA AUC','start')+textAt(386,128,'Higher protein AUC','end');
  return svg+'</svg>';
}
function renderPathology(g) {
  const auc=available(g.aucRna)&&available(g.aucProtein);
  const chart=auc?compareBars([
    ['RNA',g.aucRna,colors.rna,number(g.aucRna)],
    ['Protein',g.aucProtein,colors.protein,number(g.aucProtein)]
  ],'RNA and protein ROC AUC') : unavailable('Both positive and negative labeled pairs are needed to estimate ROC AUC.');
  const statsList=readings([['Positive',count(g.positive)],['Negative',available(g.labeled)&&available(g.positive)?count(g.labeled-g.positive):'—'],['Unlabeled',available(g.labeled)?count(g.n-g.labeled):'—']]);
  const ci=available(g.lo)&&available(g.hi);
  const ciText=ci?'The 95% confidence interval runs from <strong>'+signed(g.lo)+'</strong> to <strong>'+signed(g.hi)+'</strong>. '+
    (g.lo<=0&&g.hi>=0?'It includes zero. This does not establish equivalence.':'It excludes zero. Consider the adjusted q value across groups.'):
    'Inference depends on the available labeled pairs and the variability of their ranks.';
  $('pathology').innerHTML='<div class="group">'+
    block('Pathology discrimination','ROC AUC on the same labeled patients. Higher measurements predict label 1.',chart+statsList+
      '<p>A value of 0.5 represents chance ranking. A value of 1 indicates perfect ranking of positive above negative patients.</p>')+
    block('Paired AUC difference','Protein minus RNA, with a paired DeLong 95% confidence interval.',
      interval(g)+readings([['Difference',signed(g.delta)],['Two-sided p',prob(g.p)],['Adjusted q',prob(g.q)]])+
      '<div class="note">'+ciText+'</div>')+'</div>';
}
function renderValidation() {
  const groups=state.data.groups;
  const total=groups.reduce((s,g)=>s+g.n,0);
  const head=['Cohort','Marker','Pairs / rows','Retention','Excess','Identity q','ρ','RNA AUC','Protein AUC','Δ AUC','AUC q'];
  const top='<div class="row"><div><h2>Across cohorts and markers</h2>'+
    '<p>'+count(groups.length)+' groups · Top '+percent(state.fraction,0)+'. Select a marker to inspect that group.</p></div>'+
    '<button class="button" data-export="summary">'+icon('download')+'Export summary CSV</button></div>';
  let table='<div class="tableWrap" tabindex="0" aria-label="Group results"><table><thead><tr>'+
    head.map((v,i)=>'<th scope="col"'+(i===1?' class="alignLeft"':'')+'>'+v+'</th>').join('')+'</tr></thead><tbody>';
  let checks='<div class="tableWrap" tabindex="0" aria-label="Data validation"><table><thead><tr><th>Cohort</th><th class="alignLeft">Marker</th><th>Input</th><th>Missing RNA</th><th>Missing protein</th><th>Complete</th><th>Unlabeled pairs</th><th>Positive</th><th>Negative</th></tr></thead><tbody>';
  groups.forEach((g,i)=>{
    const first='<tr'+(g===state.group?' class="selected"':'')+'><td>'+esc(g.cohort)+'</td>';
    table+=first+'<td class="alignLeft"><button class="link" data-group="'+i+'">'+esc(g.marker)+'</button></td>'+
      [count(g.n)+' / '+count(g.total),percent(g.retention),pp(g.excess),prob(g.identityQ),number(g.rho),number(g.aucRna),
       number(g.aucProtein),signed(g.delta),prob(g.q)].map(v=>'<td>'+v+'</td>').join('')+'</tr>';
    checks+=first+'<td class="alignLeft">'+esc(g.marker)+'</td>'+
      [g.total,g.missingRna,g.missingProtein,g.n,g.n-g.labeled,g.positive,g.labeled-g.positive].map(v=>'<td>'+count(v)+'</td>').join('')+'</tr>';
  });
  const end='</tbody></table></div>';
  $('validation').innerHTML='<article class="sheet">'+top+table+end+
    '<p>Identity q adjusts the within-pathology overlap test. AUC q adjusts paired DeLong tests. Excess is reported in percentage points. A dash marks unavailable results.</p></article>'+
    block('Data validation',count(total)+' of '+count(state.data.rows)+' rows have both measurements. Missing RNA and protein counts can overlap. Labels are tabulated for complete pairs.',checks+end);
}
function filtered() {
  const q=state.query.toLowerCase();
  return state.group.points.filter(p=>(state.side==='all'||p.side===state.side) && (!q||String(p.id).toLowerCase().includes(q)));
}
function renderPatients() {
  $('patients').innerHTML='<article class="sheet"><h2>Patient list</h2><p>Complete pairs in the current group. Export uses the active filters across all pages.</p>'+
    '<div class="filters"><input type="search" placeholder="Search patient ID" aria-label="Search patient ID" id="search">'+
    '<select id="side" aria-label="Selection status"><option value="all">All pairs</option>'+
    Object.entries(sideNames).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'+
    '<button class="link" data-export="points">'+icon('download')+'Export filtered CSV</button></div><div id="patientRows"></div></article>';
  $('search').value=state.query;$('side').value=state.side;
  $('search').oninput=e=>{state.query=e.target.value;state.page=0;patientRows()};
  $('side').onchange=e=>{state.side=e.target.value;state.page=0;patientRows()};
  patientRows();
}
function patientRows() {
  const pts=filtered(), start=state.page*rowsPerPage;
  let table='<div class="tableWrap" tabindex="0" aria-label="Patient results"><table><thead><tr><th>Patient ID</th><th>RNA</th><th>Protein</th><th>RNA rank</th><th>Protein rank</th><th>Label</th><th>Selection</th></tr></thead><tbody>';
  for(const p of pts.slice(start,start+rowsPerPage)){
    table+='<tr><td>'+esc(p.id)+'</td><td>'+esc(p.rna)+'</td><td>'+esc(p.protein)+'</td><td>'+percent(p.x)+'</td><td>'+percent(p.y)+'</td><td>'+esc(p.label??'—')+
      '</td><td><span class="badge">'+sideNames[p.side]+'</span></td></tr>';
  }
  table+='</tbody></table></div><div class="pageActions row"><span class="sub" role="status">'+count(start+1)+'–'+count(Math.min(start+rowsPerPage,pts.length))+
    ' of '+count(pts.length)+' pairs</span><button class="button" data-page="-1"'+(start?'':' disabled')+'>'+icon('left')+'Previous</button>'+
    '<button class="button" data-page="1"'+(start+rowsPerPage>=pts.length?' disabled':'')+'>Next'+icon('right')+'</button></div>';
  $('patientRows').innerHTML=pts.length?table:unavailable('No complete pairs match this filter.');
  document.querySelector('[data-export="points"]').disabled=!pts.length;
}
function showTip(el,x,y) {
  const t=$('tooltip');
  t.textContent=el.dataset.tip;t.hidden=false;
  t.style.left=Math.max(4,Math.min(x+14,window.innerWidth-t.offsetWidth-12))+'px';
  t.style.top=Math.max(4,Math.min(y+12,window.innerHeight-t.offsetHeight-12))+'px';
}
document.addEventListener('pointermove',e=>{
  if(e.target.dataset?.tip)showTip(e.target,e.clientX,e.clientY);
  else $('tooltip').hidden=true;
});
document.addEventListener('focusin',e=>{
  if(e.target.dataset?.tip){
    const rect=e.target.getBoundingClientRect();showTip(e.target,rect.x,rect.y);
  }else $('tooltip').hidden=true;
});
document.addEventListener('scroll',()=>{$('tooltip').hidden=true},{passive:true});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')$('tooltip').hidden=true;
  if(['Enter',' '].includes(e.key) && e.target.dataset?.cutoff){
    e.preventDefault();analyze({fraction:+e.target.dataset.cutoff});
  }
});
document.addEventListener('click',e=>{
  const el=e.target.closest('button,[data-cutoff]');
  if(!el || el.disabled)return;
  const d=el.dataset;
  if('upload' in d)$('uploadFile').click();
  if(d.dialog){
    if(d.dialog==='assistant')prepareAssistant();
    $(d.dialog).showModal();
  }
  if(d.view){
    if(d.view==='patients'&&state.focus!=='all'){
      state.side=state.focus;state.page=0;state.query='';renderPatients();
    }
    setView(d.view);
    if(el.closest('.pane'))$('views').scrollIntoView({block:'start'});
  }
  if(d.highlight)highlight(d.highlight);
  if(d.cutoff)analyze({fraction:+d.cutoff});
  if(d.export==='summary')exportSummary();
  if(d.export==='points')exportPoints();
  if(d.page){state.page+=+d.page;patientRows();$('patients').scrollIntoView({block:'start'})}
  if(d.group!==undefined){
    setView('transfer');choice(state.data.groups[+d.group]);window.scrollTo(0,0);
  }
});
let assistantVersion=0;
function assistantSummary(){
  const g=state.group;
  if(!g)return {};
  const result={marker:g.marker,fraction:state.fraction};
  for(const key of stats)result[key]=available(g[key])?g[key]:null;
  return result;
}
function prepareAssistant() {
  const ready=!!state.group;
  $('assistantNote').textContent=ready?'Ask about the current marker and cutoff. Review the summary before sending.':
    'Open a CSV or the synthetic example to ask about results. No key is needed for local analysis.';
  $('payload').textContent=ready?JSON.stringify(assistantSummary(),null,2):'';
  $('preview').hidden=!ready;$('preview').open=false;
  $('send').disabled=!ready;
  $('answer').hidden=true;
  $('answer').textContent='';
}
$('provider').onchange=()=>{$('model').value=models[$('provider').value];$('key').value=''};
$('model').value=models[$('provider').value];
$('assistant').addEventListener('close',()=>{
  assistantVersion++;
  $('key').value='';$('question').value='';$('payload').textContent='';$('answer').textContent='';
});
$('ask').onsubmit=async event=>{
  event.preventDefault();
  if(!state.group||$('send').disabled)return;
  const version=assistantVersion;
  $('send').disabled=true;
  $('answer').hidden=false;$('answer').textContent='Waiting for the provider…';
  const body={provider:$('provider').value,key:$('key').value.trim(),model:$('model').value.trim(),
    question:$('question').value.trim(),summary:assistantSummary()};
  $('key').value='';
  try {
    const result=await post('/assistant',body);
    if(version===assistantVersion)$('answer').textContent=result.answer;
  }catch(error){
    if(version===assistantVersion)$('answer').textContent=error.message;
  }finally{
    body.key='';
    if(version===assistantVersion){
      $('send').disabled=false;
      $('answer').scrollIntoView({block:'nearest'});
    }
  }
};

