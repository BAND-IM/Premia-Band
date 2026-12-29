'use strict';
const API = 'api/v1/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const cache = new Map();
const ler = nome => {
  if (!cache.has(nome)) {
    const p = fetch(API + nome, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`${nome}: HTTP ${r.status}`); return r.json(); });
    p.catch(() => cache.delete(nome));
    cache.set(nome, p);
  }
  return cache.get(nome);
};
const nf = d => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const N = [nf(0), nf(1), nf(2)];
const casas = u => u === 'reais' || u === 'volume padrão' ? 2 : 0;
const pct = (a, b) => b ? Math.floor(a / b * 1000 + 1e-7) / 10 : null;   // trunca, como o mockup
const chave = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dataBR = s => s.slice(0, 10).split('-').reverse().join('/');
const dataHora = s => `${dataBR(s)} ${s.slice(11, 16)}`;
const mesBR = m => new Date(m + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const TRACO = '<span class="mu">–</span>', SEM_META = '<span class="av">sem meta</span>';

/* ---------- controles ---------- */
function filtro(rotulo, id, ops, valor, muda) {
  const l = document.createElement('label'), s = document.createElement('select');
  s.id = id;
  for (const [v, t] of ops) s.add(new Option(t, v, false, v === valor));
  s.onchange = () => muda(s.value);
  l.append(rotulo, s);
  return l;
}
function busca(rotulo, id, dica, muda) {
  const l = document.createElement('label'), i = document.createElement('input');
  Object.assign(i, { id, type: 'search', placeholder: dica, autocomplete: 'off' });
  i.oninput = () => muda(i.value);
  l.append(rotulo, i);
  return l;
}
function botao(texto, f, classe = 'b') {
  const b = document.createElement('button');
  Object.assign(b, { type: 'button', className: classe, textContent: texto, onclick: f });
  return b;
}
let tAviso;
function avisa(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 2500); }

/* ---------- tabela: ordena, fixa o total e copia para o Excel ----------
   coluna: { t: título, v: linha => valor, h: linha => html (opcional), d: casas decimais (número), n: true se número } */
class Tabela {
  constructor(el, { livre = false, ordem = 0, desc = false, detalhe = null, vazio = 'Nenhuma linha com esses filtros.' } = {}) {
    Object.assign(this, { el, livre, ordem, desc, detalhe, vazio, abertos: new Set() });
  }
  mostra(cols, linhas, totais = []) { Object.assign(this, { cols, linhas, totais }); this.pinta(); }
  ordenadas() {
    const c = this.cols[this.ordem] || this.cols[0], s = this.desc ? -1 : 1;
    return [...this.linhas].sort((a, b) => {
      const x = c.v(a), y = c.v(b);
      if (x == null || y == null) return (x == null) - (y == null);      // sem valor sempre no fim
      return s * (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true }));
    });
  }
  cel(c, l) { const v = c.v(l); return `<td class="${c.n ? 'n' : ''}">${c.h ? c.h(l) : v == null ? TRACO : c.n ? N[c.d || 0].format(v) : esc(v)}</td>`; }
  pinta() {
    const rolo = this.el.querySelector('.rolo'), pos = rolo ? [rolo.scrollLeft, rolo.scrollTop] : [0, 0], ls = this.ordenadas();
    this.el.innerHTML = `<div class="rolo${this.livre ? ' livre' : ''}" tabindex="0" role="region" aria-label="Tabela"><table><thead><tr>${this.cols.map((c, i) =>
      `<th scope="col" class="${c.n ? 'n' : ''}" aria-sort="${i === this.ordem ? this.desc ? 'descending' : 'ascending' : 'none'}"><button type="button" data-c="${i}">${esc(c.t)}<i aria-hidden="true">${i === this.ordem ? this.desc ? '↓' : '↑' : ''}</i></button></th>`).join('')}</tr>${
      this.totais.map((l, i) => `<tr class="${i ? 'soma' : ''}">${this.cols.map(c => this.cel(c, l)).join('')}</tr>`).join('')}</thead><tbody>${
      ls.map((l, i) => `<tr data-l="${i}">${this.cols.map(c => this.cel(c, l)).join('')}</tr>${this.detalhe && this.abertos.has(l.id) ? this.linhaDetalhe(l) : ''}`).join('')
      || `<tr><td colspan="${this.cols.length}" class="mu">${esc(this.vazio)}</td></tr>`}</tbody></table></div>`;
    this.el.querySelector('.rolo').scrollTo(...pos);
    this.el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      const i = +b.dataset.c;
      if (i === this.ordem) this.desc = !this.desc; else { this.ordem = i; this.desc = !!this.cols[i].n; }
      this.pinta(); this.el.querySelector(`[data-c="${i}"]`).focus({ preventScroll: true });
    });
    this.el.querySelectorAll('.ab').forEach(b => b.onclick = () => {
      const tr = b.closest('tr'), l = ls[tr.dataset.l], abre = !this.abertos.has(l.id);
      b.setAttribute('aria-expanded', abre);
      if (abre) { this.abertos.add(l.id); tr.insertAdjacentHTML('afterend', this.linhaDetalhe(l)); }
      else { this.abertos.delete(l.id); tr.nextElementSibling.remove(); }
    });
  }
  linhaDetalhe(l) { return `<tr class="det"><td colspan="${this.cols.length}">${this.detalhe(l)}</td></tr>`; }
  async copia() {
    const cel = (c, l) => {
      const v = c.x ? c.x(l) : c.v(l);
      if (v == null) return c.vazio || '';
      if (typeof v === 'number') return String(+v.toFixed(2)).replace('.', ',');
      const s = String(v).replace(/[\t\r\n]+/g, ' ');
      return /^[=+@-]/.test(s) ? "'" + s : s;                            // texto nunca vira fórmula no Excel
    };
    const txt = [this.cols.map(c => c.t).join('\t'), ...[...this.totais, ...this.ordenadas()].map(l => this.cols.map(c => cel(c, l)).join('\t'))].join('\n');
    try { await navigator.clipboard.writeText(txt); avisa(`${this.linhas.length} linhas copiadas`); }
    catch { avisa('O navegador não permitiu copiar'); }
  }
}
const copiar = t => { const b = botao('Copiar tabela', () => t.copia()); b.classList.add('dir'); return b; };

/* ---------- colunas comuns de meta e realizado ---------- */
const NIVEIS = { rotas: ['Rota', 'rota'], supervisoes: ['Supervisão', 'supervisao'], gerencias: ['Gerência', 'gerencia'] };
const opsNivel = [['rotas', 'Rota'], ['supervisoes', 'Supervisão'], ['gerencias', 'Gerência']];
function colsMedida(d, online) {
  const dif = l => l.meta == null ? null : l.real - l.meta;
  return [
    { t: 'Meta', n: 1, d, v: l => l.meta, h: l => l.meta == null ? SEM_META : N[d].format(l.meta), vazio: 'sem meta' },
    { t: 'Real', n: 1, d, v: l => l.real },
    ...(online ? [{ t: 'Online', n: 1, d, v: l => l.online }] : []),
    { t: 'Dif', n: 1, d, v: dif, h: l => { const x = dif(l); return x == null ? TRACO : `<span class="${x < 0 ? 'neg' : 'pos'}">${N[d].format(x)}</span>`; } },
    { t: '% da meta', n: 1, d: 1, v: l => pct(l.real, l.meta), h: l => l.meta == null ? TRACO : N[1].format(pct(l.real, l.meta)) + '%' }];
}
/* linhas de um nível, já com supervisão, gerência e canal */
function linhasNivel(est, nivel, dados, f) {
  const k = NIVEIS[nivel][1];
  return est[nivel].filter(e => dados[e[k]]).map(e => ({ id: e[k], nome: e[k], sup: e.supervisao, ger: e.gerencia, canais: e.canais || [e.canal], ...f(dados[e[k]], e[k]) }));
}
function colsNome(nivel) {
  return [{ t: NIVEIS[nivel][0], v: l => l.nome, h: l => `<b>${esc(l.nome)}</b>` },
    ...(nivel === 'rotas' ? [{ t: 'Supervisão', v: l => l.sup }] : []),
    ...(nivel !== 'gerencias' ? [{ t: 'Gerência', v: l => l.ger }] : []),
    { t: 'Canal', v: l => l.canais?.join(' e ') }];
}
function soma(ls, campos) {
  const o = {};
  for (const c of campos) { const v = ls.map(l => l[c]).filter(x => x != null); o[c] = v.length ? v.reduce((a, b) => a + b, 0) : c === 'meta' ? null : 0; }
  return o;
}
const opsGerencia = est => [['', 'Todas'], ...est.gerencias.map(g => [g.gerencia, g.gerencia])];
const passa = (l, e) => (!e.canal || l.canais.includes(e.canal)) && (!e.ger || l.ger === e.ger) && (!e.q || chave(`${l.nome} ${l.sup || ''} ${l.ger || ''}`).includes(chave(e.q.trim())));

/* ---------- seções ---------- */
const E = {
  ind: { k: 'pdvB2b', nivel: 'rotas', canal: '', ger: '', q: '' },
  imp: { nivel: 'gerencias', ger: '', det: null },
  cli: { rota: '', sit: '', q: '' },
  his: { mes: '', k: 'pdvB2b', nivel: 'gerencias' }
};
async function indicadores(m) {
  const [ind, est] = await Promise.all([ler('indicadores.json'), ler('estrutura.json')]), e = E.ind;
  e.q = '';
  m.innerHTML = '<div class="filtros"></div><div class="tb"></div><p class="nota">O total da API soma todas as rotas da hierarquia da meta, inclusive as que não aparecem na lista. Por isso, pode ser maior que a soma das linhas.</p>';
  const t = new Tabela(m.querySelector('.tb'));
  const pinta = () => {
    const d = casas(ind.indicadores[e.k].unidade), ls = linhasNivel(est, e.nivel, ind[e.nivel], x => x[e.k]).filter(l => passa(l, e));
    t.mostra([...colsNome(e.nivel), ...colsMedida(d, true)], ls,
      [{ nome: 'Total da API', ...ind.total[e.k] }, { nome: `Soma das linhas (${ls.length})`, ...soma(ls, ['meta', 'real', 'online']) }]);
  };
  const muda = k => v => { e[k] = v; if (k === 'nivel') { t.ordem = 0; t.desc = false; } pinta(); };
  m.querySelector('.filtros').append(
    filtro('Indicador', 'f-ind', Object.entries(ind.indicadores).map(([k, x]) => [k, x.nome]), e.k, muda('k')),
    filtro('Nível', 'f-niv', opsNivel, e.nivel, muda('nivel')),
    filtro('Canal', 'f-can', [['', 'Todos'], ['Mista', 'Mista'], ['Segmentada', 'Segmentada']], e.canal, muda('canal')),
    filtro('Gerência', 'f-ger', opsGerencia(est), e.ger, muda('ger')),
    busca('Buscar', 'f-bus', 'Rota, supervisão ou gerência', muda('q')), copiar(t));
  pinta();
}

async function imperdoaveis(m) {
  const [r, est, ind] = await Promise.all([ler('imperdoaveis/resumo.json'), ler('estrutura.json'), ler('indicadores.json')]), e = E.imp, q = r.faltaPoucoAte;
  m.innerHTML = '<div class="linha"></div><div class="duas"><section><div class="filtros"></div><div class="tb"></div><p class="nota">Clique em um nome para ver o detalhe dele. “Online” são os clientes que completaram a lista hoje.</p></section><div class="lado"></div></div>';
  const t = new Tabela(m.querySelector('.tb'));
  const numeros = () => {
    const [n, id] = e.det || [], x = id ? r[n][id] : r.total, on = id ? ind[n][id]?.imperdoaveis.online : Object.values(ind.rotas).reduce((a, y) => a + y.imperdoaveis.online, 0);
    m.querySelector('.linha').innerHTML = [[x.completos, `completos (${N[1].format(pct(x.completos, x.comLista) ?? 0)}%)`], [on ?? 0, 'completaram hoje'], [x.faltaPouco, `falta de 1 a ${q} itens`], [x.faltaMuito, `faltam ${q + 1} ou mais`], [x.comLista, 'clientes com lista'], [x.semLista, 'clientes sem lista']]
      .map(([v, s]) => `<div><b>${N[0].format(v)}</b><span>${s}</span></div>`).join('');
    const mx = x.itensQueMaisFaltam[0]?.clientes || 1, lado = m.querySelector('.lado');
    lado.innerHTML = `<section><div class="cab"><h2>${esc(id || 'Total')}: por segmento</h2></div><div class="seg"></div></section><section><h2>O que mais falta para quem está perto</h2><ul class="bar">${
      x.itensQueMaisFaltam.slice(0, 10).map(i => `<li><div><span>${esc(i.item)}</span><b>${N[0].format(i.clientes)} <small>${N[0].format(i.soFaltaEle)} só falta ele</small></b></div><i style="width:${i.clientes / mx * 100}%"></i></li>`).join('') || '<li class="mu">Nenhum cliente perto de completar.</li>'}</ul></section>`;
    if (id) lado.querySelector('.cab').append(botao('Voltar ao total', () => { e.det = null; numeros(); }));
    new Tabela(lado.querySelector('.seg'), { livre: true }).mostra([{ t: 'Segmento', v: l => l.lista }, { t: 'Clientes', n: 1, v: l => l.clientes }, { t: 'Completos', n: 1, v: l => l.completos },
      { t: '%', n: 1, d: 1, v: l => pct(l.completos, l.clientes), h: l => N[1].format(pct(l.completos, l.clientes)) + '%' }], x.porSegmento);
  };
  const pinta = () => {
    const ls = linhasNivel(est, e.nivel, r[e.nivel], (x, id) => ({ ...x, online: ind[e.nivel][id]?.imperdoaveis.online ?? 0 })).filter(l => !e.ger || l.ger === e.ger);
    t.mostra([{ t: NIVEIS[e.nivel][0], v: l => l.nome, h: l => l.id ? `<button type="button" class="lk" data-id="${esc(l.id)}">${esc(l.nome)}</button>` : `<b>${esc(l.nome)}</b>` },
      { t: 'Com lista', n: 1, v: l => l.comLista }, { t: 'Completos', n: 1, v: l => l.completos }, { t: 'Online', n: 1, v: l => l.online },
      { t: '% completos', n: 1, d: 1, v: l => pct(l.completos, l.comLista), h: l => l.comLista ? N[1].format(pct(l.completos, l.comLista)) + '%' : TRACO },
      { t: `Faltam 1 a ${q}`, n: 1, v: l => l.faltaPouco }, { t: `Faltam ${q + 1}+`, n: 1, v: l => l.faltaMuito }, { t: 'Sem lista', n: 1, v: l => l.semLista }],
      ls, [{ nome: `Soma das linhas (${ls.length})`, ...soma(ls, ['comLista', 'completos', 'online', 'faltaPouco', 'faltaMuito', 'semLista']) }]);
  };
  m.querySelector('.tb').addEventListener('click', ev => {
    const b = ev.target.closest('.lk');
    if (!b) return;
    e.det = [e.nivel, b.dataset.id]; numeros();
    (innerWidth <= 960 ? m.querySelector('.lado') : m.querySelector('.linha')).scrollIntoView({ block: 'nearest' });
    avisa(`Detalhe de ${b.dataset.id}`);
  });
  m.querySelector('.filtros').append(
    filtro('Nível', 'f-niv', opsNivel, e.nivel, v => { e.nivel = v; t.ordem = 0; t.desc = false; pinta(); }),
    filtro('Gerência', 'f-ger', opsGerencia(est), e.ger, v => { e.ger = v; pinta(); }), copiar(t));
  numeros(); pinta();
}

async function clientes(m) {
  const [est, on, res] = await Promise.all([ler('estrutura.json'), ler('online.json'), ler('imperdoaveis/resumo.json')]), e = E.cli, q = res.faltaPoucoAte;
  e.rota ||= est.rotas[0].rota; e.q = '';
  m.innerHTML = '<div class="filtros"></div><p class="nota" style="margin:0 0 12px" role="status"></p><div class="tb"></div>';
  const t = new Tabela(m.querySelector('.tb'), { ordem: 4, vazio: 'Nenhum cliente com esses filtros nesta rota.',
    detalhe: l => `<ul>${l.faltam.map(f => `<li>${esc(f.item)}<small>${f.falta ? 'Falta: ' + esc(f.falta) : 'Pedido de hoje, ainda não faturado'}</small></li>`).join('')}</ul>` });
  let lista = [], vez = 0;
  const sit = c => c.completo == null ? 'sem' : c.completo ? 'ok' : hoje.has(c.cliente) ? 'hoje' : c.faltam.length <= q ? 'pouco' : 'muito';
  const NOME = { ok: 'Completo', hoje: 'Completou hoje', pouco: `Faltam 1 a ${q}`, muito: `Faltam ${q + 1} ou mais`, sem: 'Sem lista' }, COR = { ok: 'pos', hoje: 'pos', sem: 'mu' };
  let hoje = new Set();
  const pinta = () => {
    const ls = lista.filter(c => (!e.sit || c.sit === e.sit) && (!e.q || chave(`${c.cliente} ${c.nome}`).includes(chave(e.q.trim())))), r = est.rotas.find(x => x.rota === e.rota);
    m.querySelector('.nota').textContent = `Rota ${e.rota} · ${r.supervisao} · ${r.gerencia} · ${r.canal} · ${ls.length} de ${lista.length} clientes`;
    t.mostra([
      { t: 'Cliente', v: l => l.nome, h: l => l.faltam.length ? `<button type="button" class="ab" aria-expanded="${t.abertos.has(l.id)}">${esc(l.nome)}</button>` : `<span class="semfaltas">${esc(l.nome)}</span>` },
      { t: 'Código', v: l => l.cliente }, { t: 'Segmento', v: l => l.segmento }, { t: 'Visita', v: l => l.diasVisita.join(', ') || null },
      { t: 'Faltam', n: 1, v: l => l.lista ? l.faltam.length : null },
      { t: 'Comprados', n: 1, v: l => l.lista ? l.itensComprados : null, h: l => l.lista ? `${l.itensComprados} de ${l.itensLista}` : TRACO },
      { t: 'Situação', v: l => NOME[l.sit], h: l => `<span class="${COR[l.sit] || ''}">${NOME[l.sit]}</span>` },
      ], ls);
  };
  const carrega = async () => {
    const n = ++vez, d = await ler(`rotas/${e.rota}/clientes.json`);
    if (n !== vez) return;                                                // trocou de rota antes de chegar
    hoje = new Set(on.completaramHoje[e.rota] || []); t.abertos.clear();
    lista = d.clientes.map(c => ({ ...c, id: c.cliente, sit: sit(c) }));
    pinta();
  };
  m.querySelector('.filtros').append(
    filtro('Rota', 'f-rota', est.rotas.map(r => [r.rota, `${r.rota} · ${r.supervisao}`]), e.rota, v => { e.rota = v; carrega().catch(erro); }),
    filtro('Situação', 'f-sit', [['', 'Todas'], ...Object.entries(NOME)], e.sit, v => { e.sit = v; pinta(); }),
    busca('Buscar nesta rota', 'f-bus', 'Nome ou código', v => { e.q = v; pinta(); }), copiar(t));
  await carrega();
}

async function historico(m) {
  const [hx, est, st, cal, it] = await Promise.all([ler('historico/index.json'), ler('estrutura.json'), ler('status.json'), ler('calendario.json'), ler('itens.json')]), e = E.his;
  e.mes ||= hx.meses[0] || '';
  m.innerHTML = `<div class="duas"><section><h2>Meses fechados</h2><div class="filtros"></div><div class="tb"></div></section><div class="lado"><section><h2>Situação da API</h2><dl>
    <dt>Última atualização</dt><dd>${dataHora(st.geradoEm)}</dd><dt>Carga completa</dt><dd>${dataHora(st.completoEm)}</dd><dt>Realizado até</dt><dd>${dataBR(cal.posicaoRealizado)}</dd>
    <dt>Dias úteis</dt><dd>${cal.diasUteisFechados} fechados de ${cal.diasUteis}; restam ${cal.diasUteisRestantes}, com o dia ${dataBR(cal.hoje).slice(0, 5)}</dd><dt>Rotas</dt><dd>${st.rotas}</dd>
    <dt>Avisos</dt><dd class="${st.avisos.length ? 'av' : ''}">${st.avisos.map(esc).join('<br>') || 'Nenhum'}</dd></dl></section>
    <section><h2>Itens de cada lista</h2>${it.segmentos.map(s => `<details><summary>${esc(s.lista)} (${s.itens.length})</summary><ul>${s.itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul></details>`).join('')}</section></div></div>`;
  const alvo = m.querySelector('.tb');
  if (!e.mes) { alvo.innerHTML = '<p class="mu">Ainda não há mês fechado.</p>'; return; }
  const t = new Tabela(alvo);
  let vez = 0;
  const pinta = async () => {
    const n = ++vez, h = await ler(`historico/${e.mes}.json`);
    if (n !== vez) return;
    const ls = linhasNivel(est, e.nivel, h[e.nivel], x => x[e.k]);
    t.mostra([...colsNome(e.nivel).filter(c => e.nivel === 'rotas' ? c.t !== 'Canal' : true), ...colsMedida(casas(h.indicadores[e.k].unidade), false)], ls, [{ nome: 'Total da API', ...h.total[e.k] }]);
  };
  const ind = (await ler('indicadores.json')).indicadores, muda = k => v => { e[k] = v; if (k === 'nivel') { t.ordem = 0; t.desc = false; } pinta().catch(erro); };
  m.querySelector('.filtros').append(filtro('Mês', 'f-mes', hx.meses.map(x => [x, mesBR(x)]), e.mes, muda('mes')),
    filtro('Indicador', 'f-ind', Object.entries(ind).map(([k, x]) => [k, x.nome]), e.k, muda('k')), filtro('Nível', 'f-niv', opsNivel, e.nivel, muda('nivel')), copiar(t));
  await pinta();
}

/* ---------- navegação ---------- */
const ABAS = { indicadores: ['Indicadores', indicadores], imperdoaveis: ['Imperdoáveis', imperdoaveis], clientes: ['Clientes por rota', clientes], historico: ['Histórico e situação', historico] };
function erro(x) {
  console.error(x);
  $('#conteudo').innerHTML = `<p class="msg"><b>Não foi possível ler os dados da API.</b><br>${location.protocol === 'file:'
    ? 'O navegador bloqueia a leitura quando o arquivo é aberto direto. Na pasta do projeto, rode <code>python -m http.server 8000 --bind 127.0.0.1 -d site</code> e abra <code>http://localhost:8000</code>.'
    : 'Confira a conexão e recarregue a página. Detalhe: ' + esc(x.message)}</p>`;
}
let volta = 0;
async function abre() {
  const id = ABAS[location.hash.slice(1)] ? location.hash.slice(1) : 'indicadores', n = ++volta;
  $('nav').innerHTML = Object.entries(ABAS).map(([k, [t]]) => `<a href="#${k}"${k === id ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  const centra = () => { const a = $('nav [aria-current]'), nav = $('nav'); nav.scrollLeft = a.offsetLeft - nav.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; };
  centra(); document.fonts.ready.then(centra);                            // a fonte muda a largura das abas
  const m = document.createElement('div');
  try {
    const st = await ler('status.json'), cal = await ler('calendario.json');
    $('#atualizado').textContent = `${mesBR(st.mes)} · atualizado em ${dataHora(st.geradoEm)}`;
    $('#rodape').textContent = `Fonte: SAP Datasphere · realizado até ${dataBR(cal.posicaoRealizado)} · online de ${dataHora(st.geradoEm)}`;
    await ABAS[id][1](m);
    if (n === volta) $('#conteudo').replaceChildren(m);
  } catch (x) { if (n === volta) erro(x); }
}
addEventListener('hashchange', abre);
abre();
