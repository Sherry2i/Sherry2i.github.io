/* 液态星云水晶骰（Liquid Core Crystal Die）— 纯原生 WebGL + Web Audio API（零重型依赖）
 * - 已整合进右下角统一「百宝箱」抽屉（SHYI_TOOLBOX），默认极简预览 + 折叠「高级跑团模式」
 * - 真实倒角多面体（D4/D6/D8/D10/D12/D20/D100）+ 内部液态星云核（带惯性滞后与视差流动）
 * - Prism / Aurora / Gold 三镀膜全链路平滑过渡（棱边、菲涅尔、内部星云与背景辉光）
 * - 物理重力弹跳 + 台面全息涟漪 + 合成玻璃落桌轻响（支持静音切换）+ 音乐播放微联动
 * - 高质量多面体几何刻面 SVG 降级（自动隐藏不支持的拖拽旋转提示）
 */
(() => {
  const DIE_TYPES = [4, 6, 8, 10, 12, 20, 100];
  const FOIL_ORDER = ['prism', 'aurora', 'gold'];
  const FOIL_WEIGHTS = {
    prism: [1, 0, 0],
    aurora: [0, 1, 0],
    gold: [0, 0, 1]
  };
  const MAX_POOL_DICE = 12;
  const MAX_VISUAL_SLOTS = 6;
  const MIN_MOD = -10;
  const MAX_MOD = 10;
  const MUTE_KEY = 'shyi_holo_dice_muted_v1';

  const PRESETS = [
    { label: '1D20', pool: { 20: 1 }, mod: 0 },
    { label: 'D100', pool: { 100: 1 }, mod: 0 },
    { label: 'D100+D20', pool: { 100: 1, 20: 1 }, mod: 0 },
    { label: 'D100+2D20+D6', pool: { 100: 1, 20: 2, 6: 1 }, mod: 0 },
    { label: '6D20', pool: { 20: 6 }, mod: 0 }
  ];

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ==================== 公平随机数 ====================

  function randInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      let val;
      do {
        window.crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  // ==================== Web Audio API 合成清脆玻璃落桌轻响 ====================

  let audioCtx = null;
  function getAudioCtx() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioCtx) {
      try {
        audioCtx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playGlassClink(strength = 1.0, muted = false) {
    if (muted) return;
    const ctx = getAudioCtx();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const gainScale = Math.max(0.15, Math.min(1, strength));
      const baseFreq = 1950 + Math.random() * 520;

      // 两个高次谐波正弦模拟清脆水晶/玻璃落桌泛音
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      const gain2 = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(baseFreq, now);
      osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.94, now + 0.14);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(baseFreq * 2.41, now);
      osc2.frequency.exponentialRampToValueAtTime(baseFreq * 2.28, now + 0.08);

      gain1.gain.setValueAtTime(0.0001, now);
      gain1.gain.linearRampToValueAtTime(0.075 * gainScale, now + 0.004);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      gain2.gain.setValueAtTime(0.0001, now);
      gain2.gain.linearRampToValueAtTime(0.032 * gainScale, now + 0.003);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

      osc1.connect(gain1).connect(ctx.destination);
      osc2.connect(gain2).connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.18);
      osc2.stop(now + 0.09);

      // 极短带通噪声模拟接触瞬间微敲击
      const bufSize = Math.floor(ctx.sampleRate * 0.025);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i += 1) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 3400 + Math.random() * 800;
      filter.Q.value = 3.2;
      const nGain = ctx.createGain();
      nGain.gain.value = 0.06 * gainScale;
      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(now);
    } catch {
      // Ignore Web Audio errors gracefully
    }
  }

  // ==================== 向量 / 矩阵 / 四元数数学 ====================

  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    }
  };

  function quatFromAxisAngle(axis, angle) {
    const n = v3.norm(axis);
    const half = angle * 0.5;
    const s = Math.sin(half);
    return [n[0] * s, n[1] * s, n[2] * s, Math.cos(half)];
  }

  function quatMul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }

  function quatNorm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }

  function quatSlerp(a, b, t) {
    let ax = a[0], ay = a[1], az = a[2], aw = a[3];
    let bx = b[0], by = b[1], bz = b[2], bw = b[3];
    let dot = ax * bx + ay * by + az * bz + aw * bw;
    if (dot < 0) {
      dot = -dot;
      bx = -bx; by = -by; bz = -bz; bw = -bw;
    }
    if (dot > 0.9995) {
      return quatNorm([ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, aw + (bw - aw) * t]);
    }
    const theta0 = Math.acos(Math.max(-1, Math.min(1, dot)));
    const theta = theta0 * t;
    const sinTheta = Math.sin(theta);
    const sinTheta0 = Math.sin(theta0);
    const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
    const s1 = sinTheta / sinTheta0;
    return [s0 * ax + s1 * bx, s0 * ay + s1 * by, s0 * az + s1 * bz, s0 * aw + s1 * bw];
  }

  function basisRowsToQuat(r, u, n) {
    const m00 = r[0], m01 = r[1], m02 = r[2];
    const m10 = u[0], m11 = u[1], m12 = u[2];
    const m20 = n[0], m21 = n[1], m22 = n[2];
    const trace = m00 + m11 + m22;
    let x, y, z, w;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1.0);
      w = 0.25 / s;
      x = (m21 - m12) * s;
      y = (m02 - m20) * s;
      z = (m10 - m01) * s;
    } else if (m00 > m11 && m00 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
      w = (m21 - m12) / s;
      x = 0.25 * s;
      y = (m01 + m10) / s;
      z = (m02 + m20) / s;
    } else if (m11 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
      w = (m02 - m20) / s;
      x = (m01 + m10) / s;
      y = 0.25 * s;
      z = (m12 + m21) / s;
    } else {
      const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
      w = (m10 - m01) / s;
      x = (m02 + m20) / s;
      y = (m12 + m21) / s;
      z = 0.25 * s;
    }
    return quatNorm([x, y, z, w]);
  }

  function quatToMat4(q, scale = 1, tx = 0, ty = 0, tz = 0) {
    const [x, y, z, w] = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return new Float32Array([
      (1 - (yy + zz)) * scale, (xy + wz) * scale, (xz - wy) * scale, 0,
      (xy - wz) * scale, (1 - (xx + zz)) * scale, (yz + wx) * scale, 0,
      (xz + wy) * scale, (yz - wx) * scale, (1 - (xx + yy)) * scale, 0,
      tx, ty, tz, 1
    ]);
  }

  function quatToMat3(q) {
    const [x, y, z, w] = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return new Float32Array([
      1 - (yy + zz), xy + wz, xz - wy,
      xy - wz, 1 - (xx + zz), yz + wx,
      xz + wy, yz - wx, 1 - (xx + yy)
    ]);
  }

  function perspectiveMat4(fovRad, aspect, near, far) {
    const f = 1 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  // ==================== 精确多面体几何构建 + 倒角图集 ====================

  function buildPolyhedron(rawFaces, labels, options = {}) {
    const atlasCols = options.atlasCols || Math.ceil(Math.sqrt(rawFaces.length));
    const atlasRows = Math.ceil(rawFaces.length / atlasCols);
    const cellPx = options.cellPx || 256;
    const atlasW = atlasCols * cellPx;
    const atlasH = atlasRows * cellPx;

    const positions = [];
    const normals = [];
    const uvs = [];
    const localUvs = [];
    const faceInfos = [];

    const atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = atlasW;
    atlasCanvas.height = atlasH;
    const actx = atlasCanvas.getContext('2d');
    actx.fillStyle = '#000';
    actx.fillRect(0, 0, atlasW, atlasH);

    let maxR = 0;
    for (const face of rawFaces) {
      for (const p of face) {
        const r = v3.len(p);
        if (r > maxR) maxR = r;
      }
    }
    const invR = 1 / (maxR || 1);

    rawFaces.forEach((rawVerts, faceIdx) => {
      const verts = rawVerts.map((p) => v3.scale(p, invR));
      const centroid = verts.reduce((acc, p) => v3.add(acc, p), [0, 0, 0]);
      centroid[0] /= verts.length;
      centroid[1] /= verts.length;
      centroid[2] /= verts.length;

      let normal = v3.norm(v3.cross(v3.sub(verts[1], verts[0]), v3.sub(verts[2], verts[0])));
      if (v3.dot(normal, centroid) < 0) {
        verts.reverse();
        normal = v3.scale(normal, -1);
      }

      let upHint = Math.abs(normal[1]) > 0.9 ? [0, 0, -Math.sign(normal[1])] : [0, 1, 0];
      if (options.customUp) upHint = options.customUp(verts, centroid, normal, faceIdx);
      const right = v3.norm(v3.cross(upHint, normal));
      const up = v3.norm(v3.cross(normal, right));

      const localPts = verts.map((p) => {
        const d = v3.sub(p, centroid);
        return [v3.dot(d, right), v3.dot(d, up)];
      });

      let faceMax = 0;
      for (const lp of localPts) {
        const d = Math.hypot(lp[0], lp[1]);
        if (d > faceMax) faceMax = d;
      }
      const uvScale = 0.43 / (faceMax || 1);

      const col = faceIdx % atlasCols;
      const row = Math.floor(faceIdx / atlasCols);
      const cellX = col * cellPx;
      const cellY = row * cellPx;
      const cellCx = cellX + cellPx * 0.5;
      const cellCy = cellY + cellPx * 0.5;

      const drawPoly = (scaleFactor, color, lineWidth) => {
        actx.save();
        actx.beginPath();
        localPts.forEach(([lx, ly], idx) => {
          const px = cellCx + lx * uvScale * scaleFactor * cellPx;
          const py = cellCy - ly * uvScale * scaleFactor * cellPx;
          if (idx === 0) actx.moveTo(px, py);
          else actx.lineTo(px, py);
        });
        actx.closePath();
        actx.strokeStyle = color;
        actx.lineWidth = lineWidth;
        actx.lineJoin = 'round';
        actx.stroke();
        actx.restore();
      };

      // 精细抛光宝石切面棱线（细锐高光，拒绝粗重霓虹塑料边）
      drawPoly(1.0, 'rgba(0, 0, 255, 0.96)', 6);
      drawPoly(0.965, 'rgba(0, 0, 180, 0.45)', 2.2);

      const label = String(labels[faceIdx]);
      const fontSize = Math.round(cellPx * (options.fontScale || (label.length >= 2 ? 0.25 : 0.34)));
      const textOffsetY = cellPx * (options.textOffsetY || 0);

      actx.save();
      actx.textAlign = 'center';
      actx.textBaseline = 'middle';
      actx.font = `700 ${fontSize}px "Poppins", "Segoe UI", sans-serif`;

      // G 通道：雕刻内凹暗边
      actx.fillStyle = 'rgb(0, 240, 0)';
      actx.strokeStyle = 'rgb(0, 255, 0)';
      actx.lineWidth = 8;
      actx.lineJoin = 'round';
      actx.strokeText(label, cellCx, cellCy + textOffsetY + 2.5);
      actx.fillText(label, cellCx, cellCy + textOffsetY + 2.5);

      // R 通道：锐利烫金/浮雕数字遮罩
      actx.fillStyle = 'rgb(255, 0, 0)';
      actx.fillText(label, cellCx, cellCy + textOffsetY);

      if (label === '6' || label === '9') {
        const barW = fontSize * 0.44;
        const barH = Math.max(4, Math.round(fontSize * 0.08));
        const barY = cellCy + textOffsetY + fontSize * 0.46;
        actx.fillStyle = 'rgb(0, 255, 0)';
        actx.fillRect(cellCx - barW / 2 - 2, barY, barW + 4, barH + 3);
        actx.fillStyle = 'rgb(255, 0, 0)';
        actx.fillRect(cellCx - barW / 2, barY, barW, barH);
      }
      actx.restore();

      const mapUv = (lx, ly) => {
        const px = cellCx + lx * uvScale * cellPx;
        const py = cellCy - ly * uvScale * cellPx;
        return [px / atlasW, 1 - py / atlasH];
      };

      for (let i = 1; i < verts.length - 1; i += 1) {
        const tri = [0, i, i + 1];
        for (const vi of tri) {
          const vp = verts[vi];
          const [lx, ly] = localPts[vi];
          const [u, v] = mapUv(lx, ly);
          positions.push(vp[0], vp[1], vp[2]);
          normals.push(normal[0], normal[1], normal[2]);
          uvs.push(u, v);
          localUvs.push(lx * uvScale + 0.5, ly * uvScale + 0.5);
        }
      }

      faceInfos.push({
        label,
        numericValue: label === '00' ? 0 : Number(label),
        normal,
        targetQuat: basisRowsToQuat(right, up, normal)
      });
    });

    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      localUvs: new Float32Array(localUvs),
      vertexCount: positions.length / 3,
      atlasCanvas,
      faces: faceInfos
    };
  }

  function makeD4() {
    const V = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
    return buildPolyhedron(
      [[V[0], V[1], V[2]], [V[0], V[3], V[1]], [V[0], V[2], V[3]], [V[1], V[3], V[2]]],
      ['1', '2', '3', '4'],
      { atlasCols: 2, cellPx: 256, fontScale: 0.30, textOffsetY: 0.08 }
    );
  }

  function makeD6() {
    const V = [
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]
    ];
    return buildPolyhedron(
      [
        [V[0], V[1], V[2], V[3]],
        [V[1], V[5], V[6], V[2]],
        [V[3], V[2], V[6], V[7]],
        [V[4], V[5], V[1], V[0]],
        [V[4], V[0], V[3], V[7]],
        [V[5], V[4], V[7], V[6]]
      ],
      ['1', '2', '3', '4', '5', '6'],
      { atlasCols: 3, cellPx: 256, fontScale: 0.36 }
    );
  }

  function makeD8() {
    const px = [1, 0, 0], nx = [-1, 0, 0];
    const py = [0, 1, 0], ny = [0, -1, 0];
    const pz = [0, 0, 1], nz = [0, 0, -1];
    return buildPolyhedron(
      [
        [pz, px, py], [px, nz, py], [nz, nx, py], [nx, pz, py],
        [px, pz, ny], [nz, px, ny], [nx, nz, ny], [pz, nx, ny]
      ],
      ['1', '2', '3', '4', '5', '6', '7', '8'],
      { atlasCols: 4, cellPx: 256, fontScale: 0.28, textOffsetY: 0.06 }
    );
  }

  function makeD10(isTens = false) {
    const h = 0.1055728;
    const T = [0, 1, 0], B = [0, -1, 0];
    const upper = [], lower = [];
    for (let k = 0; k < 5; k += 1) {
      const aU = (k * 2 * Math.PI) / 5;
      const aL = ((k + 0.5) * 2 * Math.PI) / 5;
      upper.push([Math.cos(aU), h, Math.sin(aU)]);
      lower.push([Math.cos(aL), -h, Math.sin(aL)]);
    }
    const faces = [];
    for (let k = 0; k < 5; k += 1) {
      const nk = (k + 1) % 5;
      faces.push([T, upper[k], lower[k], upper[nk]]);
    }
    for (let k = 0; k < 5; k += 1) {
      const nk = (k + 1) % 5;
      faces.push([B, lower[nk], upper[nk], lower[k]]);
    }
    const labels = isTens
      ? ['00', '10', '20', '30', '40', '50', '60', '70', '80', '90']
      : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    return buildPolyhedron(faces, labels, {
      atlasCols: 5,
      cellPx: 204,
      fontScale: isTens ? 0.23 : 0.29,
      customUp: (verts, centroid) => {
        const dir = v3.sub(verts[0], centroid);
        return v3.norm(centroid[1] > 0 ? dir : v3.scale(dir, -1));
      }
    });
  }

  function makeIcoRaw() {
    const phi = (1 + Math.sqrt(5)) / 2;
    const raw = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]
    ].map(v3.norm);
    const edgeLen = 2 / Math.sqrt(1 + phi * phi);
    const tris = [];
    for (let i = 0; i < raw.length; i += 1) {
      for (let j = i + 1; j < raw.length; j += 1) {
        if (Math.abs(v3.len(v3.sub(raw[i], raw[j])) - edgeLen) > 0.08) continue;
        for (let k = j + 1; k < raw.length; k += 1) {
          if (Math.abs(v3.len(v3.sub(raw[i], raw[k])) - edgeLen) > 0.08) continue;
          if (Math.abs(v3.len(v3.sub(raw[j], raw[k])) - edgeLen) > 0.08) continue;
          tris.push([i, j, k]);
        }
      }
    }
    return { verts: raw, tris };
  }

  function makeD12() {
    const { verts: icoV, tris: icoT } = makeIcoRaw();
    const triCenters = icoT.map(([a, b, c]) => v3.norm(v3.add(v3.add(icoV[a], icoV[b]), icoV[c])));
    const faces = icoV.map((n, vi) => {
      const adjacent = [];
      icoT.forEach((t, ti) => { if (t.includes(vi)) adjacent.push(triCenters[ti]); });
      const refUp = Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      const rx = v3.norm(v3.cross(refUp, n));
      const ry = v3.norm(v3.cross(n, rx));
      adjacent.sort((a, b) => {
        const da = v3.sub(a, n);
        const db = v3.sub(b, n);
        return Math.atan2(v3.dot(da, ry), v3.dot(da, rx)) - Math.atan2(v3.dot(db, ry), v3.dot(db, rx));
      });
      return adjacent;
    });
    return buildPolyhedron(
      faces,
      Array.from({ length: 12 }, (_, i) => String(i + 1)),
      { atlasCols: 4, cellPx: 224, fontScale: 0.30 }
    );
  }

  function makeD20() {
    const { verts, tris } = makeIcoRaw();
    return buildPolyhedron(
      tris.map(([a, b, c]) => [verts[a], verts[b], verts[c]]),
      Array.from({ length: 20 }, (_, i) => String(i + 1)),
      { atlasCols: 5, cellPx: 204, fontScale: 0.25, textOffsetY: 0.05 }
    );
  }

  // ==================== 液态星云水晶核 WebGL 着色器 ====================

  const DICE_VERT = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    attribute vec2 aLocalUv;

    uniform mat4 uProj;
    uniform mat4 uModel;

    varying vec3 vWorldNorm;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    varying vec2 vUv;
    varying vec2 vLocalUv;

    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vWorldNorm = normalize(mat3(uModel) * aNorm);
      vLocalPos = aPos;
      vUv = aUv;
      vLocalUv = aLocalUv;
      gl_Position = uProj * wp;
    }
  `;

  const DICE_FRAG = `
    precision highp float;

    varying vec3 vWorldNorm;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    varying vec2 vUv;
    varying vec2 vLocalUv;

    uniform sampler2D uAtlas;
    uniform vec3 uFoilWeights;  // [prism, aurora, gold] 平滑过渡权重
    uniform mat3 uCoreRot;      // 滞后惯性的液态星云核旋转矩阵
    uniform float uTime;
    uniform float uMusicPulse;
    uniform float uCritBoost;
    uniform float uLandFlash;
    uniform float uIsBack;

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    // 3D 连续平滑噪声（用于内部液态星云翻涌）
    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float vnoise3(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
      float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
      float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
      float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
      float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
      float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
      float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
      float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
      float nx00 = mix(n000, n100, f.x);
      float nx10 = mix(n010, n110, f.x);
      float nx01 = mix(n001, n101, f.x);
      float nx11 = mix(n011, n111, f.x);
      float nxy0 = mix(nx00, nx10, f.y);
      float nxy1 = mix(nx01, nx11, f.y);
      return mix(nxy0, nxy1, f.z);
    }

    float fbm3(vec3 p) {
      float v = 0.0;
      float a = 0.52;
      for (int i = 0; i < 3; i++) {
        v += a * vnoise3(p);
        p = p * 2.04 + vec3(1.7, -2.3, 0.9);
        a *= 0.5;
      }
      return v;
    }

    // 三种镀膜平滑加权插值（全链路同步过渡 Prism / Aurora / Gold）
    vec3 foilPalette(float t, vec3 w) {
      vec3 cPrism = 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));

      float s = 0.5 + 0.5 * sin(6.28318 * t);
      vec3 cAurora = s < 0.5
        ? mix(vec3(0.18, 0.90, 0.80), vec3(0.56, 0.42, 1.00), s * 2.0)
        : mix(vec3(0.56, 0.42, 1.00), vec3(0.96, 0.44, 0.78), (s - 0.5) * 2.0);

      float g = 0.5 + 0.5 * cos(6.28318 * t);
      vec3 cGold = g < 0.55
        ? mix(vec3(0.42, 0.25, 0.06), vec3(0.90, 0.67, 0.22), g / 0.55)
        : mix(vec3(0.90, 0.67, 0.22), vec3(1.00, 0.94, 0.72), (g - 0.55) / 0.45);

      return cPrism * w.x + cAurora * w.y + cGold * w.z;
    }

    vec3 bodyTint(vec3 w) {
      // 清透天然水晶色调（紫水晶 / 海蓝宝 / 茶晶黄水晶）
      return vec3(0.24, 0.22, 0.56) * w.x
           + vec3(0.10, 0.36, 0.48) * w.y
           + vec3(0.46, 0.30, 0.10) * w.z;
    }

    vec3 rimMetallic(vec3 foilCol, vec3 w) {
      vec3 prismRim = mix(foilCol, vec3(0.97, 0.97, 1.0), 0.42);
      vec3 auroraRim = mix(foilCol, vec3(0.92, 0.99, 0.98), 0.38);
      vec3 goldRim = mix(foilCol, vec3(1.00, 0.92, 0.66), 0.48);
      return prismRim * w.x + auroraRim * w.y + goldRim * w.z;
    }

    // 体积感液态星云核：双层折射视差 + 悬浮流沙微粒
    vec3 sampleLiquidCore(vec3 localPos, vec3 faceN, vec3 V, float flowT, vec3 w, out float coreDensity) {
      vec3 rawRefr = refract(-V, faceN, 0.72);
      vec3 refracted = length(rawRefr) > 0.001 ? normalize(rawRefr) : -V;
      vec3 p1 = uCoreRot * (localPos * 1.45 + refracted * 0.36);
      vec3 p2 = uCoreRot * (localPos * 2.10 + refracted * 0.62);

      vec3 warp = vec3(
        sin(flowT * 0.85 + p1.y * 2.2),
        cos(flowT * 0.72 + p1.z * 2.1),
        sin(flowT * 0.64 + p1.x * 2.0)
      ) * 0.45;

      float nA = fbm3(p1 + warp + vec3(0.0, flowT * 0.18, -flowT * 0.12));
      float nB = fbm3(p2 - warp * 0.8 + vec3(flowT * 0.14, 0.0, flowT * 0.20));

      float swirl = smoothstep(0.32, 0.78, nA * 0.62 + nB * 0.48);
      float radialCore = smoothstep(1.05, 0.12, length(localPos * 0.95));
      coreDensity = clamp(swirl * (0.45 + 0.65 * radialCore), 0.0, 1.0);

      vec3 nebColA = foilPalette(nA * 0.95 + flowT * 0.08, w);
      vec3 nebColB = foilPalette(nB * 1.15 + 0.42 - flowT * 0.06, w);
      vec3 nebula = mix(nebColA, nebColB, nB) * (0.65 + 1.05 * swirl);

      // 内部悬浮液态流沙闪粉微粒
      vec3 cell = floor((p2 + vec3(0.0, flowT * 0.08, 0.0)) * 9.0);
      vec3 f = fract((p2 + vec3(0.0, flowT * 0.08, 0.0)) * 9.0) - 0.5;
      float keep = hash31(cell + 13.7);
      float mote = 0.0;
      if (keep > 0.72) {
        vec3 off = vec3(hash31(cell + 2.1), hash31(cell + 5.7), hash31(cell + 9.3)) - 0.5;
        float d = length(f - off * 0.55);
        float twinkle = 0.5 + 0.5 * sin(flowT * 3.8 + keep * 52.0);
        mote = smoothstep(0.16, 0.02, d) * (0.55 + 0.65 * twinkle);
      }

      vec3 moteCol = mix(nebColB, vec3(1.0), 0.65) * mote * (1.5 + uMusicPulse * 0.55);
      return nebula * coreDensity + moteCol;
    }

    void main() {
      vec3 rawN = normalize(vWorldNorm);
      vec3 N = uIsBack > 0.5 ? -rawN : rawN;
      vec3 V = vec3(0.0, 0.0, 1.0);
      vec3 L1 = normalize(vec3(0.42, 0.64, 0.86));
      vec3 L2 = normalize(vec3(-0.70, -0.32, 0.46));
      vec3 H = normalize(L1 + V);

      vec3 atlas = texture2D(uAtlas, vUv).rgb;
      float numMask = smoothstep(0.32, 0.76, atlas.r);
      float engraveShadow = smoothstep(0.18, 0.75, atlas.g) * (1.0 - numMask);
      float edgeGlow = smoothstep(0.12, 0.88, atlas.b);

      float ndotl = max(dot(N, L1), 0.0);
      float ndotl2 = max(dot(N, L2), 0.0);
      float ndotv = max(dot(N, V), 0.0);
      float fresnel = pow(1.0 - ndotv, 2.25);

      float flowT = uTime * (1.0 + uMusicPulse * 0.85);
      vec3 baseCol = bodyTint(uFoilWeights);
      float huePhase = dot(N, H) * 1.15 + dot(vLocalPos, vec3(0.42, 0.35, -0.28)) + uTime * 0.04;
      vec3 foilCol = foilPalette(huePhase, uFoilWeights);
      vec3 rimCol = rimMetallic(foilCol, uFoilWeights);

      float bandCoord = dot(rawN.xy, vec2(0.85, 0.62)) + dot(vLocalPos.xy, vec2(0.32, -0.28));
      float sweep = smoothstep(0.48, 0.0, abs(bandCoord - sin(uTime * 0.62) * 0.14));
      float sheenStrength = 0.12 + 0.88 * sweep;

      // 表面微镜闪粉（随音乐节拍轻柔呼应）
      float sparkVal = 0.0;
      vec3 sparkTint = vec3(1.0);
      vec2 gGrid = vec2(26.0, 26.0);
      vec2 gCell = floor(vLocalUv * gGrid);
      vec2 gLocal = fract(vLocalUv * gGrid) - 0.5;
      float gKeep = hash21(gCell + vec2(17.1, 9.3));
      if (gKeep > 0.48) {
        vec2 gOff = (vec2(hash21(gCell + 3.2), hash21(gCell + 7.9)) - 0.5) * 0.38;
        float gDist = length(gLocal - gOff);
        float gDisc = smoothstep(0.24, 0.06, gDist);
        vec3 jitter = vec3((hash21(gCell + 41.0) - 0.5) * 0.9, (hash21(gCell + 53.0) - 0.5) * 0.9, 0.85);
        vec3 microN = normalize(N + jitter * 0.65);
        float gSpec = pow(max(dot(microN, H), 0.0), 240.0);
        sparkTint = mix(foilPalette(hash21(gCell + 71.0), uFoilWeights), vec3(1.0), 0.48);
        sparkVal = gDisc * gSpec * (4.4 + uMusicPulse * 1.4) * (1.0 - numMask);
      }

      if (uIsBack > 0.5) {
        // ===== Pass 1：通透宝石内壁（极清透玻璃感 + 轻盈内部折射高光与淡雾星屑） =====
        float coreDensity = 0.0;
        vec3 coreCol = sampleLiquidCore(vLocalPos, N, V, flowT, uFoilWeights, coreDensity);
        vec3 H2 = normalize(L2 + V);
        float innerGlint = pow(max(dot(N, H2), 0.0), 64.0);
        vec3 innerCol = baseCol * (0.28 + 0.40 * ndotl2)
          + coreCol * 0.62
          + foilCol * (0.10 + 0.32 * fresnel)
          + rimCol * edgeGlow * 0.52
          + vec3(1.0) * innerGlint * 0.48
          + sparkTint * sparkVal * 0.35;
        innerCol = mix(innerCol, mix(foilCol, vec3(0.95), 0.65), numMask * 0.12);
        // 极通透内壁 Alpha，彻底消除乳白浑浊感
        float innerAlpha = clamp(
          0.07 + coreDensity * 0.20 + fresnel * 0.14 + edgeGlow * 0.26 + innerGlint * 0.25 + numMask * 0.09,
          0.0,
          0.42
        );
        gl_FragColor = vec4(clamp(innerCol, 0.0, 1.0) * innerAlpha, innerAlpha);
        return;
      }

      // ===== Pass 2：高透切割水晶外壳（极低中央不透明度 + 锐利双镜面反光 + 细精切棱） =====
      vec3 H2 = normalize(L2 + V);
      float spec = pow(max(dot(N, H), 0.0), 110.0);
      float broadGloss = pow(max(dot(N, H), 0.0), 22.0);
      float spec2 = pow(max(dot(N, H2), 0.0), 150.0);
      float envRefl = pow(1.0 - ndotv, 2.4) * (0.30 + 0.60 * sweep);

      vec3 col = baseCol * (0.28 + 0.45 * ndotl + 0.22 * ndotl2)
        + foilCol * (sheenStrength * (0.14 + 0.20 * ndotl) + envRefl * 0.58)
        + mix(vec3(1.0), foilCol, 0.22) * (spec * 1.15 + broadGloss * 0.18)
        + mix(vec3(1.0), foilCol, 0.45) * spec2 * 0.68
        + foilCol * fresnel * (0.58 + 0.40 * sheenStrength)
        + sparkTint * sparkVal;

      // 细锐切割水晶棱线微光
      col += rimCol * edgeGlow * (0.38 + 0.56 * sheenStrength + uCritBoost * 0.45) * (1.0 - numMask);

      if (uCritBoost > 0.01) {
        col += vec3(1.0, 0.88, 0.45) * (fresnel * 0.45 + edgeGlow * 0.34) * uCritBoost;
      }

      // 落定瞬间清脆反光微闪
      float flashPulse = uLandFlash * (0.40 + 0.50 * numMask + 0.32 * edgeGlow);
      col += mix(vec3(1.0), foilCol, 0.28) * flashPulse * 0.52;

      // 清透细边铭刻数字（不盖浑大片黑影）
      col *= (1.0 - engraveShadow * 0.42);
      vec3 goldInk = vec3(1.0, 0.94, 0.74);
      vec3 whiteInk = vec3(0.98, 0.99, 1.0);
      vec3 inkColor = mix(whiteInk, goldInk, uFoilWeights.z);
      vec3 inkLit = mix(inkColor, foilCol, 0.10) * (0.94 + 0.14 * ndotl + 0.14 * uCritBoost + 0.20 * uLandFlash);
      col = mix(col, inkLit, numMask);

      // 宝石水晶透明 Alpha：切面中心仅 ~0.11，玻璃镜面反光/菲涅尔/细棱/数字清晰实感
      float glassAlpha = clamp(
        0.11 + fresnel * 0.52 + edgeGlow * 0.42 + spec * 0.68 + spec2 * 0.42 + broadGloss * 0.12 + min(sparkVal, 1.0) * 0.52 + engraveShadow * 0.22,
        0.09,
        0.92
      );
      float finalAlpha = mix(glassAlpha, 0.96, numMask);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0) * finalAlpha, finalAlpha);
    }
  `;

  function acquireDiceContext(canvas) {
    const attempts = [
      ['webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false }],
      ['webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false }],
      ['webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false }],
      ['experimental-webgl', { alpha: true, antialias: false }]
    ];
    for (const [kind, opts] of attempts) {
      try {
        const ctx = canvas.getContext(kind, opts);
        if (ctx) return ctx;
      } catch {
        // Try next context type
      }
    }
    return null;
  }

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[holo-dice] Shader compile failed:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function createDiceProgram(gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, DICE_VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, DICE_FRAG);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn('[holo-dice] Program link failed:', gl.getProgramInfoLog(p));
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  function createDiceEngine(canvas) {
    const gl = acquireDiceContext(canvas);
    if (!gl) return null;
    const program = createDiceProgram(gl);
    if (!program) return null;

    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.SCISSOR_TEST);

    const attribs = {
      aPos: gl.getAttribLocation(program, 'aPos'),
      aNorm: gl.getAttribLocation(program, 'aNorm'),
      aUv: gl.getAttribLocation(program, 'aUv'),
      aLocalUv: gl.getAttribLocation(program, 'aLocalUv')
    };
    const uniforms = {
      uProj: gl.getUniformLocation(program, 'uProj'),
      uModel: gl.getUniformLocation(program, 'uModel'),
      uCoreRot: gl.getUniformLocation(program, 'uCoreRot'),
      uAtlas: gl.getUniformLocation(program, 'uAtlas'),
      uFoilWeights: gl.getUniformLocation(program, 'uFoilWeights'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uMusicPulse: gl.getUniformLocation(program, 'uMusicPulse'),
      uCritBoost: gl.getUniformLocation(program, 'uCritBoost'),
      uLandFlash: gl.getUniformLocation(program, 'uLandFlash'),
      uIsBack: gl.getUniformLocation(program, 'uIsBack')
    };
    gl.uniform1i(uniforms.uAtlas, 0);

    const meshCache = new Map();
    function getMesh(key) {
      if (meshCache.has(key)) return meshCache.get(key);
      let geom;
      if (key === '4') geom = makeD4();
      else if (key === '6') geom = makeD6();
      else if (key === '8') geom = makeD8();
      else if (key === '10t') geom = makeD10(true);
      else if (key === '10u') geom = makeD10(false);
      else if (key === '12') geom = makeD12();
      else geom = makeD20();

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);

      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);

      const localUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, localUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.localUvs, gl.STATIC_DRAW);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, geom.atlasCanvas);

      const gpu = { posBuf, normBuf, uvBuf, localUvBuf, tex, vertexCount: geom.vertexCount, faces: geom.faces };
      meshCache.set(key, gpu);
      return gpu;
    }

    function drawDie(mesh, proj, model, coreMat3, critBoost, landFlash) {
      gl.uniformMatrix4fv(uniforms.uProj, false, proj);
      gl.uniformMatrix4fv(uniforms.uModel, false, model);
      gl.uniformMatrix3fv(uniforms.uCoreRot, false, coreMat3);
      gl.uniform1f(uniforms.uCritBoost, critBoost);
      gl.uniform1f(uniforms.uLandFlash, landFlash);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, mesh.tex);

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
      gl.enableVertexAttribArray(attribs.aPos);
      gl.vertexAttribPointer(attribs.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
      gl.enableVertexAttribArray(attribs.aNorm);
      gl.vertexAttribPointer(attribs.aNorm, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuf);
      gl.enableVertexAttribArray(attribs.aUv);
      gl.vertexAttribPointer(attribs.aUv, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.localUvBuf);
      gl.enableVertexAttribArray(attribs.aLocalUv);
      gl.vertexAttribPointer(attribs.aLocalUv, 2, gl.FLOAT, false, 0, 0);

      gl.cullFace(gl.FRONT);
      gl.uniform1f(uniforms.uIsBack, 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);

      gl.cullFace(gl.BACK);
      gl.uniform1f(uniforms.uIsBack, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    }

    return { gl, program, uniforms, getMesh, drawDie };
  }

  // ==================== 高质量几何多面体 SVG 降级 ====================

  function getDieSvgPalette(foil) {
    if (foil === 'aurora') return { a: '#2dd4bf', b: '#8b5cf6', c: '#f472b6', body: 'rgba(18,48,68,0.58)' };
    if (foil === 'gold') return { a: '#fde68a', b: '#d99728', c: '#78480e', body: 'rgba(64,44,18,0.62)' };
    return { a: '#8b7bff', b: '#38bdf8', c: '#f472b6', body: 'rgba(30,34,76,0.58)' };
  }

  function buildDieFacetSvg(sides, foil, uid) {
    const pal = getDieSvgPalette(foil);
    let shapes = '';
    if (sides === 4) {
      shapes = `
        <polygon points="50,8 92,82 8,82" fill="url(#${uid}-bg)" stroke="url(#${uid}-edge)" stroke-width="2.6" stroke-linejoin="round"/>
        <line x1="50" y1="8" x2="50" y2="60" stroke="url(#${uid}-edge)" stroke-opacity="0.4" stroke-width="1.2"/>
        <line x1="8" y1="82" x2="50" y2="60" stroke="url(#${uid}-edge)" stroke-opacity="0.4" stroke-width="1.2"/>
        <line x1="92" y1="82" x2="50" y2="60" stroke="url(#${uid}-edge)" stroke-opacity="0.4" stroke-width="1.2"/>`;
    } else if (sides === 6) {
      shapes = `
        <polygon points="50,8 88,28 88,72 50,92 12,72 12,28" fill="url(#${uid}-bg)" stroke="url(#${uid}-edge)" stroke-width="2.4" stroke-linejoin="round"/>
        <polyline points="12,28 50,48 88,28" fill="none" stroke="url(#${uid}-edge)" stroke-opacity="0.65" stroke-width="1.4"/>
        <line x1="50" y1="48" x2="50" y2="92" stroke="url(#${uid}-edge)" stroke-opacity="0.55" stroke-width="1.4"/>`;
    } else if (sides === 8) {
      shapes = `
        <polygon points="50,6 90,50 50,94 10,50" fill="url(#${uid}-bg)" stroke="url(#${uid}-edge)" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="50,6 70,50 50,94 30,50" fill="none" stroke="url(#${uid}-edge)" stroke-opacity="0.55" stroke-width="1.3"/>
        <line x1="10" y1="50" x2="90" y2="50" stroke="url(#${uid}-edge)" stroke-opacity="0.48" stroke-width="1.2"/>`;
    } else if (sides === 10 || sides === 100) {
      shapes = `
        <polygon points="50,6 88,36 80,68 50,94 20,68 12,36" fill="url(#${uid}-bg)" stroke="url(#${uid}-edge)" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="50,6 74,48 50,74 26,48" fill="none" stroke="url(#${uid}-edge)" stroke-opacity="0.62" stroke-width="1.3"/>
        <line x1="50" y1="74" x2="50" y2="94" stroke="url(#${uid}-edge)" stroke-opacity="0.48" stroke-width="1.2"/>`;
    } else if (sides === 12) {
      shapes = `
        <polygon points="50,6 84,22 94,58 70,90 30,90 6,58 16,22" fill="url(#${uid}-bg)" stroke="url(#${uid}-edge)" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="50,26 73,42 64,69 36,69 27,42" fill="none" stroke="url(#${uid}-edge)" stroke-opacity="0.7" stroke-width="1.4"/>
        <line x1="50" y1="6" x2="50" y2="26" stroke="url(#${uid}-edge)" stroke-opacity="0.45" stroke-width="1.2"/>
        <line x1="94" y1="58" x2="73" y2="42" stroke="url(#${uid}-edge)" stroke-opacity="0.45" stroke-width="1.2"/>
        <line x1="6" y1="58" x2="27" y2="42" stroke="url(#${uid}-edge)" stroke-opacity="0.45" stroke-width="1.2"/>`;
    } else {
      shapes = `
        <polygon points="50,6 90,28 90,72 50,94 10,72 10,28" fill="url(#${uid}-bg)" stroke="url(#${uid}-edge)" stroke-width="2.3" stroke-linejoin="round"/>
        <polygon points="50,24 76,66 24,66" fill="none" stroke="url(#${uid}-edge)" stroke-opacity="0.75" stroke-width="1.4"/>
        <path d="M50,6 L50,24 M90,28 L76,66 M10,28 L24,66 M90,72 L76,66 M10,72 L24,66 M50,94 L76,66 M50,94 L24,66" fill="none" stroke="url(#${uid}-edge)" stroke-opacity="0.4" stroke-width="1.1"/>`;
    }
    return `
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-edge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${pal.a}"/>
            <stop offset="50%" stop-color="${pal.b}"/>
            <stop offset="100%" stop-color="${pal.c}"/>
          </linearGradient>
          <radialGradient id="${uid}-bg" cx="46%" cy="42%" r="62%">
            <stop offset="0%" stop-color="${pal.b}" stop-opacity="0.42"/>
            <stop offset="55%" stop-color="${pal.body}"/>
            <stop offset="100%" stop-color="#090e1f" stop-opacity="0.88"/>
          </radialGradient>
        </defs>
        ${shapes}
      </svg>`;
  }

  // ==================== 组合公式与结果计算 ====================

  function poolTotalCount(pool) {
    return DIE_TYPES.reduce((sum, sides) => sum + (pool[sides] || 0), 0);
  }

  function formatFormula(pool, mod) {
    const parts = [];
    for (const sides of [...DIE_TYPES].reverse()) {
      const cnt = pool[sides] || 0;
      if (!cnt) continue;
      if (sides === 100) parts.push(cnt === 1 ? 'D100' : `${cnt}D100`);
      else parts.push(cnt === 1 ? `1D${sides}` : `${cnt}D${sides}`);
    }
    if (parts.length === 0) return '—';
    let s = parts.join(' + ');
    if (mod > 0) s += ` + ${mod}`;
    else if (mod < 0) s += ` - ${Math.abs(mod)}`;
    return s;
  }

  function getPoolRange(pool, mod) {
    let min = mod;
    let max = mod;
    for (const sides of DIE_TYPES) {
      const cnt = pool[sides] || 0;
      min += cnt;
      max += cnt * sides;
    }
    return { min, max };
  }

  function executeRoll(pool, mod) {
    const items = [];
    let diceSum = 0;
    for (const sides of [...DIE_TYPES].reverse()) {
      const cnt = pool[sides] || 0;
      for (let i = 0; i < cnt; i += 1) {
        if (sides === 100) {
          const tensIdx = randInt(10);
          const unitsVal = randInt(10);
          const total = tensIdx === 0 && unitsVal === 0 ? 100 : tensIdx * 10 + unitsVal;
          items.push({
            sides: 100,
            value: total,
            tensLabel: String(tensIdx * 10).padStart(2, '0'),
            unitsLabel: String(unitsVal),
            isMax: total === 100,
            isMin: total === 1
          });
          diceSum += total;
        } else {
          const val = 1 + randInt(sides);
          items.push({
            sides,
            value: val,
            label: sides === 10 && val === 10 ? '0' : String(val),
            isMax: val === sides,
            isMin: val === 1
          });
          diceSum += val;
        }
      }
    }
    const { min, max } = getPoolRange(pool, mod);
    const total = diceSum + mod;
    const isCritMax = items.length > 0 && diceSum === max - mod;
    return { items, mod, total, min, max, isCritMax, formula: formatFormula(pool, mod) };
  }

  function buildVisualDiceSpecs(rollResult) {
    const specs = [];
    for (const item of rollResult.items) {
      if (specs.length >= MAX_VISUAL_SLOTS) break;
      if (item.sides === 100 && specs.length + 2 <= MAX_VISUAL_SLOTS) {
        specs.push({ meshKey: '10t', targetLabel: item.tensLabel, isMax: item.isMax });
        specs.push({ meshKey: '10u', targetLabel: item.unitsLabel, isMax: item.isMax });
      } else if (item.sides === 100) {
        specs.push({ meshKey: '10t', targetLabel: item.tensLabel, isMax: item.isMax });
      } else {
        specs.push({ meshKey: item.sides === 10 ? '10u' : String(item.sides), targetLabel: item.label, isMax: item.isMax });
      }
    }
    return specs;
  }

  function computeSlots(count, width, height) {
    const cols = count <= 3 ? count : Math.ceil(count / 2);
    const rows = count <= 3 ? 1 : 2;
    const cellW = width / cols;
    const cellH = height / rows;
    const slots = [];
    for (let i = 0; i < count; i += 1) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const itemsInRow = r === rows - 1 ? count - r * cols : cols;
      const rowOffset = (cols - itemsInRow) * cellW * 0.5;
      slots.push({
        x: rowOffset + c * cellW,
        y: (rows - 1 - r) * cellH,
        w: cellW,
        h: cellH
      });
    }
    return slots;
  }

  // 重力抛落 + 两次衰减弹跳曲线
  function bounceHeight(t) {
    if (t >= 1) return 0;
    if (t < 0.50) {
      const u = t / 0.50;
      return Math.sin(u * Math.PI) * 0.54;
    }
    if (t < 0.78) {
      const u = (t - 0.50) / 0.28;
      return Math.sin(u * Math.PI) * 0.21;
    }
    const u = (t - 0.78) / 0.22;
    return Math.sin(u * Math.PI) * 0.075;
  }

  // ==================== DOM 搭建与交互控制器 ====================

  function mountHoloDice() {
    if (document.getElementById('holo-dice-root')) return;

    const toolbox = window.SHYI_TOOLBOX;

    let muted = false;
    try {
      muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      muted = false;
    }

    const typeButtonsHtml = DIE_TYPES.map(
      (sides) =>
        `<button type="button" class="holo-dice-type-btn" data-die="${sides}" aria-label="添加 D${sides} 骰子">D${sides}</button>`
    ).join('');

    const presetsHtml = PRESETS.map(
      (p, idx) =>
        `<button type="button" class="holo-dice-preset-btn" data-preset="${idx}">${p.label}</button>`
    ).join('');

    const foilButtonsHtml = FOIL_ORDER.map(
      (id) =>
        `<button type="button" class="holo-dice-foil-btn" data-foil="${id}">${id[0].toUpperCase() + id.slice(1)}</button>`
    ).join('');

    const panelHtml = `
      <div class="holo-dice-panel" id="holo-dice-panel">
        <div class="holo-dice-panel-head">
          <span class="holo-dice-panel-sub">液态星云核 · 水晶骰</span>
          <span class="holo-dice-range-badge" id="holo-dice-drawer-range">1–20</span>
        </div>
        <button type="button" class="holo-dice-preview-btn" id="holo-dice-preview-btn" aria-label="一键投掷观览 3D 水晶骰">
          <canvas class="holo-dice-preview-canvas" id="holo-dice-preview-canvas"></canvas>
          <span class="holo-dice-preview-fallback" id="holo-dice-preview-fallback"></span>
        </button>
        <button type="button" class="holo-dice-roll-cta" id="holo-dice-open-roll-btn">一键投掷 / 观览</button>
        <div class="holo-dice-adv" id="holo-dice-adv">
          <button type="button" class="holo-dice-adv-toggle" id="holo-dice-adv-toggle" aria-expanded="false">
            <span>高级跑团模式</span>
            <span class="holo-dice-adv-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="holo-dice-adv-body">
            <div class="holo-dice-formula-bar">
              <span class="holo-dice-formula-text" id="holo-dice-drawer-formula">1D20</span>
              <button type="button" class="holo-dice-clear-btn" id="holo-dice-clear-btn">清空</button>
            </div>
            <div class="holo-dice-type-grid" role="group" aria-label="点击添加骰子">${typeButtonsHtml}</div>
            <div class="holo-dice-presets" role="group" aria-label="快捷组合">${presetsHtml}</div>
            <div class="holo-dice-mod-box">
              <div class="holo-dice-mod-head">
                <span>修正值 (-10 ~ +10)</span>
                <span class="holo-dice-mod-val" id="holo-dice-mod-val">+0</span>
              </div>
              <div class="holo-dice-mod-grid">
                <button type="button" class="holo-dice-mod-btn" data-mod="-5">-5</button>
                <button type="button" class="holo-dice-mod-btn" data-mod="-1">-1</button>
                <button type="button" class="holo-dice-mod-btn" data-mod="1">+1</button>
                <button type="button" class="holo-dice-mod-btn" data-mod="5">+5</button>
              </div>
            </div>
            <div class="holo-dice-drawer-history" id="holo-dice-drawer-history"></div>
          </div>
        </div>
      </div>
    `;

    if (toolbox) {
      toolbox.registerTab({
        id: 'dice',
        label: '星云水晶骰',
        order: 20,
        mount(panelEl) {
          panelEl.innerHTML = panelHtml;
        }
      });
    }

    const root = document.createElement('div');
    root.id = 'holo-dice-root';
    root.className = 'holo-dice-root';
    root.innerHTML = `
      <div class="holo-dice-modal" id="holo-dice-modal" role="dialog" aria-modal="true" aria-labelledby="holo-dice-total" data-foil="prism" aria-hidden="true">
        <div class="holo-dice-ambient-glow" aria-hidden="true"></div>
        <div class="holo-dice-top-actions">
          <button type="button" class="holo-dice-icon-btn" id="holo-dice-mute-btn" aria-label="切换玻璃落桌音效" title="静音 / 开启音效"></button>
          <button type="button" class="holo-dice-icon-btn holo-dice-close" id="holo-dice-close" aria-label="关闭骰子弹窗">&times;</button>
        </div>
        <div class="holo-dice-stage" id="holo-dice-stage" role="button" tabindex="0" aria-label="3D 液态星云水晶骰台，点击或按空格重投，拖动可 360 度旋转观察">
          <div class="holo-dice-ripple-layer" id="holo-dice-ripple-layer" aria-hidden="true"></div>
          <canvas class="holo-dice-canvas" id="holo-dice-canvas"></canvas>
          <div class="holo-dice-fallback-grid" id="holo-dice-fallback-grid"></div>
        </div>
        <div class="holo-dice-hud">
          <div class="holo-dice-result-panel">
            <span class="holo-dice-total" id="holo-dice-total">—</span>
            <span class="holo-dice-formula-summary" id="holo-dice-formula-summary">1D20 (1–20)</span>
          </div>
          <div class="holo-dice-breakdown" id="holo-dice-breakdown" aria-live="polite"></div>
          <div class="holo-dice-controls">
            <button type="button" class="holo-dice-btn holo-dice-btn--primary" id="holo-dice-reroll-btn">投掷 / 再投一次</button>
            <div class="holo-dice-foil-group" role="group" aria-label="骰子镀膜切换">${foilButtonsHtml}</div>
          </div>
          <div class="holo-dice-modal-presets" role="group" aria-label="切换组合">${presetsHtml}</div>
          <div class="holo-dice-history" id="holo-dice-history" aria-label="近期投掷记录"></div>
          <div class="holo-dice-tip">点击骰台或按空格重投<span class="holo-dice-tip-drag"> · 拖动自由旋转观察</span> · Esc 关闭</div>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    const panelWrap = document.getElementById('holo-dice-panel');
    const previewBtn = document.getElementById('holo-dice-preview-btn');
    const previewCanvas = document.getElementById('holo-dice-preview-canvas');
    const previewFallback = document.getElementById('holo-dice-preview-fallback');
    const advWrap = document.getElementById('holo-dice-adv');
    const advToggle = document.getElementById('holo-dice-adv-toggle');
    const drawerRange = document.getElementById('holo-dice-drawer-range');
    const drawerFormula = document.getElementById('holo-dice-drawer-formula');
    const drawerHistory = document.getElementById('holo-dice-drawer-history');
    const clearBtn = document.getElementById('holo-dice-clear-btn');
    const modValEl = document.getElementById('holo-dice-mod-val');
    const openRollBtn = document.getElementById('holo-dice-open-roll-btn');
    const modal = document.getElementById('holo-dice-modal');
    const muteBtn = document.getElementById('holo-dice-mute-btn');
    const closeBtn = document.getElementById('holo-dice-close');
    const stage = document.getElementById('holo-dice-stage');
    const rippleLayer = document.getElementById('holo-dice-ripple-layer');
    const canvas = document.getElementById('holo-dice-canvas');
    const fallbackGrid = document.getElementById('holo-dice-fallback-grid');
    const totalEl = document.getElementById('holo-dice-total');
    const formulaSummaryEl = document.getElementById('holo-dice-formula-summary');
    const breakdownEl = document.getElementById('holo-dice-breakdown');
    const rerollBtn = document.getElementById('holo-dice-reroll-btn');
    const historyEl = document.getElementById('holo-dice-history');
    const typeButtons = Array.from(document.querySelectorAll('.holo-dice-type-btn'));
    const presetButtons = Array.from(document.querySelectorAll('.holo-dice-preset-btn'));
    const modButtons = Array.from(document.querySelectorAll('.holo-dice-mod-btn'));
    const foilButtons = Array.from(root.querySelectorAll('.holo-dice-foil-btn'));

    function updateMuteUi() {
      muteBtn.classList.toggle('is-muted', muted);
      muteBtn.setAttribute('aria-pressed', String(muted));
      muteBtn.innerHTML = muted
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    }
    updateMuteUi();

    // 默认极简清爽单颗 D20（可在「高级跑团模式」一键切到 D100 / 100+ 组合）
    let pool = { 20: 1 };
    let modifier = 0;
    let currentFoil = 'prism';
    let foilWeights = [1, 0, 0];
    let targetWeights = [1, 0, 0];
    let modalOpen = false;
    let latestRoll = null;
    let visualDice = [];
    const history = [];

    // 引擎（弹窗与抽屉预览各自独立，懒创建 + 严格停帧）
    let mainEngine = null;
    let mainReady = false;
    let useFallback = false;

    let previewEngine = null;
    let previewReady = false;
    let previewFallbackMode = false;

    function initMainEngineIfNeeded() {
      if (mainReady) return;
      mainReady = true;
      mainEngine = createDiceEngine(canvas);
      if (!mainEngine) {
        useFallback = true;
        root.classList.add('is-fallback');
      }
    }

    function initPreviewEngineIfNeeded() {
      if (previewReady || !previewCanvas) return;
      previewReady = true;
      previewEngine = createDiceEngine(previewCanvas);
      if (!previewEngine) {
        previewFallbackMode = true;
        if (panelWrap) panelWrap.classList.add('is-fallback');
        if (previewFallback) {
          previewFallback.innerHTML = buildDieFacetSvg(20, currentFoil, 'holo-dice-prev-svg');
        }
      }
    }

    // ==================== UI 渲染 ====================

    function renderPoolUi() {
      const { min, max } = getPoolRange(pool, modifier);
      const formula = formatFormula(pool, modifier);
      if (drawerFormula) drawerFormula.textContent = formula;
      if (drawerRange) drawerRange.textContent = `${min}–${max}`;
      if (modValEl) modValEl.textContent = modifier >= 0 ? `+${modifier}` : String(modifier);
      typeButtons.forEach((btn) => {
        const sides = Number(btn.dataset.die);
        const cnt = pool[sides] || 0;
        btn.classList.toggle('has-count', cnt > 0);
        const existingBadge = btn.querySelector('.holo-dice-type-count');
        if (cnt > 0) {
          if (existingBadge) existingBadge.textContent = String(cnt);
          else {
            const b = document.createElement('span');
            b.className = 'holo-dice-type-count';
            b.textContent = String(cnt);
            btn.appendChild(b);
          }
        } else if (existingBadge) {
          existingBadge.remove();
        }
      });
    }

    function setFoil(foilId) {
      currentFoil = FOIL_WEIGHTS[foilId] ? foilId : 'prism';
      targetWeights = FOIL_WEIGHTS[currentFoil];
      modal.dataset.foil = currentFoil;
      foilButtons.forEach((btn) => {
        const active = btn.dataset.foil === currentFoil;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      if (previewFallbackMode && previewFallback) {
        previewFallback.innerHTML = buildDieFacetSvg(20, currentFoil, 'holo-dice-prev-svg');
      }
      if (useFallback && latestRoll) renderFallbackDice(latestRoll);
    }

    function renderFallbackDice(result) {
      fallbackGrid.innerHTML = result.items
        .slice(0, 6)
        .map((item, idx) => {
          const uid = `hd-fb-${idx}-${currentFoil}`;
          return `
            <div class="holo-dice-svg-die" title="D${item.sides}: ${item.value}">
              ${buildDieFacetSvg(item.sides, currentFoil, uid)}
              <span class="holo-dice-svg-val">${item.value}</span>
              <span class="holo-dice-svg-sub">D${item.sides}</span>
            </div>`;
        })
        .join('');
    }

    function renderResultReadout(result, rollingPhase) {
      if (!result) return;
      formulaSummaryEl.textContent = `${result.formula} (${result.min}–${result.max})`;
      totalEl.classList.toggle('is-rolling', rollingPhase);
      totalEl.classList.toggle('is-crit', !rollingPhase && result.isCritMax);
      stage.classList.toggle('is-crit', !rollingPhase && result.isCritMax);

      if (rollingPhase) {
        totalEl.textContent = '...';
        breakdownEl.innerHTML = '';
        return;
      }

      totalEl.textContent = String(result.total);
      totalEl.classList.remove('is-flash');
      void totalEl.offsetWidth;
      totalEl.classList.add('is-flash');
      setTimeout(() => totalEl.classList.remove('is-flash'), 260);

      const chips = result.items.map((item) => {
        const cls = item.isMax ? 'is-max' : item.isMin ? 'is-min' : '';
        const txt = item.sides === 100
          ? `${item.value} <small>D100</small>`
          : `${item.value} <small>D${item.sides}</small>`;
        return `<span class="holo-dice-chip ${cls}">${txt}</span>`;
      });
      if (result.mod !== 0) {
        chips.push(`<span class="holo-dice-chip">${result.mod > 0 ? '+' : ''}${result.mod} <small>修正</small></span>`);
      }
      breakdownEl.innerHTML = chips.join('');

      if (useFallback) renderFallbackDice(result);
    }

    function renderHistory() {
      historyEl.innerHTML = history
        .map((h) => `<span class="holo-dice-history-item">${h.formula} → ${h.total}</span>`)
        .join('');
      if (drawerHistory) {
        drawerHistory.innerHTML = history
          .slice(0, 3)
          .map((h) => `<span class="holo-dice-history-item">${h.formula}→${h.total}</span>`)
          .join('');
      }
    }

    function spawnRipple() {
      if (reducedMotionQuery.matches) return;
      const el = document.createElement('span');
      el.className = 'holo-dice-ripple';
      rippleLayer.appendChild(el);
      setTimeout(() => el.remove(), 760);
    }

    // ==================== 抽屉 3D 水晶预览循环（严格按可见态启停） ====================

    let previewRaf = 0;
    let previewStart = 0;
    let previewCoreQuat = [0, 0, 0, 1];

    function shouldRunPreview() {
      return Boolean(
        toolbox &&
        toolbox.isOpen() &&
        toolbox.getActiveTab() === 'dice' &&
        !modalOpen &&
        !document.hidden
      );
    }

    function stopPreviewLoop() {
      if (previewRaf) {
        cancelAnimationFrame(previewRaf);
        previewRaf = 0;
      }
    }

    function tickPreview(now) {
      previewRaf = 0;
      if (!shouldRunPreview()) return;
      initPreviewEngineIfNeeded();
      if (previewFallbackMode || !previewEngine) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(136 * dpr);
      const ph = Math.round(136 * dpr);
      if (previewCanvas.width !== pw || previewCanvas.height !== ph) {
        previewCanvas.width = pw;
        previewCanvas.height = ph;
      }
      if (!previewStart) previewStart = now;
      const t = (now - previewStart) / 1000;
      const musicPulse = toolbox ? toolbox.getMusicPulse(t).pulse : 0;

      // 平滑镀膜权重过渡
      for (let i = 0; i < 3; i += 1) {
        foilWeights[i] += (targetWeights[i] - foilWeights[i]) * 0.1;
      }

      const qOuter = quatMul(
        quatFromAxisAngle([1, 0, 0], Math.sin(t * 0.72) * 0.35 + 0.25),
        quatFromAxisAngle([0, 1, 0], t * (0.55 + musicPulse * 0.25))
      );
      previewCoreQuat = quatSlerp(previewCoreQuat, qOuter, 0.08);

      const gl = previewEngine.gl;
      gl.useProgram(previewEngine.program);
      gl.scissor(0, 0, pw, ph);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(previewEngine.uniforms.uFoilWeights, foilWeights[0], foilWeights[1], foilWeights[2]);
      gl.uniform1f(previewEngine.uniforms.uTime, t);
      gl.uniform1f(previewEngine.uniforms.uMusicPulse, musicPulse);

      const mesh = previewEngine.getMesh('20');
      const proj = perspectiveMat4((40 * Math.PI) / 180, 1, 0.5, 20);
      const model = quatToMat4(qOuter, 0.94, 0, Math.sin(t * 1.4) * 0.05, -3.55);
      previewEngine.drawDie(mesh, proj, model, quatToMat3(previewCoreQuat), 0, 0);

      previewRaf = requestAnimationFrame(tickPreview);
    }

    function syncPreviewLifecycle() {
      if (shouldRunPreview()) {
        if (!previewRaf) previewRaf = requestAnimationFrame(tickPreview);
      } else {
        stopPreviewLoop();
      }
    }

    if (toolbox) {
      toolbox.onChange(syncPreviewLifecycle);
    }

    // ==================== 弹窗主物理动画循环 ====================

    let rafId = 0;
    let lastFrameTime = 0;
    let animStartTime = 0;
    let rollStartTime = 0;
    const rollDurationMs = 1220;
    let isRolling = false;
    let bounce1Done = false;
    let bounce2Done = false;
    let landFlash = 0;
    let currentDpr = Math.min(window.devicePixelRatio || 1, 2);
    let slowFrames = 0;

    // 自由 360° 惯性拖拽旋转 + 滞后液态星云核
    const orbit = {
      pitch: 0,
      yaw: 0,
      targetPitch: 0,
      targetYaw: 0,
      pitchVel: 0,
      yawVel: 0
    };
    let coreQuat = [0, 0, 0, 1];
    let hoveringStage = false;
    let dragging = false;
    let dragMoved = false;
    let dragPointerId = null;
    let dragLastX = 0;
    let dragLastY = 0;
    let dragVelX = 0;
    let dragVelY = 0;

    function syncCanvasSize() {
      if (useFallback || !mainEngine) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const w = Math.max(1, Math.round(rect.width * currentDpr));
      const h = Math.max(1, Math.round(rect.height * currentDpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function startLoop() {
      if (!modalOpen || document.hidden || rafId) return;
      lastFrameTime = performance.now();
      if (!animStartTime) animStartTime = lastFrameTime;
      rafId = requestAnimationFrame(tick);
    }

    function triggerRoll() {
      if (poolTotalCount(pool) === 0) pool = { 20: 1 };
      latestRoll = executeRoll(pool, modifier);
      history.unshift({ formula: latestRoll.formula, total: latestRoll.total });
      if (history.length > 6) history.pop();

      const specs = buildVisualDiceSpecs(latestRoll);
      visualDice = specs.map((spec, idx) => {
        let targetQuat = [0, 0, 0, 1];
        if (!useFallback && mainEngine) {
          const mesh = mainEngine.getMesh(spec.meshKey);
          const match = mesh.faces.find((f) => f.label === spec.targetLabel) || mesh.faces[0];
          targetQuat = match.targetQuat;
        }
        const spinAxis = v3.norm([
          (randInt(100) / 100 - 0.5) * 1.4,
          (randInt(100) / 100 - 0.5) * 1.6 + 0.5,
          (randInt(100) / 100 - 0.5) * 1.1
        ]);
        return {
          ...spec,
          targetQuat,
          spinAxis,
          turns: (2.6 + randInt(14) / 10) * Math.PI * 2,
          delay: idx * 0.04
        };
      });

      orbit.pitch = 0;
      orbit.yaw = 0;
      orbit.pitchVel = 0;
      orbit.yawVel = 0;
      orbit.targetPitch = 0;
      orbit.targetYaw = 0;
      bounce1Done = false;
      bounce2Done = false;

      if (reducedMotionQuery.matches || useFallback) {
        isRolling = false;
        landFlash = 0.7;
        renderResultReadout(latestRoll, false);
        renderHistory();
      } else {
        isRolling = true;
        landFlash = 0;
        rollStartTime = performance.now();
        renderResultReadout(latestRoll, true);
      }
      startLoop();
    }

    function easeOutCubic(x) {
      return 1 - Math.pow(1 - x, 3);
    }

    function tick(now) {
      rafId = 0;
      if (!modalOpen || document.hidden) return;

      const rawDtMs = now - lastFrameTime;
      const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));
      lastFrameTime = now;

      if (!useFallback && rawDtMs > 28) {
        slowFrames += 1;
        if (slowFrames >= 8 && currentDpr > 1.0) {
          currentDpr = currentDpr > 1.35 ? 1.25 : 1.0;
          slowFrames = 0;
          syncCanvasSize();
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
      }

      const elapsed = (now - animStartTime) / 1000;
      const musicPulse = toolbox ? toolbox.getMusicPulse(elapsed).pulse : 0;

      // 三镀膜权重平滑插值
      const lerpAlpha = 1 - Math.exp(-dt * 6.5);
      for (let i = 0; i < 3; i += 1) {
        foilWeights[i] += (targetWeights[i] - foilWeights[i]) * lerpAlpha;
      }

      let rollProgress = 1;
      if (isRolling) {
        rollProgress = Math.min(1, (now - rollStartTime) / rollDurationMs);
        if (!bounce1Done && rollProgress >= 0.50) {
          bounce1Done = true;
          spawnRipple();
          playGlassClink(0.95, muted);
        }
        if (!bounce2Done && rollProgress >= 0.78) {
          bounce2Done = true;
          spawnRipple();
          playGlassClink(0.52, muted);
        }
        if (rollProgress >= 1) {
          isRolling = false;
          landFlash = 1.0;
          spawnRipple();
          playGlassClink(0.32, muted);
          renderResultReadout(latestRoll, false);
          renderHistory();
        }
      }

      landFlash = Math.max(0, landFlash - dt * 1.45);

      // 拖拽惯性滑行 + 悬停阻尼呼吸
      if (!dragging) {
        if (Math.abs(dragVelX) > 0.01 || Math.abs(dragVelY) > 0.01) {
          orbit.targetYaw += dragVelX * dt;
          orbit.targetPitch += dragVelY * dt;
          dragVelX *= Math.exp(-dt * 4.5);
          dragVelY *= Math.exp(-dt * 4.5);
        } else if (!hoveringStage) {
          if (reducedMotionQuery.matches) {
            orbit.targetPitch *= Math.exp(-dt * 6);
            orbit.targetYaw *= Math.exp(-dt * 6);
          } else {
            const targetBreathX = Math.sin(elapsed * 1.05) * 0.11 + Math.sin(elapsed * 0.5) * 0.04;
            const targetBreathY = Math.cos(elapsed * 0.82) * 0.15 + Math.sin(elapsed * 0.39) * 0.05;
            orbit.targetPitch += (targetBreathX - orbit.targetPitch) * (1 - Math.exp(-dt * 2.2));
            orbit.targetYaw += (targetBreathY - orbit.targetYaw) * (1 - Math.exp(-dt * 2.2));
          }
        }
      }

      const stiffness = dragging ? 340 : 140;
      const damping = dragging ? 28 : 16;
      orbit.pitchVel += ((orbit.targetPitch - orbit.pitch) * stiffness - orbit.pitchVel * damping) * dt;
      orbit.yawVel += ((orbit.targetYaw - orbit.yaw) * stiffness - orbit.yawVel * damping) * dt;
      orbit.pitch += orbit.pitchVel * dt;
      orbit.yaw += orbit.yawVel * dt;

      if (!useFallback && mainEngine) {
        const gl = mainEngine.gl;
        gl.useProgram(mainEngine.program);
        gl.scissor(0, 0, canvas.width, canvas.height);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.uniform3f(mainEngine.uniforms.uFoilWeights, foilWeights[0], foilWeights[1], foilWeights[2]);
        gl.uniform1f(mainEngine.uniforms.uTime, elapsed);
        gl.uniform1f(mainEngine.uniforms.uMusicPulse, musicPulse);

        const count = visualDice.length;
        if (count > 0) {
          const slots = computeSlots(count, canvas.width, canvas.height);
          const qHover = quatMul(
            quatFromAxisAngle([1, 0, 0], orbit.pitch),
            quatFromAxisAngle([0, 1, 0], orbit.yaw)
          );

          // 液态星云核独立慢速惯性滞后跟随（晃动骰子时内部星云慢半拍翻涌）
          coreQuat = quatSlerp(coreQuat, qHover, 1 - Math.exp(-dt * 3.8));

          for (let i = 0; i < count; i += 1) {
            const die = visualDice[i];
            const slot = slots[i];
            const mesh = mainEngine.getMesh(die.meshKey);

            const localT = isRolling
              ? Math.max(0, Math.min(1, (rollProgress - die.delay) / (1 - die.delay * 0.5)))
              : 1;
            const eased = easeOutCubic(localT);
            const remain = 1 - eased;

            const qSpin = quatFromAxisAngle(die.spinAxis, remain * die.turns);
            const qLanded = quatMul(qHover, die.targetQuat);
            const qPose = localT >= 1 ? qLanded : quatNorm(quatMul(qSpin, qLanded));

            // 给每颗骰子的液态星云加一点独立偏移相位 + 落定旋转滞后
            const dieCoreQuat = quatNorm(quatMul(
              quatFromAxisAngle([0, 1, 0], i * 0.9 + remain * die.turns * 0.35),
              coreQuat
            ));

            const hopY = isRolling ? bounceHeight(localT) : 0;
            const popScale = count === 1 ? 1.05 : (count === 2 ? 0.98 : 0.92);
            const scaleBoost = !isRolling && die.isMax ? 1 + Math.sin(elapsed * 3) * 0.025 : 1;
            const model = quatToMat4(qPose, popScale * scaleBoost, 0, hopY, -3.55);

            const aspect = Math.max(0.25, slot.w / Math.max(1, slot.h));
            const proj = perspectiveMat4((42 * Math.PI) / 180, aspect, 0.5, 20);

            gl.viewport(Math.floor(slot.x), Math.floor(slot.y), Math.ceil(slot.w), Math.ceil(slot.h));
            gl.scissor(Math.floor(slot.x), Math.floor(slot.y), Math.ceil(slot.w), Math.ceil(slot.h));
            mainEngine.drawDie(
              mesh,
              proj,
              model,
              quatToMat3(dieCoreQuat),
              !isRolling && die.isMax ? 0.85 : 0.0,
              landFlash
            );
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    }

    function openModalWithRoll() {
      getAudioCtx(); // 用户手势内提前唤醒 Web Audio
      initMainEngineIfNeeded();
      if (toolbox) toolbox.close();
      modalOpen = true;
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      stopPreviewLoop();
      syncCanvasSize();
      setFoil(currentFoil);
      triggerRoll();
      stage.focus({ preventScroll: true });
      requestAnimationFrame(() => { if (modalOpen) stage.focus({ preventScroll: true }); });
      setTimeout(() => { if (modalOpen) stage.focus({ preventScroll: true }); }, 60);
    }

    function closeModal() {
      if (!modalOpen) return;
      modalOpen = false;
      isRolling = false;
      hoveringStage = false;
      dragging = false;
      dragVelX = 0;
      dragVelY = 0;
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      stopLoop();
      if (toolbox) toolbox.focusEar();
      syncPreviewLifecycle();
    }

    // ==================== 事件绑定 ====================

    if (advToggle && advWrap) {
      advToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const opening = !advWrap.classList.contains('is-open');
        advWrap.classList.toggle('is-open', opening);
        advToggle.setAttribute('aria-expanded', String(opening));
      });
    }

    typeButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sides = Number(btn.dataset.die);
        if (poolTotalCount(pool) >= MAX_POOL_DICE) return;
        pool[sides] = (pool[sides] || 0) + 1;
        renderPoolUi();
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pool = {};
        modifier = 0;
        renderPoolUi();
      });
    }

    modButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const delta = Number(btn.dataset.mod);
        modifier = Math.max(MIN_MOD, Math.min(MAX_MOD, modifier + delta));
        renderPoolUi();
      });
    });

    presetButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = PRESETS[Number(btn.dataset.preset)];
        if (!p) return;
        pool = { ...p.pool };
        modifier = p.mod;
        renderPoolUi();
        if (modalOpen) triggerRoll();
      });
    });

    if (previewBtn) {
      previewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openModalWithRoll();
      });
    }
    if (openRollBtn) {
      openRollBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openModalWithRoll();
      });
    }

    rerollBtn.addEventListener('click', () => {
      getAudioCtx();
      triggerRoll();
    });

    muteBtn.addEventListener('click', () => {
      muted = !muted;
      try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        // Ignore
      }
      updateMuteUi();
      if (!muted) {
        getAudioCtx();
        playGlassClink(0.55, false);
      }
    });

    closeBtn.addEventListener('click', closeModal);
    let diceBackdropDown = false;
    let diceSuppressClickUntil = 0;
    modal.addEventListener('pointerdown', (e) => {
      diceBackdropDown = e.target === modal;
    });
    modal.addEventListener('click', (e) => {
      if (e.target !== modal || performance.now() < diceSuppressClickUntil) {
        diceBackdropDown = false;
        return;
      }
      if (diceBackdropDown) {
        diceBackdropDown = false;
        closeModal();
      }
    });
    foilButtons.forEach((btn) => {
      btn.addEventListener('click', () => setFoil(btn.dataset.foil));
    });

    // 悬停微动 & 360° 惯性拖拽旋转
    stage.addEventListener('pointermove', (e) => {
      if (!modalOpen || dragging || e.pointerType === 'touch') return;
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      hoveringStage = true;
      orbit.targetYaw = Math.max(-1, Math.min(1, nx)) * 0.45;
      orbit.targetPitch = Math.max(-1, Math.min(1, ny)) * 0.36;
    });

    stage.addEventListener('pointerleave', () => {
      hoveringStage = false;
    });

    stage.addEventListener('pointerdown', (e) => {
      if (!modalOpen || e.button === 2) return;
      getAudioCtx();
      dragging = true;
      dragMoved = false;
      dragPointerId = e.pointerId;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      dragVelX = 0;
      dragVelY = 0;
      try { stage.setPointerCapture(dragPointerId); } catch {}
    });

    stage.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== dragPointerId) return;
      const dx = e.clientX - dragLastX;
      const dy = e.clientY - dragLastY;
      if (Math.hypot(dx, dy) > 3) dragMoved = true;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      // 允许 360° 自由拖拽观察（仅轻微限制俯仰角防翻车）
      const dYaw = dx * 0.012;
      const dPitch = dy * 0.012;
      orbit.targetYaw += dYaw;
      orbit.targetPitch = Math.max(-2.6, Math.min(2.6, orbit.targetPitch + dPitch));
      dragVelX = dragVelX * 0.5 + (dYaw * 60) * 0.5;
      dragVelY = dragVelY * 0.5 + (dPitch * 60) * 0.5;
    });

    function endStageDrag(e) {
      if (!dragging || (e.pointerId !== undefined && e.pointerId !== dragPointerId)) return;
      dragging = false;
      diceSuppressClickUntil = performance.now() + 340;
      diceBackdropDown = false;
      try { stage.releasePointerCapture(dragPointerId); } catch {}
      dragPointerId = null;
      if (!dragMoved) triggerRoll();
    }

    stage.addEventListener('pointerup', endStageDrag);
    stage.addEventListener('pointercancel', endStageDrag);

    // 捕获键盘事件（阻止 Space 误触背景音乐播放/暂停）
    document.addEventListener(
      'keydown',
      (e) => {
        if (!modalOpen) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeModal();
          return;
        }
        if (e.key === 'Enter' || e.code === 'Space') {
          const active = document.activeElement;
          const onButton = active instanceof Element && active !== stage && active.closest('button');
          if (onButton) return;
          e.preventDefault();
          e.stopPropagation();
          getAudioCtx();
          triggerRoll();
        }
      },
      true
    );

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
        stopPreviewLoop();
      } else {
        if (modalOpen) startLoop();
        else syncPreviewLifecycle();
      }
    });

    window.addEventListener('resize', () => {
      if (modalOpen) syncCanvasSize();
    }, { passive: true });

    renderPoolUi();
    setFoil(currentFoil);
    syncPreviewLifecycle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHoloDice);
  } else {
    mountHoloDice();
  }
})();
