// Escritório 3D do Doorman (three.js r159, script comum: abre também como arquivo, sem servidor).
// Mesas brancas, uma por terminal aberto, e o balcão da cafeteria na parede do fundo.
// Você gira (arrastar), aproxima (roda do mouse), move a vista (botão direito ou Shift) e arrasta
// monitor, teclado, mouse e mouse-pad pela mesa; o lugar de cada um fica salvo no navegador.
// A página principal fala com ele por window.E3D: monta(agentes), atualiza(agentes, sel), redimensiona().
(function () {
  const caixa = document.getElementById('escritorio');
  if (!window.THREE || !document.createElement('canvas').getContext('webgl2')) {
    caixa.insertAdjacentHTML('beforeend', '<div class="vazio-escritorio">Este navegador não abriu o 3D (WebGL). Use o Chrome ou o Edge atualizados.</div>');
    return;
  }
  const T = THREE, raiz = getComputedStyle(document.documentElement);
  const cor = (n) => new T.Color(raiz.getPropertyValue(n).trim());
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- cena, luz e câmera ----------
  const rend = new T.WebGLRenderer({ antialias: true });
  rend.setPixelRatio(Math.min(devicePixelRatio, 2));
  rend.shadowMap.enabled = true; rend.shadowMap.type = T.PCFSoftShadowMap;
  rend.outputColorSpace = T.SRGBColorSpace;
  rend.domElement.className = 'tela3d';
  rend.domElement.setAttribute('aria-hidden', 'true');
  caixa.prepend(rend.domElement);
  const cena = new T.Scene();
  cena.background = cor('--fundo-3d');
  const cam = new T.PerspectiveCamera(40, 1, 0.05, 200);
  cena.add(new T.HemisphereLight(cor('--luz-ceu'), cor('--luz-chao'), 1.6));
  const sol = new T.DirectionalLight(cor('--luz-sol'), 1.8);
  sol.position.set(6, 12, 8); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 4; sol.shadow.bias = -0.0004;
  Object.assign(sol.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 40 });
  cena.add(sol);

  const mat = (n, extra = {}) => new T.MeshStandardMaterial({ color: cor(n), roughness: 0.6, metalness: 0, ...extra });
  const caixaM = (w, h, d, m, sombra = true) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.castShadow = sombra; o.receiveShadow = true; return o; };
  const cil = (r1, r2, h, m, seg = 24) => { const o = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), m); o.castShadow = true; o.receiveShadow = true; return o; };

  // ---------- sala: chão, parede do fundo e o balcão da cafeteria ----------
  const sala = new T.Group(); cena.add(sala);
  const M = { mesa: mat('--mesa', { roughness: 0.45 }), perna: mat('--mesa-lado'), chao: mat('--chao', { roughness: 0.9 }), parede: mat('--parede', { roughness: 0.95 }),
    balcao: mat('--balcao'), tampo: mat('--balcao-tampo', { roughness: 0.5 }), inox: mat('--inox', { metalness: 0.35, roughness: 0.3 }), preto: mat('--grafite', { roughness: 0.4 }),
    moldura: mat('--tela-borda', { roughness: 0.35 }), teclado: mat('--teclado'), tecla: mat('--tecla'), mouse: mat('--mouse', { roughness: 0.3 }), pad: mat('--pad', { roughness: 0.95 }),
    sub: mat('--sub', { roughness: 0.3 }), xicara: mat('--xicara', { roughness: 0.25 }), grao: mat('--grao', { roughness: 0.8 }) };
  let fundoZ = -6;
  function montaSala(largura, profundidade) {
    sala.clear();
    const chao = new T.Mesh(new T.PlaneGeometry(80, 80), M.chao); chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true; sala.add(chao);
    fundoZ = -profundidade / 2 - 2.4;
    const parede = new T.Mesh(new T.PlaneGeometry(80, 12), M.parede); parede.position.set(0, 6, fundoZ); parede.receiveShadow = true; sala.add(parede);
    // balcão: um retângulo comprido encostado na parede
    const L = Math.max(6, largura * 0.8), bal = new T.Group(); bal.position.set(0, 0, fundoZ + 0.4); sala.add(bal);
    const corpo = caixaM(L, 0.95, 0.75, M.balcao); corpo.position.y = 0.475; bal.add(corpo);
    const tampo = caixaM(L + 0.1, 0.05, 0.82, M.tampo); tampo.position.y = 0.975; bal.add(tampo);
    // duas prateleiras na parede: xícaras, potes e garrafas (como nas referências)
    for (const [px, py, w] of [[-L * 0.22, 1.75, L * 0.34], [L * 0.22, 2.2, L * 0.3]]) {
      const pr = caixaM(w, 0.035, 0.24, M.tampo); pr.position.set(px, py, -0.25); bal.add(pr);
      for (let i = 0; i < 6; i++) {
        const gx = px - w / 2 + 0.15 + i * ((w - 0.3) / 5), tipo = (i + (py > 2 ? 1 : 0)) % 3;
        const o = tipo === 0 ? xicara() : tipo === 1 ? cil(0.05, 0.05, 0.16, M.xicara) : garrafa();
        o.position.set(gx, py + 0.0175 + (tipo === 1 ? 0.08 : 0), -0.25); bal.add(o);
      }
    }
    // luminárias pendentes sobre o balcão
    for (const px of [-L * 0.3, 0, L * 0.3]) {
      const fio = cil(0.004, 0.004, 1.1, M.preto, 6); fio.position.set(px, 3.05, 0.1); bal.add(fio);
      const cup = cil(0.07, 0.11, 0.24, M.xicara); cup.position.set(px, 2.4, 0.1); bal.add(cup);
      const luz = new T.PointLight(cor('--luz-sol'), 0.6, 3.5); luz.position.set(px, 2.2, 0.1); bal.add(luz);
    }
    // letreiro "Coffee" na frente do balcão
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const g2 = c.getContext('2d'); g2.font = '700 120px Manrope, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillStyle = raiz.getPropertyValue('--balcao-tampo').trim(); g2.fillText('Coffee', 256, 86);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace;
    const placa = new T.Mesh(new T.PlaneGeometry(1.6, 0.5), new T.MeshStandardMaterial({ map: tx, transparent: true, roughness: 0.6 }));
    placa.position.set(L * 0.28, 0.5, 0.38); bal.add(placa);
    // banquetas na frente
    for (const px of [-L * 0.35, -L * 0.2, L * 0.05]) { const b = banqueta(); b.position.set(px, 0, 0.85); bal.add(b); }
    bal.add(maquinaEspresso(-0.7), moedor(0.55), potes(1.15));
  }
  // máquina de espresso de dois grupos (referências do Júlio); a etapa 3 faz cada parte funcionar
  function xicara() {
    const g = new T.Group();
    const corpo = cil(0.045, 0.035, 0.07, M.xicara); corpo.position.y = 0.035; g.add(corpo);
    const asa = new T.Mesh(new T.TorusGeometry(0.022, 0.006, 6, 12, Math.PI), M.xicara); asa.rotation.z = -Math.PI / 2; asa.position.set(0.045, 0.035, 0); g.add(asa);
    return g;
  }
  function garrafa() {
    const g = new T.Group();
    const corpo = cil(0.035, 0.035, 0.18, M.preto, 12); corpo.position.y = 0.09; g.add(corpo);
    const gargalo = cil(0.012, 0.03, 0.08, M.preto, 10); gargalo.position.y = 0.22; g.add(gargalo);
    return g;
  }
  function banqueta() {
    const g = new T.Group();
    const assento = cil(0.18, 0.17, 0.05, M.xicara); assento.position.y = 0.72; g.add(assento);
    const haste = cil(0.02, 0.02, 0.7, M.inox, 10); haste.position.y = 0.36; g.add(haste);
    const pe = cil(0.16, 0.18, 0.02, M.inox); pe.position.y = 0.01; g.add(pe);
    return g;
  }
  function maquinaEspresso(x) {
    const g = new T.Group(); g.position.set(x, 1.0, -0.08);
    const W = 1.05, H = 0.52, D = 0.55;
    const base = caixaM(W, 0.09, D, M.inox); base.position.y = 0.045; g.add(base);
    const fundo = caixaM(W, H, 0.2, M.inox); fundo.position.set(0, H / 2, -D / 2 + 0.1); g.add(fundo);
    const cabeca = caixaM(W, 0.16, D * 0.75, M.inox); cabeca.position.set(0, H - 0.08, -D * 0.125); g.add(cabeca);
    const frente = caixaM(W * 0.86, 0.1, 0.01, M.preto); frente.position.set(0, H - 0.08, D * 0.25 + 0.005); g.add(frente);
    // aquecedor de xícaras com grade e xícaras viradas
    const grade = caixaM(W - 0.06, 0.012, D * 0.7, M.preto); grade.position.set(0, H + 0.006, -D * 0.125); g.add(grade);
    for (let i = 0; i < 6; i++) { const xc = xicara(); xc.rotation.x = Math.PI; xc.position.set(-0.38 + i * 0.15, H + 0.085, -0.12 + (i % 2) * 0.12); g.add(xc); }
    // painel: duas fileiras de botões e o manômetro
    for (const dx of [-0.24, 0.24]) for (let b = 0; b < 4; b++) {
      const bt = cil(0.011, 0.011, 0.012, M.xicara, 10); bt.rotation.x = Math.PI / 2; bt.position.set(dx - 0.07 + b * 0.047, H - 0.08, D * 0.25 + 0.016); g.add(bt);
    }
    const mano = cil(0.035, 0.035, 0.012, M.xicara, 20); mano.rotation.x = Math.PI / 2; mano.position.set(0, H - 0.08, D * 0.25 + 0.016); g.add(mano);
    // grupos e porta-filtros com cabo de madeira
    for (const dx of [-0.24, 0.24]) {
      const grupo = cil(0.05, 0.055, 0.07, M.inox); grupo.position.set(dx, H - 0.195, 0.08); g.add(grupo);
      const filtro = cil(0.045, 0.04, 0.035, M.inox); filtro.position.set(dx, H - 0.245, 0.08); g.add(filtro);
      const cabo = cil(0.014, 0.018, 0.17, M.tampo, 10); cabo.rotation.x = Math.PI / 2 - 0.12; cabo.position.set(dx, H - 0.25, 0.2); g.add(cabo);
    }
    // lancetas de vapor nos dois lados, com botão de girar
    for (const lado of [-1, 1]) {
      const k = cil(0.025, 0.025, 0.03, M.preto, 12); k.rotation.z = Math.PI / 2; k.position.set(lado * (W / 2 + 0.015), H - 0.08, 0.05); g.add(k);
      const l = cil(0.006, 0.006, 0.32, M.inox, 8); l.position.set(lado * (W / 2 - 0.06), H - 0.3, 0.2); l.rotation.z = lado * 0.12; g.add(l);
    }
    // bandeja com grade de barras
    const bandeja = caixaM(W - 0.04, 0.03, 0.24, M.inox); bandeja.position.set(0, 0.105, 0.17); g.add(bandeja);
    for (let i = 0; i < 14; i++) { const barra = caixaM(0.012, 0.006, 0.22, M.preto, false); barra.position.set(-0.45 + i * 0.07, 0.123, 0.17); g.add(barra); }
    return g;
  }
  function moedor(x) {
    const g = new T.Group(); g.position.set(x, 1.0, 0);
    const base = caixaM(0.2, 0.32, 0.26, M.preto); base.position.y = 0.16; g.add(base);
    const funil = cil(0.11, 0.05, 0.2, new T.MeshStandardMaterial({ color: cor('--vidro-3d'), transparent: true, opacity: 0.45, roughness: 0.1 })); funil.position.y = 0.43; g.add(funil);
    const graos = cil(0.08, 0.05, 0.1, M.grao); graos.position.y = 0.39; g.add(graos);
    return g;
  }
  function potes(x) {
    const g = new T.Group(); g.position.set(x, 1.0, 0);
    [0, 0.2, 0.4].forEach((dx, i) => { const p = cil(0.07, 0.07, 0.16 + i * 0.02, i === 1 ? M.grao : M.xicara); p.position.set(dx, 0.08 + i * 0.01, 0); g.add(p); });
    return g;
  }

  // ---------- mesas ----------
  const MESA = { w: 1.8, d: 0.9, h: 0.75 };
  let mesas = [];
  const chave = (a) => 'doorman.mesa.' + (a.pasta || a.id);
  function tela(a) { // textura do monitor: estado e código do agente
    const c = document.createElement('canvas'); c.width = 640; c.height = 384;
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    return { c, tx, assinatura: '' };
  }
  function pintaTela(m, a, v) {
    const linhas = (a.linhas && a.linhas[a.aba]) || [], ult = linhas.slice(-15);
    const assin = v + '|' + a.aba + '|' + (a.versao ?? '') + '|' + ult.map((l) => l.tipo + l.txt).join('\n');
    if (assin === m.tela.assinatura) return; m.tela.assinatura = assin;
    const g = m.tela.c.getContext('2d'), W = 640, H = 384, css = (n) => raiz.getPropertyValue(n).trim();
    const fundo = { esperando: '--warn', pronto: '--ok', livre: '--tela-off' }[v] || '--code-bg';
    g.fillStyle = css(fundo); g.fillRect(0, 0, W, H);
    g.fillStyle = css('--tela-borda'); g.fillRect(0, 0, W, 40);
    g.font = '600 20px Manrope, sans-serif'; g.fillStyle = css('--code-ink'); g.textBaseline = 'middle';
    g.fillText(a.nome.slice(0, 34), 16, 21);
    g.font = '500 16px "JetBrains Mono", monospace'; g.fillStyle = css('--code-no'); g.textAlign = 'right';
    g.fillText(String(a.aba || '').split(/[\\/]/).pop().slice(0, 28), W - 16, 21); g.textAlign = 'left';
    if (v === 'esperando' || v === 'pronto' || v === 'livre') {
      g.font = '700 40px Manrope, sans-serif'; g.fillStyle = css(v === 'livre' ? '--code-no' : '--ink'); g.textAlign = 'center';
      g.fillText(v === 'esperando' ? 'Precisa de você' : v === 'pronto' ? 'Pronto, confira' : 'Livre', W / 2, H / 2 + 14); g.textAlign = 'left';
    } else {
      g.font = '400 17px "JetBrains Mono", monospace';
      const corDe = { add: '--add-ink', del: '--del-ink', cmd: '--f', cmd2: '--f', out: '--code-no', err: '--del-ink', nota: '--c' };
      ult.forEach((l, i) => { g.fillStyle = css(corDe[l.tipo] || '--code-ink'); g.fillText(l.txt.slice(0, 58), 16, 62 + i * 21); });
    }
    m.tela.tx.needsUpdate = true;
  }
  function criaMesa(a, k, x, z) {
    const g = new T.Group(); g.position.set(x, 0, z); g.userData.k = k;
    const tampo = caixaM(MESA.w, 0.05, MESA.d, M.mesa); tampo.position.y = MESA.h; tampo.userData.mesa = k; g.add(tampo);
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = caixaM(0.04, MESA.h, 0.04, M.perna); p.position.set(px * (MESA.w / 2 - 0.06), MESA.h / 2, pz * (MESA.d / 2 - 0.06)); g.add(p); }
    const topo = MESA.h + 0.025;
    // periféricos arrastáveis: cada um é um grupo com o ponto de apoio no tampo
    const item = (nome, obj, px, pz) => { const it = new T.Group(); it.add(obj); it.position.set(px, topo, pz); it.userData = { arrasta: nome, k }; g.add(it); return it; };
    const monitor = new T.Group();
    const pe = caixaM(0.22, 0.012, 0.16, M.moldura); pe.position.y = 0.006; monitor.add(pe);
    const haste = caixaM(0.04, 0.28, 0.03, M.moldura); haste.position.set(0, 0.15, -0.04); monitor.add(haste);
    const quadro = caixaM(0.86, 0.52, 0.035, M.moldura); quadro.position.set(0, 0.52, -0.03); monitor.add(quadro);
    const t = tela(a), visor = new T.Mesh(new T.PlaneGeometry(0.82, 0.48), new T.MeshBasicMaterial({ map: t.tx, toneMapped: false }));
    visor.position.set(0, 0.52, -0.011); monitor.add(visor);
    const pad = new T.Mesh(new T.BoxGeometry(0.3, 0.004, 0.24), M.pad.clone()); pad.receiveShadow = true;
    const teclado = new T.Group(); const base = caixaM(0.46, 0.018, 0.15, M.teclado); base.position.y = 0.009; teclado.add(base);
    const teclas = caixaM(0.42, 0.008, 0.12, M.tecla, false); teclas.position.y = 0.022; teclado.add(teclas);
    const mouse = new T.Mesh(new T.SphereGeometry(0.035, 20, 14), M.mouse); mouse.scale.set(0.85, 0.5, 1.35); mouse.position.y = 0.014; mouse.castShadow = true;
    const salvo = JSON.parse(localStorage.getItem(chave(a)) || '{}');
    const pos = (n, px, pz) => (salvo[n] || [px, pz]);
    const m = { a, g, tela: t, visor, itens: {}, subs: new T.Group() };
    m.itens.monitor = item('monitor', monitor, ...pos('monitor', 0, -0.2));
    m.itens.pad = item('pad', pad, ...pos('pad', 0.55, 0.18));
    m.itens.teclado = item('teclado', teclado, ...pos('teclado', -0.05, 0.22));
    m.itens.mouse = item('mouse', mouse, ...pos('mouse', 0.55, 0.18));
    m.subs.position.set(-0.75, topo, -0.25); g.add(m.subs);
    const cad = new T.Group(); cad.position.set(0, 0, MESA.d / 2 + 0.35); g.add(cad);
    const assento = caixaM(0.46, 0.06, 0.44, M.mesa); assento.position.y = 0.47; cad.add(assento);
    const encosto = caixaM(0.44, 0.48, 0.05, M.mesa); encosto.position.set(0, 0.78, 0.22); encosto.rotation.x = -0.1; cad.add(encosto);
    const coluna = cil(0.025, 0.025, 0.36, M.inox, 10); coluna.position.y = 0.26; cad.add(coluna);
    for (let r = 0; r < 5; r++) { const perna = caixaM(0.03, 0.025, 0.28, M.inox); perna.rotation.y = r * Math.PI * 2 / 5; perna.position.set(Math.sin(r * Math.PI * 2 / 5) * 0.13, 0.05, Math.cos(r * Math.PI * 2 / 5) * 0.13); cad.add(perna); }
    cena.add(g);
    return m;
  }
  function subagentes(m, n) { // cubinhos verde-água no canto da mesa, um por subagente
    if (m.nSubs === n) return; m.nSubs = n; m.subs.clear();
    for (let i = 0; i < Math.min(n, 6); i++) { const c = caixaM(0.09, 0.09, 0.09, M.sub); c.position.set((i % 3) * 0.12, 0.045 + Math.floor(i / 3) * 0.09, 0); m.subs.add(c); }
  }

  // ---------- câmera: órbita, zoom, mover e voar até a tela ----------
  const alvo = new T.Vector3(0, 0.8, 0), orb = { teta: 0, fi: 1.02, dist: 11 };
  let voo = null, inicial = null;
  function posCamera() {
    const s = Math.sin(orb.fi);
    cam.position.set(alvo.x + orb.dist * s * Math.sin(orb.teta), alvo.y + orb.dist * Math.cos(orb.fi), alvo.z + orb.dist * s * Math.cos(orb.teta));
    cam.lookAt(alvo);
  }
  function voa(para, dist, fi = orb.fi, teta = orb.teta) {
    if (quieto.matches) { alvo.copy(para); Object.assign(orb, { dist, fi, teta }); return; }
    voo = { de: alvo.clone(), para: para.clone(), d0: orb.dist, d1: dist, f0: orb.fi, f1: fi, t0: orb.teta, t1: teta, ini: performance.now() };
  }

  // ---------- montar com os agentes ----------
  function monta(agentes) {
    mesas.forEach((m) => cena.remove(m.g)); mesas = [];
    const N = agentes.length, cols = Math.max(1, Math.ceil(Math.sqrt(N))), rows = Math.ceil(N / cols) || 1, DX = 2.7, DZ = 2.4;
    agentes.forEach((a, k) => { const c = k % cols, r = Math.floor(k / cols); mesas.push(criaMesa(a, k, (c - (cols - 1) / 2) * DX, (r - (rows - 1) / 2) * DZ)); });
    montaSala(cols * DX, rows * DZ);
    inicial = { alvo: new T.Vector3(0, 0.9, fundoZ / 3), dist: 6 + Math.max(cols * DX, rows * DZ) * 1.15, fi: 1.08, teta: 0 };
    if (!monta.feito) { alvo.copy(inicial.alvo); Object.assign(orb, { dist: inicial.dist, fi: inicial.fi, teta: 0 }); monta.feito = true; }
    redimensiona();
  }
  function atualiza(agentes, sel) {
    mesas.forEach((m, k) => {
      const a = agentes[k]; if (!a) return; m.a = a;
      pintaTela(m, a, a.vista || a.estado); subagentes(m, (a.subs || []).length);
      m.g.children[0].material = a === sel ? M.mesaSel || (M.mesaSel = mat('--mesa-sel', { roughness: 0.45 })) : M.mesa;
    });
  }
  function redimensiona() {
    const w = caixa.clientWidth, h = caixa.clientHeight; if (!w || !h) return;
    rend.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  // aproxima da tela do agente escolhido; "ver tudo" volta à vista inicial
  function aproxima(k) {
    const m = mesas[k]; if (!m) return; const p = new T.Vector3(); m.visor.getWorldPosition(p);
    voa(p, 1.7, 1.38, 0);
  }
  function verTudo() { if (inicial) voa(inicial.alvo, inicial.dist, inicial.fi, inicial.teta); }

  // ---------- mouse: girar, mover, aproximar, arrastar periféricos ----------
  const ponteiro = new T.Vector2(), raio = new T.Raycaster(), planoMesa = new T.Plane(new T.Vector3(0, 1, 0), -(MESA.h + 0.025));
  let gesto = null;
  function acerta(e) {
    const r = rend.domElement.getBoundingClientRect();
    ponteiro.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raio.setFromCamera(ponteiro, cam);
    return raio.intersectObjects(mesas.map((m) => m.g), true)[0];
  }
  const dono = (o) => { while (o && !o.userData.arrasta && o.userData.mesa === undefined && o.parent) o = o.parent; return o; };
  rend.domElement.addEventListener('pointerdown', (e) => {
    rend.domElement.setPointerCapture(e.pointerId);
    const hit = acerta(e), o = hit && dono(hit.object);
    gesto = { x: e.clientX, y: e.clientY, mexeu: false, pan: e.button === 2 || e.shiftKey, item: o && o.userData.arrasta ? o : null, hit };
  });
  rend.domElement.addEventListener('pointermove', (e) => {
    if (!gesto) { const hit = acerta(e), o = hit && dono(hit.object); rend.domElement.style.cursor = o && o.userData.arrasta ? 'grab' : o ? 'pointer' : 'default'; return; }
    const dx = e.clientX - gesto.x, dy = e.clientY - gesto.y;
    if (!gesto.mexeu && Math.hypot(dx, dy) < 4) return;
    gesto.mexeu = true; voo = null;
    if (gesto.item) { // arrasta no plano do tampo, sem sair da mesa
      acerta(e); const p = new T.Vector3(); if (!raio.ray.intersectPlane(planoMesa, p)) return;
      const it = gesto.item, mesa = it.parent; mesa.worldToLocal(p);
      it.position.x = Math.max(-MESA.w / 2 + 0.12, Math.min(MESA.w / 2 - 0.12, p.x));
      it.position.z = Math.max(-MESA.d / 2 + 0.1, Math.min(MESA.d / 2 - 0.08, p.z));
      rend.domElement.style.cursor = 'grabbing';
    } else if (gesto.pan) {
      const dir = new T.Vector3(); cam.getWorldDirection(dir); const dir2 = new T.Vector3(dir.z, 0, -dir.x).normalize();
      const fr = new T.Vector3(dir.x, 0, dir.z).normalize(), f = orb.dist * 0.0016;
      alvo.addScaledVector(dir2, dx * f).addScaledVector(fr, dy * f);
    } else {
      orb.teta -= dx * 0.006; orb.fi = Math.max(0.25, Math.min(1.5, orb.fi - dy * 0.005));
    }
    gesto.x = e.clientX; gesto.y = e.clientY;
  });
  rend.domElement.addEventListener('pointerup', () => {
    const g = gesto; gesto = null; if (!g) return;
    if (g.item && g.mexeu) { // guarda o lugar do periférico
      const m = mesas[g.item.userData.k], salvo = JSON.parse(localStorage.getItem(chave(m.a)) || '{}');
      salvo[g.item.userData.arrasta] = [+g.item.position.x.toFixed(3), +g.item.position.z.toFixed(3)];
      localStorage.setItem(chave(m.a), JSON.stringify(salvo)); return;
    }
    if (!g.mexeu && g.hit) { const o = dono(g.hit.object); const k = o.userData.k ?? o.userData.mesa; if (k !== undefined) window.E3D.onEscolhe?.(k); }
  });
  rend.domElement.addEventListener('dblclick', (e) => { const hit = acerta(e); if (!hit) return; const o = dono(hit.object); const k = o.userData.k ?? o.userData.mesa; if (k !== undefined) aproxima(k); });
  rend.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  rend.domElement.addEventListener('wheel', (e) => { e.preventDefault(); voo = null; orb.dist = Math.max(0.6, Math.min(40, orb.dist * Math.pow(1.0015, e.deltaY))); }, { passive: false });

  // ---------- quadro a quadro ----------
  const tmp = new T.Vector3();
  function quadro(agora) {
    requestAnimationFrame(quadro);
    if (voo) {
      const t = Math.min(1, (agora - voo.ini) / 700), s = t * t * (3 - 2 * t);
      alvo.lerpVectors(voo.de, voo.para, s); orb.dist = voo.d0 + (voo.d1 - voo.d0) * s; orb.fi = voo.f0 + (voo.f1 - voo.f0) * s; orb.teta = voo.t0 + (voo.t1 - voo.t0) * s;
      if (t === 1) voo = null;
    }
    posCamera();
    // pulso da tela de quem espera você
    const pulso = quieto.matches ? 1 : 0.75 + 0.25 * Math.sin(agora / 420);
    mesas.forEach((m) => { m.visor.material.color.setScalar((m.a.vista || m.a.estado) === 'esperando' ? pulso : 1); });
    rend.render(cena, cam);
    // rótulos HTML acompanham cada mesa
    const r = rend.domElement.getBoundingClientRect(), base = caixa.getBoundingClientRect();
    mesas.forEach((m, k) => {
      const b = document.getElementById('rotulo-' + k); if (!b) return;
      m.g.getWorldPosition(tmp); tmp.y += MESA.h + 0.95; tmp.project(cam);
      const fora = orb.dist < 2.6 || tmp.z > 1 || Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1; // perto de uma tela, os rótulos saem da frente
      b.style.visibility = fora ? 'hidden' : 'visible';
      b.style.left = (r.left - base.left + (tmp.x + 1) / 2 * r.width) + 'px';
      b.style.top = (r.top - base.top + (1 - tmp.y) / 2 * r.height) + 'px';
    });
  }
  addEventListener('resize', redimensiona);
  new ResizeObserver(redimensiona).observe(caixa);
  requestAnimationFrame(quadro);
  window.E3D = { monta, atualiza, redimensiona, aproxima, verTudo, onEscolhe: null };
})();
