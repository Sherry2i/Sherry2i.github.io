/* 右侧抽拉式全息炫彩 3D 骰子组件 — 纯原生 WebGL 多面体水晶渲染引擎（零重型依赖）
 * - 置于右下角全息扑克抽屉正上方，支持 D4 / D6 / D8 / D10 / D12 / D20 / D100（百分双骰）
 * - 支持多骰自由组合（如 D100 + 2D20 + 2D6、6D20 等轻松突破 100+ 点数）+ 可选修正值
 * - 共享与全息扑克一致的光学着色模型（Prism / Aurora / Gold、微镜闪粉、菲涅尔边缘、棱线倒角）
 */
(() => {
  const DIE_TYPES = [4, 6, 8, 10, 12, 20, 100];
  const FOIL_INDEX = { prism: 0, aurora: 1, gold: 2 };
  const FOIL_ORDER = ['prism', 'aurora', 'gold'];
  const MAX_POOL_DICE = 12;
  const MAX_VISUAL_SLOTS = 6;
  const MAX_MOD = 100;
  const MIN_MOD = -20;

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
      return quatNorm([
        ax + (bx - ax) * t,
        ay + (by - ay) * t,
        az + (bz - az) * t,
        aw + (bw - aw) * t
      ]);
    }
    const theta0 = Math.acos(Math.max(-1, Math.min(1, dot)));
    const theta = theta0 * t;
    const sinTheta = Math.sin(theta);
    const sinTheta0 = Math.sin(theta0);
    const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
    const s1 = sinTheta / sinTheta0;
    return [s0 * ax + s1 * bx, s0 * ay + s1 * by, s0 * az + s1 * bz, s0 * aw + s1 * bw];
  }

  // 由正交行向量 [row0, row1, row2] 生成将模型面旋转至相机正前方 (+Z) 且数字朝上 (+Y) 的四元数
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

  // ==================== 精确多面体几何构建 ====================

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

    // 统一将外接球半径归一化到 1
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

      // 构建正交面局部基 [right, up, normal]
      let upHint = Math.abs(normal[1]) > 0.9 ? [0, 0, -Math.sign(normal[1])] : [0, 1, 0];
      if (options.customUp) upHint = options.customUp(verts, centroid, normal, faceIdx);
      let right = v3.norm(v3.cross(upHint, normal));
      let up = v3.norm(v3.cross(normal, right));

      // 将多边形顶点投影到二维切平面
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

      // 在 RGB 图集中绘制：B 通道 = 精确多边形棱线高光边框，G 通道 = 数字内凹阴影，R 通道 = 数字高亮遮罩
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

      // 棱线倒角光晕（写入 B 通道）
      drawPoly(1.0, 'rgba(0, 0, 255, 0.95)', 12);
      drawPoly(0.91, 'rgba(0, 0, 140, 0.55)', 3);

      // 清晰高对比度数字（R 通道高亮 + G 通道微凹阴影）
      const label = String(labels[faceIdx]);
      const fontSize = Math.round(cellPx * (options.fontScale || (label.length >= 2 ? 0.25 : 0.34)));
      const textOffsetY = cellPx * (options.textOffsetY || 0);

      actx.save();
      actx.textAlign = 'center';
      actx.textBaseline = 'middle';
      actx.font = `700 ${fontSize}px "Poppins", "Segoe UI", sans-serif`;

      // G 通道：凹陷暗边
      actx.fillStyle = 'rgb(0, 235, 0)';
      actx.strokeStyle = 'rgb(0, 255, 0)';
      actx.lineWidth = 7;
      actx.lineJoin = 'round';
      actx.strokeText(label, cellCx, cellCy + textOffsetY + 2);
      actx.fillText(label, cellCx, cellCy + textOffsetY + 2);

      // R 通道：清晰数字墨迹（同时保留 B 为 0 以避免边缘光晕糊掉数字）
      actx.fillStyle = 'rgb(255, 0, 0)';
      actx.fillText(label, cellCx, cellCy + textOffsetY);

      // 为 6 和 9 添加底线点缀避免倒置混淆
      if (label === '6' || label === '9') {
        const barW = fontSize * 0.44;
        const barH = Math.max(4, Math.round(fontSize * 0.08));
        const barY = cellCy + textOffsetY + fontSize * 0.45;
        actx.fillStyle = 'rgb(0, 255, 0)';
        actx.fillRect(cellCx - barW / 2 - 2, barY, barW + 4, barH + 3);
        actx.fillStyle = 'rgb(255, 0, 0)';
        actx.fillRect(cellCx - barW / 2, barY, barW, barH);
      }
      actx.restore();

      // 扇形三角剖分 + 写入 Vertex Buffer（注意图集 Y 翻转）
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
    const V = [
      [1, 1, 1],
      [1, -1, -1],
      [-1, 1, -1],
      [-1, -1, 1]
    ];
    const faces = [
      [V[0], V[1], V[2]],
      [V[0], V[3], V[1]],
      [V[0], V[2], V[3]],
      [V[1], V[3], V[2]]
    ];
    return buildPolyhedron(faces, ['1', '2', '3', '4'], {
      atlasCols: 2,
      cellPx: 256,
      fontScale: 0.30,
      textOffsetY: 0.08
    });
  }

  function makeD6() {
    const V = [
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]
    ];
    const faces = [
      [V[0], V[1], V[2], V[3]], // 1
      [V[1], V[5], V[6], V[2]], // 2
      [V[3], V[2], V[6], V[7]], // 3
      [V[4], V[5], V[1], V[0]], // 4
      [V[4], V[0], V[3], V[7]], // 5
      [V[5], V[4], V[7], V[6]]  // 6
    ];
    return buildPolyhedron(faces, ['1', '2', '3', '4', '5', '6'], {
      atlasCols: 3,
      cellPx: 256,
      fontScale: 0.36
    });
  }

  function makeD8() {
    const px = [1, 0, 0], nx = [-1, 0, 0];
    const py = [0, 1, 0], ny = [0, -1, 0];
    const pz = [0, 0, 1], nz = [0, 0, -1];
    const faces = [
      [pz, px, py], [px, nz, py], [nz, nx, py], [nx, pz, py],
      [px, pz, ny], [nz, px, ny], [nx, nz, ny], [pz, nx, ny]
    ];
    return buildPolyhedron(faces, ['1', '2', '3', '4', '5', '6', '7', '8'], {
      atlasCols: 4,
      cellPx: 256,
      fontScale: 0.28,
      textOffsetY: 0.06
    });
  }

  function makeD10(isTens = false) {
    // 精确共面五方偏方面体：h = tan²(18°) = (1 - cos36°) / (1 + cos36°)
    const h = 0.1055728;
    const T = [0, 1, 0];
    const B = [0, -1, 0];
    const upper = [];
    const lower = [];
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
      customUp: (verts, centroid, normal) => {
        const apex = verts[0];
        const dir = v3.sub(apex, centroid);
        if (centroid[1] > 0) return v3.norm(dir);
        return v3.norm(v3.scale(dir, -1));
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
    // 使用正二十面体的严格对偶构造正十二面体（零手动顶点索引误差）
    const { verts: icoV, tris: icoT } = makeIcoRaw();
    const triCenters = icoT.map(([a, b, c]) =>
      v3.norm(v3.add(v3.add(icoV[a], icoV[b]), icoV[c]))
    );
    const faces = icoV.map((n, vi) => {
      const adjacent = [];
      icoT.forEach((t, ti) => {
        if (t.includes(vi)) adjacent.push(triCenters[ti]);
      });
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
    const labels = Array.from({ length: 12 }, (_, i) => String(i + 1));
    return buildPolyhedron(faces, labels, {
      atlasCols: 4,
      cellPx: 224,
      fontScale: 0.30
    });
  }

  function makeD20() {
    const { verts, tris } = makeIcoRaw();
    const faces = tris.map(([a, b, c]) => [verts[a], verts[b], verts[c]]);
    const labels = Array.from({ length: 20 }, (_, i) => String(i + 1));
    return buildPolyhedron(faces, labels, {
      atlasCols: 5,
      cellPx: 204,
      fontScale: 0.25,
      textOffsetY: 0.05
    });
  }

  // ==================== 原生 WebGL 统一全息水晶骰子着色器 ====================

  const DICE_VERT = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    attribute vec2 aLocalUv;

    uniform mat4 uProj;
    uniform mat4 uModel;

    varying vec3 vWorldNorm;
    varying vec3 vLocalPos;
    varying vec2 vUv;
    varying vec2 vLocalUv;

    void main() {
      vec4 worldPos = uModel * vec4(aPos, 1.0);
      vWorldNorm = normalize(mat3(uModel) * aNorm);
      vLocalPos = aPos;
      vUv = aUv;
      vLocalUv = aLocalUv;
      gl_Position = uProj * worldPos;
    }
  `;

  const DICE_FRAG = `
    precision highp float;

    varying vec3 vWorldNorm;
    varying vec3 vLocalPos;
    varying vec2 vUv;
    varying vec2 vLocalUv;

    uniform sampler2D uAtlas;
    uniform float uFoilMode;
    uniform float uTime;
    uniform float uCritBoost;
    uniform float uIsBack;

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    vec3 foilPalette(float t, float mode) {
      if (mode < 0.5) {
        return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }
      if (mode < 1.5) {
        float s = 0.5 + 0.5 * sin(6.28318 * t);
        vec3 cyan = vec3(0.18, 0.88, 0.78);
        vec3 violet = vec3(0.56, 0.42, 1.00);
        vec3 pink = vec3(0.96, 0.44, 0.78);
        return s < 0.5
          ? mix(cyan, violet, s * 2.0)
          : mix(violet, pink, (s - 0.5) * 2.0);
      }
      float g = 0.5 + 0.5 * cos(6.28318 * t);
      vec3 deepBronze = vec3(0.38, 0.23, 0.06);
      vec3 richGold = vec3(0.88, 0.66, 0.21);
      vec3 paleGold = vec3(1.00, 0.94, 0.72);
      return g < 0.55
        ? mix(deepBronze, richGold, g / 0.55)
        : mix(richGold, paleGold, (g - 0.55) / 0.45);
    }

    void main() {
      // 背面内壁渲染时翻转法线朝内，形成真实透光晶体折射层次
      vec3 rawN = normalize(vWorldNorm);
      vec3 N = uIsBack > 0.5 ? -rawN : rawN;
      vec3 V = vec3(0.0, 0.0, 1.0);
      vec3 L1 = normalize(vec3(0.45, 0.62, 0.85));
      vec3 L2 = normalize(vec3(-0.68, -0.35, 0.45));
      vec3 H = normalize(L1 + V);

      vec3 atlas = texture2D(uAtlas, vUv).rgb;
      float numMask = smoothstep(0.32, 0.76, atlas.r);
      float engraveShadow = smoothstep(0.18, 0.75, atlas.g) * (1.0 - numMask);
      float edgeGlow = smoothstep(0.12, 0.88, atlas.b);

      float ndotl = max(dot(N, L1), 0.0);
      float ndotl2 = max(dot(N, L2), 0.0);
      float ndotv = max(dot(N, V), 0.0);
      float fresnel = pow(1.0 - ndotv, 2.2);

      // 通透琉璃/水晶底色（按镀膜预设轻度着色）
      vec3 bodyBase = uFoilMode > 1.5
        ? vec3(0.24, 0.16, 0.06)
        : (uFoilMode > 0.5 ? vec3(0.08, 0.18, 0.28) : vec3(0.12, 0.14, 0.34));
      vec3 bodyLit = bodyBase * (0.68 + 0.82 * ndotl + 0.32 * ndotl2);

      // 衍射扫光带（底噪克制在 ~12%，仅光带扫过处绚丽反光）
      float bandCoord = dot(rawN.xy, vec2(0.85, 0.62)) + dot(vLocalPos.xy, vec2(0.32, -0.28));
      float sweep = smoothstep(0.48, 0.0, abs(bandCoord - sin(uTime * 0.65) * 0.12));
      float sheenStrength = 0.12 + 0.88 * sweep;
      float huePhase = dot(N, H) * 1.15 + dot(vLocalPos, vec3(0.42, 0.35, -0.28)) + uTime * 0.04;
      vec3 foilCol = foilPalette(huePhase, uFoilMode);

      // 悬浮微镜闪粉（透光树脂内部星点）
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
        vec3 jitter = vec3(
          (hash21(gCell + 41.0) - 0.5) * 0.9,
          (hash21(gCell + 53.0) - 0.5) * 0.9,
          0.85
        );
        vec3 microN = normalize(N + jitter * 0.65);
        float gSpec = pow(max(dot(microN, H), 0.0), 240.0);
        sparkTint = mix(foilPalette(hash21(gCell + 71.0), uFoilMode), vec3(1.0), 0.48);
        sparkVal = gDisc * gSpec * 4.5 * (1.0 - numMask);
      }

      if (uIsBack > 0.5) {
        // ===== Pass 1：晶体内部背壁（半透明透出背面棱线与极淡数字剪影） =====
        vec3 innerCol = bodyBase * (0.48 + 0.52 * ndotl2)
          + foilCol * (0.20 + 0.24 * sheenStrength + fresnel * 0.28)
          + mix(foilCol, vec3(1.0), 0.35) * edgeGlow * 0.68
          + sparkTint * sparkVal * 0.52;
        innerCol = mix(innerCol, mix(foilCol, vec3(0.95), 0.55), numMask * 0.28);
        float innerAlpha = clamp(
          0.16 + fresnel * 0.16 + edgeGlow * 0.36 + numMask * 0.18 + min(sparkVal, 1.0) * 0.25,
          0.0,
          0.56
        );
        vec3 outInner = clamp(innerCol, 0.0, 1.0);
        gl_FragColor = vec4(outInner * innerAlpha, innerAlpha);
        return;
      }

      // ===== Pass 2：晶体外部前壁（中央通透可见内部背棱，边缘厚重玻璃高光，数字清晰不透明） =====
      vec3 col = bodyLit + foilCol * sheenStrength * (0.26 + 0.32 * ndotl);

      // 柔和镜面高光与菲涅尔玻璃折射边
      float spec = pow(max(dot(N, H), 0.0), 34.0);
      col += mix(vec3(1.0), foilCol, 0.42) * spec * 0.72;
      col += foilCol * fresnel * (0.58 + 0.36 * sheenStrength);
      col += sparkTint * sparkVal;

      // 精确多边形棱线金属倒角光
      vec3 rimCol = mix(foilCol, vec3(1.0, 0.97, 0.90), 0.42);
      col += rimCol * edgeGlow * (0.48 + 0.62 * sheenStrength + uCritBoost * 0.45) * (1.0 - numMask);

      // 暴击最大值外光晕
      if (uCritBoost > 0.01) {
        col += vec3(1.0, 0.88, 0.45) * (fresnel * 0.55 + edgeGlow * 0.35) * uCritBoost;
      }

      // 高对比度铭刻数字
      col *= (1.0 - engraveShadow * 0.68);
      vec3 inkColor = uFoilMode > 1.5
        ? vec3(1.0, 0.95, 0.78)
        : vec3(0.98, 0.99, 1.0);
      vec3 inkLit = mix(inkColor, foilCol, 0.12) * (0.90 + 0.18 * ndotl + 0.14 * uCritBoost);
      col = mix(col, inkLit, numMask);

      // 前壁半透明 Alpha：面中心通透（~0.34），菲涅尔边缘/棱线/高光更实，数字完全不透明（1.0）
      float glassAlpha = clamp(
        0.30 + fresnel * 0.46 + edgeGlow * 0.52 + spec * 0.42 + min(sparkVal, 1.0) * 0.55 + engraveShadow * 0.38,
        0.26,
        0.95
      );
      float finalAlpha = mix(glassAlpha, 1.0, numMask);
      vec3 outCol = clamp(col, 0.0, 1.0);
      gl_FragColor = vec4(outCol * finalAlpha, finalAlpha);
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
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
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  function createMeshGpu(gl, geom) {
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

    return { posBuf, normBuf, uvBuf, localUvBuf, tex, vertexCount: geom.vertexCount, faces: geom.faces };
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
      min += cnt * 1;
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
          const tensIdx = randInt(10); // 0..9 -> 00..90
          const unitsVal = randInt(10); // 0..9 -> 0..9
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

  // 将结果条目映射为最多 6 个实时 WebGL 3D 骰子视觉槽位
  function buildVisualDiceSpecs(rollResult) {
    const specs = [];
    for (const item of rollResult.items) {
      if (specs.length >= MAX_VISUAL_SLOTS) break;
      if (item.sides === 100 && specs.length + 2 <= MAX_VISUAL_SLOTS) {
        specs.push({
          meshKey: '10t',
          targetLabel: item.tensLabel,
          isMax: item.isMax
        });
        specs.push({
          meshKey: '10u',
          targetLabel: item.unitsLabel,
          isMax: item.isMax
        });
      } else if (item.sides === 100) {
        specs.push({
          meshKey: '10t',
          targetLabel: item.tensLabel,
          isMax: item.isMax
        });
      } else {
        specs.push({
          meshKey: item.sides === 10 ? '10u' : String(item.sides),
          targetLabel: item.label,
          isMax: item.isMax
        });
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
        y: (rows - 1 - r) * cellH, // WebGL viewport 原点在左下角
        w: cellW,
        h: cellH
      });
    }
    return slots;
  }

  // ==================== DOM 搭建与交互控制器 ====================

  function mountHoloDice() {
    if (document.getElementById('holo-dice-root')) return;

    const root = document.createElement('div');
    root.id = 'holo-dice-root';
    root.className = 'holo-dice-root';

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

    root.innerHTML = `
      <aside class="holo-dice-dock" id="holo-dice-dock" aria-label="全息多面体骰子">
        <button
          type="button"
          class="holo-dice-ear"
          id="holo-dice-ear"
          aria-expanded="false"
          aria-controls="holo-dice-drawer"
          aria-label="展开或收起全息骰子"
          data-cursor-type="TIP"
          data-cursor-tip="全息骰子"
        >
          <svg class="holo-dice-ear-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polygon points="12 2.5 20.5 7.5 20.5 16.5 12 21.5 3.5 16.5 3.5 7.5"></polygon>
            <polygon points="12 6.8 16.8 14.5 7.2 14.5"></polygon>
            <path d="M12 2.5V6.8M20.5 7.5L16.8 14.5M3.5 7.5L7.2 14.5M12 21.5L16.8 14.5M12 21.5L7.2 14.5" opacity="0.72"></path>
          </svg>
        </button>
        <div class="holo-dice-drawer" id="holo-dice-drawer" aria-hidden="true">
          <div class="holo-dice-drawer-header">
            <span class="holo-dice-drawer-title">炫彩骰匣</span>
            <span class="holo-dice-range-badge" id="holo-dice-drawer-range">1–100</span>
          </div>
          <div class="holo-dice-formula-bar">
            <span class="holo-dice-formula-text" id="holo-dice-drawer-formula">D100</span>
            <button type="button" class="holo-dice-clear-btn" id="holo-dice-clear-btn">清空</button>
          </div>
          <div class="holo-dice-type-grid" role="group" aria-label="点击添加骰子">${typeButtonsHtml}</div>
          <div class="holo-dice-presets" role="group" aria-label="快捷组合">${presetsHtml}</div>
          <div class="holo-dice-mod-row">
            <span>修正值</span>
            <div class="holo-dice-mod-controls">
              <button type="button" class="holo-dice-mod-btn" data-mod="-10">-10</button>
              <button type="button" class="holo-dice-mod-btn" data-mod="-1">-</button>
              <span class="holo-dice-mod-val" id="holo-dice-mod-val">+0</span>
              <button type="button" class="holo-dice-mod-btn" data-mod="1">+</button>
              <button type="button" class="holo-dice-mod-btn" data-mod="10">+10</button>
            </div>
          </div>
          <button type="button" class="holo-dice-roll-cta" id="holo-dice-open-roll-btn">立即投掷</button>
        </div>
      </aside>

      <div class="holo-dice-modal" id="holo-dice-modal" role="dialog" aria-modal="true" aria-labelledby="holo-dice-total" data-foil="prism" aria-hidden="true">
        <div class="holo-dice-ambient-glow" aria-hidden="true"></div>
        <button type="button" class="holo-dice-close" id="holo-dice-close" aria-label="关闭骰子弹窗">&times;</button>
        <div class="holo-dice-stage" id="holo-dice-stage" role="button" tabindex="0" aria-label="3D 全息骰台，点击或按空格重投，拖动可旋转观察">
          <canvas class="holo-dice-canvas" id="holo-dice-canvas"></canvas>
          <div class="holo-dice-fallback-grid" id="holo-dice-fallback-grid"></div>
        </div>
        <div class="holo-dice-hud">
          <div class="holo-dice-result-panel">
            <span class="holo-dice-total" id="holo-dice-total">—</span>
            <span class="holo-dice-formula-summary" id="holo-dice-formula-summary">D100 (1–100)</span>
          </div>
          <div class="holo-dice-breakdown" id="holo-dice-breakdown" aria-live="polite"></div>
          <div class="holo-dice-controls">
            <button type="button" class="holo-dice-btn holo-dice-btn--primary" id="holo-dice-reroll-btn">再投一次</button>
            <div class="holo-dice-foil-group" role="group" aria-label="骰子镀膜切换">${foilButtonsHtml}</div>
          </div>
          <div class="holo-dice-modal-presets" role="group" aria-label="切换组合">${presetsHtml}</div>
          <div class="holo-dice-history" id="holo-dice-history" aria-label="近期投掷记录"></div>
          <div class="holo-dice-tip">点击骰台或按空格重投 · 拖动自由旋转观察 · Esc 关闭</div>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    const dock = document.getElementById('holo-dice-dock');
    const earBtn = document.getElementById('holo-dice-ear');
    const drawer = document.getElementById('holo-dice-drawer');
    const drawerRange = document.getElementById('holo-dice-drawer-range');
    const drawerFormula = document.getElementById('holo-dice-drawer-formula');
    const clearBtn = document.getElementById('holo-dice-clear-btn');
    const modValEl = document.getElementById('holo-dice-mod-val');
    const openRollBtn = document.getElementById('holo-dice-open-roll-btn');
    const modal = document.getElementById('holo-dice-modal');
    const closeBtn = document.getElementById('holo-dice-close');
    const stage = document.getElementById('holo-dice-stage');
    const canvas = document.getElementById('holo-dice-canvas');
    const fallbackGrid = document.getElementById('holo-dice-fallback-grid');
    const totalEl = document.getElementById('holo-dice-total');
    const formulaSummaryEl = document.getElementById('holo-dice-formula-summary');
    const breakdownEl = document.getElementById('holo-dice-breakdown');
    const rerollBtn = document.getElementById('holo-dice-reroll-btn');
    const historyEl = document.getElementById('holo-dice-history');
    const typeButtons = Array.from(root.querySelectorAll('.holo-dice-type-btn'));
    const presetButtons = Array.from(root.querySelectorAll('.holo-dice-preset-btn'));
    const modButtons = Array.from(root.querySelectorAll('.holo-dice-mod-btn'));
    const foilButtons = Array.from(root.querySelectorAll('.holo-dice-foil-btn'));

    // 与左下角音乐条展开状态同步避让
    function syncMusicPlayerOffset() {
      const mp = document.getElementById('music-player');
      const playerOpen = mp && !mp.classList.contains('player-hidden');
      dock.classList.toggle('is-player-open', Boolean(playerOpen));
    }
    syncMusicPlayerOffset();
    const mpEl = document.getElementById('music-player');
    if (mpEl && typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncMusicPlayerOffset).observe(mpEl, { attributes: true, attributeFilter: ['class'] });
    } else {
      window.addEventListener('load', () => {
        syncMusicPlayerOffset();
        const lateMp = document.getElementById('music-player');
        if (lateMp && typeof MutationObserver !== 'undefined') {
          new MutationObserver(syncMusicPlayerOffset).observe(lateMp, { attributes: true, attributeFilter: ['class'] });
        }
      });
    }

    // ==================== 状态 ====================

    let pool = { 100: 1, 20: 1 }; // 默认就是超爽的 2–120 组合！
    let modifier = 0;
    let currentFoil = 'prism';
    let drawerOpen = false;
    let modalOpen = false;
    let latestRoll = null;
    let visualDice = [];
    const history = [];

    // WebGL 懒初始化
    let gl = null;
    let program = null;
    let attribs = null;
    let uniforms = null;
    const meshCache = new Map();
    let glReady = false;
    let useFallback = false;

    function initWebGLIfNeeded() {
      if (glReady) return;
      glReady = true;
      try {
        gl = canvas.getContext('webgl', {
          alpha: true,
          antialias: true,
          premultipliedAlpha: true,
          preserveDrawingBuffer: false
        });
        if (!gl) throw new Error('No WebGL');
        program = createDiceProgram(gl);
        if (!program) throw new Error('Shader compile failed');
        gl.useProgram(program);
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.SCISSOR_TEST);

        attribs = {
          aPos: gl.getAttribLocation(program, 'aPos'),
          aNorm: gl.getAttribLocation(program, 'aNorm'),
          aUv: gl.getAttribLocation(program, 'aUv'),
          aLocalUv: gl.getAttribLocation(program, 'aLocalUv')
        };
        uniforms = {
          uProj: gl.getUniformLocation(program, 'uProj'),
          uModel: gl.getUniformLocation(program, 'uModel'),
          uAtlas: gl.getUniformLocation(program, 'uAtlas'),
          uFoilMode: gl.getUniformLocation(program, 'uFoilMode'),
          uTime: gl.getUniformLocation(program, 'uTime'),
          uCritBoost: gl.getUniformLocation(program, 'uCritBoost'),
          uIsBack: gl.getUniformLocation(program, 'uIsBack')
        };
        gl.uniform1i(uniforms.uAtlas, 0);
      } catch {
        useFallback = true;
        root.classList.add('is-fallback');
      }
    }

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
      const gpu = createMeshGpu(gl, geom);
      meshCache.set(key, gpu);
      return gpu;
    }

    // ==================== UI 更新 ====================

    function renderPoolUi() {
      const { min, max } = getPoolRange(pool, modifier);
      const formula = formatFormula(pool, modifier);
      drawerFormula.textContent = formula;
      drawerRange.textContent = `${min}–${max}`;
      modValEl.textContent = modifier >= 0 ? `+${modifier}` : String(modifier);
      typeButtons.forEach((btn) => {
        const sides = Number(btn.dataset.die);
        const cnt = pool[sides] || 0;
        btn.classList.toggle('has-count', cnt > 0);
        const existingBadge = btn.querySelector('.holo-dice-type-count');
        if (cnt > 0) {
          if (existingBadge) {
            existingBadge.textContent = String(cnt);
          } else {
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
      currentFoil = FOIL_INDEX[foilId] !== undefined ? foilId : 'prism';
      modal.dataset.foil = currentFoil;
      foilButtons.forEach((btn) => {
        const active = btn.dataset.foil === currentFoil;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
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

      if (useFallback) {
        fallbackGrid.innerHTML = result.items
          .slice(0, 8)
          .map(
            (item) =>
              `<div class="holo-dice-fallback-die"><span class="holo-dice-fallback-val">${item.value}</span><span class="holo-dice-fallback-lbl">D${item.sides}</span></div>`
          )
          .join('');
      }
    }

    function renderHistory() {
      historyEl.innerHTML = history
        .map((h) => `<span class="holo-dice-history-item">${h.formula} → ${h.total}</span>`)
        .join('');
    }

    // ==================== 抽屉互斥与弹窗开关 ====================

    function setDrawerOpen(open) {
      drawerOpen = Boolean(open);
      dock.classList.toggle('is-open', drawerOpen);
      earBtn.setAttribute('aria-expanded', String(drawerOpen));
      drawer.setAttribute('aria-hidden', String(!drawerOpen));
      if (drawerOpen) {
        earBtn.removeAttribute('data-cursor-tip');
        earBtn.removeAttribute('data-cursor-type');
        document.dispatchEvent(new CustomEvent('shyi:right-drawer-open', { detail: { source: 'dice' } }));
      } else {
        earBtn.setAttribute('data-cursor-type', 'TIP');
        earBtn.setAttribute('data-cursor-tip', '全息骰子');
      }
    }

    document.addEventListener('shyi:right-drawer-open', (e) => {
      if (e.detail && e.detail.source !== 'dice' && drawerOpen) {
        setDrawerOpen(false);
      }
    });

    // ==================== 物理动画与渲染循环 ====================

    let rafId = 0;
    let lastFrameTime = 0;
    let animStartTime = 0;
    let rollStartTime = 0;
    let rollDurationMs = 980;
    let isRolling = false;
    let currentDpr = Math.min(window.devicePixelRatio || 1, 2);
    let slowFrames = 0;

    // 悬停与自由拖拽观察旋转
    const orbit = {
      pitch: 0,
      yaw: 0,
      targetPitch: 0,
      targetYaw: 0,
      pitchVel: 0,
      yawVel: 0
    };
    let hoveringStage = false;
    let dragging = false;
    let dragMoved = false;
    let dragPointerId = null;
    let dragLastX = 0;
    let dragLastY = 0;

    function syncCanvasSize() {
      if (useFallback || !gl) return;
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
        if (!useFallback && gl) {
          const mesh = getMesh(spec.meshKey);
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
          turns: (2.2 + (randInt(12) / 10)) * Math.PI * 2,
          delay: idx * 0.045,
          critGlow: spec.isMax ? 1 : 0
        };
      });

      orbit.pitch = 0;
      orbit.yaw = 0;
      orbit.pitchVel = 0;
      orbit.yawVel = 0;
      orbit.targetPitch = 0;
      orbit.targetYaw = 0;

      if (reducedMotionQuery.matches || useFallback) {
        isRolling = false;
        renderResultReadout(latestRoll, false);
        renderHistory();
      } else {
        isRolling = true;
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
      let rollProgress = 1;
      if (isRolling) {
        rollProgress = Math.min(1, (now - rollStartTime) / rollDurationMs);
        if (rollProgress >= 1) {
          isRolling = false;
          renderResultReadout(latestRoll, false);
          renderHistory();
        }
      }

      // 悬停/呼吸阻尼模型
      if (!hoveringStage && !dragging) {
        if (reducedMotionQuery.matches) {
          orbit.targetPitch = 0;
          orbit.targetYaw = 0;
        } else {
          orbit.targetPitch = Math.sin(elapsed * 1.05) * 0.11 + Math.sin(elapsed * 0.5) * 0.04;
          orbit.targetYaw = Math.cos(elapsed * 0.82) * 0.15 + Math.sin(elapsed * 0.39) * 0.05;
        }
      }

      const stiffness = dragging ? 320 : 140;
      const damping = dragging ? 28 : 16;
      orbit.pitchVel += ((orbit.targetPitch - orbit.pitch) * stiffness - orbit.pitchVel * damping) * dt;
      orbit.yawVel += ((orbit.targetYaw - orbit.yaw) * stiffness - orbit.yawVel * damping) * dt;
      orbit.pitch += orbit.pitchVel * dt;
      orbit.yaw += orbit.yawVel * dt;

      if (!useFallback && gl && program) {
        gl.useProgram(program);
        gl.scissor(0, 0, canvas.width, canvas.height);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const foilIdx = FOIL_INDEX[currentFoil] ?? 0;
        gl.uniform1f(uniforms.uFoilMode, foilIdx);
        gl.uniform1f(uniforms.uTime, elapsed);

        const count = visualDice.length;
        if (count > 0) {
          const slots = computeSlots(count, canvas.width, canvas.height);
          const qHover = quatMul(
            quatFromAxisAngle([1, 0, 0], orbit.pitch),
            quatFromAxisAngle([0, 1, 0], orbit.yaw)
          );

          for (let i = 0; i < count; i += 1) {
            const die = visualDice[i];
            const slot = slots[i];
            const mesh = getMesh(die.meshKey);

            // 计算每颗骰子的翻滚落位进度（错峰落定更自然）
            const localT = isRolling
              ? Math.max(0, Math.min(1, (rollProgress - die.delay) / (1 - die.delay * 0.6)))
              : 1;
            const eased = easeOutCubic(localT);
            const remain = 1 - eased;

            const qSpin = quatFromAxisAngle(die.spinAxis, remain * die.turns);
            const qLanded = quatMul(qHover, die.targetQuat);
            const qPose = localT >= 1 ? qLanded : quatNorm(quatMul(qSpin, qLanded));

            const hopY = isRolling ? Math.sin(localT * Math.PI) * 0.42 : 0;
            const popScale = count === 1 ? 1.0 : (count === 2 ? 0.96 : 0.92);
            const scaleBoost = !isRolling && die.isMax ? 1 + Math.sin(elapsed * 3) * 0.025 : 1;
            const model = quatToMat4(qPose, popScale * scaleBoost, 0, hopY, -3.55);

            const aspect = Math.max(0.25, slot.w / Math.max(1, slot.h));
            const proj = perspectiveMat4((42 * Math.PI) / 180, aspect, 0.5, 20);

            gl.viewport(Math.floor(slot.x), Math.floor(slot.y), Math.ceil(slot.w), Math.ceil(slot.h));
            gl.scissor(Math.floor(slot.x), Math.floor(slot.y), Math.ceil(slot.w), Math.ceil(slot.h));

            gl.uniformMatrix4fv(uniforms.uProj, false, proj);
            gl.uniformMatrix4fv(uniforms.uModel, false, model);
            gl.uniform1f(uniforms.uCritBoost, !isRolling && die.isMax ? 0.85 : 0.0);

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

            // 双通道半透明水晶渲染：先画背面内壁，再画正面外壁
            gl.cullFace(gl.FRONT);
            gl.uniform1f(uniforms.uIsBack, 1.0);
            gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);

            gl.cullFace(gl.BACK);
            gl.uniform1f(uniforms.uIsBack, 0.0);
            gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    }

    function openModalWithRoll() {
      initWebGLIfNeeded();
      setDrawerOpen(false);
      modalOpen = true;
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      syncCanvasSize();
      setFoil(currentFoil);
      triggerRoll();
      stage.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        if (modalOpen) stage.focus({ preventScroll: true });
      });
      setTimeout(() => {
        if (modalOpen) stage.focus({ preventScroll: true });
      }, 60);
    }

    function closeModal() {
      if (!modalOpen) return;
      modalOpen = false;
      isRolling = false;
      hoveringStage = false;
      dragging = false;
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      stopLoop();
      earBtn.focus({ preventScroll: true });
    }

    // ==================== 事件绑定 ====================

    earBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setDrawerOpen(!drawerOpen);
    });

    typeButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sides = Number(btn.dataset.die);
        if (poolTotalCount(pool) >= MAX_POOL_DICE) return;
        pool[sides] = (pool[sides] || 0) + 1;
        renderPoolUi();
      });
    });

    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      pool = {};
      modifier = 0;
      renderPoolUi();
    });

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

    openRollBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openModalWithRoll();
    });

    rerollBtn.addEventListener('click', triggerRoll);
    closeBtn.addEventListener('click', closeModal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    foilButtons.forEach((btn) => {
      btn.addEventListener('click', () => setFoil(btn.dataset.foil));
    });

    document.addEventListener('click', (e) => {
      if (!drawerOpen) return;
      if (e.target instanceof Node && !dock.contains(e.target)) {
        setDrawerOpen(false);
      }
    });

    // 悬停倾斜 & 拖拽旋转观察 / 单击重投
    stage.addEventListener('pointermove', (e) => {
      if (!modalOpen || dragging || e.pointerType === 'touch') return;
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      hoveringStage = true;
      orbit.targetYaw = Math.max(-1, Math.min(1, nx)) * 0.42;
      orbit.targetPitch = Math.max(-1, Math.min(1, ny)) * 0.34;
    });

    stage.addEventListener('pointerleave', () => {
      hoveringStage = false;
    });

    stage.addEventListener('pointerdown', (e) => {
      if (!modalOpen || e.button === 2) return;
      dragging = true;
      dragMoved = false;
      dragPointerId = e.pointerId;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      try {
        stage.setPointerCapture(dragPointerId);
      } catch {
        // Ignore
      }
    });

    stage.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== dragPointerId) return;
      const dx = e.clientX - dragLastX;
      const dy = e.clientY - dragLastY;
      if (Math.hypot(dx, dy) > 3) dragMoved = true;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      orbit.targetYaw += dx * 0.011;
      orbit.targetPitch = Math.max(-1.2, Math.min(1.2, orbit.targetPitch + dy * 0.011));
    });

    function endStageDrag(e) {
      if (!dragging || (e.pointerId !== undefined && e.pointerId !== dragPointerId)) return;
      dragging = false;
      try {
        stage.releasePointerCapture(dragPointerId);
      } catch {
        // Ignore
      }
      dragPointerId = null;
      if (!dragMoved) triggerRoll();
    }

    stage.addEventListener('pointerup', endStageDrag);
    stage.addEventListener('pointercancel', endStageDrag);

    // 键盘捕获（防止 Space 误触背景音乐播放/暂停）
    document.addEventListener(
      'keydown',
      (e) => {
        if (!modalOpen) {
          if (e.key === 'Escape' && drawerOpen) setDrawerOpen(false);
          return;
        }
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
          triggerRoll();
        }
      },
      true
    );

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else if (modalOpen) startLoop();
    });

    window.addEventListener(
      'resize',
      () => {
        if (modalOpen) syncCanvasSize();
      },
      { passive: true }
    );

    renderPoolUi();
    setFoil(currentFoil);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHoloDice);
  } else {
    mountHoloDice();
  }
})();
