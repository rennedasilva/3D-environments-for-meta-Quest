/* global AFRAME, THREE */
/*
 * Avenida Paulista VR — gerador procedural da cena.
 *
 * Toda a geometria estática é mesclada por material (um mesh por "bucket"),
 * mantendo a cena em ~60 draw calls — essencial para 72 fps no Meta Quest 2.
 *
 * Eixos: a avenida corre ao longo de Z. X > 0 é o lado do MASP / Conjunto
 * Nacional; X < 0 é o lado do Parque Trianon / FIESP / Gazeta.
 */

(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Utilidades
  // ------------------------------------------------------------------

  // Random determinístico (LCG) para a cidade ser sempre igual.
  let _seed = 20260612;
  function rnd() {
    _seed = (_seed * 1664525 + 1013904223) >>> 0;
    return _seed / 4294967296;
  }
  function rrange(a, b) { return a + rnd() * (b - a); }
  function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }

  function canvasTex(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if ('SRGBColorSpace' in THREE) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function scaleUV(geom, u, v) {
    const uv = geom.attributes.uv;
    if (!uv) return;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
    }
  }

  // Mescla uma lista de geometrias (posição/normal/uv) em uma só.
  function mergeGeoms(list) {
    const pos = [], nor = [], uv = [];
    for (let g of list) {
      if (g.index) g = g.toNonIndexed();
      pos.push(g.attributes.position.array);
      nor.push(g.attributes.normal.array);
      uv.push(g.attributes.uv ? g.attributes.uv.array
                              : new Float32Array(g.attributes.position.count * 2));
    }
    const cat = (arrs, stride) => {
      let len = 0; arrs.forEach(a => { len += a.length; });
      const out = new Float32Array(len);
      let o = 0; arrs.forEach(a => { out.set(a, o); o += a.length; });
      return new THREE.BufferAttribute(out, stride);
    };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', cat(pos, 3));
    geo.setAttribute('normal', cat(nor, 3));
    geo.setAttribute('uv', cat(uv, 2));
    return geo;
  }

  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  function placeGeom(g, x, y, z, ry, rx) {
    _e.set(rx || 0, ry || 0, 0);
    _q.setFromEuler(_e);
    _m4.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(_m4);
    return g;
  }

  // Acumulador de geometria por material.
  function Builder() {
    this.buckets = new Map();
  }
  Builder.prototype.mat = function (key, material) {
    if (!this.buckets.has(key)) this.buckets.set(key, { material: material, geoms: [] });
  };
  Builder.prototype.add = function (key, geom, x, y, z, ry, rx) {
    const b = this.buckets.get(key);
    if (!b) { console.warn('Bucket não registrado:', key); return; }
    b.geoms.push(placeGeom(geom, x, y, z, ry, rx));
  };
  Builder.prototype.addBox = function (key, w, h, d, x, y, z, opts) {
    opts = opts || {};
    const g = new THREE.BoxGeometry(w, h, d);
    if (opts.uv) scaleUV(g, opts.uv[0], opts.uv[1]);
    this.add(key, g, x, y, z, opts.ry || 0);
  };
  // Plano horizontal (piso); w ao longo de X, len ao longo de Z.
  Builder.prototype.addFloor = function (key, w, len, x, y, z, uv) {
    const g = new THREE.PlaneGeometry(w, len);
    if (uv) scaleUV(g, uv[0], uv[1]);
    this.add(key, g, x, y, z, 0, -Math.PI / 2);
  };
  Builder.prototype.addCyl = function (key, rT, rB, h, seg, x, y, z, ry) {
    this.add(key, new THREE.CylinderGeometry(rT, rB, h, seg), x, y, z, ry || 0);
  };
  Builder.prototype.build = function (parent) {
    this.buckets.forEach(b => {
      if (!b.geoms.length) return;
      const mesh = new THREE.Mesh(mergeGeoms(b.geoms), b.material);
      mesh.frustumCulled = true;
      parent.add(mesh);
    });
  };

  // ------------------------------------------------------------------
  // Texturas procedurais
  // ------------------------------------------------------------------

  function makeTextures() {
    const T = {};

    // Asfalto com ruído sutil.
    T.asphalt = canvasTex(256, (ctx, s) => {
      ctx.fillStyle = '#3a3d40';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1600; i++) {
        const g = 50 + Math.random() * 22;
        ctx.fillStyle = 'rgb(' + g + ',' + (g + 2) + ',' + (g + 4) + ')';
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });

    // Mosaico português da Paulista: branco com faixas geométricas pretas.
    T.calcada = canvasTex(256, (ctx, s) => {
      ctx.fillStyle = '#dcd9d2';
      ctx.fillRect(0, 0, s, s);
      // textura de pedrinhas
      for (let i = 0; i < 2200; i++) {
        const g = 195 + Math.random() * 35;
        ctx.fillStyle = 'rgb(' + g + ',' + (g - 3) + ',' + (g - 10) + ')';
        ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
      }
      // padrão geométrico preto (desenho clássico da Paulista)
      ctx.strokeStyle = '#26262a';
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.25); ctx.lineTo(s * 0.5, s * 0.25);
      ctx.lineTo(s * 0.5, s * 0.75); ctx.lineTo(s, s * 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.25, s); ctx.lineTo(s * 0.25, s * 0.5);
      ctx.lineTo(s * 0.75, s * 0.5); ctx.lineTo(s * 0.75, 0);
      ctx.stroke();
    });

    // Fachada de escritórios: parede clara + grade de janelas.
    // Um tile = 8 janelas / 8 andares ≈ 24 m.
    T.windows = canvasTex(256, (ctx, s) => {
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(0, 0, s, s);
      const n = 8, cell = s / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const shade = 60 + Math.floor(Math.random() * 50);
          ctx.fillStyle = 'rgb(' + (shade - 15) + ',' + (shade + 5) + ',' + (shade + 25) + ')';
          ctx.fillRect(i * cell + cell * 0.18, j * cell + cell * 0.22, cell * 0.64, cell * 0.5);
        }
      }
    });

    // Torre de vidro espelhado azulado.
    T.glass = canvasTex(256, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#9fc4dd');
      grad.addColorStop(1, '#5a7e9c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(30,40,55,0.85)';
      ctx.lineWidth = 2;
      const n = 12, cell = s / n;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(s, i * cell); ctx.stroke();
      }
    });

    // Grama / vegetação rasteira do parque.
    T.grass = canvasTex(256, (ctx, s) => {
      ctx.fillStyle = '#3e6b34';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2400; i++) {
        const g = 90 + Math.random() * 50;
        ctx.fillStyle = 'rgb(' + (g * 0.45) + ',' + g + ',' + (g * 0.4) + ')';
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });

    return T;
  }

  // Placa de texto -> mesh (1 draw call por placa; usar com moderação).
  function textSign(text, w, h, bg, fg, fontScale) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = Math.max(64, Math.round(512 * h / w));
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.round(c.height * (fontScale || 0.6)) + 'px sans-serif';
    ctx.fillText(text, c.width / 2, c.height / 2);
    const t = new THREE.CanvasTexture(c);
    if ('SRGBColorSpace' in THREE) t.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })
    );
    return mesh;
  }

  // ------------------------------------------------------------------
  // Constantes de layout (metros)
  // ------------------------------------------------------------------

  const LEN = 520;              // trecho representado da avenida
  const Z0 = -LEN / 2, Z1 = LEN / 2;
  const ROAD_IN = 1.5;          // borda interna da pista (canteiro central)
  const ROAD_OUT = 10.5;        // borda externa da pista (guia)
  const WALK_OUT = 21;          // borda externa da calçada / linha das fachadas
  const Z_CROSS = [-132, 42, 176];   // travessias / ruas transversais

  // ------------------------------------------------------------------
  // Componente principal: constrói a cidade
  // ------------------------------------------------------------------

  AFRAME.registerComponent('paulista-world', {
    init: function () {
      const root = this.el.object3D;
      const T = makeTextures();
      const B = new Builder();
      const L = THREE.MeshLambertMaterial;

      // ---- materiais / buckets ----
      B.mat('ground',   new L({ color: 0x9a988f }));
      B.mat('asphalt',  new L({ map: T.asphalt }));
      B.mat('calcada',  new L({ map: T.calcada }));
      B.mat('concrete', new L({ color: 0xb9b6ad }));
      B.mat('curb',     new L({ color: 0xc8c5bc }));
      B.mat('white',    new L({ color: 0xf2f2f2 }));
      B.mat('ciclovia', new L({ color: 0x1f7a3d }));
      B.mat('grass',    new L({ map: T.grass }));
      B.mat('trunk',    new L({ color: 0x5a4632 }));
      B.mat('leaf1',    new L({ color: 0x3f7a33 }));
      B.mat('leaf2',    new L({ color: 0x55963f }));
      B.mat('pole',     new L({ color: 0x55585c }));
      B.mat('dark',     new L({ color: 0x26282b }));
      B.mat('lampOn',   new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
      B.mat('sigGreen', new THREE.MeshBasicMaterial({ color: 0x29d34c }));
      B.mat('sigRed',   new THREE.MeshBasicMaterial({ color: 0xe33030 }));
      B.mat('maspRed',  new L({ color: 0xc41420 }));
      B.mat('maspGlass',new L({ color: 0x2b3138 }));
      B.mat('roof',     new L({ color: 0x6e6a63 }));
      B.mat('backdrop1',new L({ color: 0x8f949b }));
      B.mat('backdrop2',new L({ color: 0xa8a49b }));
      B.mat('fence',    new L({ color: 0x2f3a33 }));
      B.mat('antRed',   new L({ color: 0xd03020 }));
      B.mat('antWhite', new L({ color: 0xeeeeee }));
      B.mat('cloud',    new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
      B.mat('banca',    new L({ color: 0x1d5c38 }));
      B.mat('skin',     new L({ color: 0xc69676 }));
      B.mat('jeans',    new L({ color: 0x33415c }));
      B.mat('casaRosa', new L({ color: 0xf3e8e4 }));
      B.mat('casaTelhado', new L({ color: 0x8a3a2a }));
      B.mat('shelterGlass', new THREE.MeshLambertMaterial({
        color: 0x9fb8c4, transparent: true, opacity: 0.55
      }));

      // tons de fachada (tinta sobre a textura compartilhada de janelas)
      const facadePalette = [0xffffff, 0xd8cdb8, 0xc9d2d8, 0xbfb8a8, 0xdedede];
      facadePalette.forEach((col, i) =>
        B.mat('fac' + i, new L({ map: T.windows, color: col })));
      const glassPalette = [0xffffff, 0xcfe0ea, 0xb8c8d8];
      glassPalette.forEach((col, i) =>
        B.mat('gla' + i, new L({ map: T.glass, color: col })));
      const shirtColors = [0xc23b3b, 0x3b6ec2, 0xe0e0e0, 0x2e2e2e, 0xd9a52f, 0x4f9c5a];
      shirtColors.forEach((col, i) => B.mat('shirt' + i, new L({ color: col })));

      // ---- chão geral ----
      B.addFloor('ground', 900, 900, 0, -0.02, 0);

      // ---- avenida ----
      // pistas (3 faixas por sentido)
      const roadW = ROAD_OUT - ROAD_IN;
      const roadX = (ROAD_IN + ROAD_OUT) / 2;
      B.addFloor('asphalt', roadW, LEN,  roadX, 0.02, 0, [roadW / 7, LEN / 7]);
      B.addFloor('asphalt', roadW, LEN, -roadX, 0.02, 0, [roadW / 7, LEN / 7]);

      // canteiro central elevado com a ciclovia verde (marca registrada da Paulista)
      B.addBox('concrete', ROAD_IN * 2, 0.14, LEN, 0, 0.07, 0);
      B.addFloor('ciclovia', 2.2, LEN, 0, 0.145, 0);
      // linha tracejada amarela da ciclovia
      for (let z = Z0 + 4; z < Z1 - 4; z += 6) {
        B.addBox('white', 0.12, 0.012, 2.2, 0, 0.15, z);
      }

      // guias (meio-fio)
      B.addBox('curb', 0.35, 0.16, LEN,  ROAD_OUT + 0.17, 0.08, 0);
      B.addBox('curb', 0.35, 0.16, LEN, -ROAD_OUT - 0.17, 0.08, 0);

      // faixas de rolamento tracejadas
      [4.5, 7.5, -4.5, -7.5].forEach(x => {
        for (let z = Z0 + 4; z < Z1 - 4; z += 9) {
          B.addBox('white', 0.18, 0.012, 3, x, 0.035, z);
        }
      });

      // calçadas largas (caixa = guia natural + topo com mosaico português)
      const walkW = WALK_OUT - ROAD_OUT - 0.35;
      const walkX = (ROAD_OUT + 0.35 + WALK_OUT) / 2;
      B.addBox('concrete', walkW, 0.14, LEN,  walkX, 0.07, 0);
      B.addBox('concrete', walkW, 0.14, LEN, -walkX, 0.07, 0);
      B.addFloor('calcada', walkW, LEN,  walkX, 0.145, 0, [walkW / 4, LEN / 4]);
      B.addFloor('calcada', walkW, LEN, -walkX, 0.145, 0, [walkW / 4, LEN / 4]);

      // faixas de pedestres + ruas transversais
      Z_CROSS.forEach(zc => {
        for (let x = -ROAD_OUT + 0.8; x <= ROAD_OUT - 0.8; x += 1.1) {
          B.addBox('white', 0.5, 0.012, 3.6, x, 0.045, zc);
        }
        // ruas transversais que somem na neblina
        B.addFloor('asphalt', 90, 9, WALK_OUT + 45, 0.015, zc, [13, 1.3]);
        B.addFloor('asphalt', 90, 9, -WALK_OUT - 45, 0.015, zc, [13, 1.3]);
      });

      // ---- semáforos nas travessias ----
      Z_CROSS.forEach((zc, ci) => {
        [[ROAD_OUT + 1, 5.2], [-ROAD_OUT - 1, -5.2],
         [ROAD_OUT + 1, -5.2], [-ROAD_OUT - 1, 5.2]].forEach((p, i) => {
          const x = p[0], z = zc + p[1];
          B.addCyl('pole', 0.08, 0.1, 4.6, 6, x, 2.3 + 0.14, z);
          B.addBox('dark', 0.38, 1.0, 0.3, x, 4.4, z);
          const green = (ci + i) % 2 === 0;
          B.addBox(green ? 'sigGreen' : 'sigRed', 0.2, 0.2, 0.06,
                   x, green ? 4.15 : 4.65, z + (x > 0 ? -0.16 : 0.16));
        });
      });

      // ---- postes duplos do canteiro central ----
      for (let z = Z0 + 20; z < Z1; z += 40) {
        if (Z_CROSS.some(c => Math.abs(z - c) < 7)) continue;
        B.addCyl('pole', 0.1, 0.14, 11, 6, 0, 5.5 + 0.14, z);
        B.addBox('pole', 3.4, 0.14, 0.14, 0, 10.8, z);
        B.addBox('lampOn', 0.9, 0.16, 0.38, 1.55, 10.62, z);
        B.addBox('lampOn', 0.9, 0.16, 0.38, -1.55, 10.62, z);
      }

      // ------------------------------------------------------------------
      // Marcos arquitetônicos
      // ------------------------------------------------------------------

      // ===== MASP (Lina Bo Bardi) — vão livre, vigas e corpo de vidro =====
      (function masp() {
        const cx = 38;                       // centro do corpo em X
        // praça do vão livre
        B.addFloor('concrete', 36, 84, cx, 0.155, 0);
        // pilares e vigas vermelhas
        [[26, -36], [26, 36], [50, -36], [50, 36]].forEach(p => {
          B.addBox('maspRed', 2.6, 22, 2.6, p[0], 11, p[1]);
        });
        B.addBox('maspRed', 2.6, 2.4, 76, 26, 21.2, 0);
        B.addBox('maspRed', 2.6, 2.4, 76, 50, 21.2, 0);
        // corpo suspenso de vidro (8 m de vão livre)
        B.addBox('maspGlass', 28, 12, 70, cx, 14, 0);
        // linhas de laje aparente
        B.addBox('maspRed', 28.4, 0.5, 70.4, cx, 8.2, 0);
        B.addBox('maspRed', 28.4, 0.5, 70.4, cx, 14, 0);
        B.addBox('maspRed', 28.4, 0.5, 70.4, cx, 19.8, 0);
      })();

      // ===== Parque Trianon (em frente ao MASP) =====
      (function trianon() {
        B.addFloor('grass', 62, 118, -(WALK_OUT + 31), 0.02, -30, [62 / 8, 118 / 8]);
        // mureta + grade
        for (let z = -89; z <= 29; z += 4) {
          B.addBox('fence', 0.12, 1.6, 0.12, -WALK_OUT - 0.4, 0.95, z);
        }
        B.addBox('fence', 0.1, 0.1, 118, -WALK_OUT - 0.4, 1.7, -30);
        B.addBox('concrete', 0.4, 0.5, 118, -WALK_OUT - 0.4, 0.25, -30);
        // mata atlântica densa
        for (let i = 0; i < 46; i++) {
          const x = -(WALK_OUT + 4 + rnd() * 54);
          const z = -86 + rnd() * 112;
          const s = 1.2 + rnd() * 1.3;
          B.addCyl('trunk', 0.18 * s, 0.26 * s, 3.2 * s, 5, x, 1.6 * s, z);
          const leaf = rnd() > 0.5 ? 'leaf1' : 'leaf2';
          B.add(leaf, new THREE.SphereGeometry(1.9 * s, 7, 6), x, 4.1 * s, z);
          B.add(leaf, new THREE.SphereGeometry(1.3 * s, 6, 5),
                x + (rnd() - 0.5) * 2, 3.2 * s, z + (rnd() - 0.5) * 2);
        }
      })();

      // ===== Conjunto Nacional — bloco horizontal modernista =====
      (function conjuntoNacional() {
        const zc = -200, len = 96, h = 27, cx = WALK_OUT + 13;
        B.addBox('gla1', 26, h, len, cx, h / 2 + 0.14, zc, { uv: [len / 24, h / 24] });
        B.addBox('roof', 24, 1.2, len - 2, cx, h + 0.7, zc);
        // marquise térrea sobre a calçada
        B.addBox('concrete', 5, 0.5, len, WALK_OUT - 1.5, 4.5, zc);
        const sign = textSign('CONJUNTO NACIONAL', 34, 2.2, '#22262b', '#f3f3f3', 0.62);
        sign.position.set(cx, h + 2.6, zc);
        sign.rotation.y = -Math.PI / 2;
        root.add(sign);
      })();

      // ===== Edifício FIESP — pirâmide trapezoidal =====
      (function fiesp() {
        const g = new THREE.CylinderGeometry(7, 26, 52, 4);
        g.rotateY(Math.PI / 4);
        g.scale(1.15, 1, 0.72);
        B.add('gla2', g, -(WALK_OUT + 19), 26 + 0.14, 144);
        B.addBox('dark', 20, 5, 14, -(WALK_OUT + 8), 2.5, 144);
        const sign = textSign('FIESP', 8, 1.6, '#10131a', '#ffffff', 0.7);
        sign.position.set(-WALK_OUT - 0.8, 6.4, 144);
        sign.rotation.y = Math.PI / 2;
        root.add(sign);
      })();

      // ===== Torre da Gazeta com a antena icônica =====
      (function gazeta() {
        const zc = 85, cx = -(WALK_OUT + 14);
        B.addBox('fac4', 24, 64, 46, cx, 32 + 0.14, zc, { uv: [46 / 24, 64 / 24] });
        B.addBox('roof', 22, 1.5, 44, cx, 64.9, zc);
        // antena vermelha e branca (skyline clássico da Paulista)
        for (let i = 0; i < 6; i++) {
          const r = 0.62 - i * 0.085;
          B.addCyl(i % 2 ? 'antWhite' : 'antRed', r - 0.05, r, 8, 6,
                   cx, 65.6 + 4 + i * 8, zc);
        }
        const sign = textSign('GAZETA', 10, 2, '#9e1320', '#ffffff', 0.68);
        sign.position.set(cx + 12.1, 58, zc);
        sign.rotation.y = Math.PI / 2;
        root.add(sign);
      })();

      // ===== Casa das Rosas — casarão eclético com jardim =====
      (function casaDasRosas() {
        const zc = 216, cx = WALK_OUT + 12;
        B.addFloor('grass', 26, 26, cx, 0.02, zc, [3, 3]);
        B.addBox('casaRosa', 11, 8, 14, cx + 3, 4 + 0.02, zc);
        const roofG = new THREE.CylinderGeometry(0.8, 9, 4, 4);
        roofG.rotateY(Math.PI / 4);
        roofG.scale(0.85, 1, 1.0);
        B.add('casaTelhado', roofG, cx + 3, 10, zc);
        // cerca branca do jardim
        for (let z = zc - 12; z <= zc + 12; z += 2) {
          B.addBox('white', 0.1, 1.1, 0.1, WALK_OUT + 0.3, 0.7, z);
        }
        B.addBox('white', 0.08, 0.08, 25, WALK_OUT + 0.3, 1.2, zc);
        const sign = textSign('CASA DAS ROSAS', 6, 0.9, '#f3e8e4', '#7a3040', 0.55);
        sign.position.set(WALK_OUT + 0.5, 1.9, zc);
        sign.rotation.y = -Math.PI / 2;
        root.add(sign);
      })();

      // ------------------------------------------------------------------
      // Quadras genéricas de torres (preenchem o resto da avenida)
      // ------------------------------------------------------------------

      const slotsA = [   // lado do MASP (x > 0)
        [-122, -92], [-88, -58], [-54, -38],
        [52, 82], [86, 116], [186, 203], [232, 254]
      ];
      const slotsB = [   // lado do Trianon (x < 0)
        [-254, -220], [-214, -180], [-174, -142], [-122, -92],
        [186, 214], [218, 254]
      ];

      function tower(side, z0, z1, forcedH) {
        const len = (z1 - z0) - 3;
        const zc = (z0 + z1) / 2;
        const depth = rrange(16, 26);
        const h = forcedH || rrange(34, 105);
        const cx = side * (WALK_OUT + depth / 2 + 0.5);
        const key = rnd() > 0.35 ? 'fac' + Math.floor(rnd() * facadePalette.length)
                                 : 'gla' + Math.floor(rnd() * glassPalette.length);
        // embasamento (térreo comercial)
        B.addBox('concrete', depth + 2, 5, len + 1, cx, 2.5 + 0.14, zc);
        // torre
        B.addBox(key, depth, h - 5, len, cx, 5 + (h - 5) / 2 + 0.14, zc,
                 { uv: [Math.max(len, depth) / 24, h / 24] });
        // cobertura + casa de máquinas
        B.addBox('roof', depth - 2, 1.4, len - 2, cx, h + 0.6, zc);
        B.addBox('roof', 5, 3, 6, cx, h + 2.5, zc + rrange(-len / 4, len / 4));
        return { cx: cx, h: h, zc: zc };
      }

      slotsA.forEach(s => tower(1, s[0], s[1]));
      slotsB.forEach(s => tower(-1, s[0], s[1]));

      // torre alta do lado A com a segunda antena vermelha/branca do skyline
      (function antena2() {
        const a = tower(1, 120, 164, 98);
        for (let i = 0; i < 5; i++) {
          const r = 0.55 - i * 0.08;
          B.addCyl(i % 2 ? 'antWhite' : 'antRed', r - 0.04, r, 8, 6,
                   a.cx, a.h + 4 + i * 8, a.zc);
        }
      })();

      // ------------------------------------------------------------------
      // Pano de fundo: quarteirões distantes (somem na neblina)
      // ------------------------------------------------------------------
      for (let i = 0; i < 56; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const x = side * rrange(40, 130);
        const z = rrange(Z0, Z1);
        // não invadir o parque
        if (side === -1 && x > -88 && z > -95 && z < 35) continue;
        const w = rrange(14, 30), d = rrange(14, 30), h = rrange(18, 85);
        B.addBox(i % 3 ? 'backdrop1' : 'backdrop2', w, h, d, x, h / 2, z);
      }

      // ------------------------------------------------------------------
      // Mobiliário urbano
      // ------------------------------------------------------------------

      // árvores (sibipirunas) nas calçadas
      for (let z = Z0 + 12; z < Z1 - 8; z += 26) {
        [1, -1].forEach(side => {
          if (Z_CROSS.some(c => Math.abs(z - c) < 8)) return;
          if (side === 1 && z > -40 && z < 40) return;       // vão do MASP
          if (side === -1 && z > -90 && z < 30) return;      // Trianon já tem
          const x = side * 12.2;
          B.addCyl('trunk', 0.14, 0.2, 2.6, 5, x, 1.44, z);
          const leaf = rnd() > 0.5 ? 'leaf1' : 'leaf2';
          B.add(leaf, new THREE.SphereGeometry(1.7, 7, 6), x, 3.9, z);
        });
      }

      // bancos e lixeiras
      for (let z = Z0 + 30; z < Z1; z += 60) {
        [1, -1].forEach(side => {
          if (Z_CROSS.some(c => Math.abs(z - c) < 6)) return;
          B.addBox('concrete', 0.6, 0.45, 2, side * 18.5, 0.37, z);
          B.addCyl('dark', 0.3, 0.25, 0.8, 8, side * 18.5, 0.55, z + 4);
        });
      }

      // abrigos de ônibus
      [[1, -70], [1, 110], [-1, -120], [-1, 120]].forEach(p => {
        const x = p[0] * 13, z = p[1];
        B.addCyl('pole', 0.07, 0.07, 2.6, 6, x - 1.8 * p[0], 1.44, z - 2.6);
        B.addCyl('pole', 0.07, 0.07, 2.6, 6, x - 1.8 * p[0], 1.44, z + 2.6);
        B.addBox('shelterGlass', 2.6, 0.12, 6.4, x - 0.9 * p[0], 2.85, z);
        B.addBox('shelterGlass', 0.08, 1.6, 6, x + 0.4 * p[0], 1.6, z);
        B.addBox('dark', 0.5, 0.4, 4.5, x - 0.6 * p[0], 0.85, z);
      });

      // bancas de jornal verdes (clássicas de SP)
      [[1, 62], [-1, -150]].forEach(p => {
        const x = p[0] * 16.5, z = p[1];
        B.addBox('banca', 3, 2.5, 4, x, 1.25 + 0.14, z);
        B.addBox('white', 3.6, 0.12, 4.6, x, 2.7, z);
        B.addBox('dark', 2.6, 1, 0.1, x - 1.55 * p[0], 1.3, z);
      });

      // entrada do metrô Trianon-MASP
      (function metro() {
        const x = -14.5, z = 52;
        B.addBox('concrete', 0.35, 1.1, 5, x - 1.6, 0.69, z);
        B.addBox('concrete', 0.35, 1.1, 5, x + 1.6, 0.69, z);
        B.addBox('dark', 2.9, 0.05, 4.6, x, 0.18, z);
        B.addCyl('pole', 0.06, 0.06, 2.6, 6, x, 1.44, z - 2.8);
        const sign = textSign(' M  Trianon-MASP', 2.6, 0.6, '#003da5', '#ffffff', 0.6);
        sign.position.set(x, 2.9, z - 2.8);
        root.add(sign);
      })();

      // placas de rua "Av. Paulista"
      Z_CROSS.forEach(zc => {
        [1, -1].forEach(side => {
          const x = side * (ROAD_OUT + 1.2), z = zc + 6.5;
          B.addCyl('pole', 0.05, 0.05, 2.6, 6, x, 1.44, z);
          const sign = textSign('AV. PAULISTA', 1.5, 0.4, '#0b3d91', '#ffffff', 0.62);
          sign.position.set(x, 2.55, z);
          sign.rotation.y = side > 0 ? -Math.PI / 4 : Math.PI / 4;
          root.add(sign);
        });
      });

      // letreiro do MASP no canteiro da praça
      (function maspSign() {
        const sign = textSign('MASP', 7, 2, '#c41420', '#ffffff', 0.72);
        sign.position.set(WALK_OUT + 1.2, 1.4, -32);
        sign.rotation.y = -Math.PI / 2;
        root.add(sign);
        B.addBox('dark', 0.4, 0.5, 7.4, WALK_OUT + 1.4, 0.25, -32);
      })();

      // ------------------------------------------------------------------
      // Pedestres (estáticos, low-poly)
      // ------------------------------------------------------------------
      for (let i = 0; i < 38; i++) {
        const side = rnd() > 0.5 ? 1 : -1;
        const x = side * rrange(11.5, 19.5);
        const z = rrange(Z0 + 10, Z1 - 10);
        const ry = rnd() * Math.PI * 2;
        const sh = 'shirt' + Math.floor(rnd() * shirtColors.length);
        B.addBox('jeans', 0.34, 0.78, 0.22, x, 0.53, z, { ry: ry });
        B.addBox(sh, 0.42, 0.62, 0.26, x, 1.23, z, { ry: ry });
        B.add('skin', new THREE.SphereGeometry(0.15, 6, 5), x, 1.72, z);
      }
      // grupinho no vão livre do MASP (feira/encontros)
      for (let i = 0; i < 8; i++) {
        const x = rrange(28, 48), z = rrange(-26, 26);
        const ry = rnd() * Math.PI * 2;
        const sh = 'shirt' + Math.floor(rnd() * shirtColors.length);
        B.addBox('jeans', 0.34, 0.78, 0.22, x, 0.53 + 0.16, z, { ry: ry });
        B.addBox(sh, 0.42, 0.62, 0.26, x, 1.23 + 0.16, z, { ry: ry });
        B.add('skin', new THREE.SphereGeometry(0.15, 6, 5), x, 1.88, z);
      }

      // ------------------------------------------------------------------
      // Nuvens
      // ------------------------------------------------------------------
      for (let i = 0; i < 7; i++) {
        const x = rrange(-350, 350), y = rrange(150, 230), z = rrange(-350, 350);
        for (let j = 0; j < 3; j++) {
          const g = new THREE.SphereGeometry(rrange(9, 16), 7, 5);
          g.scale(1.4, 0.35, 1);
          B.add('cloud', g, x + j * 11 - 11, y + rrange(-2, 2), z + rrange(-4, 4));
        }
      }

      B.build(root);
    }
  });

  // ------------------------------------------------------------------
  // Tráfego animado: carros e ônibus
  // ------------------------------------------------------------------

  AFRAME.registerComponent('paulista-traffic', {
    init: function () {
      const root = this.el.object3D;
      this.vehicles = [];
      const carColors = [0xc0c2c5, 0x22272b, 0x8a1515, 0x1b3a6b, 0xe8e8e8, 0x565a5e];

      const mkBox = (w, h, d, color, x, y, z) => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshLambertMaterial({ color: color })
        );
        m.position.set(x, y, z);
        return m;
      };

      const makeCar = color => {
        const g = new THREE.Group();
        g.add(mkBox(1.8, 0.55, 4.3, color, 0, 0.62, 0));
        g.add(mkBox(1.65, 0.5, 2.1, 0x1c2228, 0, 1.12, -0.15));
        g.add(mkBox(1.86, 0.32, 4.0, 0x141414, 0, 0.22, 0));
        return g;
      };

      const makeBus = () => {
        const g = new THREE.Group();
        g.add(mkBox(2.6, 2.6, 11.5, 0xdfe3e5, 0, 1.66, 0));   // carroceria
        g.add(mkBox(2.64, 0.7, 11.4, 0x1d6b3f, 0, 0.72, 0));  // faixa verde SPTrans
        g.add(mkBox(2.66, 0.8, 10.6, 0x20262c, 0, 2.3, 0));   // janelas
        return g;
      };

      // pistas: x>0 segue -Z, x<0 segue +Z (mão dupla)
      const lanes = [
        { x: 3,  dir: -1, bus: true },  { x: 6,  dir: -1 }, { x: 9,  dir: -1 },
        { x: -3, dir: 1,  bus: true },  { x: -6, dir: 1 },  { x: -9, dir: 1 }
      ];

      let i = 0;
      lanes.forEach(lane => {
        const count = lane.bus ? 1 : 2;
        for (let k = 0; k < count + (lane.bus ? 1 : 0); k++) {
          const isBus = lane.bus && k === 0;
          const v = isBus ? makeBus()
                          : makeCar(carColors[(i++) % carColors.length]);
          v.position.set(lane.x, 0.02, -250 + ((i * 137 + k * 211) % 500));
          if (lane.dir === 1) v.rotation.y = Math.PI;
          root.add(v);
          this.vehicles.push({
            obj: v,
            dir: lane.dir,
            speed: isBus ? 8.5 : 10 + (i % 4) * 1.6
          });
        }
      });
    },

    tick: function (time, dt) {
      if (!dt) return;
      const s = dt / 1000;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        let z = v.obj.position.z + v.dir * v.speed * s;
        if (z > 270) z = -270;
        if (z < -270) z = 270;
        v.obj.position.z = z;
      }
    }
  });

  // ------------------------------------------------------------------
  // Snap turn no analógico direito (conforto no Quest 2)
  // ------------------------------------------------------------------

  AFRAME.registerComponent('snap-turn', {
    init: function () {
      this.armed = true;
      this.el.addEventListener('thumbstickmoved', e => {
        const x = e.detail.x;
        if (Math.abs(x) < 0.3) { this.armed = true; return; }
        if (Math.abs(x) > 0.7 && this.armed) {
          this.armed = false;
          const rig = document.querySelector('#rig');
          if (rig) rig.object3D.rotation.y -= Math.sign(x) * Math.PI / 4;
        }
      });
    }
  });
})();
