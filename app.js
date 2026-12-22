// =========================================================
// WISHLIST A DOIS · app
// =========================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { CONFIG } from './config.js';
import { FISCAIS } from './celebra.js';

const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
const app = document.getElementById('app');
const S = { user: null, me: null, par: null, code: null, pp: null, pets: [] };
let acts = {};
let draft = null;   // rascunho do desejo/lugar sendo editado

// ---------- utilidades ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
const rand4 = () => 1 + Math.floor(Math.random() * 4);
const sortida = (n) => `sortida-${n || 1}.svg`;
const imgFallback = (n) => `onerror="this.onerror=null;this.src='${sortida(n)}'"`;
const primeiroNome = (p) => (p?.name || 'seu par').split(' ')[0];
const brl = (n) => n == null ? '' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const FAIXAS = { baratezas: 'BARATEZAS', medios: 'MÉDIOS', caros: 'CAROS' };
const FAIXA_TXT = { baratezas: 'até R$200', medios: 'R$200 a 400', caros: '+R$400' };
const PRIOR = { muito: 'QUERO MUITO', quero: 'QUERO', legal: 'SERIA LEGAL' };
const faixaDoPreco = (p) => p == null || p === '' ? null : Number(p) < 200 ? 'baratezas' : Number(p) <= 400 ? 'medios' : 'caros';

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

// Ao redesenhar a MESMA tela (ex.: tocar num botão de opção), mantém a rolagem.
// Só volta pro topo quando muda de tela.
let ultimaTela = null;
function render(html, handlers = {}) {
  acts = handlers;
  const y = window.scrollY;
  const mesmaTela = location.hash === ultimaTela;
  app.innerHTML = html;
  window.scrollTo(0, mesmaTela ? y : 0);
  ultimaTela = location.hash;
}

// ações que valem em qualquer tela
const globais = {
  sair: async () => { if (!confirm('Sair da sua conta?')) return; await sb.auth.signOut(); location.hash = '#/'; route(); },
};

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = acts[el.dataset.act] || globais[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  fn(el, e);
});
app.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && acts[el.dataset.change]) acts[el.dataset.change](el, e);
});
app.addEventListener('keydown', (e) => {
  const el = e.target.closest('[data-enter]');
  if (el && e.key === 'Enter' && acts[el.dataset.enter]) { e.preventDefault(); acts[el.dataset.enter](el, e); }
});

function limparLink(u) {
  try {
    const url = new URL(u.trim());
    if (/amazon\./.test(url.hostname)) {
      const m = url.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (m) return `https://${url.hostname}/dp/${m[1]}`;
    }
    return url.toString();
  } catch { return u.trim(); }
}
const lojaDoLink = (u) => {
  try {
    const h = new URL(u).hostname.replace(/^www\.|^loja\./, '');
    const mapa = { 'amazon.com.br': 'Amazon', 'shopee.com.br': 'Shopee', 'mercadolivre.com.br': 'Mercado Livre', 'chicorei.com': 'Chico Rei' };
    for (const k in mapa) if (h.endsWith(k)) return mapa[k];
    const b = h.split('.')[0]; return b.charAt(0).toUpperCase() + b.slice(1);
  } catch { return ''; }
};

async function subirFoto(file, pasta) {
  const bmp = await createImageBitmap(file);
  const max = 1200, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  const path = `${S.user.id}/${pasta}-${Date.now()}.jpg`;
  const { error } = await sb.storage.from('fotos').upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return sb.storage.from('fotos').getPublicUrl(path).data.publicUrl;
}

function escolherArquivo() {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => res(i.files[0] || null);
    i.click();
  });
}

async function chamar(nome, body) {
  const { data, error } = await sb.functions.invoke(nome, { body });
  if (error) return { ok: false };
  return data || { ok: false };
}

// ---------- dados ----------
async function carregarBase() {
  const { data: { user } } = await sb.auth.getUser();
  S.user = user;
  if (!user) return;
  const { data: perfis } = await sb.from('profiles').select('*');
  S.me = (perfis || []).find((p) => p.id === user.id) || { id: user.id };
  S.par = (perfis || []).find((p) => p.id !== user.id) || null;
  S.code = null;
  if (S.me.couple_id) {
    const [{ data }, { data: pp }, { data: pets }] = await Promise.all([
      sb.from('couples').select('code').maybeSingle(),
      sb.from('pet_profile').select('*').maybeSingle(),
      sb.from('pets').select('*').order('created_at'),
    ]);
    S.code = data?.code || null;
    S.pp = pp || null;
    S.pets = pets || [];
  }
}

// ---------- roteamento ----------
async function route() {
  const h = location.hash || '#/';
  if (/access_token|error_description/.test(h)) { history.replaceState(null, '', location.pathname); }
  await carregarBase();
  const convite = new URLSearchParams(location.search).get('c');
  if (convite) { localStorage.setItem('convite', convite.toUpperCase()); history.replaceState(null, '', location.pathname + location.hash); }

  if (!S.user) return telaEntrar();

  const pendente = localStorage.getItem('convite');
  if (pendente && !S.par) {
    const { error } = await sb.rpc('join_couple', { p_code: pendente });
    localStorage.removeItem('convite');
    if (error) toast(msgErro(error)); else { toast('Pronto, vocês estão ligados!'); await carregarBase(); }
  }

  if (!S.me.name) return telaPerfilEditar(true);

  const p = (location.hash || '#/').slice(2).split('/');
  if (p[0] === 'perfil') return telaPerfilEditar(false);
  if (p[0] === 'convite') return telaConvite();
  if (p[0] === 'desejo') return telaDesejo(p[1]);
  if (p[0] === 'importar') return telaImportar();
  if (p[0] === 'lugar') return telaNovoLugar();
  if (p[0] === 'pets' || p[0] === 'petdesejo' || p[0] === 'petlugar') {
    if (!S.me.couple_id) return go('#/convite');
    if (p[0] === 'petdesejo') return telaDesejo(p[1], true);
    if (p[0] === 'petlugar') return telaNovoLugar(true);
    if (p[1] === 'editar') return telaPetsEditar();
    return telaPets(p[1] || 'desejos');
  }
  if (p[0] === 'eu' || p[0] === 'par') {
    const quem = p[0] === 'par' && S.par ? 'par' : 'eu';
    return telaPerfil(quem, p[1] || 'desejos');
  }
  if (!S.me.couple_id) return go('#/convite');
  return go('#/eu/desejos');
}

function msgErro(e) {
  const m = e?.message || '';
  if (m.includes('codigo_invalido')) return 'Esse código não existe. Confere as letras?';
  if (m.includes('casal_completo')) return 'Esse casal já tem duas pessoas.';
  if (m.includes('ja_tem_par')) return 'Você já está ligada a outra pessoa.';
  return 'Algo deu errado. Tenta de novo?';
}

// ---------- ENTRADA ----------
function telaEntrar(modo = 'entrar', email = '') {
  const temConvite = localStorage.getItem('convite');
  const criar = modo === 'criar';
  render(`
  <div style="height:24px"></div>
  <div class="win">
    <div class="bar"><span>wishlist_a_dois.exe</span><span aria-hidden="true">_ □ X</span></div>
    <div class="grid" style="height:200px;background-color:var(--mint);border-bottom:2px solid var(--ink)"><img src="logo.svg" alt="Duas caveirinhas dividindo um presente" style="width:100%;height:100%"></div>
    <div class="pad" style="align-items:center;padding:22px 16px"><h1 style="font-size:28px;line-height:1.05;text-align:center">WISHLIST<br>A DOIS</h1></div>
  </div>
  ${temConvite ? `<div class="status"><i></i><span>Convite guardado: <b>${esc(temConvite)}</b>. Depois de entrar, vocês já ficam ligados.</span></div>` : ''}
  <div class="win">
    <div class="bar"><span>${criar ? 'criar_conta.exe' : 'entrar.exe'}</span></div>
    <div class="pad">
      <label class="f">E-mail<input id="email" type="email" autocomplete="email" inputmode="email" placeholder="voce@email.com" value="${esc(email)}"></label>
      <label class="f">Senha${criar ? ' (mínimo 6 caracteres)' : ''}<input id="senha" type="password" autocomplete="${criar ? 'new-password' : 'current-password'}" data-enter="ok"></label>
      <button class="btn y" data-act="ok">${criar ? 'CRIAR CONTA' : 'ENTRAR'}</button>
      <button class="link dk" data-act="trocar">${criar ? 'Já tenho conta: entrar' : 'Primeira vez? Criar conta'}</button>
    </div>
  </div>
  <button class="link" data-act="convite">Recebi um convite do meu par</button>
  `, {
    ok: async (b) => {
      const em = document.getElementById('email').value.trim();
      const pw = document.getElementById('senha').value;
      if (!/^\S+@\S+\.\S+$/.test(em)) return toast('Confere o e-mail?');
      if (pw.length < 6) return toast('A senha precisa ter pelo menos 6 caracteres.');
      b.disabled = true;
      const r = criar ? await sb.auth.signUp({ email: em, password: pw }) : await sb.auth.signInWithPassword({ email: em, password: pw });
      b.disabled = false;
      if (r.error) {
        const m = r.error.message || '';
        if (/already registered|already exists/i.test(m)) return toast('Esse e-mail já tem conta. Toque em "entrar".');
        if (/invalid login/i.test(m)) return toast('E-mail ou senha errados.');
        if (/confirm/i.test(m)) return toast('Falta desligar a confirmação de e-mail no Supabase (veja o guia).');
        return toast('Não deu certo. Tenta de novo?');
      }
      if (criar && !r.data.session) return toast('Conta criada, mas o Supabase pediu confirmação por e-mail. Veja o passo 1.2 do guia.');
      route();
    },
    trocar: () => telaEntrar(criar ? 'entrar' : 'criar', document.getElementById('email').value.trim()),
    convite: () => {
      const c = prompt('Digite o código que seu par mandou:');
      if (c && c.trim()) { localStorage.setItem('convite', c.trim().toUpperCase()); telaEntrar('criar'); }
    },
  });
}

// ---------- PERFIL (criar / editar) ----------
function telaPerfilEditar(onboarding) {
  const m = S.me;
  const tmp = { avatar_url: m.avatar_url, cover_url: m.cover_url };
  const desenhar = () => render(`
  ${onboarding ? passos(1) : `<button class="link" style="align-self:flex-start" data-act="voltar">&lt; voltar</button>`}
  <div class="win">
    <div class="bar"><span>${onboarding ? 'novo_perfil.exe' : 'editar_perfil.exe'}</span><span>QUEM É VOCÊ?</span></div>
    <div style="position:relative">
      <div class="cover grid" style="${tmp.cover_url ? `background-image:url('${esc(tmp.cover_url)}')` : ''}">
        <button class="btn c sm" style="position:absolute;right:8px;top:8px" data-act="capa">+ CAPA</button>
      </div>
      <button class="avatar" aria-label="Trocar foto de perfil" data-act="foto" style="position:absolute;left:14px;bottom:-40px;${tmp.avatar_url ? `background-image:url('${esc(tmp.avatar_url)}');font-size:0` : 'font-size:11px'}">${tmp.avatar_url ? '' : 'FOTO'}</button>
    </div>
    <div class="pad" style="padding-top:52px">
      <label class="f">Seu nome<input id="nome" value="${esc(m.name || '')}" placeholder="Debora"></label>
      <label class="f">Como quer aparecer (@)<input id="handle" value="${esc(m.handle || '')}" placeholder="@debora"></label>
      <label class="f">Uma frase sobre você (opcional)<input id="bio" value="${esc(m.bio || '')}" placeholder="ex.: fã de café, show e caveirinha"></label>
      <label class="f">Seu aniversário<input id="niver" type="date" value="${esc(paraISO(m.birthday))}"></label>
      <div class="small">O dia e o mês servem pra lembrar seu par com antecedência.</div>
    </div>
  </div>
  <button class="btn y" data-act="salvar">${onboarding ? 'CONTINUAR' : 'SALVAR'}</button>
  ${onboarding ? '' : `<button class="link" data-act="sair">sair da conta</button>`}
  `, {
    voltar: () => history.back(),
    capa: async () => { const f = await escolherArquivo(); if (!f) return; toast('Subindo a capa...'); try { tmp.cover_url = await subirFoto(f, 'capa'); guardarCampos(); desenhar(); } catch { toast('Não deu pra subir a foto.'); } },
    foto: async () => { const f = await escolherArquivo(); if (!f) return; toast('Subindo a foto...'); try { tmp.avatar_url = await subirFoto(f, 'avatar'); guardarCampos(); desenhar(); } catch { toast('Não deu pra subir a foto.'); } },
    salvar: async (b) => {
      guardarCampos();
      if (!m.name) return toast('Coloca pelo menos seu nome.');
      b.disabled = true;
      const { error } = await sb.from('profiles').update({
        name: m.name, handle: m.handle, bio: m.bio, birthday: m.birthday || null, avatar_url: tmp.avatar_url, cover_url: tmp.cover_url,
      }).eq('id', S.user.id);
      b.disabled = false;
      if (error) return toast('Não deu pra salvar.');
      go(onboarding || !S.me.couple_id ? '#/convite' : '#/eu/desejos');
    },
    sair: async () => { await sb.auth.signOut(); location.hash = '#/'; route(); },
  });
  const guardarCampos = () => {
    const v = (id) => document.getElementById(id)?.value.trim();
    m.name = v('nome'); m.bio = v('bio');
    const iso = v('niver'); if (iso) { const [a, mo, d] = iso.split('-'); m.birthday = `${d}/${mo}/${a}`; } else if (document.getElementById('niver')) m.birthday = '';
    let hd = v('handle') || ''; if (hd && !hd.startsWith('@')) hd = '@' + hd; m.handle = hd;
  };
  desenhar();
}

const paraISO = (b) => { const x = (b || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return x ? `${x[3]}-${x[2]}-${x[1]}` : ''; };

const passos = (n) => `<div style="display:flex;align-items:center;gap:8px;color:var(--cream);font-size:12px"><span class="px">PASSO ${n} DE 2</span><div class="progress" style="flex:1;border-color:var(--cream)"><div style="width:${50 * n}%;background:var(--yellow)"></div></div></div>`;

// ---------- CONVITE ----------
async function telaConvite() {
  const link = S.code ? `${location.origin}${location.pathname}?c=${S.code}` : '';
  const { data: datas } = S.me.couple_id ? await sb.from('couple_dates').select('*').order('date') : { data: [] };
  render(`
  ${S.par ? `<button class="link" style="align-self:flex-start" data-act="perfil">&lt; voltar</button>` : passos(2)}
  <div class="win">
    <div class="bar"><span>chamar_par.exe</span><span>CONVITE</span></div>
    <div class="pad">
      ${S.par ? `<div class="status"><i></i><span><b>${esc(S.par.name)}</b> já está com você aqui. Tudo ligado!</span></div>` : S.code ? `
        <div style="font-size:14px;font-weight:700;color:var(--ink2);line-height:1.4">Agora chama seu par pra montar a lista dele também.</div>
        <div class="small">Código do casal</div>
        <div style="display:flex;gap:8px"><div class="code">${esc(S.code)}</div><button class="btn c sm" style="min-height:52px" data-act="copiar">COPIAR</button></div>
        <a class="btn m" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Vem montar nossa wishlist! Abre esse link e entra com seu e-mail: ${link}`)}">MANDAR NO WHATSAPP</a>
        <div class="status busy"><i></i><span>Esperando seu par entrar. Quando entrar, vocês veem a lista um do outro.</span></div>
        <button class="btn c sm" data-act="atualizar">JÁ ENTROU? ATUALIZAR</button>
      ` : `
        <div style="font-size:14px;font-weight:700;color:var(--ink2);line-height:1.4">Você começa o casal ou entra no do seu par?</div>
        <button class="btn y" data-act="gerar">GERAR NOSSO CÓDIGO</button>
        <div class="small">Recebeu um código?</div>
        <div style="display:flex;gap:8px"><input id="cod" placeholder="ABC123" maxlength="8" style="text-transform:uppercase;font-family:var(--px);letter-spacing:3px" data-enter="entrar"><button class="btn sm" style="min-height:44px" data-act="entrar">ENTRAR</button></div>
      `}
    </div>
  </div>
  ${S.me.couple_id ? `
  <div class="win">
    <div class="bar"><span>datas_do_casal.app</span><span>OPCIONAL</span></div>
    <div class="pad">
      ${(datas || []).map((d) => `<div class="small">• ${esc(d.title)}: ${new Date(d.date + 'T12:00').toLocaleDateString('pt-BR')}</div>`).join('')}
      <label class="f">Nome da data<input id="dt-nome" placeholder="ex.: Começo do namoro"></label>
      <label class="f">Dia<input id="dt-dia" type="date"></label>
      <button class="btn c sm" data-act="data">+ GUARDAR DATA</button>
    </div>
  </div>` : ''}
  <button class="btn y" data-act="perfil">IR PRO MEU PERFIL</button>
  `, {
    gerar: async () => { const { error } = await sb.rpc('create_couple'); if (error) return toast(msgErro(error)); await carregarBase(); telaConvite(); },
    entrar: async () => {
      const c = document.getElementById('cod').value.trim();
      if (!c) return;
      const { error } = await sb.rpc('join_couple', { p_code: c });
      if (error) return toast(msgErro(error));
      toast('Pronto, vocês estão ligados!'); await carregarBase(); telaConvite();
    },
    copiar: async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado!'); } catch { toast(S.code); } },
    atualizar: async () => { await carregarBase(); telaConvite(); },
    data: async () => {
      const t = document.getElementById('dt-nome').value.trim(), d = document.getElementById('dt-dia').value;
      if (!t || !d) return toast('Coloca o nome e o dia.');
      const { error } = await sb.from('couple_dates').insert({ title: t, date: d });
      if (error) return toast('Não deu pra salvar a data.');
      toast('Data guardada!'); telaConvite();
    },
    perfil: () => go('#/eu/desejos'),
  });
}

// ---------- PERFIL (ver) ----------
async function telaPerfil(quem, aba) {
  const p = quem === 'eu' ? S.me : S.par;
  const meu = quem === 'eu';
  const [{ data: desejos }, { data: lugares }] = await Promise.all([
    sb.from('wishes').select('*').eq('owner_id', p.id).order('created_at', { ascending: false }),
    sb.from('places').select('*').eq('owner_id', p.id).order('created_at', { ascending: false }),
  ]);
  let compras = new Set();
  if (!meu) {
    const { data } = await sb.from('purchases').select('wish_id');
    compras = new Set((data || []).map((c) => c.wish_id));
  }
  const base = `#/${quem}`;
  const cab = `
  ${trocaPerfil(quem, aba)}
  <div class="win">
    <div class="cover grid" style="${p.cover_url ? `background-image:url('${esc(p.cover_url)}')` : ''}"></div>
    <div class="bar" style="border-top:2px solid var(--ink)"><span>perfil.exe</span>${meu ? `<span style="display:flex;gap:14px"><a href="#/perfil">EDITAR</a><button data-act="sair">SAIR</button></span>` : '<span></span>'}</div>
    <div class="pad" style="flex-direction:row;align-items:center">
      <div class="avatar" style="${p.avatar_url ? `background-image:url('${esc(p.avatar_url)}');font-size:0` : ''}">${p.avatar_url ? '' : esc((p.name || '?')[0].toUpperCase())}</div>
      <div class="grow">
        <h2 style="font-size:20px">${esc((p.name || '').toUpperCase())}</h2>
        <div class="small">${esc(p.handle || '')}${S.par ? ` · par de ${esc((meu ? S.par : S.me).handle || primeiroNome(meu ? S.par : S.me))}` : ''}</div>
        ${p.bio ? `<div class="small" style="margin-top:2px">${esc(p.bio)}</div>` : ''}
      </div>
    </div>
    <div class="stats"><div><b>${(desejos || []).length}</b>desejos</div><div><b>${(lugares || []).length}</b>lugares</div><div><b>${esc(p.measures?.camiseta || p.measures?.blusa || '?')}</b>camiseta</div></div>
  </div>
  <nav class="tabs" aria-label="Abas do perfil">
    ${['desejos', 'medidas', 'lugares', 'datas'].map((t) => `<a href="${base}/${t}" class="${aba === t ? 'on' : ''}">${t.toUpperCase()}</a>`).join('')}
  </nav>`;

  if (aba === 'desejos') return abaDesejos(cab, p, meu, desejos || [], compras);
  if (aba === 'medidas') return abaMedidas(cab, p, meu);
  if (aba === 'lugares') return abaLugares(cab, p, meu, lugares || []);
  return abaDatas(cab);
}

function abaDesejos(cab, p, meu, desejos, compras) {
  let filtro = sessionStorage.getItem('filtro') || 'todos';
  const desenhar = () => {
    const lista = desejos.filter((w) => filtro === 'todos' || w.tier === filtro);
    render(`${cab}
    ${meu ? `<div style="display:flex;gap:8px">
      <a href="#/desejo/novo" class="btn y shadow" style="flex:1;font-size:14px"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>ADICIONAR PRESENTE</a>
      <a href="#/importar" class="btn c shadow sm" style="min-height:52px">IMPORTAR</a></div>` : ''}
    <div class="win">
      <div class="bar"><span>desejos.txt</span><span>${lista.length}</span></div>
      <div class="chips" style="padding:8px;border-bottom:2px solid var(--ink)">
        ${['todos', 'baratezas', 'medios', 'caros'].map((f) => `<button class="chip ${filtro === f ? 'on' : ''}" data-act="filtro" data-f="${f}">${f === 'todos' ? 'TUDO' : FAIXA_TXT[f].toUpperCase()}</button>`).join('')}
      </div>
      <div class="list">
        ${lista.length ? lista.map((w) => itemDesejo(w, meu, compras.has(w.id))).join('') : `<div class="empty">${meu ? 'Nenhum presente ainda. Bora adicionar o primeiro?' : `${esc(primeiroNome(p))} ainda não colocou presentes aqui.`}</div>`}
      </div>
    </div>
    ${!meu && desejos.length ? `<div class="small light">A marcação "já comprei" só você vê. ${esc(primeiroNome(p))} continua vendo a lista normal.</div>` : ''}
    `, {
      filtro: (b) => { filtro = b.dataset.f; sessionStorage.setItem('filtro', filtro); desenhar(); },
      comprei: async (b) => {
        const id = b.dataset.id;
        if (compras.has(id)) { await sb.from('purchases').delete().eq('wish_id', id); compras.delete(id); toast('Desmarcado.'); }
        else { const { error } = await sb.from('purchases').insert({ wish_id: id }); if (error) return toast('Não deu pra marcar.'); compras.add(id); toast('Garantido! Fica entre nós.'); }
        desenhar();
      },
    });
  };
  desenhar();
}

function itemDesejo(w, meu, comprado) {
  const info = [w.tier ? FAIXA_TXT[w.tier] : null, w.store, w.size ? `tam. ${w.size}` : null, w.price != null ? brl(w.price) : null].filter(Boolean).join(' · ');
  return `<div class="item">
    <img class="thumb" alt="" src="${esc(w.image_url || sortida(w.generic_img))}" ${imgFallback(w.generic_img)}>
    <div class="grow">
      <div class="t">${esc(w.title)}</div>
      <div class="s">${esc(info)}</div>
      <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap">
        ${w.priority === 'muito' ? '<span class="tag">QUERO MUITO</span>' : ''}
        ${!meu && comprado ? '<span class="tag m">GARANTIDO POR VOCÊ</span>' : ''}
      </div>
      ${w.note ? `<div class="s muted" style="margin-top:2px">${esc(w.note)}</div>` : ''}
    </div>
    <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
      ${w.url ? `<a class="px" style="font-size:11px;min-height:32px;display:flex;align-items:center" href="${esc(w.url)}" target="_blank" rel="noopener">ABRIR</a>` : ''}
      ${meu ? `<a class="px" style="font-size:11px;min-height:32px;display:flex;align-items:center" href="#/desejo/${w.id}">EDITAR</a>`
        : `<button class="btn ${comprado ? 'm' : 'c'} sm" data-act="comprei" data-id="${w.id}">${comprado ? 'COMPREI ✓' : 'JÁ COMPREI'}</button>`}
    </div>
  </div>`;
}

// ---------- MEDIDAS ----------
const CAMPOS = {
  masc: [['camiseta', 'Camiseta', 'ex.: G'], ['camisa', 'Camisa social', 'ex.: 3 ou M'], ['calca', 'Calça (número)', 'ex.: 42'], ['bermuda', 'Bermuda', 'ex.: 40'], ['jaqueta', 'Jaqueta / moletom', 'ex.: G'], ['cueca', 'Cueca', 'ex.: M']],
  fem: [['blusa', 'Blusa / camiseta', 'ex.: M'], ['busto', 'Busto (cm)', 'ex.: 92'], ['cintura', 'Cintura (cm)', 'ex.: 72'], ['quadril', 'Quadril (cm)', 'ex.: 100'], ['calca_f', 'Calça (número)', 'ex.: 38'], ['sutia', 'Sutiã', 'ex.: 44 ou M'], ['vestido', 'Vestido', 'ex.: M'], ['caimento', 'Caimento preferido', 'ex.: oversized']],
  comum: [['calcado', 'Calçado', 'ex.: 41'], ['anel', 'Anel (aro)', 'ex.: 22']],
  gostos: [['time', 'Time do coração', 'ex.: Vasco'], ['cheiro', 'Cheiro ou perfume que curte', 'ex.: amadeirado'], ['comida', 'Comida ou doce favorito', 'ex.: pão de queijo'], ['coleciona', 'Coleciona alguma coisa?', 'ex.: figures, livros'], ['experiencia', 'Experiência ou objeto?', 'ex.: prefiro passeio a objeto']],
};

function abaMedidas(cab, p, meu) {
  const med = { ...(p.measures || {}) };
  const gos = { ...(p.likes || {}) };
  let fit = p.fit || 'masc';
  let cores = Array.isArray(gos.cores) ? [...gos.cores] : [];
  let naoQuero = [...(p.dislikes || [])];

  if (!meu) {
    const kv = (lista, obj) => lista.map(([k, l]) => `<div>${esc(l)}<b class="${obj[k] ? '' : 'no'}">${esc(obj[k] || 'ainda não sei')}</b></div>`).join('');
    return render(`${cab}
    <div class="win"><div class="bar"><span>medidas.ini</span><span>${fit === 'fem' ? 'FEMININA' : 'MASCULINA'}</span></div>
      <div class="pad"><div class="kv">${kv(CAMPOS[fit], med)}${kv(CAMPOS.comum, med)}</div></div></div>
    <div class="win"><div class="bar"><span>gostos.txt</span></div>
      <div class="pad">
        <div class="small">Cores favoritas</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${cores.length ? cores.map((c) => `<span class="swatch" style="background:${esc(c)}"></span>`).join('') : '<span class="small muted">ainda não sei</span>'}</div>
        <div class="kv">${kv(CAMPOS.gostos, gos)}</div>
      </div></div>
    <div class="win"><div class="bar dark"><span>nao_quero.txt</span><span aria-hidden="true">X</span></div>
      <div class="pad"><div class="small">Presentes que ${esc(primeiroNome(p))} prefere não ganhar</div>
      <div class="chips">${naoQuero.length ? naoQuero.map((x) => `<span class="chip">${esc(x)}</span>`).join('') : '<span class="small muted">nada por enquanto</span>'}</div></div></div>
    `);
  }

  const total = () => CAMPOS[fit].length + CAMPOS.comum.length;
  const feitos = () => [...CAMPOS[fit], ...CAMPOS.comum].filter(([k]) => med[k]).length;
  const campo = ([k, l, ph], obj) => `<label class="f">${esc(l)}<input data-k="${k}" data-o="${obj}" value="${esc((obj === 'm' ? med : gos)[k] || '')}" placeholder="${esc(ph)}"></label>`;
  const ler = () => app.querySelectorAll('input[data-k]').forEach((i) => { (i.dataset.o === 'm' ? med : gos)[i.dataset.k] = i.value.trim(); });

  const desenhar = () => render(`${cab}
  <div class="win">
    <div class="bar"><span>medidas.ini</span><button data-act="salvar">SALVAR</button></div>
    <div class="pad">
      <div class="status"><i style="background:#fff"></i><span>Tudo aqui é opcional. Não sabe agora? Deixa em branco. Campo vazio aparece pro seu par como "ainda não sei".</span></div>
      <div style="display:flex;align-items:center;gap:8px"><div class="progress" style="flex:1"><div style="width:${Math.round(100 * feitos() / total())}%"></div></div><span class="small">${feitos()} de ${total()}</span></div>
      <div class="small">Modelagem das roupas</div>
      <div class="seg"><button class="${fit === 'masc' ? 'on' : ''}" data-act="fit" data-v="masc">MASCULINA</button><button class="${fit === 'fem' ? 'on' : ''}" data-act="fit" data-v="fem">FEMININA</button></div>
      <div class="row2">${CAMPOS[fit].map((c) => campo(c, 'm')).join('')}</div>
      <div class="row2" style="border-top:1.5px dashed var(--ink);padding-top:12px">${CAMPOS.comum.map((c) => campo(c, 'm')).join('')}</div>
    </div>
  </div>
  <div class="win">
    <div class="bar"><span>gostos.txt</span></div>
    <div class="pad">
      <div class="small">Cores favoritas (toque pra tirar)</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        ${cores.map((c, i) => `<button class="swatch" style="background:${esc(c)}" aria-label="Tirar cor" data-act="tiracor" data-i="${i}"></button>`).join('')}
        <label class="swatch grid" style="background-color:var(--cream);display:flex;align-items:center;justify-content:center;font-size:18px" aria-label="Adicionar cor">+<input type="color" data-change="cor"></label>
      </div>
      ${CAMPOS.gostos.map((c) => campo(c, 'g')).join('')}
    </div>
  </div>
  <div class="win">
    <div class="bar dark"><span>nao_quero.txt</span><span aria-hidden="true">X</span></div>
    <div class="pad">
      <div class="small">Presentes que eu prefiro não ganhar</div>
      <div class="chips">${naoQuero.map((x, i) => `<button class="chip" data-act="tiranq" data-i="${i}">${esc(x)} ×</button>`).join('')}</div>
      <input id="nq" placeholder="digite e aperte enter" data-enter="addnq">
    </div>
  </div>
  <div class="row2"><button class="btn" data-act="salvar">SALVAR</button><button class="btn c" data-act="depois">PREENCHER DEPOIS</button></div>
  `, {
    fit: (b) => { ler(); fit = b.dataset.v; desenhar(); },
    cor: (i) => { ler(); if (!cores.includes(i.value)) cores.push(i.value); desenhar(); },
    tiracor: (b) => { ler(); cores.splice(Number(b.dataset.i), 1); desenhar(); },
    addnq: (i) => { ler(); const v = i.value.trim(); if (v) naoQuero.push(v); desenhar(); setTimeout(() => document.getElementById('nq')?.focus(), 0); },
    tiranq: (b) => { ler(); naoQuero.splice(Number(b.dataset.i), 1); desenhar(); },
    salvar: async () => {
      ler();
      const extra = document.getElementById('nq')?.value.trim(); if (extra) naoQuero.push(extra);
      const { error } = await sb.from('profiles').update({ fit, measures: med, likes: { ...gos, cores }, dislikes: naoQuero }).eq('id', S.user.id);
      if (error) return toast('Não deu pra salvar.');
      toast('Medidas salvas!'); await carregarBase(); route();
    },
    depois: () => go('#/eu/desejos'),
  });
  desenhar();
}

// ---------- LUGARES ----------
function abaLugares(cab, p, meu, lugares) {
  render(`${cab}
  ${meu ? `<a href="#/lugar/novo" class="btn y shadow">+ LUGAR QUE QUERO CONHECER</a>` : ''}
  <div class="win">
    <div class="bar"><span>quero_conhecer.map</span><span>${lugares.length}</span></div>
    <div class="list">
      ${lugares.length ? lugares.map((l) => `
      <div class="item" style="align-items:flex-start">
        <img class="thumb" alt="" src="${esc(l.photo_url || 'sortida-2.svg')}" data-pid="${esc(l.google_place_id || '')}" data-lid="${l.id}" onerror="window.__fotoLugar(this)">
        <div class="grow">
          <div class="t">${esc(l.name)} ${l.visited ? '<span class="tag m">FOMOS!</span>' : ''}</div>
          ${l.address ? `<div class="s">${esc(l.address)}</div>` : ''}
          ${l.reason ? `<div class="s muted">${esc(l.reason)}</div>` : ''}
          ${l.hours?.length ? `<details><summary>horários</summary><ul class="hours">${l.hours.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></details>` : ''}
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
            ${l.maps_url ? `<a class="btn c sm" href="${esc(l.maps_url)}" target="_blank" rel="noopener">MAPA</a>` : ''}
            <button class="btn ${l.visited ? 'c' : 'm'} sm" data-act="fomos" data-id="${l.id}" data-v="${l.visited ? '0' : '1'}">${l.visited ? 'AINDA NÃO FOMOS' : 'FOMOS!'}</button>
            ${meu ? `<button class="btn c sm" data-act="apagar" data-id="${l.id}" aria-label="Apagar lugar">APAGAR</button>` : ''}
          </div>
        </div>
      </div>`).join('') : `<div class="empty">${meu ? 'Cole um link do Google Maps de um lugar que você quer conhecer.' : `${esc(primeiroNome(p))} ainda não colocou lugares.`}</div>`}
    </div>
  </div>
  ${lugares.some((l) => l.google_place_id) ? '<div class="small light">Informações e fotos do Google Maps.</div>' : ''}
  `, {
    fomos: async (b) => { await sb.from('places').update({ visited: b.dataset.v === '1' }).eq('id', b.dataset.id); if (b.dataset.v === '1') toast('Que delícia! Marcado como visitado.'); route(); },
    apagar: async (b) => { if (!confirm('Apagar esse lugar?')) return; await sb.from('places').delete().eq('id', b.dataset.id); route(); },
  });
}

// renova a foto do Google quando o link antigo expira
window.__fotoLugar = async (img) => {
  img.onerror = null;
  const pid = img.dataset.pid;
  img.src = 'sortida-2.svg';
  if (!pid) return;
  const r = await chamar('ler-lugar', { placeId: pid });
  if (r.ok && r.photo) {
    img.src = r.photo;
    if (img.dataset.lid) await sb.from(img.dataset.t || 'places').update({ photo_url: r.photo }).eq('id', img.dataset.lid);
  }
};

function telaNovoLugar(pet = false) {
  draft = { maps_url: '', name: '', address: '', hours: [], photo_url: null, google_place_id: null, lat: null, lng: null, reason: '', status: null, fonte: null };
  const ler = () => { const v = (id) => document.getElementById(id)?.value.trim() ?? ''; draft.maps_url = v('link'); if (document.getElementById('nome')) { draft.name = v('nome'); draft.address = v('end'); draft.reason = v('motivo'); } };
  const desenhar = () => render(`
  <button class="link" style="align-self:flex-start" data-act="voltar">&lt; voltar</button>
  <div class="win">
    <div class="bar"><span>${pet ? 'novo_passeio.exe' : 'novo_lugar.exe'}</span></div>
    <div class="pad">
      <label class="f">Cole o link do Google Maps<input id="link" value="${esc(draft.maps_url)}" placeholder="https://maps.app.goo.gl/..." inputmode="url" data-enter="buscar"></label>
      <button class="btn c sm" data-act="buscar">LER LINK</button>
      ${draft.status === 'busy' ? `<div class="status busy"><i></i><span>Lendo o Maps...</span></div>` : ''}
      ${draft.status === 'ok' ? `<div class="status"><i></i><span>${draft.fonte === 'google' ? 'Informações puxadas do Google Maps. Confere aí.' : 'Achamos o nome e o endereço. Foto e horário precisam da chave do Google (veja o guia).'}</span></div>` : ''}
      ${draft.status === 'warn' ? `<div class="status warn"><i></i><span>Não conseguimos ler esse link. Preenche o nome à mão que o link fica salvo.</span></div>` : ''}
      ${draft.status ? `
      <div class="imgbox grid" style="background-color:var(--pink)">${draft.photo_url ? `<img src="${esc(draft.photo_url)}" alt="Foto do lugar" onerror="this.remove()">` : `<span class="lab">SEM FOTO</span>`}</div>
      <label class="f">Nome *<input id="nome" value="${esc(draft.name)}" placeholder="${pet ? 'ex.: Parque do Ingá' : 'ex.: Café Tamura'}"></label>
      <label class="f">Endereço<input id="end" value="${esc(draft.address)}"></label>
      ${draft.hours.length ? `<details open><summary>horários</summary><ul class="hours">${draft.hours.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></details>` : ''}
      <label class="f">${pet ? 'Por que levar (opcional)' : 'Por que quero ir (opcional)'}<input id="motivo" value="${esc(draft.reason)}" placeholder="${pet ? 'ex.: tem espaço pra correr solta' : 'ex.: dizem que o café da tarde é ótimo'}"></label>
      ${draft.fonte === 'google' ? '<div class="small muted">Dados do Google Maps</div>' : ''}
      <button class="btn" data-act="salvar">SALVAR</button>` : ''}
    </div>
  </div>
  `, {
    voltar: () => history.back(),
    buscar: async () => {
      ler();
      if (!/^https?:\/\//.test(draft.maps_url)) return toast('Cola o link que o Maps gera em "Compartilhar".');
      draft.status = 'busy'; desenhar();
      const r = await chamar('ler-lugar', { url: draft.maps_url });
      if (r.ok) Object.assign(draft, { name: r.name || draft.name, address: r.address || '', hours: r.hours || [], photo_url: r.photo || null, google_place_id: r.placeId || null, lat: r.lat, lng: r.lng, fonte: r.fonte, maps_url: r.mapsUrl && r.fonte === 'google' ? r.mapsUrl : draft.maps_url, status: 'ok' });
      else draft.status = 'warn';
      desenhar();
    },
    salvar: async (b) => {
      ler();
      if (!draft.name) return toast('Coloca o nome do lugar.');
      b.disabled = true;
      const { error } = await sb.from(pet ? 'pet_places' : 'places').insert({
        maps_url: draft.maps_url || null, google_place_id: draft.google_place_id, name: draft.name, address: draft.address || null,
        hours: draft.hours, photo_url: draft.photo_url, lat: draft.lat, lng: draft.lng, reason: draft.reason || null,
      });
      b.disabled = false;
      if (error) return toast('Não deu pra salvar.');
      toast(pet ? 'Passeio salvo!' : 'Lugar salvo!'); go(pet ? '#/pets/passeios' : '#/eu/lugares');
    },
  });
  desenhar();
}

// ---------- DATAS ----------
async function abaDatas(cab) {
  const { data: datas } = await sb.from('couple_dates').select('*');
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const proxima = (dia, mes) => { let d = new Date(hoje.getFullYear(), mes - 1, dia); if (d < hoje) d = new Date(hoje.getFullYear() + 1, mes - 1, dia); return d; };
  const itens = [];
  for (const p of [S.me, S.par].filter(Boolean)) {
    const m = (p.birthday || '').match(/^(\d{2})\/(\d{2})/);
    if (m) itens.push({ titulo: `Aniversário de ${primeiroNome(p)}`, quando: proxima(+m[1], +m[2]), fixo: true });
  }
  for (const d of datas || []) {
    const [a, mo, di] = d.date.split('-').map(Number);
    const q = proxima(di, mo);
    itens.push({ titulo: d.title, quando: q, anos: q.getFullYear() - a, id: d.id });
  }
  itens.sort((a, b) => a.quando - b.quando);
  const falta = (d) => { const n = Math.round((d - hoje) / 864e5); return n === 0 ? 'É HOJE!' : n === 1 ? 'AMANHÃ' : `FALTAM ${n} DIAS`; };
  render(`${cab}
  <div class="win" id="datas">
    <div class="bar"><span>calendario.app</span></div>
    <div class="list">
      ${itens.length ? itens.map((i) => `<div class="item">
        <div class="grow"><div class="t">${esc(i.titulo)}${i.anos > 0 ? ` <span class="s">(${i.anos} ${i.anos === 1 ? 'ano' : 'anos'})</span>` : ''}</div><div class="s">${i.quando.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}</div></div>
        <span class="days">${falta(i.quando)}</span>
        ${i.id ? `<button class="chip" data-act="apagar" data-id="${i.id}" aria-label="Apagar data">×</button>` : ''}
      </div>`).join('') : '<div class="empty">Nenhuma data ainda.</div>'}
    </div>
  </div>
  ${S.me.couple_id ? `<div class="win"><div class="bar"><span>nova_data.exe</span></div><div class="pad">
    <label class="f">Nome da data<input id="dt-nome" placeholder="ex.: Casamento"></label>
    <label class="f">Dia<input id="dt-dia" type="date"></label>
    <button class="btn c sm" data-act="add">+ GUARDAR DATA</button>
  </div></div>` : ''}
  <div class="small light">Os aniversários vêm do perfil de cada um.</div>
  `, {
    add: async () => {
      const t = document.getElementById('dt-nome').value.trim(), d = document.getElementById('dt-dia').value;
      if (!t || !d) return toast('Coloca o nome e o dia.');
      const { error } = await sb.from('couple_dates').insert({ title: t, date: d });
      if (error) return toast('Não deu pra salvar.');
      route();
    },
    apagar: async (b) => { if (!confirm('Apagar essa data?')) return; await sb.from('couple_dates').delete().eq('id', b.dataset.id); route(); },
  });
}

// ---------- TROCA DE PERFIL (eu / par / pets) ----------
const ABA_PAR = { sobre: 'medidas', passeios: 'lugares' };
const ABA_PET = { medidas: 'sobre', lugares: 'passeios' };
const nomePets = () => (S.pp?.name || 'Nossas pets');
function trocaPerfil(on, aba = 'desejos') {
  const ap = ABA_PAR[aba] || aba, apet = ABA_PET[aba] || aba;
  const links = [`<a href="#/eu/${ap}" class="${on === 'eu' ? 'on' : ''}">MEU PERFIL</a>`];
  if (S.par) links.push(`<a href="#/par/${ap}" class="${on === 'par' ? 'on' : ''}">${esc(primeiroNome(S.par).toUpperCase())}</a>`);
  if (S.me.couple_id) links.push(`<a href="#/pets/${apet}" class="${on === 'pets' ? 'on' : ''}">${esc(nomePets().toUpperCase())}</a>`);
  return `${links.length > 1 ? `<div class="who">${links.join('')}</div>` : ''}
  ${S.par ? '' : `<div class="status warn"><i></i><span>Seu par ainda não entrou. <a href="#/convite">Mandar convite</a></span></div>`}`;
}

// ---------- PERFIL DAS PETS ----------
const PET_CAMPOS = [['brinquedo', 'Brinquedo favorito', 'ex.: ursinho'], ['petisco', 'Petisco favorito', 'ex.: bifinho'], ['roupa', 'Tamanho de roupinha', 'ex.: M'], ['peso', 'Peso', 'ex.: 12 kg'], ['pescoco', 'Pescoço', 'ex.: 35 cm'], ['peitoral', 'Peitoral', 'ex.: 55 cm']];
const TIPOS_DATA = { adocao: 'CHEGOU', niver: 'NIVER', vacina: 'VACINA', outra: 'OUTRA' };
const quemTeveIdeia = (uid) => uid === S.me.id ? primeiroNome(S.me) : S.par && uid === S.par.id ? primeiroNome(S.par) : '';
const polaroid = (src, nome, k) => `<div class="pola" style="transform:rotate(${[-5, 4, -2, 5][k % 4]}deg)">
  ${src ? `<img src="${esc(src)}" alt="${nome ? `Foto de ${esc(nome)}` : 'Foto'}">` : `<div class="pola-vazia">${esc((nome || '?')[0].toUpperCase())}</div>`}
  ${nome ? `<span>${esc(nome.toUpperCase())}</span>` : ''}</div>`;

async function telaPets(aba) {
  const [{ data: desejos }, { data: lugares }] = await Promise.all([
    sb.from('pet_wishes').select('*').order('created_at', { ascending: false }),
    sb.from('pet_places').select('*').order('created_at', { ascending: false }),
  ]);
  const pp = S.pp || {};
  const fotos = [...S.pets.map((p) => [p.photo_url, p.name]), ...(pp.photos || []).map((u) => [u, ''])];
  const cab = `
  ${trocaPerfil('pets', aba)}
  <div class="win">
    <div class="bar"><span>pets.exe</span><a href="#/pets/editar">EDITAR</a></div>
    <div class="cover grid" style="${pp.cover_url ? `background-image:url('${esc(pp.cover_url)}')` : 'background-color:var(--mint)'}"></div>
    <div class="pad">
      ${fotos.length ? `<div class="polas">${fotos.map(([u, n], k) => polaroid(u, n, k)).join('')}</div>`
        : `<a href="#/pets/editar" class="btn c sm" style="align-self:flex-start">+ COLOCAR QUEM MORA AQUI</a>`}
      <div>
        <h2 style="font-size:20px">${esc(nomePets().toUpperCase())}</h2>
        <div class="small">${pp.handle ? esc(pp.handle) + ' · ' : ''}perfil de ${esc([S.me, S.par].filter(Boolean).map(primeiroNome).join(' e '))}</div>
        ${pp.bio ? `<div class="small" style="margin-top:2px">${esc(pp.bio)}</div>` : ''}
      </div>
    </div>
    <div class="stats"><div><b>${(desejos || []).length}</b>desejos</div><div><b>${(lugares || []).length}</b>passeios</div><div><b>${S.pets.length}</b>pets</div></div>
  </div>
  <nav class="tabs" aria-label="Abas do perfil das pets">
    ${['desejos', 'passeios', 'sobre', 'datas'].map((t) => `<a href="#/pets/${t}" class="${aba === t ? 'on' : ''}">${t.toUpperCase()}</a>`).join('')}
  </nav>`;
  if (aba === 'passeios') return petPasseios(cab, lugares || []);
  if (aba === 'sobre') return petSobre(cab);
  if (aba === 'datas') return petDatas(cab);
  return petDesejos(cab, desejos || []);
}

function petDesejos(cab, desejos) {
  let filtro = sessionStorage.getItem('filtroPet') || 'todos';
  if (filtro !== 'todos' && !S.pets.some((p) => p.name === filtro)) filtro = 'todos';
  const desenhar = () => {
    const lista = desejos.filter((w) => filtro === 'todos' || !w.for_pet || w.for_pet === filtro).sort((a, b) => a.bought - b.bought);
    render(`${cab}
    <a href="#/petdesejo/novo" class="btn y shadow" style="font-size:14px"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>ADICIONAR PRESENTE</a>
    <div class="win">
      <div class="bar"><span>desejos.txt</span><span>${lista.length}</span></div>
      ${S.pets.length > 1 ? `<div class="chips" style="padding:8px;border-bottom:2px solid var(--ink)">
        ${['todos', ...S.pets.map((p) => p.name)].map((f) => `<button class="chip ${filtro === f ? 'on' : ''}" data-act="filtro" data-f="${esc(f)}">${f === 'todos' ? 'TUDO' : esc(f.toUpperCase())}</button>`).join('')}
      </div>` : ''}
      <div class="list">
        ${lista.length ? lista.map((w) => {
          const info = [w.for_pet ? `pra ${w.for_pet}` : S.pets.length > 1 ? (S.pets.length === 2 ? 'pras duas' : 'pra todas') : null, w.tier ? FAIXA_TXT[w.tier] : null, w.store, w.size ? `tam. ${w.size}` : null, w.price != null ? brl(w.price) : null].filter(Boolean).join(' · ');
          const ideia = quemTeveIdeia(w.created_by);
          return `<div class="item" style="${w.bought ? 'opacity:.75' : ''}">
            <img class="thumb" alt="" src="${esc(w.image_url || sortida(w.generic_img))}" ${imgFallback(w.generic_img)}>
            <div class="grow">
              <div class="t">${esc(w.title)}</div>
              <div class="s">${esc(info)}</div>
              <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap">
                ${w.priority === 'muito' ? '<span class="tag">QUERO MUITO</span>' : ''}
                ${ideia ? `<span class="tag" style="background:var(--cream)">ideia de ${esc(ideia)}</span>` : ''}
              </div>
              ${w.note ? `<div class="s muted" style="margin-top:2px">${esc(w.note)}</div>` : ''}
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
              ${w.url ? `<a class="px" style="font-size:11px;min-height:32px;display:flex;align-items:center" href="${esc(w.url)}" target="_blank" rel="noopener">ABRIR</a>` : ''}
              <a class="px" style="font-size:11px;min-height:32px;display:flex;align-items:center" href="#/petdesejo/${w.id}">EDITAR</a>
              <button class="btn ${w.bought ? 'm' : 'c'} sm" data-act="compramos" data-id="${w.id}">${w.bought ? 'COMPRAMOS ✓' : 'COMPRAMOS!'}</button>
            </div>
          </div>`;
        }).join('') : `<div class="empty">Nenhum presente ainda. Piscina, tapete gelado, bolinha nova... bora começar?</div>`}
      </div>
    </div>
    <div class="small light">Aqui os dois adicionam e os dois veem tudo. Quando comprarem, é só marcar.</div>
    `, {
      filtro: (b) => { filtro = b.dataset.f; sessionStorage.setItem('filtroPet', filtro); desenhar(); },
      compramos: async (b) => {
        const w = desejos.find((x) => x.id === b.dataset.id); if (!w) return;
        const v = !w.bought;
        const { error } = await sb.from('pet_wishes').update({ bought: v, bought_by: v ? S.user.id : null }).eq('id', w.id);
        if (error) return toast('Não deu pra marcar.');
        w.bought = v; toast(v ? 'Comprado! Rabinho abanando.' : 'Desmarcado.'); desenhar();
      },
    });
  };
  desenhar();
}

function petPasseios(cab, lugares) {
  render(`${cab}
  <a href="#/petlugar/novo" class="btn y shadow">+ PASSEIO PRA FAZER</a>
  <div class="win">
    <div class="bar"><span>passeios.map</span><span>${lugares.length}</span></div>
    <div class="list">
      ${lugares.length ? lugares.map((l) => `
      <div class="item" style="align-items:flex-start">
        <img class="thumb" alt="" src="${esc(l.photo_url || 'sortida-2.svg')}" data-pid="${esc(l.google_place_id || '')}" data-lid="${l.id}" data-t="pet_places" onerror="window.__fotoLugar(this)">
        <div class="grow">
          <div class="t">${esc(l.name)} ${l.visited ? '<span class="tag m">FOMOS!</span>' : ''}</div>
          ${l.address ? `<div class="s">${esc(l.address)}</div>` : ''}
          ${l.reason ? `<div class="s muted">${esc(l.reason)}</div>` : ''}
          ${l.hours?.length ? `<details><summary>horários</summary><ul class="hours">${l.hours.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></details>` : ''}
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
            ${l.maps_url ? `<a class="btn c sm" href="${esc(l.maps_url)}" target="_blank" rel="noopener">MAPA</a>` : ''}
            <button class="btn ${l.visited ? 'c' : 'm'} sm" data-act="fomos" data-id="${l.id}" data-v="${l.visited ? '0' : '1'}">${l.visited ? 'AINDA NÃO FOMOS' : 'FOMOS!'}</button>
            <button class="btn c sm" data-act="apagar" data-id="${l.id}" aria-label="Apagar passeio">APAGAR</button>
          </div>
        </div>
      </div>`).join('') : `<div class="empty">Cole um link do Google Maps de um parque ou lugar pet friendly.</div>`}
    </div>
  </div>
  ${lugares.some((l) => l.google_place_id) ? '<div class="small light">Informações e fotos do Google Maps.</div>' : ''}
  `, {
    fomos: async (b) => { await sb.from('pet_places').update({ visited: b.dataset.v === '1' }).eq('id', b.dataset.id); if (b.dataset.v === '1') toast('Passeio feito! Cansaram as patinhas.'); route(); },
    apagar: async (b) => { if (!confirm('Apagar esse passeio?')) return; await sb.from('pet_places').delete().eq('id', b.dataset.id); route(); },
  });
}

function petSobre(cab) {
  let editando = null;
  const desenhar = () => render(`${cab}
  <div class="win">
    <div class="bar"><span>sobre.ini</span></div>
    <div class="pad">
      ${S.pets.length ? `<div class="status"><i style="background:#fff"></i><span>Tudo opcional. Peitoral: em volta do peito, logo atrás das patinhas da frente.</span></div>` : ''}
      ${S.pets.length ? S.pets.map((p) => `
      <div class="petcard">
        <div class="petcard-top">
          ${p.photo_url ? `<img src="${esc(p.photo_url)}" alt="">` : `<div class="pola-vazia" style="width:36px;height:36px;font-size:16px">${esc(p.name[0].toUpperCase())}</div>`}
          <span class="px grow" style="font-size:14px;color:var(--ink2)">${esc(p.name.toUpperCase())}</span>
          ${editando === p.id ? '' : `<button class="btn c sm" data-act="editar" data-id="${p.id}">EDITAR</button>`}
        </div>
        ${editando === p.id ? `<div class="pad" style="padding:10px">
          <div class="row2">${PET_CAMPOS.map(([k, l, ph]) => `<label class="f">${esc(l)}<input data-k="${k}" value="${esc(p.info?.[k] || '')}" placeholder="${esc(ph)}"></label>`).join('')}</div>
          <div class="row2"><button class="btn" data-act="salvar" data-id="${p.id}">SALVAR</button><button class="btn c" data-act="cancelar">CANCELAR</button></div>
        </div>` : `<div class="kv" style="padding:8px">${PET_CAMPOS.map(([k, l]) => `<div>${esc(l)}<b class="${p.info?.[k] ? '' : 'no'}">${esc(p.info?.[k] || 'preencher depois')}</b></div>`).join('')}</div>`}
      </div>`).join('') : `<div class="empty">Ainda não tem ninguém aqui. Toque em EDITAR lá em cima pra colocar o nome e a foto de cada uma.</div>`}
    </div>
  </div>
  `, {
    editar: (b) => { editando = b.dataset.id; desenhar(); },
    cancelar: () => { editando = null; desenhar(); },
    salvar: async (b) => {
      const p = S.pets.find((x) => x.id === b.dataset.id); if (!p) return;
      const info = { ...(p.info || {}) };
      app.querySelectorAll('input[data-k]').forEach((i) => { info[i.dataset.k] = i.value.trim(); });
      b.disabled = true;
      const { error } = await sb.from('pets').update({ info }).eq('id', p.id);
      b.disabled = false;
      if (error) return toast('Não deu pra salvar.');
      p.info = info; editando = null; toast(`Pronto, ${p.name} atualizada!`); desenhar();
    },
  });
  desenhar();
}

async function petDatas(cab) {
  const { data: datas } = await sb.from('pet_dates').select('*');
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const proxima = (dia, mes) => { let d = new Date(hoje.getFullYear(), mes - 1, dia); if (d < hoje) d = new Date(hoje.getFullYear() + 1, mes - 1, dia); return d; };
  const itens = (datas || []).map((d) => { const [a, mo, di] = d.date.split('-').map(Number); const q = proxima(di, mo); return { ...d, quando: q, anos: q.getFullYear() - a }; }).sort((a, b) => a.quando - b.quando);
  const falta = (d) => { const n = Math.round((d - hoje) / 864e5); return n === 0 ? 'É HOJE!' : n === 1 ? 'AMANHÃ' : `FALTAM ${n} DIAS`; };
  let tipo = 'adocao', pet = S.pets[0]?.name || '';
  const sugestao = () => !pet ? '' : tipo === 'adocao' ? `Dia que ${pet} chegou` : tipo === 'niver' ? `Aniversário de ${pet}` : tipo === 'vacina' ? `Vacina de ${pet}` : '';
  const desenhar = () => {
    const t = document.getElementById('dt-nome')?.value ?? sugestao(), d = document.getElementById('dt-dia')?.value || '';
    render(`${cab}
    <div class="win">
      <div class="bar"><span>datas.app</span><span>${itens.length}</span></div>
      <div class="list">
        ${itens.length ? itens.map((i) => `<div class="item">
          <span class="tag m">${TIPOS_DATA[i.kind] || 'OUTRA'}</span>
          <div class="grow"><div class="t">${esc(i.title)}${i.anos > 0 ? ` <span class="s">(${i.anos} ${i.anos === 1 ? 'ano' : 'anos'})</span>` : ''}</div><div class="s">${i.quando.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}</div></div>
          <span class="days">${falta(i.quando)}</span>
          <button class="chip" data-act="apagar" data-id="${i.id}" aria-label="Apagar data">×</button>
        </div>`).join('') : '<div class="empty">Nenhuma data ainda. Que tal o dia que cada uma chegou?</div>'}
      </div>
    </div>
    <div class="win"><div class="bar"><span>nova_data.exe</span></div><div class="pad">
      <div class="small">Tipo</div>
      <div class="seg">${Object.entries({ adocao: 'CHEGOU', niver: 'NIVER', vacina: 'VACINA', outra: 'OUTRA' }).map(([k, l]) => `<button class="${tipo === k ? 'on' : ''}" data-act="tipo" data-v="${k}">${l}</button>`).join('')}</div>
      ${S.pets.length ? `<div class="small">De quem?</div><div class="chips">${S.pets.map((p) => `<button class="chip ${pet === p.name ? 'on' : ''}" data-act="pet" data-v="${esc(p.name)}">${esc(p.name)}</button>`).join('')}</div>` : ''}
      <label class="f">Nome da data<input id="dt-nome" value="${esc(t)}" placeholder="ex.: Dia que a Aurora chegou"></label>
      <label class="f">Dia<input id="dt-dia" type="date" value="${esc(d)}"></label>
      <button class="btn c sm" data-act="add">+ GUARDAR DATA</button>
    </div></div>
    `, {
      tipo: (b) => { tipo = b.dataset.v; document.getElementById('dt-nome').value = sugestao(); desenhar(); },
      pet: (b) => { pet = b.dataset.v; document.getElementById('dt-nome').value = sugestao(); desenhar(); },
      add: async () => {
        const nm = document.getElementById('dt-nome').value.trim(), dia = document.getElementById('dt-dia').value;
        if (!nm || !dia) return toast('Coloca o nome e o dia.');
        const { error } = await sb.from('pet_dates').insert({ kind: tipo, title: nm, date: dia });
        if (error) return toast('Não deu pra salvar.');
        toast('Data guardada!'); route();
      },
      apagar: async (b) => { if (!confirm('Apagar essa data?')) return; await sb.from('pet_dates').delete().eq('id', b.dataset.id); route(); },
    });
  };
  desenhar();
}

function telaPetsEditar() {
  const pp = S.pp || {};
  const tmp = { name: pp.name || '', handle: pp.handle || '', bio: pp.bio || '', cover_url: pp.cover_url || null, photos: [...(pp.photos || [])] };
  const lista = S.pets.map((p) => ({ id: p.id, name: p.name, photo_url: p.photo_url }));
  const removidos = [];
  const ler = () => {
    const v = (id) => document.getElementById(id)?.value.trim() ?? '';
    tmp.name = v('pp-nome'); tmp.bio = v('pp-bio');
    let hd = v('pp-handle'); if (hd && !hd.startsWith('@')) hd = '@' + hd; tmp.handle = hd;
    app.querySelectorAll('input[data-pet]').forEach((i) => { lista[+i.dataset.pet].name = i.value.trim(); });
  };
  const subir = async (pasta, fn) => { const f = await escolherArquivo(); if (!f) return; ler(); toast('Subindo a foto...'); try { fn(await subirFoto(f, pasta)); desenhar(); } catch { toast('Não deu pra subir a foto.'); } };
  const desenhar = () => render(`
  <button class="link" style="align-self:flex-start" data-act="voltar">&lt; voltar</button>
  <div class="win">
    <div class="bar"><span>editar_pets.exe</span></div>
    <div class="cover grid" style="${tmp.cover_url ? `background-image:url('${esc(tmp.cover_url)}')` : 'background-color:var(--mint)'}">
      <button class="btn c sm" style="position:absolute;right:8px;top:8px" data-act="capa">${tmp.cover_url ? 'TROCAR CAPA' : '+ CAPA'}</button>
    </div>
    <div class="pad">
      <label class="f">Nome do perfil<input id="pp-nome" value="${esc(tmp.name)}" placeholder="ex.: Aurora e Sasha"></label>
      <div class="small" style="margin-top:-6px">É o nome que aparece no botão lá em cima.</div>
      <label class="f">@ (opcional)<input id="pp-handle" value="${esc(tmp.handle)}" placeholder="@aurora.e.sasha"></label>
      <label class="f">Frase (opcional)<input id="pp-bio" value="${esc(tmp.bio)}" placeholder="ex.: aceitamos bolinha e carinho na barriga"></label>
    </div>
  </div>
  <div class="win">
    <div class="bar"><span>quem_mora_aqui.txt</span><span>${lista.length}</span></div>
    <div class="pad">
      <div class="small">Toque na foto pra trocar. Cada uma aparece no perfil com o nome embaixo.</div>
      ${lista.map((p, k) => `<div style="display:flex;align-items:center;gap:8px">
        <button class="petfoto" data-act="fotopet" data-i="${k}" aria-label="Trocar foto" style="${p.photo_url ? `background-image:url('${esc(p.photo_url)}');font-size:0` : ''}">FOTO</button>
        <input data-pet="${k}" value="${esc(p.name)}" placeholder="nome" aria-label="Nome da pet" style="flex:1;min-width:0">
        <button class="chip" data-act="tirapet" data-i="${k}" aria-label="Tirar">×</button>
      </div>`).join('')}
      <button class="btn c sm" data-act="addpet">+ ADICIONAR PET</button>
    </div>
  </div>
  <div class="win">
    <div class="bar"><span>fotos_extras.img</span><span>OPCIONAL</span></div>
    <div class="pad">
      <div class="small">Fotos das duas juntas, por exemplo. Aparecem ao lado das outras.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${tmp.photos.map((u, k) => `<button class="petfoto" data-act="tirafoto" data-i="${k}" aria-label="Tirar foto" style="background-image:url('${esc(u)}');position:relative"><span class="x">×</span></button>`).join('')}
        <button class="petfoto grid" data-act="addfoto" aria-label="Adicionar foto" style="font-size:20px">+</button>
      </div>
    </div>
  </div>
  <button class="btn y" data-act="salvar">SALVAR</button>
  `, {
    voltar: () => history.back(),
    capa: () => subir('pets-capa', (u) => { tmp.cover_url = u; }),
    fotopet: (b) => subir('pet', (u) => { lista[+b.dataset.i].photo_url = u; }),
    addfoto: () => subir('pets-foto', (u) => { tmp.photos.push(u); }),
    tirafoto: (b) => { ler(); tmp.photos.splice(+b.dataset.i, 1); desenhar(); },
    addpet: () => { ler(); lista.push({ id: null, name: '', photo_url: null }); desenhar(); setTimeout(() => app.querySelector(`input[data-pet="${lista.length - 1}"]`)?.focus(), 0); },
    tirapet: (b) => {
      ler(); const p = lista[+b.dataset.i];
      if (p.id && !confirm(`Tirar ${p.name || 'essa pet'} do perfil? O "sobre" dela também sai.`)) return;
      if (p.id) removidos.push(p.id);
      lista.splice(+b.dataset.i, 1); desenhar();
    },
    salvar: async (b) => {
      ler();
      if (!tmp.name) return toast('Coloca um nome pro perfil.');
      b.disabled = true;
      const r1 = await sb.from('pet_profile').upsert({ couple_id: S.me.couple_id, name: tmp.name, handle: tmp.handle || null, bio: tmp.bio || null, cover_url: tmp.cover_url, photos: tmp.photos, updated_at: new Date().toISOString() });
      let erro = r1.error;
      for (const p of lista) {
        if (!p.name) continue;
        const r = p.id ? await sb.from('pets').update({ name: p.name, photo_url: p.photo_url }).eq('id', p.id) : await sb.from('pets').insert({ name: p.name, photo_url: p.photo_url });
        erro = erro || r.error;
      }
      if (removidos.length) { const r = await sb.from('pets').delete().in('id', removidos); erro = erro || r.error; }
      b.disabled = false;
      if (erro) return toast('Não deu pra salvar tudo. Tenta de novo?');
      toast('Perfil salvo!'); go('#/pets/desejos');
    },
  });
  desenhar();
}

// ---------- NOVO / EDITAR DESEJO ----------
async function telaDesejo(id, pet = false) {
  const tabela = pet ? 'pet_wishes' : 'wishes';
  const volta = pet ? '#/pets/desejos' : '#/eu/desejos';
  let original = null;
  if (id && id !== 'novo') {
    const { data } = await sb.from(tabela).select('*').eq('id', id).maybeSingle();
    if (!data || (!pet && data.owner_id !== S.user.id)) return go(volta);
    original = data;
  }
  draft = original ? { ...original, status: null } : { url: '', title: '', store: '', price: null, tier: null, size: '', color: '', priority: 'quero', note: '', image_url: null, generic_img: rand4(), for_pet: null, status: null };
  const praQuem = pet && S.pets.length > 1
    ? () => `<div class="small">Pra quem?</div><div class="seg">${[[null, S.pets.length === 2 ? 'AS DUAS' : 'TODAS'], ...S.pets.map((x) => [x.name, x.name.toUpperCase()])].map(([v, l]) => `<button class="${(draft.for_pet || null) === v ? 'on' : ''}" data-act="pra" data-v="${esc(v || '')}">${esc(l)}</button>`).join('')}</div>`
    : () => '';

  const ler = () => {
    const v = (k) => document.getElementById(k)?.value.trim() ?? '';
    draft.url = v('url'); draft.title = v('titulo'); draft.store = v('loja'); draft.size = v('tam'); draft.color = v('cor'); draft.note = v('obs');
    const pr = v('preco').replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    draft.price = pr ? Number(pr) : null;
  };
  const faixaAuto = () => faixaDoPreco(draft.price);
  const faixaHtml = () => { const fa = faixaAuto(); return `<div class="small">${fa ? 'Faixa de preço (automática pelo valor)' : 'Sem preço? Escolhe a faixa'}</div>
        <div class="seg">${Object.keys(FAIXAS).map((k) => `<button class="${(fa || draft.tier) === k ? 'on' : ''}" data-act="faixa" data-v="${k}" ${fa ? 'disabled' : ''}>${FAIXAS[k]}</button>`).join('')}</div>`; };

  const desenhar = () => {
    const fa = faixaAuto();
    const imagem = draft.image_url
      ? `<img src="${esc(draft.image_url)}" alt="Foto do presente" onerror="this.onerror=null;this.src='${sortida(draft.generic_img)}'"><span class="lab">${draft.status === 'ok' ? 'FOTO DA LOJA' : 'FOTO'}</span>`
      : `<img src="${sortida(draft.generic_img)}" alt="Imagem sortida"><span class="lab">IMAGEM SORTIDA</span>`;
    render(`
    <button class="link" style="align-self:flex-start" data-act="voltar">&lt; voltar</button>
    <div class="win">
      <div class="bar"><span>${pet ? (original ? 'editar_mimo.exe' : 'novo_mimo.exe') : original ? 'editar_desejo.exe' : 'novo_desejo.exe'}</span></div>
      <div class="pad">
        <label class="f">Link do presente<input id="url" value="${esc(draft.url)}" placeholder="cole o link da loja" inputmode="url" data-enter="ler"></label>
        <button class="btn c sm" data-act="ler">LER LINK</button>
        ${draft.status === 'busy' ? `<div class="status busy"><i></i><span>Lendo a loja...</span></div>` : ''}
        ${draft.status === 'ok' ? `<div class="status"><i></i><span>Pronto! Puxamos o que a loja mostrou. Confere aí.</span></div>` : ''}
        ${draft.status === 'warn' ? `<div class="status warn"><i></i><span>Essa loja não deixou a gente ler tudo. O link fica salvo, é só completar o que faltar.</span></div>` : ''}
        <div class="imgbox">${imagem}</div>
        <div class="row2">
          <button class="btn c sm" data-act="trocar">${draft.image_url ? 'USAR SORTIDA' : 'TROCAR IMAGEM'}</button>
          <button class="btn c sm" data-act="foto">ENVIAR FOTO</button>
        </div>
        <label class="f">Nome *<input id="titulo" value="${esc(draft.title)}" placeholder="${pet ? 'ex.: Piscina de cachorro' : 'ex.: Livro Caps Lock'}"></label>
        ${praQuem()}
        <div class="row2">
          <label class="f">Loja<input id="loja" value="${esc(draft.store)}"></label>
          <label class="f">Preço<input id="preco" value="${draft.price != null ? esc(Number(draft.price).toFixed(2).replace('.', ',')) : ''}" placeholder="opcional" inputmode="decimal" data-change="preco"></label>
          <label class="f">Tamanho<input id="tam" value="${esc(draft.size)}" placeholder="opcional"></label>
          <label class="f">Cor<input id="cor" value="${esc(draft.color)}" placeholder="opcional"></label>
        </div>
        <div id="faixa-box" style="display:flex;flex-direction:column;gap:8px">${faixaHtml()}</div>
        <div class="small">${pet ? 'Quanto vocês querem?' : 'Quanto você quer?'}</div>
        <div class="seg">${Object.keys(PRIOR).map((k) => `<button class="${draft.priority === k ? 'on' : ''}" data-act="prior" data-v="${k}">${PRIOR[k]}</button>`).join('')}</div>
        <label class="f">Observação<input id="obs" value="${esc(draft.note)}" placeholder="ex.: bordado, não estampa"></label>
        <div class="small">* só o nome é obrigatório.</div>
        <button class="btn" data-act="salvar">SALVAR NA LISTA</button>
        ${original ? `<button class="link dk" data-act="apagar">apagar esse desejo</button>` : ''}
      </div>
    </div>`, {
      voltar: () => history.back(),
      ler: async () => {
        ler();
        if (!/^https?:\/\//.test(draft.url)) return toast('Cola o link da loja.');
        draft.url = limparLink(draft.url);
        draft.status = 'busy'; desenhar();
        const r = await chamar('ler-link', { url: draft.url });
        if (r.ok) {
          draft.title = draft.title || r.title || '';
          draft.store = draft.store || r.store || lojaDoLink(draft.url);
          if (draft.price == null && r.price) draft.price = r.price;
          if (r.image) draft.image_url = r.image;
          draft.status = 'ok';
        } else {
          draft.store = draft.store || r.store || lojaDoLink(draft.url);
          draft.status = 'warn';
        }
        desenhar();
      },
      trocar: () => { ler(); if (draft.image_url) draft.image_url = null; else draft.generic_img = (draft.generic_img % 4) + 1; desenhar(); },
      foto: async () => { ler(); const f = await escolherArquivo(); if (!f) return; toast('Subindo a foto...'); try { draft.image_url = await subirFoto(f, 'presente'); draft.status = null; desenhar(); } catch { toast('Não deu pra subir a foto.'); } },
      // só atualiza a faixa, sem redesenhar a tela (senão o toque em SALVAR se perde)
      preco: () => { ler(); const box = document.getElementById('faixa-box'); if (box) box.innerHTML = faixaHtml(); },
      faixa: (b) => { ler(); draft.tier = b.dataset.v; desenhar(); },
      prior: (b) => { ler(); draft.priority = b.dataset.v; desenhar(); },
      pra: (b) => { ler(); draft.for_pet = b.dataset.v || null; desenhar(); },
      salvar: async (b) => {
        ler();
        if (!draft.title) return toast('Coloca pelo menos o nome do presente.');
        const linha = {
          url: draft.url || null, title: draft.title, store: draft.store || null, price: draft.price, tier: faixaAuto() || draft.tier,
          size: draft.size || null, color: draft.color || null, priority: draft.priority, note: draft.note || null,
          image_url: draft.image_url, generic_img: draft.generic_img,
        };
        if (pet) linha.for_pet = draft.for_pet || null;
        b.disabled = true;
        const q = original ? sb.from(tabela).update(linha).eq('id', original.id).select().single() : sb.from(tabela).insert(linha).select().single();
        const { data, error } = await q;
        b.disabled = false;
        if (error) return toast('Não deu pra salvar.');
        if (original) { toast(pet ? 'Presente atualizado!' : 'Desejo atualizado!'); return go(volta); }
        comemorar(data, pet);
      },
      apagar: async () => { if (!confirm(pet ? 'Apagar esse presente?' : 'Apagar esse desejo?')) return; await sb.from(tabela).delete().eq('id', original.id); go(volta); },
    });
  };
  desenhar();
}

// ---------- IMPORTAR LISTA ----------
function lerLista(txt) {
  const linhas = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const itens = []; let faixa = null; let ultimo = null;
  for (const l of linhas) {
    const low = l.toLowerCase();
    const urls = l.match(/https?:\/\/\S+/g) || [];
    if (!urls.length) {
      if (/baratez|at[eé]\s*r\$|-\s*r\$\s*200/.test(low)) { faixa = 'baratezas'; ultimo = null; continue; }
      if (/m[eé]dio|r\$\s*200\s*a/.test(low)) { faixa = 'medios'; ultimo = null; continue; }
      if (/\bcaro|\+\s*r\$\s*400/.test(low)) { faixa = 'caros'; ultimo = null; continue; }
      // pedaço de link quebrado em outra linha (comum ao copiar de PDF)
      if (ultimo && !/\s/.test(l.replace(/\s*\([^)]*\)\s*$/, ''))) {
        const tam = l.match(/\(\s*(PP|P|M|G|GG|XG|EG|\d{2})\s*\)\s*$/i);
        ultimo.url += l.replace(/\s*\([^)]*\)\s*$/, '');
        if (tam) ultimo.size = tam[1].toUpperCase();
      }
      continue;
    }
    for (const u of urls) {
      const tam = l.match(/\(\s*(PP|P|M|G|GG|XG|EG|\d{2})\s*\)/i);
      ultimo = { url: u.replace(/[),.;]+$/, ''), tier: faixa, size: tam ? tam[1].toUpperCase() : '' };
      itens.push(ultimo);
    }
  }
  itens.forEach((i) => { i.url = limparLink(i.url); i.store = lojaDoLink(i.url); });
  return itens;
}

function telaImportar() {
  let itens = [];
  let fase = 'colar';
  let feitos = 0;
  const desenhar = (texto = '') => render(`
  <button class="link" style="align-self:flex-start" data-act="voltar">&lt; voltar</button>
  ${fase === 'colar' ? `
  <div class="win"><div class="bar"><span>importar_lista.exe</span></div>
    <div class="pad">
      <label class="f">Cole aqui um texto cheio de links (do PDF, do WhatsApp, de onde for)<textarea id="txt" rows="8">${esc(texto)}</textarea></label>
      <button class="btn" data-act="ler">LER LINKS</button>
      <div class="small">Se o texto tiver faixas (BARATEZAS, MÉDIOS, CAROS) ou tamanhos como "(G)", eles entram junto.</div>
    </div></div>` : `
  <div class="win"><div class="bar"><span>encontrados: ${itens.length}</span><span>${fase === 'lendo' ? `${feitos}/${itens.length}` : ''}</span></div>
    ${fase === 'lendo' ? `<div style="padding:10px 12px"><div class="progress"><div style="width:${Math.round(100 * feitos / itens.length)}%"></div></div><div class="small" style="margin-top:6px">Salvando e lendo cada loja...</div></div>` : ''}
    <div class="list">${itens.map((i) => `<div class="item">
      <img class="thumb" alt="" src="${esc(i.image || sortida(i.generic_img))}" ${imgFallback(i.generic_img)}>
      <div class="grow"><div class="t">${esc(i.title || i.store)}</div><div class="s">${esc([i.tier ? FAIXAS[i.tier] : 'sem faixa', i.size ? `tam. ${i.size}` : '', i.ok === false ? 'completar depois' : ''].filter(Boolean).join(' · '))}</div></div>
    </div>`).join('')}</div>
    ${fase === 'preview' ? `<div class="pad" style="border-top:2px solid var(--ink)"><button class="btn y" data-act="todos">ADICIONAR TODOS</button></div>` : ''}
    ${fase === 'fim' ? `<div class="pad" style="border-top:2px solid var(--ink)"><button class="btn y" data-act="lista">VER MINHA LISTA</button></div>` : ''}
  </div>`}
  `, {
    voltar: () => history.back(),
    ler: () => {
      const t = document.getElementById('txt').value;
      itens = lerLista(t).map((i) => ({ ...i, generic_img: rand4() }));
      if (!itens.length) return toast('Não achei nenhum link nesse texto.');
      fase = 'preview'; desenhar();
    },
    todos: async () => {
      fase = 'lendo'; feitos = 0; desenhar();
      for (const i of itens) {
        const r = await chamar('ler-link', { url: i.url });
        i.ok = !!r.ok;
        if (r.ok) { i.title = r.title; i.image = r.image; i.price = r.price; i.store = r.store || i.store; }
        await sb.from('wishes').insert({
          url: i.url, title: i.title || `Presente da ${i.store || 'loja'}`, store: i.store || null, price: i.price ?? null,
          tier: i.tier || faixaDoPreco(i.price), size: i.size || null, image_url: i.image || null, generic_img: i.generic_img, priority: 'quero',
        });
        feitos++; desenhar();
      }
      fase = 'fim'; desenhar();
      toast('Lista importada!');
    },
    lista: () => go('#/eu/desejos'),
  });
  desenhar();
}

// ---------- COMEMORAÇÃO ----------
const FRASES = [
  'Agora é torcer pra esse presente ser escolhido logo.',
  'Desejo anotado. Aurora e Sasha vão cobrar.',
  'Pedido enviado pro universo (e pro seu par).',
  'Se não vier, Aurora e Sasha vão latir até chegar.',
  'Agora é só fazer carinha de pidão. Aurora ensina.',
  'Lista mais completa, carteira do seu par mais nervosa.',
];

const nomesPets = () => { const n = S.pets.map((p) => p.name); return n.length ? (n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0]) : 'As pets'; };
const frasesPets = () => {
  const N = nomesPets(), v = S.pets.length === 1;
  return [
    `${N} já ${v ? 'está' : 'estão'} abanando o rabo.`,
    'Presente anotado. Agora é esperar a festa no portão.',
    `${N} ${v ? 'aprovou' : 'aprovaram'} e ${v ? 'quer' : 'querem'} pra ontem.`,
    'Mais um mimo na lista.',
    'A carteira de vocês tremeu, o rabinho abanou.',
  ];
};

function comemorar(w, pet = false) {
  const FRASES_ = pet ? frasesPets() : FRASES;
  let i = Math.floor(Math.random() * FRASES_.length);
  const cores = ['#F7D774', '#F4A9B8', '#A8D8B0', '#FFF4EC', '#E9879A'];
  const confete = Array.from({ length: 22 }, (_, k) => {
    const z = [6, 8, 10][k % 3];
    return `<span class="cf" style="left:${Math.random() * 96}%;width:${z}px;height:${z}px;background:${cores[k % 5]};animation-duration:${(2.6 + Math.random() * 1.6).toFixed(2)}s;animation-delay:${(Math.random() * 2.4).toFixed(2)}s"></span>`;
  }).join('');
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'Presente salvo');
  ov.innerHTML = `${confete}
  <div class="win abre">
    <div class="bar"><span>presente_salvo.exe</span><button data-x="fechar" aria-label="Fechar">X</button></div>
    <div style="padding:20px 16px 16px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center">
      <h2 style="font-size:24px;line-height:1.1">PRESENTE<br>NA LISTA!</h2>
      ${FISCAIS}
      <div class="carimbo" style="width:210px;padding:4px 0;border:3px solid #E9879A;background:#FFF4EC;color:#C2465E;font-family:var(--px);font-weight:700;font-size:12px;line-height:1.2">APROVADO PELAS<br>FISCAIS DE PRESENTE</div>
      <div id="frase" style="font-size:16px;font-weight:700;line-height:1.45;color:var(--ink2);min-height:46px;margin-top:4px">${esc(FRASES_[i])}</div>
      <button data-x="frase" style="min-height:36px;padding:0 12px;font-family:var(--mono);font-size:12px;background:transparent;color:var(--ink);border:0;text-decoration:underline;cursor:pointer">outra frase</button>
      <div style="display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:2px solid var(--ink);background:#fff;padding:8px">
        <img class="thumb" style="width:64px;height:64px" alt="" src="${esc(w.image_url || sortida(w.generic_img))}" ${imgFallback(w.generic_img)}>
        <div style="min-width:0"><div style="font-size:14px;font-weight:700;color:var(--ink2)">${esc(w.title)}</div><div style="font-size:12px">${esc([w.tier ? FAIXA_TXT[w.tier] : null, w.store].filter(Boolean).join(' · '))}</div></div>
      </div>
      <div style="display:flex;gap:8px;width:100%">
        <button class="btn y" style="flex:1;color:#111" data-x="lista">VER LISTA</button>
        <button class="btn p" style="flex:1" data-x="outro">+ OUTRO</button>
      </div>
    </div>
  </div>`;
  ov.addEventListener('click', (e) => {
    const a = e.target.closest('[data-x]')?.dataset.x;
    if (!a) return;
    if (a === 'frase') { i = (i + 1) % FRASES_.length; ov.querySelector('#frase').textContent = FRASES_[i]; return; }
    ov.remove();
    if (a === 'outro') { ultimaTela = null; telaDesejo('novo', pet); } else go(pet ? '#/pets/desejos' : '#/eu/desejos');
  });
  document.body.appendChild(ov);
}

// ---------- início ----------
window.addEventListener('hashchange', route);
// ao voltar pro app, atualiza só as telas de perfil (formulários não perdem o que foi digitado)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !document.querySelector('.overlay') && /^#\/(eu|par|pets)\/(?!editar)/.test(location.hash)) route(); });
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(route, 0); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

if (CONFIG.SUPABASE_URL.includes('SEU-PROJETO')) {
  app.innerHTML = '<div class="win"><div class="bar"><span>config.js</span></div><div class="pad small">Falta preencher o endereço e a chave do Supabase no arquivo <b>config.js</b>. O passo a passo está no GUIA.</div></div>';
} else {
  route();
}
