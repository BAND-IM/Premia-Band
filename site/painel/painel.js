'use strict';
{
/* Painel Premia BAND: lê os JSONs de ../api/v1/. O que cada arquivo traz está no README. */
const LOGO=document.querySelector('header .lc').src,API='../api/v1/',cacheApi=new Map();
const ler=n=>{if(!cacheApi.has(n)){const p=fetch(API+n,{cache:'no-cache'}).then(x=>{if(!x.ok)throw new Error(`${n}: HTTP ${x.status}`);return x.json()});p.catch(()=>cacheApi.delete(n));cacheApi.set(n,p)}return cacheApi.get(n)};
/* todo texto vindo da API passa por aqui antes de virar HTML */
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
/* CONFIGURAÇÃO: faixas de cor do % da meta e o limite de "falta pouco"; os dias úteis vêm do calendário da API */
const CFG={faixas:[{min:100,inc:true,paga:100},{min:95,inc:false,paga:70},{min:90,inc:true,paga:50}],quase:3};
const DIAS=['Segunda','Terça','Quarta','Quinta','Sexta'],SIGLA=['Seg','Ter','Qua','Qui','Sex'];
const agora=new Date(),HOJE=agora.getDay()>=1&&agora.getDay()<=5?agora.getDay()-1:-1;
const isoLocal=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dataBR=t=>t.slice(0,10).split('-').reverse().join('/'),mesBR=m=>{const t=new Date(m+'-15T12:00').toLocaleDateString('pt-BR',{month:'long'});return t[0].toUpperCase()+t.slice(1)+'/'+m.slice(0,4)};
const PIL={
 pdv:{n:'PDVs positivados B2B',k:'int',b:0},fat:{n:'Faturamento B2B',k:'rs',b:0},
 artd:{n:'Volume ARTD KO',k:'vol',b:0},vmon:{n:'Volume Monster',k:'vol',b:1},cmon:{n:'Cobertura Monster',k:'int',b:1},
 imp:{n:'Imperdoáveis (clientes completos)',k:'int',b:2}};
const CHAVE={pdvB2b:'pdv',faturamentoB2b:'fat',volumeArtdKo:'artd',volumeMonster:'vmon',coberturaMonster:'cmon',imperdoaveis:'imp'};

/* ---------- carga ---------- */
let CAL,STATUS,RESUMO,LISTAS,ROTAS,HIST={},MESES,PILARES,BAND,ONDIA;
const pilares=(canal,nivel)=>{const p=PILARES[canal];return(p.todos||p[{gc:'gerencia',sv:'supervisao'}[nivel]||'rota']).map(k=>CHAVE[k])};
const ind=(meta,real,hoje)=>({meta,real,hoje});
/* uma linha por rota: supervisão e gerência são somadas aqui, por canal */
const linhas=(est,x)=>est.rotas.filter(e=>x.rotas[e.rota]).map(e=>({id:e.rota,sv:e.supervisao,gc:e.gerencia,canal:e.canal,v:Object.fromEntries(Object.entries(CHAVE).map(([k,q])=>{const d=x.rotas[e.rota][k];return[q,ind(d.meta,d.real,d.online??0)]}))}));
async function carrega(){
 const[cal,sta,est,x,res,it,his]=await Promise.all(['calendario.json','status.json','estrutura.json','indicadores.json','imperdoaveis/resumo.json','itens.json','historico/index.json'].map(ler));
 CAL=cal;STATUS=sta;RESUMO=res;LISTAS=Object.fromEntries(it.segmentos.map(q=>[q.lista,q.itens]));PILARES=est.pilaresPorCanal;ROTAS=linhas(est,x);MESES=his.meses;
 await Promise.all(MESES.map(async m=>{HIST[m]=linhas(est,await ler(`historico/${m}.json`))}));
 ONDIA=STATUS.geradoEm.slice(0,10)===isoLocal(agora)?'de hoje':'de '+dataBR(STATUS.geradoEm).slice(0,5);
 BAND=unid('Band',ROTAS)}
/* a carteira de clientes só é lida para as rotas abertas ou exportadas */
async function clientes(r){if(r.cli)return;const d=await ler(`rotas/${encodeURIComponent(r.id)}/clientes.json`);
 r.cli=d.clientes.map(c=>({pv:c.cliente,nome:c.nome,seg:c.lista||c.segmento,plan:!!c.lista,n:c.itensLista,dias:c.diasVisita,faltam:c.faltam}))}
const temPlan=c=>c.plan,nFalta=c=>c.plan?c.faltam.length:null,completo=c=>c.plan&&!c.faltam.length,noDia=c=>E.dia===''||c.dias.includes(SIGLA[E.dia]);

/* ---------- motor único. Meta null = não lançada: sem %, Dif, Meta dia nem Batido ---------- */
const bate=(v,f)=>{const a=v.real*100,b=f.min*v.meta;return f.inc?a>=b:a>b};
function calc(v,K){const rest=Math.max(1,CAL.diasUteisRestantes),u=K==='vol'?10:1,m=v.meta;
 return{...v,dif:m?v.real-m:null,pct:m?v.real/m*100:null,md:m?Math.max(0,Math.ceil((m-v.real)/rest*u-1e-7)/u):null,paga:m?(CFG.faixas.find(f=>bate(v,f))||{paga:0}).paga:null}}
function soma(rows,id){const v={};for(const r of rows)for(const k in r.v){const s=v[k]??=ind(null,0,0),x=r.v[k];s.real+=x.real;s.hoje+=x.hoje;if(x.meta)s.meta=(s.meta||0)+x.meta}return{id,v}}
const grupo=(rows,k)=>uniq(rows.map(r=>r[k])).map(x=>soma(rows.filter(r=>r[k]===x),x));
function status(cs){return cs.every(c=>c.paga===100)?'tudo':''}

/* ---------- tela ---------- */
const $=s=>document.querySelector(s),nf=d=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const n0=nf(0),n1=nf(1),fm=(k,x)=>x==null?'–':k==='vol'?n1.format(x):n0.format(x),pc=x=>x==null?'sem meta':n1.format(Math.floor(x*10+1e-7)/10)+'%',uniq=a=>[...new Set(a)];
const ROT={pdv:'PDVs positivados B2B',fat:'Faturamento B2B (R$)',imp:'Imperdoáveis'};
const E={aba:'Visão geral',nivel:'Rota',canal:'Mista',gc:'',pag:1,mes:'',rota:'',dia:String(Math.max(0,HOJE)),itens:'',ev:'Resumo',eg:'',es:'',rk:'Gerências',rv:'Indicadores',ro:'% da meta',rd:1,iseg:''};
const mob=()=>innerWidth<=900;
function set(o){Object.assign(E,{pag:1},o);draw()}
function seg(ops,at,f){const d=document.createElement('div');d.className='seg';for(const o of ops){const b=document.createElement('button');b.textContent=o;b.setAttribute('aria-pressed',o===at);b.onclick=()=>f(o);d.append(b)}return d}
function sel(id,rot,ops,at,f){const l=document.createElement('label'),s=document.createElement('select');s.id=id;l.append(rot,s);for(const o of ops){const[v,t]=Array.isArray(o)?o:[o,o];s.add(new Option(t,v,false,v===at))}s.onchange=()=>f(s.value);return l}
const vao=()=>{const s=document.createElement('span');s.className='sp';return s};
function pager(tot,txt){const d=document.createElement('div');d.className='pg';d.innerHTML=`<span class="lgd">${txt}</span><div></div>`;if(tot>1){const b=(t,p,dis,cur,al)=>{const x=document.createElement('button');x.textContent=t;x.disabled=dis;if(al)x.ariaLabel=al;if(cur)x.setAttribute('aria-current','page');x.onclick=()=>{E.pag=p;draw()};d.lastChild.append(x)};b('‹',E.pag-1,E.pag<2,0,'Página anterior');for(let i=1;i<=tot;i++)if(tot<9||i===1||i===tot||Math.abs(i-E.pag)<2)b(i,i,false,i===E.pag);b('›',E.pag+1,E.pag>=tot,0,'Próxima página')}return d}
function fatia(l,pp){const tot=Math.max(1,Math.ceil(l.length/pp));E.pag=Math.min(E.pag,tot);const i=(E.pag-1)*pp;return{tot,i,pg:l.slice(i,i+pp)}}
const legenda=()=>`% da meta: ${CFG.faixas.map((f,i)=>`<span class="f f${f.paga}">${i===2?`${f.min} a ${CFG.faixas[1].min}%`:f.inc?`${f.min}% ou mais`:`acima de ${f.min}%`}</span>`).join(' ')}`;

function geral(rows,rot,nome,niv,cols,link){
 const ps=pilares(E.canal,niv),m=$('main'),pp=mob()?12:Math.max(4,Math.floor((m.clientHeight-18-94-48)/32)),{tot,i,pg}=fatia(rows,pp);
 const cel=(c,k,K)=>k==='Meta'?[fm(K,c.meta),'s']:k==='Meta dia'?[`<b>${fm(K,c.md)}</b>`,'']:k==='Real'?(cols.includes('Online')?[fm(K,c.real),'s']:[`<b>${fm(K,c.real)}</b>`,'']):k==='Online'?[`<b>${fm(K,c.hoje)}</b>`,c.md!=null&&c.hoje>c.md?'up':'']:k==='Dif'?[fm(K,c.dif),c.dif<0?'neg':'']:[`<span class="f f${c.paga}">${pc(c.pct)}</span>`,''];
 const tr=(r,t)=>{const cs=ps.map(p=>calc(r.v[p],PIL[p].k)),s=status(cs);return`<tr class="${t?'tot':s==='tudo'?'win':''}"><td class="n">${link&&!t?`<button class="lk" data-r="${esc(r.id)}">${esc(r.id)}</button>`:esc(r.id)}</td>${ps.map((p,q)=>cols.map((k,j)=>{const[x,cl]=cel(cs[q],k,PIL[p].k);return`<td class="${cl} ${j||!q?'':'pl'}">${x}</td>`}).join('')).join('')}<td class="st">${s==='tudo'?'Batido!':''}</td></tr>`};
 const pes=k=>k==='Meta dia'?1:k==='Online'?.95:k==='%'?1.05:1.05,w=ps.map(p=>PIL[p].k==='rs'?1.4:PIL[p].k==='vol'?1.1:1),sw=w.reduce((a,b)=>a+b)*cols.reduce((a,k)=>a+pes(k),0),larg=Math.max(mob()?1290:1080,(m.clientWidth-2*parseFloat(getComputedStyle(m).paddingLeft)))-90-94;
 m.innerHTML=`<div class="scroll"><table class="t"><colgroup><col style="width:90px">${ps.map((p,q)=>cols.map(k=>`<col style="width:${larg*w[q]*pes(k)/sw}px">`).join('')).join('')}<col style="width:94px"></colgroup><thead><tr class="gh"><th></th>${ps.map(p=>`<th class="a h${PIL[p].b}" colspan="${cols.length}">${ROT[p]||PIL[p].n}</th>`).join('')}<th></th></tr><tr><th class="n k0" style="padding-left:6px">${rot}</th>${ps.map((p,q)=>cols.map((k,j)=>`<th class="k${PIL[p].b} ${j||!q?'':'pl'}">${k}</th>`).join('')).join('')}<th class="k0">Status</th></tr></thead><tbody>${tr(soma(rows,'Total'),1)}${pg.map(r=>tr(r)).join('')}</tbody></table></div>`;
 m.append(pager(tot,`${i+1} a ${i+pg.length} de ${rows.length} ${nome} <span style="width:14px"></span> ${legenda()}`));
 m.querySelectorAll('.lk').forEach(b=>b.onclick=()=>set({aba:'Planificador',rota:b.dataset.r,dia:String(Math.max(0,HOJE)),itens:''}))}

/* ---------- planificador: folha A4 horizontal, posição da véspera, sem o online ---------- */
function abre(h){const d=$('dialog');d.innerHTML=`<button class="fe">Fechar</button><div>${h}</div>`;d.querySelector('.fe').onclick=()=>d.close();d.onclick=e=>{if(e.target===d)d.close()};d.showModal();d.scrollTop=0}
/* item composto ("A E B") em que o cliente já comprou uma parte: a etiqueta amarela mostra só o que resta */
const pecas=t=>t.replace(/(\d) L\b/g,'$1L').match(/\d+(?:,\d+)?(?:ML|L)\b|KAPO|100%/g)||[];
const parcial=f=>{const p=f.item.split(' E ').length;if(p<2||!f.falta)return false;const q=pecas(f.falta);return f.falta.split(',').filter(x=>!/^\d/.test(x)).length<p||pecas(f.item).some(x=>!q.includes(x))};
const minus=t=>esc(t.replace(/ (OU|E) /g,x=>x.toLowerCase()));
const tags=c=>c.faltam.map(f=>/^[1-9]\d* de \d+$/.test(f.falta||'')?`<span class="m">${minus(f.item)}: tem ${f.falta}</span>`:/^0 de \d+$/.test(f.falta||'')?`<span>${minus(f.item)} (mín. ${f.falta.slice(5)})</span>`:parcial(f)?`<span class="m">${minus(f.item)}: falta ${minus(f.falta)}</span>`:`<span>${minus(f.item)}</span>`).join('');
const linha=c=>`<div class="cl"><span class="pv">${esc(c.pv)}</span><span class="no"><b>${esc(c.nome)}</b> <small>${esc(c.seg)}</small></span><span class="q">${c.n-nFalta(c)}/${c.n}</span><div class="tg">${tags(c)}</div></div>`;
const nItens=n=>n===1?'1 item':n+' itens';
function folhas(r){
 const l=r.cli.filter(c=>noDia(c)&&(E.itens===''||nFalta(c)===+E.itens)).sort((a,b)=>nFalta(a)-nFalta(b)||a.nome.localeCompare(b.nome,'pt-BR')),com=l.filter(temPlan),n=c=>nFalta(c);
 const g1=com.filter(c=>n(c)>0&&n(c)<=CFG.quase),g2=com.filter(c=>n(c)>CFG.quase),ok=com.filter(completo),sem=l.filter(c=>!temPlan(c)),nomes=a=>a.map(c=>esc(c.nome)).join(' · ');
 const bl=[];if(E.itens!==''){bl.push(`<div class="gr">${E.itens==='1'?'Falta 1 item':`Faltam ${E.itens} itens`} (${com.length} ${com.length===1?'cliente':'clientes'})</div>`,...com.map(linha));if(!com.length)bl.push('<div class="fim">Nenhum cliente nesta situação.</div>')}
 else{if(g1.length)bl.push(`<div class="gr">Falta pouco: 1 a ${CFG.quase} itens (${g1.length} clientes)</div>`,...g1.map(linha));
 if(g2.length)bl.push(`<div class="gr">Faltam ${CFG.quase+1} itens ou mais (${g2.length} clientes)</div>`,...g2.map(linha));
 if(ok.length)bl.push(`<div class="fim"><b>Já completos (${ok.length}):</b> ${nomes(ok)}</div>`);if(sem.length)bl.push(`<div class="fim"><b>Sem lista de itens (${sem.length}):</b> ${nomes(sem)}</div>`)}
 const cnt={};com.forEach(c=>c.faltam.forEach(f=>{cnt[f.item]=(cnt[f.item]||0)+1}));
 const top=Object.entries(cnt).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5).map(([k,q])=>`${minus(k)} (${q})`).join(' · ');
 const cx=p=>{const c=calc(r.v[p],PIL[p].k),K=PIL[p].k,d=(x,y)=>`<div><b>${x}</b><small>${y}</small></div>`;return`<section class="${p==='imp'?'p':''}"><h3>${p==='imp'?'Imperdoáveis':PIL[p].n}</h3>${d(fm(K,c.meta),'Meta')}${d(fm(K,c.real),'Real')}${p==='imp'?d(fm(K,c.dif),'Dif'):''}${d(pc(c.pct),'%')}</section>`};
 const ps=pilares(r.canal,'rota'),resumo=`<div class="rs">${cx('imp')}${ps.filter(p=>p!=='imp').map(cx).join('')}</div><div class="mf"><b>O que mais falta ${E.dia===''?'na carteira':'na visita'}:</b> ${top||'–'}</div>`;
 const ms=$('#ms');ms.innerHTML=bl.join('');const hs=[...ms.children].map(e=>e.getBoundingClientRect().height);ms.innerHTML='';
 const util=793-44-40-26,pag=[[]];let h=88;bl.forEach((b,i)=>{const tit=b.startsWith('<div class="gr"'),prec=hs[i]+(tit?hs[i+1]||0:0);if(h+prec>util&&pag.at(-1).length){pag.push([]);h=8}pag.at(-1).push(b);h+=hs[i]});
 const d=E.dia===''?'Carteira toda':DIAS[E.dia]+'-feira'+(+E.dia===HOJE?', '+dataBR(isoLocal(agora)):'');
 return pag.map((p,k)=>`<div class="fo"><div class="fh"><img alt="Premia BAND" src="${LOGO}"><strong>${esc(r.id)}</strong><span class="cn">${r.canal}</span><b>${d}</b><span class="sp"></span><span>${esc(r.sv)} · ${esc(r.gc)}<br>${l.length} ${l.length===1?'cliente':'clientes'}${E.itens===''?'':' com '+nItens(+E.itens)+' faltando'} · posição até ${dataBR(CAL.posicaoRealizado)} · dia útil ${CAL.diasUteisFechados} de ${CAL.diasUteis}</span></div>${k?'<div style="height:8px;flex:none"></div>':resumo}<div>${p.join('')}</div><div class="lg"><span>Item</span>falta comprar<span class="m">Item: falta…</span>comprou uma parte do item<i></i>${esc(r.id)} · página ${k+1} de ${pag.length}</div></div>`)}
function planificador(r){const m=$('main'),W=innerWidth;m.innerHTML=`<div class="fos">${folhas(r).join('')}</div>`;const z=mob()?Math.min(1,W/1123):Math.max(1,Math.min(1.25,(W-80)/1123));m.querySelectorAll('.fo').forEach(f=>f.style.zoom=z)}

/* ---------- exportação: caixa de seleção e PDF gerado na própria página ---------- */
const paginas=r=>{const p=folhas(r);if(p.length%2)p.push(verso(p[0]));return p};
/* número ímpar de páginas: o verso leva só o cabeçalho, para a próxima rota começar numa frente */
function verso(h){const d=document.createElement('div');d.innerHTML=h;const f=d.firstChild;[...f.children].slice(1).forEach(x=>x.remove());return f.outerHTML}
function exportar(){
 const d=$('dialog');let gc=ROTAS.find(r=>r.id===E.rota).gc,marc,info;
 const abreGc=async()=>{d.innerHTML=`<p role="status">Lendo os clientes da ${esc(gc)}…</p>`;const alvo=gc;try{await Promise.all(ROTAS.filter(r=>r.gc===gc).map(clientes))}catch{d.innerHTML='<p>Não foi possível ler os clientes. Feche e tente de novo.</p>';return}if(alvo===gc&&d.open){conta0();pinta()}};
 const conta0=()=>{info=new Map(ROTAS.filter(r=>r.gc===gc).map(r=>{const vazio=!r.cli.some(c=>noDia(c)&&(E.itens===''||nFalta(c)===+E.itens));const n=vazio?0:folhas(r).length;return[r.id,{r,n,tot:n+n%2}]}));marc=new Set([...info].filter(x=>x[1].n).map(x=>x[0]))};
 const pg=n=>n+(n===1?' página':' páginas'),conta=l=>l.reduce((a,x)=>a+x.tot,0),filtro=`Visita: ${E.dia===''?'carteira toda':DIAS[E.dia].toLowerCase()} · Itens faltando: ${E.itens===''?'todos':E.itens}`;
 const pinta=()=>{const l=[...info.values()],s=l.filter(x=>marc.has(x.r.id));
  d.innerHTML=`<div class="ex"><button class="x" aria-label="Fechar">✕</button><h2>Planificador Imperdoáveis · ${esc(gc)}</h2><p>Marque frente e verso (borda curta) na impressora. Cada rota começa numa frente; a rota com número ímpar de páginas leva um verso só com o cabeçalho.</p><div class="eb"><button data-m="1">Marcar todas</button><button data-m="0">Desmarcar todas</button><label>Gerência<select id="e-gc">${uniq(ROTAS.map(r=>r.gc)).map(g=>`<option${g===gc?' selected':''}>${g}</option>`).join('')}</select></label></div><div class="el">${uniq(l.map(x=>x.r.sv)).map(sv=>{const g=l.filter(x=>x.r.sv===sv);return`<label class="sv"><input type="checkbox" id="e-${sv}" data-sv="${sv}"><b>${sv}</b><small>${g.length} rotas · ${pg(conta(g))}</small></label>${g.map(x=>`<label><input type="checkbox" id="e-${x.r.id}" data-r="${x.r.id}"${x.n?'':' disabled'}>${x.r.id}<small>${x.n?pg(x.n)+(x.n%2?' · com verso em branco':''):'sem clientes neste filtro'}</small></label>`).join('')}`}).join('')}</div><div class="ec" role="status"></div><div class="ef"><small>${filtro}</small><button class="c">Cancelar</button><button class="go">Exportar PDF</button></div></div>`;
  const atual=()=>{d.querySelectorAll('[data-r]').forEach(i=>i.checked=marc.has(i.dataset.r));d.querySelectorAll('[data-sv]').forEach(i=>{const g=l.filter(x=>x.r.sv===i.dataset.sv&&x.n),q=g.filter(x=>marc.has(x.r.id)).length;i.disabled=!g.length;i.checked=q>0&&q===g.length;i.indeterminate=q>0&&q<g.length});const s=l.filter(x=>marc.has(x.r.id));d.querySelector('.ec').textContent=`${conta(s)} de ${conta(l)} páginas marcadas · ${s.length} de ${l.length} rotas`;d.querySelector('.go').disabled=!s.length};
  d.querySelectorAll('[data-r]').forEach(i=>i.onchange=()=>{i.checked?marc.add(i.dataset.r):marc.delete(i.dataset.r);atual()});
  d.querySelectorAll('[data-sv]').forEach(i=>i.onchange=()=>{l.filter(x=>x.r.sv===i.dataset.sv&&x.n).forEach(x=>i.checked?marc.add(x.r.id):marc.delete(x.r.id));atual()});
  d.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{marc=new Set(+b.dataset.m?l.filter(x=>x.n).map(x=>x.r.id):[]);atual()});
  d.querySelector('#e-gc').onchange=e=>{gc=e.target.value;abreGc()};
  d.querySelector('.x').onclick=d.querySelector('.c').onclick=()=>d.close();
  d.querySelector('.go').onclick=async()=>{const go=d.querySelector('.go'),ec=d.querySelector('.ec'),s=l.filter(x=>marc.has(x.r.id));go.disabled=true;
   try{const b=await gerarPDF(s.map(x=>x.r),(i,n)=>{ec.textContent=`Gerando rota ${i} de ${n}…`});ec.textContent=await salvar(b,`planificador-${gc.replace(/[^\w]+/g,'-')}.pdf`)?'PDF gerado.':'Aqui não é possível baixar o arquivo.'}
   catch(e){ec.textContent='O PDF não foi salvo. Tente de novo.'}
   go.disabled=false};
  atual()};
 d.onclick=e=>{if(e.target===d)d.close()};if(!d.open)d.showModal();abreGc()}
async function salvar(blob,nome){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);return true}
/* lê a folha já montada na tela e escreve o mesmo desenho em PDF (texto real, sem virar imagem) */
async function gerarPDF(rotas,passo){
 const W=1123,H=793,K=841.89/W,cx=document.createElement('canvas').getContext('2d'),enc=new TextEncoder(),host=document.createElement('div');host.className='fos ho';document.body.append(host);
 const x2=n=>+n.toFixed(2),cor=c=>{const m=c.match(/[\d.]+/g).map(Number);return m[3]===0?null:m.slice(0,3).map(v=>+(v/255).toFixed(3)).join(' ')};
 const WIN={'–':'\x96','—':'\x97','…':'\x85','•':'\x95','’':'\x92'},txt=s=>[...s].map(c=>WIN[c]||(c.charCodeAt(0)<256?c:'?')).join('').replace(/[\\()]/g,'\\$&');
 const bin=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
 const larg=(s,f)=>{cx.font=f;return cx.measureText(s).width};
 const zip=async u=>{if(!self.CompressionStream)return null;return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())};
 const caixa=(x,y,w,h,r)=>{r=Math.min(r,h/2,w/2);const k=r*.4477,p=(a,b)=>`${x2(a)} ${x2(H-b)}`;return r<.5?`${x2(x)} ${x2(H-y-h)} ${x2(w)} ${x2(h)} re f`:`${p(x+r,y)} m ${p(x+w-r,y)} l ${p(x+w-k,y)} ${p(x+w,y+k)} ${p(x+w,y+r)} c ${p(x+w,y+h-r)} l ${p(x+w,y+h-k)} ${p(x+w-k,y+h)} ${p(x+w-r,y+h)} c ${p(x+r,y+h)} l ${p(x+k,y+h)} ${p(x,y+h-k)} ${p(x,y+h-r)} c ${p(x,y+r)} l ${p(x,y+k)} ${p(x+k,y)} ${p(x+r,y)} c f`};
 function desenha(fo){
  const o=fo.getBoundingClientRect(),out=[`${K} 0 0 ${K} 0 0 cm`];
  const anda=e=>{const cs=getComputedStyle(e),b=e.getBoundingClientRect(),x=b.left-o.left,y=b.top-o.top;
   if(e!==fo){const bg=cor(cs.backgroundColor);if(bg)out.push(`${bg} rg ${caixa(x,y,b.width,b.height,parseFloat(cs.borderRadius)||0)}`);
    const bb=parseFloat(cs.borderBottomWidth);if(bb&&cs.borderBottomStyle!=='none')out.push(`${cor(cs.borderBottomColor)} rg ${caixa(x,y+b.height-bb,b.width,bb,0)}`)}
   if(e.tagName==='IMG'){out.push(`q ${x2(b.width)} 0 0 ${x2(b.height)} ${x2(x)} ${x2(H-y-b.height)} cm /L Do Q`);return}
   const corta=cs.overflowX==='hidden'&&e!==fo&&e.scrollWidth>e.clientWidth;if(corta)out.push(`q ${x2(x)} ${x2(H-y-b.height)} ${x2(b.width)} ${x2(b.height)} re W n`);
   for(const n of e.childNodes){if(n.nodeType===1)anda(n);else if(n.nodeType===3&&n.data.trim()){
    const rg=document.createRange(),fs=parseFloat(cs.fontSize),neg=+cs.fontWeight>=600;rg.selectNodeContents(n);
    let ls=[];const rs=rg.getClientRects();if(rs.length===1)ls=[{s:n.data,b:rs[0]}];
    else for(const m of n.data.matchAll(/\S+/g)){rg.setStart(n,m.index);rg.setEnd(n,m.index+m[0].length);const q=rg.getBoundingClientRect(),u=ls.at(-1);if(u&&Math.abs(u.b.top-q.top)<2){u.s+=' '+m[0];u.b={left:u.b.left,right:q.right,top:u.b.top,height:q.height}}else ls.push({s:m[0],b:q})}
    cx.font=`${cs.fontWeight} ${fs}px ${cs.fontFamily}`;const mt=cx.measureText('X'),asc=mt.fontBoundingBoxAscent/(mt.fontBoundingBoxAscent+mt.fontBoundingBoxDescent);
    for(const{s,b:q}of ls){const lim=s.replace(/\s+/g,' '),ini=lim.length-lim.trimStart().length?larg(' ',cx.font):0,t=lim.trim(),w=q.right-q.left,wt=lim===t?w:w*larg(t,cx.font)/larg(lim,cx.font),
      ft=neg?fs:fs*1.05;cx.fontKerning='none';const nat=larg(t,`${neg?'bold ':''}${ft}px Arial,"Liberation Sans",Helvetica`);cx.fontKerning='auto';cx.font=`${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
     out.push(`BT /${neg?'B':'R'} ${x2(ft)} Tf ${cor(cs.color)} rg ${x2(wt/nat*100)} Tz ${x2(q.left-o.left+ini)} ${x2(H-(q.top-o.top+q.height*asc))} Td (${txt(t)}) Tj ET`)}}}
   if(corta)out.push('Q')};
  anda(fo);return out.join('\n')}
 const pgs=[];
 try{for(let i=0;i<rotas.length;i++){passo?.(i+1,rotas.length);await new Promise(r=>setTimeout(r));host.innerHTML=paginas(rotas[i]).join('');await Promise.all([...host.querySelectorAll('img')].map(m=>m.decode().catch(()=>{})));host.querySelectorAll('.fo').forEach(f=>pgs.push(desenha(f)))}}finally{host.remove()}
 const im=$('header .lc'),c=document.createElement('canvas');await im.decode().catch(()=>{});c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0);const jpg=bin(atob(c.toDataURL('image/jpeg',.95).split(',')[1]));
 /* montagem do arquivo: 1 catálogo, 2 lista de páginas, 3 e 4 fontes, 5 logo, depois página e conteúdo aos pares */
 const partes=[],pos=[];let tam=0;const poe=x=>{const u=typeof x==='string'?bin(x):x;partes.push(u);tam+=u.length},obj=(n,a,st)=>{pos[n]=tam;poe(`${n} 0 obj\n${a}\n`);if(st){poe('stream\n');poe(st);poe('\nendstream\n')}poe('endobj\n')};
 poe('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n');
 obj(1,'<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</Duplex/DuplexFlipShortEdge/PrintScaling/None>>>>');
 obj(2,`<</Type/Pages/Count ${pgs.length}/Kids[${pgs.map((_,i)=>`${6+2*i} 0 R`).join(' ')}]>>`);
 obj(3,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');obj(4,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
 obj(5,`<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>`,jpg);
 for(let i=0;i<pgs.length;i++){const cru=bin(pgs[i]),z=await zip(cru),u=z||cru;obj(6+2*i,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 841.89 595.28]/Contents ${7+2*i} 0 R/Resources<</Font<</R 3 0 R/B 4 0 R>>/XObject<</L 5 0 R>>>>>>`);obj(7+2*i,`<</Length ${u.length}${z?'/Filter/FlateDecode':''}>>`,u)}
 const xr=tam,tot=6+2*pgs.length;poe(`xref\n0 ${tot}\n0000000000 65535 f \n${pos.slice(1).map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${tot}/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`);
 return new Blob(partes,{type:'application/pdf'})}

function itens(){const S=LISTAS[E.iseg]||[],m=$('main'),{tot,i,pg}=fatia(S,mob()?15:Math.max(5,Math.floor((m.clientHeight-18-32-48)/32)));
 m.innerHTML=`<div class="scroll"><table class="t"><colgroup><col style="width:70px"><col></colgroup><thead><tr><th class="h2">Nº</th><th class="n h2">Item da lista</th></tr></thead><tbody>${pg.map((t,q)=>`<tr><td class="s">${i+q+1}</td><td class="n">${minus(t)}</td></tr>`).join('')}</tbody></table></div>`;
 m.append(pager(tot,`${i+1} a ${i+pg.length} de ${S.length} itens da lista ${esc(E.iseg)}`))}
/* ---------- Imp. Estella: só Imperdoáveis, com a Band como referência ---------- */
const razao=(a,b)=>b?a/b*100:null,px=x=>x==null?'–':pc(x),trunca=x=>Math.floor(x*10+1e-7)/10;
/* carteira: Band, gerência e supervisão vêm prontas no resumo da API; o recorte de uma rota também */
function carteira(id,rotas){const q=id==='Band'?RESUMO.total:RESUMO.gerencias[id]||RESUMO.supervisoes[id]||RESUMO.rotas[id],fx=rotas.map(r=>calc(r.v.imp).paga);
 return{lista:q.comLista,ok:q.completos,perto:q.faltaPouco,longe:q.faltaMuito,seg:Object.fromEntries(q.porSegmento.map(x=>[x.lista,{n:x.clientes,ok:x.completos}])),itens:q.itensQueMaisFaltam,
  rotas:rotas.length,comMeta:fx.filter(x=>x!=null).length,bat:fx.filter(x=>x===100).length,fx:[...CFG.faixas.map(f=>fx.filter(x=>x===f.paga).length),fx.filter(x=>x===0).length,fx.filter(x=>x==null).length]}}
const unid=(id,rs)=>({id,canal:uniq(rs.map(r=>r.canal)).length>1?'Ambos':rs[0].canal,c:calc(soma(rs,id).v.imp),k:carteira(id,rs)});
const porChave=(rs,k)=>uniq(rs.map(r=>r[k])).map(x=>unid(x,rs.filter(r=>r[k]===x)));
const segs=k=>k.seg,pOk=g=>razao(g.k.ok,g.k.lista);
function estella(){if(E.ev==='Ranking')return rankImp();
 const rs=ROTAS.filter(r=>(!E.eg||r.gc===E.eg)&&(!E.es||r.sv===E.es)),nome=E.es||E.eg||'Band',sel=nome==='Band'?BAND:unid(nome,rs);
 E.ev==='Resumo'?resumoImp(rs,sel):E.ev==='Gráficos'?graficosImp(rs,sel):itensImp(sel)}
/* a altura da linha se ajusta ao espaço para nada precisar rolar */
const altura=(n,fixo)=>{const m=$('main');return mob()?32:Math.max(17,Math.min(32,Math.floor((m.clientHeight-parseFloat(getComputedStyle(m).paddingTop)-10-fixo)/n)))};
const baixa=()=>innerHeight<=700,nivel=()=>E.es?'id':E.eg?'sv':'gc';
function resumoImp(rs,S){
 const m=$('main'),niv=nivel(),rot={gc:'Gerência',sv:'Supervisão',id:'Rota'}[niv],fs=porChave(rs,niv),f=x=>x==null?'–':n0.format(x),cli=x=>f(x)+(x===1?' cliente':' clientes');
 const cm=fs.filter(g=>g.c.meta),tem=S.c.meta,por=[...cm].sort((a,b)=>a.c.dif-b.c.dif)[0],me=[...cm].sort((a,b)=>b.c.pct-a.c.pct)[0],mc=[...fs].sort((a,b)=>pOk(b)-pOk(a))[0];
 const ler=!tem?[`Sem meta do Imperdoáveis lançada para ${mesBR(CAL.mes)}.`,`Há <b>${f(S.k.perto)}</b> clientes a até ${CFG.quase} itens de completar. Maior % de completos: <b>${esc(mc.id)}</b> (${px(pOk(mc))}).`,`Online ${ONDIA}: <b>${cli(S.c.hoje)}</b>.`]:[S.c.dif<0?`Faltam <b>${cli(-S.c.dif)}</b> para a meta. Há <b>${f(S.k.perto)}</b> a até ${CFG.quase} itens de completar.`:`Meta batida, com <b>${cli(S.c.dif)}</b> acima.`,
  `Maior diferença: <b>${esc(por.id)}</b> (${f(por.c.dif)}). Maior % da meta: <b>${esc(me.id)}</b> (${pc(me.c.pct)}).`,
  `Online ${ONDIA}: <b>${cli(S.c.hoje)}</b>, para uma meta dia de <b>${f(S.c.md)}</b>.`];
 const tr=(g,t)=>`<tr class="${t?'tot':g.c.paga===100?'win':''}"><td class="n">${esc(g.id)}</td><td class="s">${g.canal}</td><td class="s">${f(g.c.meta)}</td><td class="s">${f(g.c.real)}</td><td><b>${f(g.c.md)}</b></td><td class="${g.c.md!=null&&g.c.hoje>g.c.md?'up':''}"><b>${f(g.c.hoje)}</b></td><td class="${g.c.dif<0?'neg':''}">${f(g.c.dif)}</td><td><span class="f f${g.c.paga}">${pc(g.c.pct)}</span></td><td class="pl">${f(g.k.lista)}</td><td>${px(razao(g.k.ok,g.k.lista))}</td><td>${f(g.k.perto)}</td><td>${f(g.k.longe)}</td><td class="pl">${g.k.comMeta?`${g.k.bat} de ${g.k.comMeta}`:'–'}</td></tr>`;
 m.innerHTML=`<div class="es"><div class="lt"><div><span class="big">${tem?pc(S.c.pct):f(S.c.real)}</span><small>${esc(S.id)}: ${tem?`${f(S.c.real)} de ${f(S.c.meta)} `:''}clientes completos</small></div><ul>${ler.map(x=>`<li>${x}</li>`).join('')}</ul></div>
 <div class="scroll"><table class="t te" style="--rh:${altura(fs.length+3,baixa()?60:86)}px"><colgroup><col style="width:9%"><col style="width:10%"><col span="11"></colgroup><thead><tr class="gh"><th></th><th></th><th class="a h2" colspan="6">Imperdoáveis</th><th class="a h0" colspan="4">Clientes da carteira</th><th></th></tr><tr><th class="n k0">${rot}</th><th class="k0">Canal</th>${['Meta','Real','Meta dia','Online','Dif','%'].map(x=>`<th class="k2">${x}</th>`).join('')}<th class="k0 pl">Com lista</th><th class="k0">% completos</th><th class="k0">Faltam 1 a ${CFG.quase}</th><th class="k0">Faltam ${CFG.quase+1}+</th><th class="k0 pl">Rotas na meta</th></tr></thead><tbody>${tr(BAND,1)}${fs.map(g=>tr(g)).join('')}</tbody></table></div></div>`;}
/* ponteiro, pizza e anel em SVG; ângulos em fração da volta, começando no topo */
const pt=(cx,cy,r,f)=>{const a=f*2*Math.PI-Math.PI/2;return`${(cx+r*Math.cos(a)).toFixed(2)} ${(cy+r*Math.sin(a)).toFixed(2)}`};
const arco=(cx,cy,R,r,a,b,c)=>{b=Math.min(b,a+.9995);const g=b-a>.5?1:0;return`<path class="${c}" d="M${pt(cx,cy,R,a)}A${R} ${R} 0 ${g} 1 ${pt(cx,cy,R,b)}${r?`L${pt(cx,cy,r,b)}A${r} ${r} 0 ${g} 0 ${pt(cx,cy,r,a)}`:`L${cx} ${cy}`}Z"/>`};
/* relógio da meta: anel de dentro é o realizado, anel fino de fora são as faixas de pagamento */
function relogio(v,al){const F=CFG.faixas,max=F[0].min*1.2,p=x=>-.25+.5*Math.min(1,x/max),fx=[[0,F[2].min,'c0'],[F[2].min,F[1].min,'c3'],[F[1].min,F[0].min,'c2'],[F[0].min,max,'c1']];
 const tx=x=>{const[a,b]=pt(150,150,142,p(x)).split(' ');return`<text x="${a}" y="${b}" text-anchor="start">${x}%</text>`};
 return`<svg viewBox="8 14 312 150" role="img" aria-label="${al}">${fx.map(([a,b,c])=>arco(150,150,136,127,p(a),p(b),c)).join('')}${arco(150,150,121,88,-.25,.25,'tri')}${v>0?arco(150,150,121,88,-.25,p(v),'cr'):''}${tx(F[2].min)}${tx(F[0].min)}<path class="ag" d="M${pt(150,150,112,p(v))}L${pt(150,150,6,p(v)+.25)}L${pt(150,150,6,p(v)-.25)}Z"/><circle class="ag" cx="150" cy="150" r="9"/></svg>`}
function pizza(v,al){const s=v.reduce((a,x)=>a+x[1],0);let a=0;return`<div class="pz"><svg viewBox="0 0 200 200" role="img" aria-label="${al}">${v.map(([,x,c])=>{if(!x)return'';const f=x/s,b=a+f,o=arco(100,100,98,0,a,b,c),[tx,ty]=pt(100,100,f>.97?0:62,a+f/2).split(' ');a=b;return o+(f>=.12?`<text class="t${c}" x="${tx}" y="${+ty+6}" text-anchor="middle">${n0.format(Math.floor(f*100+1e-7))}%</text>`:'')}).join('')}</svg><ul>${v.map(([n,x,c])=>`<li><i class="${c}"></i><span>${n}<br><b>${n0.format(x)}</b> · ${pc(x/s*100)}</span></li>`).join('')}</ul></div>`}
function graficosImp(rs,S){
 const m=$('main'),niv=nivel(),tem=S.c.meta,nota=tem?g=>g.c.pct:pOk,fs=porChave(rs,niv),pd=fs.filter(g=>nota(g)!=null).sort((a,b)=>nota(b)-nota(a)),f=x=>x==null?'–':n0.format(x),F=CFG.faixas;
 const lf=[`${F[0].min}% ou mais`,`Mais de ${F[1].min}%`,`${F[2].min} a ${F[1].min}%`,`Menos de ${F[2].min}%`,'Sem meta'],cf=['c1','c2','c3','c0','tri'],nome={gc:'gerências',sv:'supervisões',id:'rotas'}[niv];
 const pod=[pd[1],pd[0],pd[2]].map((g,i)=>!g?'<div></div>':`<div class="d${[2,1,3][i]}">${i===1?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v2h4v3a4 4 0 0 1-4.3 4A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.100A5 5 0 0 1 7.300 12 4 4 0 0 1 3 8V5h4zm0 4H5v1a2 2 0 0 0 2 2zm10 0v3a2 2 0 0 0 2-2V7z"/></svg>':''}<b>${esc(g.id)}</b><span>${px(nota(g))}</span><i>${[2,1,3][i]}º</i></div>`).join('');
 m.innerHTML=`<div class="bx"><section class="b1"><h3>${esc(S.id)}: ${tem?'caminho até a meta':'clientes completos'}</h3>${tem?relogio(S.c.pct,`${pc(S.c.pct)} da meta`):''}<div class="vl"><b>${tem?pc(S.c.pct):f(S.c.real)}</b><span>${tem?`${f(S.c.real)} de ${f(S.c.meta)}<br>clientes completos`:`de ${f(S.k.lista)}<br>clientes com lista`}</span></div><p class="on">Online ${ONDIA}: <b>${f(S.c.hoje)}</b>${tem?` para meta dia de <b>${f(S.c.md)}</b>`:`. Sem meta lançada para ${mesBR(CAL.mes)}.`}</p></section>
 <section class="b2"><h3>Pódio das ${nome}${tem?'':' por % de completos'}</h3><div class="po">${pod}</div></section>
 <section class="b3"><h3>Mapa das ${nome}</h3>${tem?'':'<p>Aparece quando a meta do mês for lançada: cruza o % da meta com o online do dia.</p>'}<div${tem?'':' hidden'}><p>Mais à direita, mais perto da meta. Mais alto, online do dia mais forte. Bolha maior, mais clientes faltando.${fs.some(g=>!g.c.md)?' Quem já bateu a meta fica no topo.':''}</p><p class="cb"><i class="c1"></i>acima da Band nos dois<i class="c2"></i>acima em um<i class="c4"></i>abaixo nos dois</p></div><div class="mp"></div></section>
 <section class="b4"><h3>Situação dos clientes</h3>${pizza([['Completos',S.k.ok,'c1'],[`Faltam 1 a ${CFG.quase} itens`,S.k.perto,'c2'],[`Faltam ${CFG.quase+1} ou mais`,S.k.longe,'c0']],'Situação dos clientes')}</section>
 <section class="b5"><h3>Cada ponto é uma rota (${f(S.k.rotas)})</h3><div class="ro"></div><ul>${lf.map((n,i)=>i>3&&!S.k.fx[i]?'':`<li><i class="${cf[i]}"></i><b>${f(S.k.fx[i])}</b> ${n}</li>`).join('')}</ul></section></div>`;
 /* pontos: maior tamanho que cabe no quadro */
 const q=$('.ro'),W=q.clientWidth,H=mob()?150:q.clientHeight,N=S.k.rotas;let d=34;while(d>5&&Math.floor(W/d)*Math.floor(H/d)<N)d-=.5;
 const nc=Math.min(N,Math.floor(W/d));let k=0;q.innerHTML=`<svg width="${nc*d}" height="${Math.ceil(N/nc)*d}" role="img" aria-label="Rotas por faixa da meta">${S.k.fx.map((x,i)=>Array.from({length:x},()=>{const c=k%nc,l=Math.floor(k++/nc);return`<circle class="${cf[i]}" cx="${(c+.5)*d}" cy="${(l+.5)*d}" r="${(d*.4).toFixed(1)}"/>`}).join('')).join('')}</svg>`;
 if(tem)mapa($('.mp'),fs.filter(g=>g.c.meta),niv)}
/* mapa em bolhas: x = % da meta, y = online / meta dia, linhas cruzadas = Band */
function mapa(el,fs,niv){
 const W=el.clientWidth,H=mob()?340:el.clientHeight,L=58,B=34,T=8,D=12,bx=BAND.c.pct,by=razao(BAND.c.hoje,BAND.c.md),ry=g=>razao(g.c.hoje,g.c.md);
 const xs=[...fs.map(g=>g.c.pct),bx],ys=[...fs.map(ry).filter(y=>y!=null),by],fol=(a,p)=>{const i=Math.min(...a),s=Math.max(...a),e=(s-i||10)*p;return[Math.max(0,i-e),s+e]},[x0,x1]=fol(xs,.1),[y0,y1]=fol(ys,.13);
 const X=x=>L+(x-x0)/(x1-x0)*(W-L-D),Y=y=>H-B-(y-y0)/(y1-y0)*(H-B-T),fal=g=>Math.max(0,-g.c.dif),mf=Math.max(...fs.map(fal))||1,rm=Math.min(30,W/19);
 const ps=fs.map(g=>{const y=ry(g),r=Math.max(20,rm*Math.sqrt(fal(g)/mf)),px=X(g.c.pct),py=y==null?T+r:Y(y);return{g,r,px,py,x:px,y:py,dir:g.c.pct>=bx,cima:y==null||y>=by,c:g.c.pct>=bx&&(y==null||y>=by)?'c1':g.c.pct<bx&&y!=null&&y<by?'c4':'c2'}});
 /* bolhas que se cobririam se afastam; um traço liga à posição exata */
 for(let n=0;n<200;n++){for(let i=0;i<ps.length;i++)for(let j=i+1;j<ps.length;j++){const a=ps[i],b=ps[j];let dx=b.x-a.x,dy=b.y-a.y;const s=Math.hypot(dx,dy)||.01,o=a.r+b.r+2-s;if(o>0){if(s<.1){dx=.01;dy=.01}const u=dx/s*o/2,v=dy/s*o/2;a.x-=u;a.y-=v;b.x+=u;b.y+=v}}for(const p of ps){p.x=Math.max(L+p.r,Math.min(W-p.r-2,p.x));p.y=Math.max(p.r+1,Math.min(H-B-p.r,p.y));/* o centro nunca troca de lado em relação à Band */
  p.x=p.dir?Math.max(p.x,X(bx)+1):Math.min(p.x,X(bx)-1);p.y=p.cima?Math.min(p.y,Y(by)-1):Math.max(p.y,Y(by)+1)}}
 const pas=(a,b,n)=>{const e=(b-a)/n,g=10**Math.floor(Math.log10(e)),s=[1,2,5,10].find(k=>k*g>=e)*g,o=[];for(let v=Math.ceil(a/s)*s;v<=b;v+=s)o.push(v);return o};
 /* rótulos da Band: escolhe a ponta da linha que nenhuma bolha cobre */
 const livre=(op,w)=>{const c=([x,y,an])=>{const a=an==='end'?x-w:x;return ps.reduce((s,p)=>s+Math.max(0,p.r+2-Math.hypot(p.x-Math.max(a,Math.min(a+w,p.x)),p.y-Math.max(y-10,Math.min(y+2,p.y)))),0)};return[...op].sort((a,b)=>c(a)-c(b))[0]},bn=(op,s)=>{const[x,y,an]=livre(op,74);return`<text class="bn" x="${x}" y="${y}" text-anchor="${an}">${s}</text>`};
 el.innerHTML=`<svg width="${W}" height="${H}" role="img" aria-label="Mapa por % da meta e online do dia"><rect class="qa" x="${X(bx)}" y="${T}" width="${W-D-X(bx)}" height="${Y(by)-T}"/>${pas(x0,x1,5).map(v=>`<text class="ex" x="${X(v)}" y="${H-B+15}" text-anchor="middle">${n0.format(v)}%</text>`).join('')}${pas(y0,y1,4).map(v=>`<text class="ex" x="${L-6}" y="${Y(v)+4}" text-anchor="end">${n0.format(v)}%</text>`).join('')}<text class="ex" x="${(L+W-D)/2}" y="${H-3}" text-anchor="middle">% da meta</text><text class="ex" transform="translate(10 ${(T+H-B)/2}) rotate(-90)" text-anchor="middle">Online / Meta dia</text>
 <path class="cz" d="M${X(bx)} ${T}V${H-B}M${L} ${Y(by)}H${W-D}"/>${bn([[X(bx)+5,H-B-5,'start'],[X(bx)-5,H-B-5,'end'],[X(bx)+5,T+11,'start'],[X(bx)-5,T+11,'end']],'Band '+pc(bx))}${bn([[W-D,Y(by)+13,'end'],[W-D,Y(by)-5,'end'],[L+3,Y(by)-5,'start'],[L+3,Y(by)+13,'start']],'Band '+pc(by))}
 ${ps.map(p=>Math.hypot(p.x-p.px,p.y-p.py)>4?`<path class="cz lg2" d="M${p.x} ${p.y}L${p.px} ${p.py}"/>`:'').join('')}${ps.map(p=>Math.hypot(p.x-p.px,p.y-p.py)>p.r?`<circle class="pe" cx="${p.px}" cy="${p.py}" r="2.500"/>`:'').join('')}${ps.map(p=>`<g class="bo ${p.c}" ${niv==='id'?'':`data-g="${esc(p.g.id)}" tabindex="0" role="button" aria-label="Abrir ${esc(p.g.id)}"`}><circle cx="${p.x}" cy="${p.y}" r="${p.r}"/><text x="${p.x}" y="${p.y-1}" text-anchor="middle">${esc(p.g.id.replace(/^(Gc|Sv)\. ?/,''))}</text><text class="p2" x="${p.x}" y="${p.y+10}" text-anchor="middle">${pc(p.g.c.pct)}</text></g>`).join('')}</svg>`;
 el.querySelectorAll('[data-g]').forEach(b=>{const vai=()=>{const g=b.dataset.g;set(niv==='gc'?{eg:g}:{es:g,eg:ROTAS.find(r=>r.sv===g).gc})};b.onclick=vai;b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();vai()}}})}
function itensImp(S){
 const m=$('main'),f=x=>n0.format(x),top=S.k.itens.slice(0,mob()?10:Math.max(8,Math.min(15,Math.floor((m.clientHeight-80)/28)))),mx=top[0]?.clientes||1,sb=segs(BAND.k),ss=Object.entries(segs(S.k)).sort((a,b)=>b[1].ok/b[1].n-a[1].ok/a[1].n);
 m.innerHTML=`<div class="dd gr2"><section><h3>O que mais falta para quem está a até ${CFG.quase} itens · ${esc(S.id)}</h3><table class="mi"><colgroup><col style="width:47%"><col><col style="width:64px"><col style="width:92px"></colgroup><thead><tr class="s"><th>Item</th><th></th><th>Clientes</th><th>Só falta ele</th></tr></thead><tbody>${top.map(x=>`<tr><td title="${esc(x.item)}">${minus(x.item)}</td><td><span class="ba" style="width:${x.clientes/mx*100}%"></span></td><td><b>${f(x.clientes)}</b></td><td>${f(x.soFaltaEle)}</td></tr>`).join('')}</tbody></table></section>
 <section><h3>Clientes completos por segmento · ${esc(S.id)}</h3><div class="an">${ss.map(([n,x])=>{const q=x.ok/x.n;return`<div><svg viewBox="0 0 100 100" role="img" aria-label="${esc(n)}: ${pc(q*100)}">${arco(50,50,48,36,0,1,'tri')}${q?arco(50,50,48,36,0,q,'cr'):''}<text x="50" y="56" text-anchor="middle">${pc(q*100)}</text></svg><span><b>${esc(n)}</b><br>${f(x.ok)} de ${f(x.n)}${S===BAND?'':`<br>Band: ${pc(sb[n].ok/sb[n].n*100)}`}</span></div>`}).join('')}</div></section></div>`}
/* ranking: clicar no título ordena e só a coluna clicada recebe cor. A Band entra na ordenação como referência */
const dBand=g=>g.c.pct==null||BAND.c.pct==null?null:Math.round((trunca(g.c.pct)-trunca(BAND.c.pct))*10)/10,segDe=g=>segs(g.k);
const RK=[['% da meta',g=>g.c.pct],['Vs. Band (p.p.)',dBand,x=>(x>0?'+':'')+n1.format(x)],['% completos',g=>razao(g.k.ok,g.k.lista)],['Online / Meta dia',g=>razao(g.c.hoje,g.c.md)],['Rotas na meta',g=>razao(g.k.bat,g.k.comMeta)],['Parte do real da Band',g=>razao(g.c.real,BAND.c.real),,1]];
const UN={};
function rankImp(){
 const m=$('main'),ger=E.rk==='Gerências',niv=ger?'gc':'sv',fs=UN[niv]??=porChave(ROTAS,niv),ind=E.rv==='Indicadores';
 const cols=ind?RK:Object.keys(LISTAS).map(s=>[s,g=>{const x=segDe(g)[s];return x?razao(x.ok,x.n):null}]),at=cols.find(c=>c[0]===E.ro),val=at[1];
 const v=fs.map(g=>[g,val(g)]).sort((a,b)=>(a[1]==null)-(b[1]==null)||b[1]-a[1]||a[0].id.localeCompare(b[0].id)),com=v.filter(x=>x[1]!=null),pos=new Map(com.map(([g],i)=>[g,i+1]));
 const media=at[3],ref=media?com.reduce((a,x)=>a+x[1],0)/com.length:val(BAND),mx=Math.max(...com.map(x=>Math.abs(x[1]-ref)))||1;
 const cor=x=>x==null||x===ref?'':`background:rgba(${x>ref?'40,160,90':'225,60,60'},${(.12+.5*Math.abs(x-ref)/mx).toFixed(2)})`;
 const ord=(E.rd>0?com:[...com].reverse()).concat(v.filter(x=>x[1]==null)).map(x=>x[0]);
 /* posição da Band na lista: na página em que ela não cai, aparece na borda do lado certo */
 const bi=media?(E.rd>0?0:ord.length):com.filter(x=>E.rd>0?x[1]>ref:x[1]<ref).length,{tot,i,pg}=fatia(ord,16),l=[...pg];l.splice(Math.max(0,Math.min(pg.length,bi-i)),0,BAND);
 const tx=(c,x)=>x==null?'–':c[2]?c[2](x):pc(x),rh=altura(l.length+1,tot>1?74:36);
 m.innerHTML=`<div class="scroll"><table class="t te rk" style="--rh:${rh}px"><colgroup><col style="width:7%"><col style="width:12%"><col style="width:10%"><col span="${cols.length}"></colgroup><thead><tr><th class="k0">Posição</th><th class="n k0">${ger?'Gerência':'Supervisão'}</th><th class="k0">Canal</th>${cols.map(c=>`<th class="${c===at?'k2':'k0'}" aria-sort="${c===at?(E.rd>0?'descending':'ascending'):'none'}"><button data-c="${esc(c[0])}">${esc(c[0])}<span>${c===at?(E.rd>0?'▼':'▲'):'↕'}</span></button></th>`).join('')}</tr></thead><tbody>${l.map(g=>`<tr class="${g===BAND?'tot':''}"><td><b>${g===BAND?'':at[3]===undefined&&val(BAND)==null&&!pos.size?'–':pos.has(g)?pos.get(g)+'º':'–'}</b></td><td class="n">${esc(g.id)}${g===BAND?' (total)':''}</td><td class="s">${g.canal}</td>${cols.map(c=>{const x=c[1](g);return c===at?`<td style="${g===BAND?'':cor(x)}"><b>${tx(c,x)}</b></td>`:`<td class="s">${tx(c,x)}</td>`}).join('')}</tr>`).join('')}</tbody></table></div><p class="le2 lr"><i class="q1"></i>acima ${media?'da média':'da Band'}<i class="q2"></i>abaixo ${media?'da média':'da Band'}. Clique no título de uma coluna para ordenar; clique de novo para inverter.${ind?'':' Valores: % de clientes completos no segmento.'}</p>`;
 if(tot>1)m.append(pager(tot,`${i+1} a ${i+pg.length} de ${ord.length} ${ger?'gerências':'supervisões'}`));
 m.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{const c=b.dataset.c;set(c===E.ro?{rd:-E.rd}:{ro:c,rd:1});document.querySelector(`[data-c="${CSS.escape(c)}"]`)?.focus()})}
function regras(){
 const av=(STATUS.avisos||[]).map(a=>`<li>${esc(a[0].toUpperCase()+a.slice(1).replace(/: o campo meta.*$/,''))}.</li>`).join('');
 $('main').innerHTML=`<div class="rg"><h2>Como o painel calcula</h2><ul><li><b>Real:</b> até ${dataBR(CAL.posicaoRealizado)}, último dia útil fechado. <b>Online:</b> notas e pedidos depois disso, até a hora da carga. Não entra no Real e fica verde quando passa da Meta dia.</li><li><b>Meta dia:</b> o que falta para a meta, dividido pelos dias úteis restantes, contando hoje.</li><li><b>Imperdoáveis:</b> meta e real são clientes completos. O cliente só conta 1 quando compra todos os itens da lista do segmento dele.</li><li><b>Clientes sem lista:</b> Adegas, Conveniência, Outros Canais e Atacado Grossista não entram na conta.</li><li><b>Supervisão, gerência e total:</b> soma das rotas da Mista ou da Segmentada. Outras segmentações ficam fora.</li><li><b>Sem meta:</b> a meta do mês não foi lançada, ou é zero. Nesse caso não há %, Dif nem Meta dia.</li><li><b>Status:</b> Batido! quando todos os indicadores chegam a ${CFG.faixas[0].min}%.</li><li><b>Planificador Imperdoáveis:</b> posição do último dia útil fechado, sem o online.</li></ul><h2>Dados desta carga</h2><ul><li>Carga de ${dataBR(STATUS.geradoEm)} às ${STATUS.geradoEm.slice(11,16)}.</li>${av}</ul></div>`}

let pronto=false;
function draw(){
 if(!pronto)return;
 $('main').className=E.aba==='Planificador'?'':'card';
 const nav=$('nav'),tb=$('.tabs');tb.replaceChildren(...['Visão geral','Planificador',...(MESES.length?['Meses anteriores']:[]),'Itens','Regras','Imp. Estella'].map(a=>{const b=document.createElement('button');b.textContent=a==='Planificador'?'Planificador Imperdoáveis':a;if(a==='Imp. Estella')b.className='sepa';b.setAttribute('aria-pressed',a===E.aba);b.onclick=()=>set({aba:a,gc:''});return b}));
 nav.replaceChildren();const ant=E.aba==='Meses anteriores';$('#ref').textContent=ant?mesBR(E.mes)+' (fechado)':mesBR(CAL.mes)+` · dia útil ${CAL.diasUteisFechados} de ${CAL.diasUteis}`;
 if(E.aba==='Visão geral'||ant){
  nav.append(seg(['Rota','Supervisão','Gerência'],E.nivel,v=>set({nivel:v,gc:''})),seg(['Mista','Segmentada'],E.canal,c=>set({canal:c,gc:''})));
  const base=(ant?HIST[E.mes]:ROTAS).filter(r=>r.canal===E.canal),gs=uniq(base.map(r=>r.gc));
  if(E.nivel!=='Gerência'&&gs.length>1)nav.append(sel('s-gc','Gerência',[['','Todas'],...gs],E.gc,v=>set({gc:v})));
  if(ant)nav.append(sel('s-mes','Mês',MESES.map(x=>[x,mesBR(x)]),E.mes,v=>set({mes:v})));
  const rows=base.filter(r=>!E.gc||r.gc===E.gc),k={Rota:null,'Supervisão':'sv','Gerência':'gc'}[E.nivel];
  geral(k?grupo(rows,k):rows,E.nivel,{Rota:'rotas','Supervisão':'supervisões','Gerência':'gerências'}[E.nivel],k||'rota',ant?['Meta','Real','Dif','%']:['Meta','Real','Meta dia','Online','Dif','%'],!k&&!ant)}
 else if(E.aba==='Planificador'){
  const gr=ROTAS.find(x=>x.id===E.rota).gc;nav.append(sel('s-pg','Gerência',uniq(ROTAS.map(x=>x.gc)),gr,v=>set({rota:ROTAS.find(x=>x.gc===v).id})),sel('s-rota','Rota',ROTAS.filter(x=>x.gc===gr).map(x=>x.id),E.rota,v=>set({rota:v})),sel('s-dia','Visita',[...DIAS.map((d,i)=>[String(i),i===HOJE?`Hoje (${d.toLowerCase()})`:d]),['','Carteira toda']],E.dia,v=>set({dia:v})));
  const r=ROTAS.find(x=>x.id===E.rota);if(!r.cli){$('main').innerHTML='<p role="status">Lendo os clientes da rota…</p>';clientes(r).then(()=>{if(E.aba==='Planificador'&&E.rota===r.id)draw()},()=>{if(E.aba==='Planificador'&&E.rota===r.id)$('main').innerHTML='<p>Não foi possível ler os clientes desta rota. Atualize a página.</p>'});return}
  const qs=uniq(r.cli.filter(c=>temPlan(c)&&noDia(c)).map(nFalta)).filter(n=>n>0);if(E.itens!==''&&!qs.includes(+E.itens))qs.push(+E.itens);
  nav.append(sel('s-itens','Itens faltando',[['','Todos'],...qs.sort((a,b)=>a-b).map(n=>[String(n),nItens(n)])],E.itens,v=>set({itens:v})));
  const f=document.createElement('span');f.style.color='var(--mut)';const ex=document.createElement('button');ex.className='exp';ex.textContent='Exportar PDF';ex.onclick=exportar;nav.append(vao(),f,ex);planificador(r);const q=document.querySelectorAll('.fo').length;f.textContent=`A4 horizontal, ${q} página${q>1?'s':''}`}
 else if(E.aba==='Itens'){nav.append(seg(Object.keys(LISTAS),E.iseg,v=>set({iseg:v})));if(mob())nav.replaceChildren(sel('s-is','Segmento',Object.keys(LISTAS),E.iseg,v=>set({iseg:v})));itens()}
 else if(E.aba==='Imp. Estella'){
  nav.append(seg(['Resumo','Gráficos','Itens e segmentos','Ranking'],E.ev,v=>set({ev:v})));
  if(E.ev==='Ranking')nav.append(seg(['Gerências','Supervisões'],E.rk,v=>set({rk:v})),seg(['Indicadores','Segmentos'],E.rv,v=>set({rv:v,ro:v==='Segmentos'?Object.keys(LISTAS)[0]:RK0(),rd:1})));
  else nav.append(sel('s-eg','Gerência',[['','Total Band'],...uniq(ROTAS.map(r=>r.gc))],E.eg,v=>set({eg:v,es:''})),sel('s-es','Supervisão',[['','Todas'],...uniq(ROTAS.filter(r=>!E.eg||r.gc===E.eg).map(r=>r.sv))],E.es,v=>set(v?{es:v,eg:ROTAS.find(r=>r.sv===v).gc}:{es:''})));
  estella()}
 else regras()}
/* fundo branco ou escuro: a escolha fica guardada no navegador */
const tema=c=>{document.documentElement.classList.toggle('claro',c);$('.tema').textContent=c?'Fundo escuro':'Fundo branco'};
let claro=false;try{claro=localStorage.getItem('premia-fundo')==='claro'}catch{}
tema(claro);$('.tema').onclick=()=>{claro=!claro;tema(claro);try{localStorage.setItem('premia-fundo',claro?'claro':'escuro')}catch{}};
let tm;addEventListener('resize',()=>{clearTimeout(tm);tm=setTimeout(draw,80)});
/* sem nenhuma meta no mês, o ranking abre por % de completos */
const RK0=()=>BAND.c.meta?'% da meta':'% completos';
$('main').innerHTML='<p role="status">Carregando os dados…</p>';
carrega().then(()=>{Object.assign(E,{rota:ROTAS[0].id,mes:MESES[0]||'',iseg:Object.keys(LISTAS)[0],ro:RK0()});
 $('#carga').textContent=`dados de ${dataBR(STATUS.geradoEm)} às ${STATUS.geradoEm.slice(11,16)}`;pronto=true;draw();document.fonts?.ready.then(draw)})
 .catch(e=>{console.error(e);$('main').innerHTML='<p role="alert">Não foi possível ler os dados. Atualize a página em alguns instantes.</p>'});
}
