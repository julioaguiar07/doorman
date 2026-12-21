// Cafeteria do Doorman: uma estação de barista que funciona, no balcão do fundo do escritório 3D.
// Grãos no moedor, porta-filtro, moer (segurando), compactar (segurando), encaixar, xícara,
// extrair (botões 1, 2 e manual de cada grupo), leite na jarra, vaporizar (aerar e girar), despejar.
// No fim, uma nota de cada etapa e a xícara vai para a mesa do agente que você escolher.
// Tudo é clicável na cena e também pelos botões do painel do barista (teclado incluso).
(function () {
  const E = window.E3D; if (!E || !E.T) return;
  const { T, mat, caixaM, cil, M, cor, extras, voa, mundo, quieto } = E;
  const $ = (id) => document.getElementById(id), raiz = getComputedStyle(document.documentElement), css = (n) => raiz.getPropertyValue(n).trim();
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  const VEL = 2; // extração e vapor correm 2x mais rápido que no mundo real; os números mostrados são os reais

  const MX = {
    madeira: mat('--balcao-tampo', { roughness: 0.55 }), borracha: mat('--grafite', { roughness: 0.95 }),
    vidro: new T.MeshStandardMaterial({ color: cor('--vidro-3d'), transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false, side: T.DoubleSide }),
    porcelana: mat('--xicara', { roughness: 0.18, side: T.DoubleSide }), leite: mat('--leite', { roughness: 0.35 }), cafe: mat('--cafe-liq', { roughness: 0.12 }),
    choco: mat('--choco', { roughness: 0.2 }), po: mat('--po', { roughness: 0.95 }), fio: new T.MeshBasicMaterial({ color: cor('--cafe-liq') }),
    fioLeite: new T.MeshBasicMaterial({ color: cor('--leite') }), fioChoco: new T.MeshBasicMaterial({ color: cor('--choco') }), fioAgua: new T.MeshBasicMaterial({ color: cor('--vidro-3d'), transparent: true, opacity: 0.6 }),
    vermelho: new T.MeshBasicMaterial({ color: cor('--agulha') }),
  };
  const est = new T.Group(); est.name = 'cafeteria'; extras.push(est);
  const peca = (o, acao) => { o.userData.acao = acao; return o; };
  const em = (o, x, y, z, pai = est) => { o.position.set(x, y, z); pai.add(o); return o; };
  const rotulo = (txt, w = 64, h = 64, fundo = '--grafite', tinta = '--xicara', fonte = 38) => { // textura pequena com texto
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = css(fundo); g.fillRect(0, 0, w, h); g.fillStyle = css(tinta); g.font = `700 ${fonte}px Manrope, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 2);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; return tx;
  };

  // ======================= xícaras =======================
  // perfil em torno do eixo (LatheGeometry): parede com espessura, fundo e borda
  const XIC = {
    espresso: { nome: 'xícara de espresso', cap: 90, rb: 0.024, rt: 0.032, h: 0.055, pires: true },
    cappuccino: { nome: 'xícara de cappuccino', cap: 190, rb: 0.03, rt: 0.046, h: 0.062, pires: true },
    latte: { nome: 'copo de latte', cap: 300, rb: 0.033, rt: 0.037, h: 0.1, vidro: true },
    caneca: { nome: 'caneca', cap: 350, rb: 0.04, rt: 0.042, h: 0.09, asa: true },
  };
  function criaXicara(tipo) {
    const d = XIC[tipo], g = new T.Group(), e = 0.004;
    const perfil = [[0, 0], [d.rb, 0], [d.rt, d.h], [d.rt - e, d.h], [d.rb - e, e * 1.6], [0, e * 1.6]].map(([r, y]) => new T.Vector2(r, y));
    const corpo = new T.Mesh(new T.LatheGeometry(perfil, 36), d.vidro ? MX.vidro : MX.porcelana); corpo.castShadow = !d.vidro; g.add(corpo);
    if (!d.vidro) { const asa = new T.Mesh(new T.TorusGeometry(d.h * 0.32, 0.0045, 8, 16, Math.PI * 1.2), MX.porcelana); asa.rotation.z = -Math.PI * 0.6; asa.position.set(d.rt - 0.002, d.h * 0.52, 0); g.add(asa); }
    if (d.pires) { const p = new T.Mesh(new T.CylinderGeometry(d.rt * 1.9, d.rt * 1.5, 0.006, 36), MX.porcelana); p.position.y = -0.003; p.receiveShadow = true; g.add(p); }
    // líquido: cilindro com o topo pintado (crema, leite, a mancha branca; a latte art vem depois)
    const ri = (f) => d.rb - e + (d.rt - d.rb) * f;
    const liq = new T.Mesh(new T.CylinderGeometry(ri(1) - 0.001, d.rb - e, 1, 32, 1, true), MX.cafe); liq.visible = false; g.add(liq);
    const c = document.createElement('canvas'); c.width = c.height = 256; const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace;
    const topo = new T.Mesh(new T.CircleGeometry(1, 40), new T.MeshStandardMaterial({ map: tx, roughness: 0.3 })); topo.rotation.x = -Math.PI / 2; topo.visible = false; g.add(topo);
    g.userData = { tipo, d, liq, topo, c, tx, ri, y0: e * 1.6, hi: d.h - e * 1.6 - 0.004 };
    return g;
  }
  // mistura: ml de espresso, chocolate, leite e espuma -> altura do líquido e pintura do topo
  function encheXicara(x, m) {
    const u = x.userData, total = m.esp + m.choco + m.leite, f = lim(total / u.d.cap, 0, 1);
    u.liq.visible = u.topo.visible = total > 0.5;
    if (!u.liq.visible) return;
    const h = Math.max(0.002, u.hi * f); u.liq.scale.y = h; u.liq.position.y = u.y0 + h / 2;
    u.liq.material = m.leite > m.esp + m.choco ? MX.leite : m.choco > m.esp ? MX.choco : MX.cafe;
    const r = u.ri(lim((u.y0 + h) / u.d.h, 0, 1)); u.topo.scale.setScalar(r - 0.0012); u.topo.position.y = u.y0 + h + 0.0005;
    pintaTopo(u.c, m); u.tx.needsUpdate = true;
  }
  function pintaTopo(c, m) {
    const g = c.getContext('2d'), R = 128, misto = lim(m.leite / Math.max(1, m.esp + m.choco + m.leite), 0, 1);
    const base = new T.Color(css(m.esp ? '--crema' : m.choco ? '--choco' : '--leite')).lerp(new T.Color(css('--leite')), m.esp ? misto * 0.55 : 0);
    g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 256, 256);
    if (m.esp && !m.leite) { // crema: anel mais escuro e pintinhas, como espresso de verdade
      const gr = g.createRadialGradient(R, R, R * 0.2, R, R, R); gr.addColorStop(0, '#' + base.getHexString()); gr.addColorStop(1, css('--cafe-liq')); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    }
    if (m.mancha > 0.02) { // espuma que aparece na superfície ao despejar
      const r = R * 0.85 * lim(m.mancha, 0, 1), gr = g.createRadialGradient(R, R * 1.04, r * 0.75, R, R * 1.04, r);
      gr.addColorStop(0, css('--leite')); gr.addColorStop(1, '#' + base.getHexString()); g.fillStyle = gr; g.beginPath(); g.arc(R, R * 1.04, r, 0, Math.PI * 2); g.fill();
    }
  }

  // ======================= a máquina =======================
  const MQ = { x: -0.7, z: -0.08, W: 1.08, H: 0.62, D: 0.56 };
  const GX = [MQ.x - 0.24, MQ.x + 0.24], Y = 1.0; // centro de cada grupo; altura do tampo do balcão
  const SEDE = (gi) => new T.Vector3(GX[gi], Y + MQ.H - 0.255, 0.0); // onde o porta-filtro encaixa
  const BANDEJA = (gi) => new T.Vector3(GX[gi], Y + 0.13, 0.03);
  const P = {}; // peças que mudam: agulha, porta-filtros, jarra, etc.
  (function maquina() {
    const g = em(new T.Group(), MQ.x, Y, MQ.z), { W, H, D } = MQ;
    const base = caixaM(W, 0.1, D, M.inox, true, 0.02); base.position.y = 0.05; g.add(base);
    const corpo = caixaM(W, H - 0.1, 0.24, M.inox, true, 0.03); corpo.position.set(0, 0.1 + (H - 0.1) / 2, -D / 2 + 0.12); g.add(corpo);
    const cabeca = caixaM(W, 0.18, D * 0.78, M.inox, true, 0.035); cabeca.position.set(0, H - 0.09, -D * 0.11); g.add(cabeca);
    const painel = caixaM(W * 0.9, 0.11, 0.012, M.preto, false, 0.006); painel.position.set(0, H - 0.09, D * 0.28 + 0.004); g.add(painel);
    const grade = caixaM(W - 0.08, 0.012, D * 0.72, M.preto, true, 0.004); grade.position.set(0, H + 0.006, -D * 0.11); g.add(grade);
    const corrimao = (z) => { const r = caixaM(W - 0.06, 0.012, 0.012, M.inox); r.position.set(0, H + 0.06, z); g.add(r); };
    corrimao(-D / 2 + 0.04); corrimao(D * 0.27);
    for (let i = 0; i < 7; i++) { const xc = criaXicara(i % 3 ? 'espresso' : 'cappuccino'); xc.rotation.x = Math.PI; xc.position.set(-0.42 + i * 0.14, H + 0.012 + (i % 3 ? 0.055 : 0.062), -0.16 + (i % 2) * 0.13); g.add(xc); }
    // manômetro (0 a 15 bar) com agulha que sobe na extração
    const dc = document.createElement('canvas'); dc.width = dc.height = 128; const dg = dc.getContext('2d');
    dg.fillStyle = css('--xicara'); dg.beginPath(); dg.arc(64, 64, 62, 0, 7); dg.fill(); dg.strokeStyle = css('--grafite'); dg.lineWidth = 3;
    for (let b = 0; b <= 15; b++) { const a = Math.PI * (0.75 + b / 15 * 1.5); dg.beginPath(); dg.moveTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); dg.lineTo(64 + Math.cos(a) * (b % 5 ? 56 : 60), 64 + Math.sin(a) * (b % 5 ? 56 : 60)); dg.stroke(); }
    dg.fillStyle = css('--ok'); const a8 = Math.PI * (0.75 + 8 / 15 * 1.5), a10 = Math.PI * (0.75 + 10 / 15 * 1.5); dg.beginPath(); dg.arc(64, 64, 46, a8, a10); dg.arc(64, 64, 40, a10, a8, true); dg.fill();
    dg.fillStyle = css('--grafite'); dg.font = '600 16px Manrope'; dg.textAlign = 'center'; dg.fillText('bar', 64, 96);
    const dtx = new T.CanvasTexture(dc); dtx.colorSpace = T.SRGBColorSpace;
    const mano = new T.Mesh(new T.CircleGeometry(0.045, 32), new T.MeshStandardMaterial({ map: dtx, roughness: 0.3 })); mano.position.set(0, H - 0.09, D * 0.28 + 0.012); g.add(mano);
    const aro = new T.Mesh(new T.TorusGeometry(0.046, 0.004, 8, 32), M.inox); aro.position.copy(mano.position); g.add(aro);
    P.agulha = new T.Group(); P.agulha.position.set(0, H - 0.09, D * 0.28 + 0.014); g.add(P.agulha);
    const ag = new T.Mesh(new T.BoxGeometry(0.003, 0.038, 0.001), MX.vermelho); ag.position.y = 0.017; P.agulha.add(ag);
    P.bar = 1.2;
    // grupos: cabeça, 4 botões (1 dose, 2 doses, manual, purgar) e o porta-filtro
    const BT = [['1', 'um'], ['2', 'dois'], ['M', 'manual'], ['~', 'purga']];
    [0, 1].forEach((gi) => {
      const dx = GX[gi] - MQ.x;
      const cab = cil(0.055, 0.06, 0.08, M.inox, 32); cab.position.set(dx, H - 0.215, 0.08); g.add(cab);
      BT.forEach(([t, nome], b) => {
        const bt = peca(new T.Mesh(new T.CylinderGeometry(0.013, 0.013, 0.012, 20), [M.preto, new T.MeshStandardMaterial({ map: rotulo(t), roughness: 0.4 }), M.preto]), `btn:${gi}:${nome}`);
        bt.rotation.x = Math.PI / 2; bt.position.set(dx + (b - 1.5) * 0.04 + (gi ? 0.03 : -0.03), H - 0.09, D * 0.28 + 0.016); g.add(bt);
        P[`btn:${gi}:${nome}`] = bt;
      });
    });
    // lancetas de vapor com o botão de girar (a esquerda faz o leite; a direita só solta vapor)
    P.ponta = [];
    [-1, 1].forEach((lado, li) => {
      const k = peca(cil(0.028, 0.028, 0.04, M.preto, 20), `vapor:${li}`); k.rotation.z = Math.PI / 2; k.position.set(lado * (W / 2 + 0.02), H - 0.09, 0.06); g.add(k); P[`vapor:${li}`] = k;
      const l = cil(0.006, 0.006, 0.36, M.inox, 10); l.position.set(lado * (W / 2 - 0.07), H - 0.32, 0.2); l.rotation.z = lado * 0.1; g.add(l);
      P.ponta[li] = new T.Vector3(MQ.x + lado * (W / 2 - 0.07 + 0.018), Y + H - 0.5, MQ.z + 0.2);
    });
    const bandeja = caixaM(W - 0.04, 0.03, 0.26, M.inox, true, 0.01); bandeja.position.set(0, 0.11, 0.18); g.add(bandeja);
    for (let i = 0; i < 15; i++) { const barra = caixaM(0.01, 0.006, 0.24, M.preto, false, 0); barra.position.set(-0.49 + i * 0.07, 0.128, 0.18); g.add(barra); }
  })();

  // porta-filtro: cesto com pó, bicos e cabo de madeira; anda entre grupo, garfo do moedor, tapete e caixa de borra
  function criaPF(gi) {
    const g = peca(new T.Group(), `pf:${gi}`);
    const cesto = cil(0.047, 0.04, 0.04, M.inox, 32); g.add(cesto);
    const po = cil(0.041, 0.041, 1, MX.po, 28); po.position.y = 0.0; po.visible = false; g.add(po);
    for (const b of [-0.012, 0.012]) { const bico = cil(0.004, 0.003, 0.025, M.inox, 8); bico.position.set(b, -0.03, 0); g.add(bico); }
    const cabo = cil(0.012, 0.016, 0.16, MX.madeira, 14); cabo.rotation.x = Math.PI / 2 - 0.15; cabo.position.set(0, -0.012, 0.11); g.add(cabo);
    g.userData = { acao: `pf:${gi}`, gi, po, lugar: 'grupo', usado: gi === 1 }; // o da direita começa com a borra de ontem
    return g;
  }
  P.pf = [0, 1].map((gi) => { const pf = criaPF(gi); pf.position.copy(SEDE(gi)); est.add(pf); pinta(pf); return pf; });
  function pinta(pf) { // pó no cesto: altura pela dose, mais baixo depois de compactado
    const u = pf.userData, d = u.dose ?? (u.usado ? 16 : 0), h = d > 0 ? 0.004 + d / 18 * 0.018 * (u.compactado || u.usado ? 0.7 : 1) : 0;
    u.po.visible = h > 0; u.po.scale.y = Math.max(h, 0.001); u.po.position.y = 0.02 - h / 2 - 0.004;
    u.po.material = u.usado ? MX.borra || (MX.borra = mat('--borra', { roughness: 1 })) : MX.po;
  }

  // ======================= moedor, compactador, caixa de borra, grãos =======================
  const MO = { x: 0.15, z: -0.1 };
  P.garfo = new T.Vector3(MO.x, Y + 0.2, MO.z + 0.2);
  (function moedor() {
    const g = em(new T.Group(), MO.x, Y, MO.z);
    const corpo = caixaM(0.22, 0.42, 0.26, M.preto, true, 0.03); corpo.position.y = 0.21; g.add(corpo);
    const pescoco = cil(0.05, 0.06, 0.05, M.inox); pescoco.position.y = 0.445; g.add(pescoco);
    const funil = cil(0.11, 0.05, 0.22, MX.vidro, 32); funil.position.y = 0.58; g.add(funil);
    P.graos = cil(0.095, 0.05, 1, M.grao, 28); g.add(P.graos);
    const tampa = cil(0.115, 0.115, 0.018, M.preto, 32); tampa.position.y = 0.7; g.add(tampa);
    const garfo = caixaM(0.1, 0.012, 0.06, M.inox); garfo.position.set(0, 0.165, 0.16); g.add(garfo);
    const bica = caixaM(0.05, 0.04, 0.05, M.inox); bica.position.set(0, 0.27, 0.15); g.add(bica);
    // visor com a dose e a moagem
    const vc = document.createElement('canvas'); vc.width = 192; vc.height = 96; P.visor = { c: vc, tx: new T.CanvasTexture(vc) }; P.visor.tx.colorSpace = T.SRGBColorSpace;
    const visor = new T.Mesh(new T.PlaneGeometry(0.12, 0.06), new T.MeshBasicMaterial({ map: P.visor.tx, toneMapped: false })); visor.position.set(0, 0.35, 0.131); g.add(visor);
    P.moer = peca(cil(0.022, 0.022, 0.014, M.inox, 24), 'moer'); P.moer.rotation.x = Math.PI / 2; P.moer.position.set(0, 0.07, 0.136); g.add(P.moer);
    P.moagem = peca(cil(0.035, 0.035, 0.022, M.inox, 6), 'moagem'); P.moagem.rotation.z = Math.PI / 2; P.moagem.position.set(0.122, 0.3, 0); g.add(P.moagem);
  })();
  const TP = { x: 0.52, z: 0.17 }; P.tapete = new T.Vector3(TP.x, Y + 0.045, TP.z);
  em(caixaM(0.22, 0.014, 0.18, MX.borracha, true, 0.005), TP.x, Y + 0.007, TP.z);
  P.tamper = peca(new T.Group(), 'tamper');
  { const b = cil(0.04, 0.04, 0.018, M.inox, 32); b.position.y = 0.009; P.tamper.add(b); const c = cil(0.012, 0.016, 0.05, M.inox); c.position.y = 0.04; P.tamper.add(c); const m = new T.Mesh(new T.SphereGeometry(0.025, 20, 14), MX.madeira); m.scale.y = 1.3; m.position.y = 0.085; P.tamper.add(m); }
  P.tamperCasa = new T.Vector3(TP.x + 0.14, Y, TP.z); em(P.tamper, P.tamperCasa.x, P.tamperCasa.y, P.tamperCasa.z);
  P.borraCaixa = peca(new T.Group(), 'bater'); em(P.borraCaixa, 0.52, Y, -0.17);
  { const cx = caixaM(0.17, 0.13, 0.15, M.preto, true, 0.02); cx.position.y = 0.065; P.borraCaixa.add(cx); const barra = cil(0.008, 0.008, 0.17, MX.borracha, 10); barra.rotation.z = Math.PI / 2; barra.position.y = 0.13; P.borraCaixa.add(barra); }
  P.pote = peca(new T.Group(), 'graos'); em(P.pote, 0.84, Y, -0.12);
  { const v = cil(0.07, 0.07, 0.2, MX.vidro, 28); v.position.y = 0.1; P.pote.add(v); const gr = cil(0.065, 0.065, 0.14, M.grao, 28); gr.position.y = 0.07; P.pote.add(gr); const t = cil(0.073, 0.073, 0.02, MX.madeira, 28); t.position.y = 0.21; P.pote.add(t); }

  // ======================= leite, jarra, chocolate e as xícaras para escolher =======================
  P.caixaLeite = peca(new T.Group(), 'leite'); em(P.caixaLeite, -1.66, Y, 0.14);
  { const cx = caixaM(0.07, 0.2, 0.07, mat('--xicara', { roughness: 0.6 }), true, 0.006); cx.position.y = 0.1; P.caixaLeite.add(cx); const faixa = caixaM(0.072, 0.05, 0.072, mat('--accent', { roughness: 0.6 }), false, 0.004); faixa.position.y = 0.12; P.caixaLeite.add(faixa); }
  P.jarraCasa = new T.Vector3(-1.45, Y, 0.2);
  P.jarra = peca(new T.Group(), 'jarra'); em(P.jarra, P.jarraCasa.x, P.jarraCasa.y, P.jarraCasa.z);
  {
    const perfil = [[0, 0], [0.042, 0], [0.046, 0.06], [0.04, 0.13], [0.036, 0.13], [0.042, 0.06], [0.038, 0.005], [0, 0.005]].map(([r, y]) => new T.Vector2(r, y));
    const corpo = new T.Mesh(new T.LatheGeometry(perfil, 32), mat('--inox', { metalness: 0.6, roughness: 0.22, side: T.DoubleSide })); corpo.castShadow = true; P.jarra.add(corpo);
    const bico = new T.Mesh(new T.ConeGeometry(0.012, 0.03, 8, 1, true), M.inox); bico.rotation.z = -Math.PI / 2; bico.position.set(0.045, 0.125, 0); P.jarra.add(bico);
    const asa = new T.Mesh(new T.TorusGeometry(0.03, 0.005, 8, 16, Math.PI), M.inox); asa.rotation.z = Math.PI / 2; asa.position.set(-0.044, 0.07, 0); P.jarra.add(asa);
    P.leiteJ = new T.Mesh(new T.CylinderGeometry(0.041, 0.04, 1, 28), MX.leite); P.leiteJ.visible = false; P.jarra.add(P.leiteJ);
  }
  P.chocolate = peca(new T.Group(), 'choco'); em(P.chocolate, -1.86, Y, 0.12);
  { const c = cil(0.03, 0.03, 0.17, MX.choco, 20); c.position.y = 0.085; P.chocolate.add(c); const t = cil(0.012, 0.02, 0.04, M.preto, 12); t.position.y = 0.19; P.chocolate.add(t); }
  const XIC_X = { espresso: 1.08, cappuccino: 1.25, latte: 1.44, caneca: 1.63 };
  em(caixaM(0.78, 0.012, 0.2, MX.madeira, true, 0.004), 1.35, Y + 0.006, 0.12);
  P.escolhas = {};
  Object.keys(XIC).forEach((t) => { const x = peca(criaXicara(t), `xic:${t}`); x.position.set(XIC_X[t], Y + 0.015, 0.12); est.add(x); P.escolhas[t] = x; });

  // ======================= fios de líquido e vapor =======================
  const fio = (m) => { const f = new T.Mesh(new T.CylinderGeometry(0.0028, 0.0022, 1, 8), m); f.visible = false; est.add(f); return f; };
  const F = { esp: [fio(MX.fio), fio(MX.fio)], agua: fio(MX.fioAgua), leite: fio(MX.fioLeite), choco: fio(MX.fioChoco), jarra: fio(MX.fioLeite) };
  function liga(f, x, z, ytopo, ybase) { f.visible = ytopo > ybase; f.position.set(x, (ytopo + ybase) / 2, z); f.scale.y = Math.max(0.001, ytopo - ybase); }
  const vapor = Array.from({ length: 42 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ color: cor('--vapor'), transparent: true, opacity: 0, depthWrite: false })); s.visible = false; est.add(s); return { s, vida: 0 }; });
  function solta(p, n = 1, forca = 1) {
    for (let k = 0; k < n; k++) { const v = vapor.find((q) => q.vida <= 0); if (!v) return; v.vida = 1; v.s.visible = true; v.s.position.copy(p); v.vel = new T.Vector3((Math.random() - 0.5) * 0.08, 0.12 + Math.random() * 0.12 * forca, (Math.random() - 0.5) * 0.08); v.s.scale.setScalar(0.02); }
  }

  // ======================= movimento das peças =======================
  const anda = (o, para, rot = {}, ms = 600, fim) => { o.userData.tw = { de: o.position.clone(), para: para.clone(), r0: o.rotation.clone(), r1: { x: rot.x ?? o.rotation.x, y: rot.y ?? o.rotation.y, z: rot.z ?? o.rotation.z }, ini: performance.now(), ms: quieto.matches ? 1 : ms, fim }; moveis.add(o); };
  const moveis = new Set();
  function mexe(agora) {
    for (const o of moveis) {
      const w = o.userData.tw, t = lim((agora - w.ini) / w.ms, 0, 1), s = t * t * (3 - 2 * t);
      o.position.lerpVectors(w.de, w.para, s); o.position.y += Math.sin(Math.PI * s) * 0.06 * (w.de.distanceTo(w.para) > 0.15 ? 1 : 0);
      o.rotation.set(w.r0.x + (w.r1.x - w.r0.x) * s, w.r0.y + (w.r1.y - w.r0.y) * s, w.r0.z + (w.r1.z - w.r0.z) * s);
      if (t === 1) { moveis.delete(o); w.fim?.(); }
    }
  }

  // ======================= receitas e estado =======================
  const RECEITAS = {
    single: { nome: 'Espresso single', doses: 1, leite: 0, espuma: 0, choco: 0, xic: 'espresso' },
    duplo: { nome: 'Espresso duplo', doses: 2, leite: 0, espuma: 0, choco: 0, xic: 'espresso' },
    cappuccino: { nome: 'Cappuccino', doses: 1, leite: 120, espuma: 2, choco: 0, xic: 'cappuccino' },
    latte: { nome: 'Latte', doses: 2, leite: 200, espuma: 1, choco: 0, xic: 'latte' },
    mocha: { nome: 'Mocha', doses: 2, leite: 170, espuma: 1, choco: 25, xic: 'caneca' },
  };
  const MOAGEM = [['fina', 1.3], ['média', 1], ['grossa', 0.72]];
  const S = { aberto: false, graos: 0.12, moagem: 1, aviso: '' };
  let R = null; // a rodada (um café do começo ao fim)
  function novaRodada(chave) {
    const rec = RECEITAS[chave];
    R = { chave, rec, feito: new Set(['bebida']), pf: null, alvo: rec.doses * 9, xic: null, mix: { esp: 0, choco: 0, leite: 0, mancha: 0 },
      tempo: 0, extraindo: null, tExtr: 0, mlExtr: 0, tamp: 0, jarraMl: 0, temp: 5, espuma: 0, aerar: true, vapor: false, despejando: false, pfJarra: 'casa', notas: null, segura: null };
    S.aviso = ''; vaiPara(); hud(true);
  }
  function lista() { // a ordem dos passos desta rodada
    if (!R) return ['bebida'];
    const r = R.rec, l = ['bebida'];
    if (R.feito.has('graos') || S.graos < 0.25) l.push('graos');
    l.push('tirar'); if (R.precisaBater) l.push('bater');
    l.push('moer', 'compactar', 'encaixar', 'xicara'); if (r.choco) l.push('choco'); l.push('extrair');
    if (r.leite) l.push('jarra', 'montar', 'vaporizar', 'despejar');
    return l;
  }
  const atual = () => (R?.notas ? (R.levando ? 'mesa' : 'pronto') : lista().find((p) => !R?.feito.has(p)) || 'pronto');
  const conclui = (p) => { R.feito.add(p); S.aviso = ''; vaiPara(); hud(true); };
  const avisa = (t) => { S.aviso = t; hud(); };

  // câmera de cada etapa
  const FOCO = { maquina: [MQ.x, Y + 0.32, 0.05, 1.25], moedor: [0.35, Y + 0.25, 0, 1.05], leite: [-1.4, Y + 0.3, 0.1, 1.15], xicaras: [1.3, Y + 0.12, 0.12, 0.95], geral: [-0.3, Y + 0.3, 0, 2.3] };
  const FOCO_DE = { bebida: 'geral', graos: 'moedor', tirar: 'maquina', bater: 'moedor', moer: 'moedor', compactar: 'moedor', encaixar: 'maquina', xicara: 'xicaras', choco: 'maquina', extrair: 'maquina', jarra: 'leite', montar: 'leite', vaporizar: 'leite', despejar: 'maquina', pronto: 'maquina' };
  function vaiPara() {
    if (!S.aberto) return; const p = atual(), f = FOCO[FOCO_DE[p] || 'geral']; if (p === 'mesa') return;
    voa(est.localToWorld(new T.Vector3(f[0], f[1], f[2])), f[3], 1.28, 0);
  }

  // ======================= ações (clique na cena ou botão do painel) =======================
  const SEGURA = new Set(['moer', 'tamper', 'choco', 'leite', 'vapor:0', 'vapor:1', 'jarra-despeja']);
  E.ativa = () => true;
  E.onAcao = (acao, tipo) => {
    if (acao.startsWith('tomar:')) { if (tipo === 'sobe') tomar(acao.slice(6)); return; }
    if (!S.aberto) { if (tipo === 'sobe') abre(); return; }
    // a jarra em cima da xícara: segurar despeja
    const a = acao === 'jarra' && R?.pfJarra === 'xicara' ? 'jarra-despeja' : acao;
    if (SEGURA.has(a)) { if (tipo === 'desce') segura(a, true); else segura(a, false); return; }
    if (tipo === 'sobe') clica(a);
  };
  function clica(a) {
    const p = atual();
    if (a === 'moagem') { S.moagem = (S.moagem + 1) % 3; P.moagem.rotation.x += Math.PI / 3; visor(); hud(); return; }
    if (a.startsWith('btn:')) { const [, gi, nome] = a.split(':'); return botao(+gi, nome); }
    if (!R) { avisa('Escolha primeiro a bebida no painel.'); return; }
    if (a === 'graos' && p === 'graos') { const pote = P.pote; anda(pote, new T.Vector3(MO.x + 0.05, Y + 0.78, MO.z), { z: 2.3 }, 700, () => { S.graos = 1; graos(); anda(pote, new T.Vector3(0.84, Y, -0.12), { z: 0 }, 700); conclui('graos'); }); return; }
    if (a.startsWith('pf:') && p === 'tirar') {
      const gi = +a.split(':')[1], pf = P.pf[gi]; R.pf = gi; R.precisaBater = pf.userData.usado;
      pf.userData.dose = 0; pf.userData.compactado = false;
      anda(pf, R.precisaBater ? new T.Vector3(0.52, Y + 0.2, -0.17) : P.garfo, {}, 700, () => { pf.userData.lugar = R.precisaBater ? 'bater' : 'garfo'; });
      conclui('tirar'); return;
    }
    if (a === 'bater' && p === 'bater') {
      const pf = P.pf[R.pf]; anda(pf, new T.Vector3(0.52, Y + 0.15, -0.17), { x: 0.5 }, 220, () => { pf.userData.usado = false; pf.userData.dose = 0; pinta(pf); anda(pf, P.garfo, { x: 0 }, 600, () => { pf.userData.lugar = 'garfo'; }); });
      conclui('bater'); return;
    }
    if (a.startsWith('pf:') && p === 'encaixar' && +a.split(':')[1] === R.pf) {
      const pf = P.pf[R.pf]; anda(pf, SEDE(R.pf).clone().add(new T.Vector3(0, -0.02, 0)), { y: -0.5 }, 500, () => anda(pf, SEDE(R.pf), { y: 0 }, 350, () => { pf.userData.lugar = 'grupo'; }));
      conclui('encaixar'); return;
    }
    if (a.startsWith('xic:') && p === 'xicara') {
      const t = a.slice(4), x = criaXicara(t); x.position.copy(P.escolhas[t].position); est.add(x); R.xic = x;
      anda(x, BANDEJA(R.pf), {}, 700); conclui('xicara'); return;
    }
    if (a === 'jarra' && p === 'montar') {
      if (R.jarraMl < 30) { avisa('A jarra está vazia. Segure a caixa de leite para encher.'); return; }
      const ponta = P.ponta[0]; anda(P.jarra, new T.Vector3(ponta.x - 0.01, ponta.y - 0.08, ponta.z), { z: 0.15 }, 650, () => { R.pfJarra = 'lanceta'; }); conclui('montar'); return;
    }
    if (a === 'jarra' && p === 'despejar' && R.pfJarra === 'pronta') {
      const x = R.xic.position; anda(P.jarra, new T.Vector3(x.x - 0.07, x.y + 0.13, x.z), { z: -0.2 }, 700, () => { R.pfJarra = 'xicara'; hud(true); }); return;
    }
    const dica = { bebida: 'escolher a bebida no painel', graos: 'encher o moedor com o pote de grãos', tirar: 'tirar um porta-filtro (clique no cabo de madeira)', bater: 'bater a borra na caixa preta', moer: 'segurar o botão do moedor', compactar: 'segurar o compactador', encaixar: 'encaixar o porta-filtro no grupo', xicara: 'escolher a xícara na bandeja da direita', choco: 'segurar a calda de chocolate', extrair: 'apertar 1, 2 ou M no grupo', jarra: 'segurar a caixa de leite', montar: 'pôr a jarra na lanceta', vaporizar: 'segurar o botão do vapor', despejar: 'levar a jarra até a xícara', pronto: 'ver o resultado', mesa: 'clicar numa mesa' }[p];
    avisa(`Agora é ${dica}.`);
  }
  function segura(a, liga) {
    const p = atual();
    if (!liga) { if (R && R.segura === a) { R.segura = null; solta_(a); } return; }
    if (!R) { avisa('Escolha primeiro a bebida no painel.'); return; }
    if (a === 'vapor:1' || (a === 'vapor:0' && p !== 'vaporizar')) { R.segura = a; return; } // vapor no ar: purga a lanceta
    const ok = { moer: p === 'moer', tamper: p === 'compactar' || (p === 'moer' && P.pf[R.pf]?.userData.dose > 0), choco: p === 'choco', leite: p === 'jarra', 'vapor:0': p === 'vaporizar', 'jarra-despeja': p === 'despejar' }[a];
    if (!ok) { clica(a); return; }
    if (a === 'moer' && P.pf[R.pf].userData.lugar !== 'garfo') { avisa('O porta-filtro ainda está indo para o moedor.'); return; }
    if (a === 'tamper') {
      R.feito.add('moer'); const pf = P.pf[R.pf];
      if (pf.userData.lugar !== 'tapete') { anda(pf, P.tapete, {}, 450, () => { pf.userData.lugar = 'tapete'; }); anda(P.tamper, P.tapete.clone().add(new T.Vector3(0, 0.03, 0)), {}, 450); }
    }
    if (a === 'choco') anda(P.chocolate, R.xic.position.clone().add(new T.Vector3(-0.06, 0.2, 0)), { z: -2.2 }, 450);
    if (a === 'leite') anda(P.caixaLeite, P.jarra.position.clone().add(new T.Vector3(-0.07, 0.24, 0)), { z: -2.1 }, 450);
    if (a === 'jarra-despeja') anda(P.jarra, P.jarra.position, { z: -1.1 }, 350);
    R.segura = a; hud(true);
  }
  function solta_(a) {
    if (a === 'tamper') { const pf = P.pf[R.pf]; pf.userData.compactado = R.tamp > 0; R.doseFinal = pf.userData.dose || 0; pinta(pf); anda(P.tamper, P.tamperCasa, {}, 450); if (R.tamp > 2) conclui('compactar'); }
    if (a === 'moer' && P.pf[R.pf].userData.dose > 0) hud(true);
    if (a === 'choco') { anda(P.chocolate, new T.Vector3(-1.86, Y, 0.12), { z: 0 }, 450); if (R.mix.choco > 3) conclui('choco'); }
    if (a === 'leite') { anda(P.caixaLeite, new T.Vector3(-1.66, Y, 0.14), { z: 0 }, 450); if (R.jarraMl >= 30) conclui('jarra'); }
    if (a === 'vapor:0' && atual() === 'vaporizar' && R.temp >= 35) { R.pfJarra = 'indo'; conclui('vaporizar'); anda(P.jarra, P.jarraCasa, { z: 0 }, 600, () => { R.pfJarra = 'pronta'; hud(true); }); }
    if (a === 'jarra-despeja') anda(P.jarra, P.jarra.position, { z: -0.2 }, 300);
    hud(true);
  }
  // botões do grupo: 1 e 2 param sozinhos (30 e 60 ml), M liga e desliga, ~ purga água
  function botao(gi, nome) {
    const bt = P[`btn:${gi}:${nome}`]; anda(bt, bt.position.clone().add(new T.Vector3(0, 0, -0.004)), {}, 90, () => anda(bt, bt.position.clone().add(new T.Vector3(0, 0, 0.004)), {}, 120));
    if (R?.extraindo && R.extraindo.gi === gi) { if (nome === 'manual' || nome === 'purga') pararExtracao(); return; }
    if (nome === 'purga') { R ? (R.purga = { gi, t: 1.5 }) : (S.purga = { gi, t: 1.5 }); return; }
    if (!R || atual() !== 'extrair') { if (R) avisa(atual() === 'xicara' || atual() === 'choco' ? 'Ponha a xícara antes de extrair.' : 'Ainda falta preparar o porta-filtro.'); else avisa('Escolha primeiro a bebida no painel.'); return; }
    if (gi !== R.pf) { avisa('O seu porta-filtro está no outro grupo.'); return; }
    R.extraindo = { gi, alvo: nome === 'um' ? 30 : nome === 'dois' ? 60 : Infinity }; R.tExtr = 0; R.mlExtr = 0; hud(true);
  }
  function pararExtracao() {
    if (!R?.extraindo) return; R.extraindo = null; F.esp.forEach((f) => (f.visible = false));
    const pf = P.pf[R.pf]; pf.userData.usado = true; pinta(pf);
    if (R.mlExtr <= 5) { hud(true); return; }
    R.tExtrFinal = R.tExtr; conclui('extrair'); if (!R.rec.leite) termina();
  }

  // ======================= a cada quadro =======================
  let hudT = 0;
  E.onQuadro = (dt, agora) => {
    mexe(agora);
    // agulha: 1,2 bar parada, 9 bar extraindo
    const alvoBar = R?.extraindo || R?.purga || S.purga ? 9 : 1.2; P.bar += (alvoBar - P.bar) * Math.min(1, dt * 3);
    P.agulha.rotation.z = -(Math.PI * (0.75 + P.bar / 15 * 1.5)) + Math.PI / 2;
    // vapor solto
    for (const v of vapor) if (v.vida > 0) { v.vida -= dt * 0.9; v.s.position.addScaledVector(v.vel, dt); v.s.scale.multiplyScalar(1 + dt * 1.6); v.s.material.opacity = Math.max(0, v.vida) * 0.55; if (v.vida <= 0) v.s.visible = false; }
    const pg = S.purga || R?.purga; if (pg) { pg.t -= dt; const c = SEDE(pg.gi); liga(F.agua, c.x, c.z, c.y - 0.02, Y + 0.13); solta(new T.Vector3(c.x, Y + 0.15, c.z)); if (pg.t <= 0) { F.agua.visible = false; S.purga = null; if (R) R.purga = null; } }
    if (!R) { if (S.aberto && agora - hudT > 120) { hudT = agora; hud(); } return; }
    const s = R.segura, pf = R.pf !== null ? P.pf[R.pf] : null;
    if (s === 'moer' && pf) {
      if (S.graos <= 0.01) { avisa('Acabaram os grãos do moedor.'); R.segura = null; }
      else { const g = 3.2 * dt; pf.userData.dose = (pf.userData.dose || 0) + g; S.graos = Math.max(0, S.graos - g / 220); pinta(pf); graos(); visor(); P.moer.position.z = 0.13; }
    } else P.moer.position.z = 0.136;
    if (s === 'tamper' && pf?.userData.lugar === 'tapete') { R.tamp = Math.min(35, R.tamp + 16 * dt); P.tamper.position.y = P.tapete.y + 0.03 - Math.min(0.012, R.tamp / 1500); }
    if (s === 'choco') { R.mix.choco += 14 * dt; liga(F.choco, R.xic.position.x - 0.01, R.xic.position.z, P.chocolate.position.y - 0.02, R.xic.position.y + 0.01); encheXicara(R.xic, R.mix); } else F.choco.visible = false;
    if (s === 'leite') { R.jarraMl = Math.min(330, R.jarraMl + 60 * dt); liga(F.jarra, P.jarra.position.x, P.jarra.position.z, P.caixaLeite.position.y - 0.03, P.jarra.position.y + 0.01); leiteJarra(); } else F.jarra.visible = false;
    // vapor: esquerda no leite (temperatura e espuma), direita ou fora da jarra só no ar
    if (s === 'vapor:1' || (s === 'vapor:0' && R.pfJarra !== 'lanceta')) solta(P.ponta[s === 'vapor:1' ? 1 : 0], 2, 1.5);
    if (s === 'vapor:0' && R.pfJarra === 'lanceta' && atual() === 'vaporizar') {
      const rt = dt * VEL; R.temp += 2.1 * rt * (200 / Math.max(80, R.jarraMl));
      if (R.aerar && R.temp < 70) R.espuma += (R.temp < 40 ? 0.12 : 0.05) * rt; // aerar depois dos 40 °C faz bolhas grandes
      if (R.aerar && R.temp >= 40) R.bolhas = true;
      P.jarra.position.y = P.ponta[0].y - (R.aerar ? 0.105 : 0.075) + Math.sin(agora / 40) * 0.0015;
      solta(P.ponta[0].clone().add(new T.Vector3(0, 0.02, 0)), R.aerar ? 1 : 0, 0.6); leiteJarra();
    }
    // extração: pré-infusão de 5 s e depois o fluxo, que depende de dose, moagem e compactação
    if (R.extraindo) {
      const rt = dt * VEL, u = pf.userData, d = Math.max(0.5, u.dose || 0); R.tExtr += rt;
      const fTamp = 0.75 + 0.25 * lim(R.tamp / 15, 0, 1.6), fluxo = (R.rec.doses * 30 / 22) * Math.pow(R.alvo / d, 1.2) / (MOAGEM[S.moagem][1] * fTamp);
      if (R.tExtr > 5) { const ml = fluxo * rt; R.mlExtr += ml; R.mix.esp += ml; encheXicara(R.xic, R.mix); }
      const c = SEDE(R.pf), topo = R.xic.position.y + R.xic.userData.y0 + R.xic.userData.hi * lim((R.mix.esp + R.mix.choco) / R.xic.userData.d.cap, 0, 1);
      F.esp.forEach((f, i) => { liga(f, c.x + (i ? 0.012 : -0.012), c.z, c.y - 0.04, R.tExtr > 5 ? topo : c.y - 0.04); });
      if (R.mlExtr >= R.extraindo.alvo || R.tExtr > 60) pararExtracao();
    }
    // despejar: a jarra inclinada sobre a xícara; a espuma aparece quando a xícara enche
    if (s === 'jarra-despeja' && R.pfJarra === 'xicara' && R.jarraMl > 0) {
      const ml = Math.min(R.jarraMl, 45 * dt), cap = R.xic.userData.d.cap, livre = cap - (R.mix.esp + R.mix.choco + R.mix.leite);
      if (livre <= 0) { R.transbordou = true; avisa('A xícara encheu. Solte para parar.'); }
      R.jarraMl -= ml; R.mix.leite += Math.max(0, Math.min(ml, livre)); R.mix.mancha = lim((R.mix.leite / Math.max(1, cap - R.mix.esp - R.mix.choco) - 0.45) * 1.6, 0, 1) * lim(R.espuma / 1.2, 0.35, 1);
      const x = R.xic.position; liga(F.leite, x.x - 0.005, x.z, P.jarra.position.y + 0.08, x.y + R.xic.userData.y0 + R.xic.userData.hi * lim((R.mix.esp + R.mix.choco + R.mix.leite) / cap, 0, 1));
      encheXicara(R.xic, R.mix); leiteJarra();
      if (R.jarraMl <= 0.5) { R.segura = null; F.leite.visible = false; anda(P.jarra, P.jarraCasa, { z: 0 }, 600); R.pfJarra = 'casa'; termina(); }
    } else F.leite.visible = false;
    if (agora - hudT > 120) { hudT = agora; hud(); }
  };
  function graos() { const h = 0.005 + 0.2 * S.graos; P.graos.scale.y = h; P.graos.position.y = 0.475 + h / 2; }
  function leiteJarra() { const h = lim(R.jarraMl / 350, 0, 1) * 0.12 * (1 + R.espuma * 0.06); P.leiteJ.visible = h > 0.003; P.leiteJ.scale.y = Math.max(h, 0.001); P.leiteJ.position.y = 0.005 + h / 2; }
  function visor() {
    const g = P.visor.c.getContext('2d'), d = R?.pf != null ? P.pf[R.pf].userData.dose || 0 : 0;
    g.fillStyle = css('--lcd'); g.fillRect(0, 0, 192, 96); g.fillStyle = css('--lcd-tinta'); g.font = '700 40px "JetBrains Mono", monospace'; g.textAlign = 'center';
    g.fillText(d.toFixed(1).replace('.', ',') + ' g', 96, 48); g.font = '500 20px Manrope, sans-serif'; g.fillText('moagem ' + MOAGEM[S.moagem][0], 96, 80); P.visor.tx.needsUpdate = true;
  }
  graos(); visor();

  // ======================= resultado =======================
  function termina() {
    if (R.notas) return;
    const r = R.rec, n = [], dose = R.doseFinal ?? 0;
    n.push(Math.abs(dose - R.alvo) <= 1.5 ? [1, `Dose de ${fmt(dose)} g, no ponto (${R.alvo} g).`] : [0, dose < R.alvo ? `Dose de ${fmt(dose)} g, pouco pó para ${R.alvo} g: o café sai fraco.` : `Dose de ${fmt(dose)} g, pó demais para ${R.alvo} g: entope e amarga.`]);
    n.push(R.tamp >= 12 && R.tamp <= 22 ? [1, `Compactou com ${fmt(R.tamp)} kg, firme e por igual.`] : [0, R.tamp < 12 ? `Compactou com ${fmt(R.tamp)} kg: fraco, a água passa rápido demais.` : `Compactou com ${fmt(R.tamp)} kg: força demais.`]);
    const t = R.tExtrFinal;
    n.push(t >= 23 && t <= 32 ? [1, `Extração em ${fmt(t)} s: equilibrado, doce e encorpado.`] : [0, t < 23 ? `Extração em ${fmt(t)} s: rápido, fica ácido e aguado. Moa mais fino ou compacte mais.` : `Extração em ${fmt(t)} s: lento, fica amargo. Moa mais grosso.`]);
    if (r.leite) {
      n.push(R.temp >= 55 && R.temp <= 66 ? [1, `Leite a ${fmt(R.temp)} °C: no ponto, adoça sozinho.`] : [0, R.temp < 55 ? `Leite a ${fmt(R.temp)} °C: ficou morno.` : R.temp <= 70 ? `Leite a ${fmt(R.temp)} °C: um pouco quente demais.` : `Leite a ${fmt(R.temp)} °C: queimou, perde o doce.`]);
      const ok = Math.abs(R.espuma - r.espuma) <= (r.espuma >= 2 ? 0.7 : 0.5) && !R.bolhas;
      n.push(ok ? [1, `Espuma de ${fmt(R.espuma)} cm, cremosa, certa para ${r.nome.toLowerCase()}.`] : [0, R.bolhas ? 'A espuma ficou com bolhas grandes: aere só no começo, antes de 40 °C, e depois afunde a ponta para girar.' : R.espuma < r.espuma ? `Espuma de ${fmt(R.espuma)} cm: pouca para ${r.nome.toLowerCase()} (uns ${r.espuma} cm).` : `Espuma de ${fmt(R.espuma)} cm: demais para ${r.nome.toLowerCase()} (uns ${r.espuma} cm).`]);
    }
    if (r.choco) n.push(R.mix.choco >= 15 && R.mix.choco <= 35 ? [1, `${fmt(R.mix.choco)} ml de chocolate, na medida.`] : [0, `${fmt(R.mix.choco)} ml de chocolate: o ponto é uns 25 ml.`]);
    const cheio = (R.mix.esp + R.mix.choco + R.mix.leite) / R.xic.userData.d.cap;
    if (R.xic.userData.tipo !== r.xic) n.push([0, `Serviu na ${XIC[R.xic.userData.tipo].nome}; o comum é a ${XIC[r.xic].nome}.`]);
    if (R.transbordou) n.push([0, 'A xícara transbordou.']); else if (r.leite && cheio < 0.75) n.push([0, 'A xícara ficou meio vazia.']);
    R.notas = n; S.aviso = ''; vaiPara(); hud(true);
  }
  const fmt = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');

  // ======================= levar até a mesa =======================
  const chaveMesa = (a) => 'doorman.cafe.' + (a.pasta || a.id);
  E.decoraMesa = (g, a, topo) => {
    const salvo = JSON.parse(localStorage.getItem(chaveMesa(a)) || 'null'); if (!salvo) return;
    const x = peca(criaXicara(salvo.xic), 'tomar:' + (a.pasta || a.id)); x.name = 'cafe-na-mesa'; x.position.set(-0.55, topo + 0.003, 0.2); g.add(x); encheXicara(x, salvo.mix);
  };
  E.onMesa = (k) => {
    if (!S.aberto || !R || atual() !== 'mesa') return false;
    const m = E.mesas()[k]; if (!m) return false;
    localStorage.setItem(chaveMesa(m.a), JSON.stringify({ xic: R.xic.userData.tipo, mix: R.mix, receita: R.rec.nome }));
    m.g.getObjectByName('cafe-na-mesa')?.removeFromParent(); E.decoraMesa(m.g, m.a, E.MESA.h + 0.025);
    est.remove(R.xic); R = null; fecha(); return true;
  };
  function tomar(id) { localStorage.removeItem('doorman.cafe.' + id); for (const m of E.mesas()) if ((m.a.pasta || m.a.id) === id) m.g.getObjectByName('cafe-na-mesa')?.removeFromParent(); }

  // ======================= painel do barista (HTML) =======================
  const caixa = $('barista');
  let chaveHud = '';
  function hud(refaz) {
    if (!caixa) return; caixa.hidden = !S.aberto; if (!S.aberto) return;
    const p = R ? atual() : 'bebida', r = R?.rec, pf = R?.pf != null ? P.pf[R.pf].userData : null;
    $('b-titulo').textContent = r ? r.nome : 'Cafeteria';
    const T_ = {
      bebida: 'O que vamos fazer?',
      graos: 'O moedor está quase sem grãos. Clique no pote de grãos para encher.',
      tirar: 'Tire um porta-filtro da máquina: clique no cabo de madeira de um dos grupos.',
      bater: 'Esse porta-filtro ainda tem a borra do último café. Clique na caixa preta para bater.',
      moer: `Segure o botão do moedor até ${R?.alvo} g. A roda do lado muda a moagem. Depois, segure o compactador.`,
      compactar: 'Segure o compactador para pressionar o pó. O ponto é entre 12 e 20 kg.',
      encaixar: 'Clique no porta-filtro para encaixar no grupo.',
      xicara: `Escolha a xícara na bandeja da direita. Para ${r?.nome.toLowerCase()}, a de costume é a ${XIC[r?.xic]?.nome}.`,
      choco: 'Segure a calda de chocolate para pôr uns 25 ml no fundo da xícara.',
      extrair: R?.extraindo ? (R.tExtr < 5 ? 'Pré-infusão: a água molha o pó antes de sair.' : 'Saindo o café. O ponto é terminar entre 25 e 30 segundos.') : 'Aperte um botão do grupo: 1 (30 ml), 2 (60 ml) ou M (manual: aperte de novo para parar).',
      jarra: `Segure a caixa de leite para encher a jarra. Para essa xícara, uns ${r?.leite} ml.`,
      montar: 'Clique na jarra para pôr na lanceta de vapor.',
      vaporizar: R?.aerar ? 'Segure o vapor. Com a ponta na superfície, o leite faz espuma (som de papel rasgando). Antes dos 40 °C, afunde a ponta.' : 'Ponta funda: o leite gira e a espuma fica cremosa. Pare entre 55 e 65 °C.',
      despejar: R?.pfJarra === 'xicara' ? 'Segure a jarra para despejar. A espuma aparece quando a xícara vai enchendo.' : 'Clique na jarra para levar até a xícara.',
      pronto: R?.notas ? (R.notas.every((x) => x[0]) ? 'Ficou ótimo.' : `Acertou ${R.notas.filter((x) => x[0]).length} de ${R.notas.length}.`) : '',
      mesa: 'Clique na mesa de um agente para deixar o café lá.',
    };
    $('b-passo').textContent = T_[p] || '';
    $('b-aviso').textContent = S.aviso; $('b-aviso').hidden = !S.aviso;
    // medidas
    const med = [];
    if (pf && ['moer', 'compactar'].includes(p)) med.push(['Pó no cesto', fmt(pf.dose || 0) + ' g', (pf.dose || 0) / (R.alvo * 1.5), Math.abs((pf.dose || 0) - R.alvo) <= 1.5], ['Moagem', MOAGEM[S.moagem][0]]);
    if (p === 'compactar' || (p === 'moer' && R?.tamp)) med.push(['Pressão', fmt(R.tamp) + ' kg', R.tamp / 30, R.tamp >= 12 && R.tamp <= 22]);
    if (p === 'graos' || p === 'moer') med.push(['Grãos no moedor', Math.round(S.graos * 100) + '%', S.graos]);
    if (p === 'extrair' || (R?.tExtr && ['jarra', 'montar', 'vaporizar'].includes(p))) med.push(['Tempo', fmt(R.tExtr) + ' s', R.tExtr / 40, R.tExtr >= 23 && R.tExtr <= 32], ['Café na xícara', fmt(R.mlExtr) + ' ml', R.mlExtr / (R.rec.doses * 30)], ['Pressão', fmt(P.bar) + ' bar', P.bar / 15]);
    if (p === 'choco') med.push(['Chocolate', fmt(R.mix.choco) + ' ml', R.mix.choco / 40, R.mix.choco >= 15 && R.mix.choco <= 35]);
    if (p === 'jarra' || p === 'montar') med.push(['Leite na jarra', fmt(R.jarraMl) + ' ml', R.jarraMl / 350, Math.abs(R.jarraMl - R.rec.leite) <= 40]);
    if (p === 'vaporizar') med.push(['Temperatura', fmt(R.temp) + ' °C', R.temp / 80, R.temp >= 55 && R.temp <= 66], ['Espuma', fmt(R.espuma) + ' cm', R.espuma / 3, Math.abs(R.espuma - R.rec.espuma) <= 0.6]);
    if (p === 'despejar') med.push(['Na xícara', fmt(R.mix.esp + R.mix.choco + R.mix.leite) + ' ml de ' + R.xic.userData.d.cap, (R.mix.esp + R.mix.choco + R.mix.leite) / R.xic.userData.d.cap], ['Na jarra', fmt(R.jarraMl) + ' ml', R.jarraMl / 350]);
    $('b-medidas').innerHTML = med.map(([n, v, f, ok]) => `<div class="b-med"><span>${n}</span><b${ok === undefined ? '' : ok ? ' class="ok"' : ''}>${v}</b>${f === undefined ? '' : `<i style="--f:${lim(f, 0, 1)}"></i>`}</div>`).join('')
      + (p === 'pronto' && R?.notas ? `<ul class="b-notas">${R.notas.map(([ok, t]) => `<li class="${ok ? 'ok' : 'ajuste'}">${t}</li>`).join('')}</ul>` : '');
    // botões: só refaz quando o passo muda, para não perder o botão que está sendo segurado
    const chave = p + '|' + (R?.extraindo ? 1 : 0) + '|' + (R?.pfJarra || '') + '|' + (R?.aerar ? 1 : 0) + '|' + S.moagem;
    if (!refaz && chave === chaveHud) return; chaveHud = chave;
    const B = [];
    if (p === 'bebida') Object.entries(RECEITAS).forEach(([k, v]) => B.push([v.nome, () => novaRodada(k)]));
    if (p === 'graos') B.push(['Encher o moedor', () => clica('graos'), 0, 1]);
    if (p === 'tirar') B.push(['Porta-filtro da esquerda', () => clica('pf:0')], ['Porta-filtro da direita', () => clica('pf:1')]);
    if (p === 'bater') B.push(['Bater a borra', () => clica('bater'), 0, 1]);
    if (p === 'moer' || p === 'compactar') B.push(['Moer (segure)', 'moer', 1, p === 'moer'], ['Compactar (segure)', 'tamper', 1, p === 'compactar'], ['Moagem: ' + MOAGEM[S.moagem][0], () => clica('moagem')]);
    if (p === 'encaixar') B.push(['Encaixar', () => clica('pf:' + R.pf), 0, 1]);
    if (p === 'xicara') Object.keys(XIC).forEach((t) => B.push([XIC[t].nome[0].toUpperCase() + XIC[t].nome.slice(1), () => clica('xic:' + t), 0, t === r.xic]));
    if (p === 'choco') B.push(['Pôr chocolate (segure)', 'choco', 1, 1]);
    if (p === 'extrair') R.extraindo ? B.push(['Parar', () => pararExtracao(), 0, 1]) : B.push(['1 dose', () => botao(R.pf, 'um')], ['2 doses', () => botao(R.pf, 'dois'), 0, r.doses === 2], ['Manual', () => botao(R.pf, 'manual')]);
    if (p === 'jarra') B.push(['Pôr leite (segure)', 'leite', 1, 1]);
    if (p === 'montar') B.push(['Pôr na lanceta', () => clica('jarra'), 0, 1]);
    if (p === 'vaporizar') B.push(['Vapor (segure)', 'vapor:0', 1, 1], [R.aerar ? 'Afundar a ponta (girar)' : 'Subir a ponta (aerar)', () => { R.aerar = !R.aerar; hud(true); }]);
    if (p === 'despejar') R.pfJarra === 'xicara' ? B.push(['Despejar (segure)', 'jarra-despeja', 1, 1], ['Terminei', () => { R.segura = null; anda(P.jarra, P.jarraCasa, { z: 0 }, 600); R.pfJarra = 'casa'; termina(); }]) : B.push(['Levar a jarra até a xícara', () => clica('jarra'), 0, 1]);
    if (p === 'pronto') B.push(['Levar para uma mesa', () => { R.levando = true; S.aviso = ''; E.verTudo(); hud(true); }, 0, 1], ['Jogar fora e fazer outro', () => { est.remove(R.xic); R = null; hud(true); vaiPara(); }]);
    if (p === 'mesa') B.push(['Cancelar', () => { est.remove(R.xic); R = null; fecha(); }]);
    const box = $('b-acoes'); box.innerHTML = '';
    for (const [txt, faz, segurar, cheio] of B) {
      const b = document.createElement('button'); b.className = 'btn' + (cheio ? ' cheio' : ''); b.textContent = txt; b.type = 'button';
      if (segurar) {
        const on = (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); segura(faz, true); }, off = () => segura(faz, false);
        b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
        b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); segura(faz, true); } });
        b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') segura(faz, false); });
      } else b.onclick = faz;
      box.appendChild(b);
    }
  }
  function abre() { S.aberto = true; caixa.hidden = false; vaiPara(); hud(true); }
  function fecha() { S.aberto = false; caixa.hidden = true; S.aviso = ''; E.verTudo(); }
  $('cafe')?.addEventListener('click', () => (S.aberto ? fecha() : abre()));
  $('b-sair')?.addEventListener('click', fecha);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.aberto && !document.querySelector('dialog[open]')) fecha(); });
  E.onSala = (bal) => bal.add(est);
  E.cafe = { abre, fecha, estado: () => ({ S, R, passo: R ? atual() : 'bebida' }), acao: (a, t) => E.onAcao(a, t), RECEITAS, novaRodada: (k) => novaRodada(k) };
})();
