/* 右下角抽拉式全息炫彩扑克组件 — 原生 WebGL 双面光学引擎（无外部依赖）
 * - 卡面（正面）：14 步 Parallax Occlusion Mapping（POM）光线步进 + 次表面微色散 + 边缘锚定（Z=0）+ 镀膜联动
 * - 卡背（背面）：纯着色器全息衍射扫光带 + 三层视差星点 + 放射光栅纹 + 90×126 微镜闪粉
 * - 物理手感：弹簧阻尼悬停倾斜、双正弦呼吸微动、拖拽角速度甩动翻转、点击 / Enter / Space 翻转
 */
(() => {
  const DATA = window.HOLO_CARDS_DATA;
  if (!DATA || !Array.isArray(DATA.cards) || DATA.cards.length === 0) return;

  const FOIL_INDEX = { prism: 0, aurora: 1, gold: 2 };
  const FOIL_ORDER = DATA.foilOrder || ['prism', 'aurora', 'gold'];
  const TEX_W = 600;
  const TEX_H = 840;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ==================== WebGL 着色器 ====================

  const COMMON_VERT = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const BACK_FRAG = `
    precision highp float;
    varying vec2 vUv;

    uniform vec2 uTilt;
    uniform float uFoilMode;
    uniform float uTime;
    uniform float uMusicPulse;
    uniform sampler2D uBackArt;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    vec3 foilPalette(float t, float mode) {
      if (mode < 0.5) {
        // Prism：全光谱彩虹衍射
        return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }
      if (mode < 1.5) {
        // Aurora：极光青 -> 紫 -> 粉
        float s = 0.5 + 0.5 * sin(6.28318 * t);
        vec3 cyan = vec3(0.18, 0.88, 0.78);
        vec3 violet = vec3(0.55, 0.40, 1.00);
        vec3 pink = vec3(0.96, 0.44, 0.78);
        return s < 0.5
          ? mix(cyan, violet, s * 2.0)
          : mix(violet, pink, (s - 0.5) * 2.0);
      }
      // Gold：暗金到浅香槟金
      float g = 0.5 + 0.5 * cos(6.28318 * t);
      vec3 deepBronze = vec3(0.38, 0.23, 0.06);
      vec3 richGold = vec3(0.86, 0.63, 0.19);
      vec3 paleGold = vec3(1.00, 0.93, 0.68);
      return g < 0.55
        ? mix(deepBronze, richGold, g / 0.55)
        : mix(richGold, paleGold, (g - 0.55) / 0.45);
    }

    float sdRoundedBox(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + vec2(r);
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    float starLayer(vec2 uv, vec2 grid, vec2 parallax, float thresh, float twinkle) {
      vec2 st = uv * grid + parallax;
      vec2 cell = floor(st);
      vec2 f = fract(st) - 0.5;
      float h = hash21(cell);
      if (h < thresh) return 0.0;
      vec2 off = (vec2(hash21(cell + 4.1), hash21(cell + 8.7)) - 0.5) * 0.56;
      float d = length(f - off);
      float pulse = 0.72 + 0.28 * sin(uTime * 1.4 + h * 40.0) * twinkle;
      return smoothstep(0.18, 0.02, d) * pulse * ((h - thresh) / (1.0 - thresh));
    }

    void main() {
      vec2 uv = vUv;
      // 保持 5:7 物理宽高比例，确保星点与圆形纹饰不拉伸
      vec2 p = (uv - 0.5) * vec2(1.0, 1.4);

      // 核心光学向量（严格按规格计算）
      vec3 V = normalize(vec3(-uTilt.x, uTilt.y, 1.0));
      vec3 L = normalize(vec3(0.35 - 1.6 * uTilt.x, 0.55 + 1.6 * uTilt.y, 0.75));
      vec3 H = normalize(L + V);

      float rad = length(p);
      float ang = atan(p.y, p.x);

      // 深蓝黑渐变底色 + 暗角
      vec3 topBase = uFoilMode > 1.5
        ? vec3(0.09, 0.07, 0.05)
        : (uFoilMode > 0.5 ? vec3(0.04, 0.08, 0.14) : vec3(0.05, 0.07, 0.16));
      vec3 botBase = vec3(0.02, 0.03, 0.08);
      vec3 col = mix(botBase, topBase, uv.y * 0.85 + 0.15);
      float vignette = smoothstep(1.02, 0.24, rad);
      col *= 0.62 + 0.55 * vignette;

      // 放射状细密衍射光栅纹路
      float grating = 0.5 + 0.5 * sin(ang * 56.0 + rad * 110.0);
      float microRing = 0.5 + 0.5 * sin(rad * 190.0);

      // 随倾角移动的高亮扫光带（底噪维持约 10% 亮度）
      float bandCoord = dot(uv - 0.5, normalize(vec2(0.72, 0.69))) + dot(H.xy, vec2(0.88, -0.78)) * 0.58;
      float mainBand = smoothstep(0.36, 0.0, abs(bandCoord));
      float sideBand = smoothstep(0.46, 0.0, abs(bandCoord + 0.44)) * 0.34;
      float sheenStrength = 0.10 + 0.90 * clamp(mainBand + sideBand, 0.0, 1.0);

      float huePhase = dot(H.xy, vec2(1.15, -0.95)) + dot(uv - 0.5, vec2(0.55, 0.42)) + grating * 0.09 + microRing * 0.04;
      vec3 foilCol = foilPalette(huePhase, uFoilMode);

      // 几何扑克卡背装饰边框 + 细菱形底纹 + 中央罗盘徽章
      float dOuter = sdRoundedBox(p, vec2(0.435, 0.635), 0.042);
      float outerLine = smoothstep(0.0085, 0.0015, abs(dOuter));
      float dInner = sdRoundedBox(p, vec2(0.398, 0.598), 0.028);
      float innerLine = smoothstep(0.0055, 0.001, abs(dInner));
      float insideFrame = step(dInner, 0.0);

      // 内区细密斜交菱形暗纹
      vec2 latticeUv = (p * 18.0) + vec2(uTilt.x, -uTilt.y) * 0.35;
      float latA = abs(fract(latticeUv.x + latticeUv.y) - 0.5);
      float latB = abs(fract(latticeUv.x - latticeUv.y) - 0.5);
      float lattice = smoothstep(0.46, 0.50, max(latA, latB)) * insideFrame;

      // 四角菱形徽记
      vec2 cp = abs(p) - vec2(0.315, 0.505);
      float cornerDiamond = smoothstep(0.036, 0.030, abs(cp.x) + abs(cp.y));
      float cornerRing = smoothstep(0.006, 0.001, abs((abs(cp.x) + abs(cp.y)) - 0.048));

      // 中央八芒罗盘星纹
      vec2 sp = p + vec2(-uTilt.x * 0.018, uTilt.y * 0.018);
      float sRad = length(sp);
      float sAng = atan(sp.y, sp.x);
      float starOuter = smoothstep(0.007, 0.0015, abs(sRad - (0.145 + 0.055 * cos(sAng * 8.0))));
      float starRing = smoothstep(0.007, 0.0015, abs(sRad - 0.215));
      float starCore = smoothstep(0.068, 0.012, sRad) * (0.45 + 0.55 * abs(cos(sAng * 4.0)));
      float centerMedallion = clamp(starOuter + starRing + starCore, 0.0, 1.0);

      // 精细雕花防伪纹饰纹理（R = 双层暗金/镭射内边框 + 斜向雕花 + 四角卷草；G = SHYI.ME 居中暗纹徽标）
      vec3 backArt = texture2D(uBackArt, uv).rgb;
      float engraveFine = backArt.r;
      float watermarkText = backArt.g;

      // 衍射基底流光叠加
      float foilBg = (0.28 + 0.24 * grating) * insideFrame;
      col += foilCol * sheenStrength * foilBg * 0.56;
      col += foilCol * lattice * (0.08 + 0.36 * sheenStrength);

      // 边框、雕花底纹、四角纹饰与中心星徽高亮镀膜
      float ornament = clamp(outerLine + innerLine * 0.85 + cornerRing * 0.85 + cornerDiamond * 0.65 + centerMedallion * 0.85, 0.0, 1.0);
      vec3 goldTrim = mix(vec3(0.88, 0.72, 0.38), foilCol, 0.52);
      vec3 ornamentCol = mix(foilCol, vec3(0.98, 0.97, 1.0), 0.34);
      col += ornamentCol * ornament * (0.24 + 0.85 * sheenStrength);
      col += goldTrim * engraveFine * (0.22 + 0.88 * sheenStrength);
      col += mix(vec3(0.98, 0.96, 1.0), foilCol, 0.38) * watermarkText * (0.34 + 0.95 * sheenStrength);

      // 三层视差星点（随 tilt 不同倍率位移，随音乐播放态轻柔呼吸）
      float musicAmp = 1.0 + uMusicPulse * 0.42;
      float stars = 0.0;
      stars += starLayer(uv, vec2(18.0, 25.0), uTilt * vec2(0.45, -0.45), 0.94, 0.4) * 0.45;
      stars += starLayer(uv, vec2(28.0, 39.0), uTilt * vec2(0.95, -0.95), 0.955, 0.7) * 0.68;
      stars += starLayer(uv, vec2(42.0, 58.0), uTilt * vec2(1.65, -1.65), 0.97, 1.0) * 0.92;
      col += mix(vec3(0.94, 0.95, 1.0), foilCol, 0.42) * stars * (0.45 + 0.65 * sheenStrength) * musicAmp;

      // 微镜闪粉（Glitter）：约 90×126 网格，半数留空，pow(..., 240.0) 极窄镜面闪烁
      vec2 gGrid = vec2(90.0, 126.0);
      vec2 gCell = floor(uv * gGrid);
      vec2 gLocal = fract(uv * gGrid) - 0.5;
      float gKeep = hash21(gCell + vec2(17.3, 5.1));
      if (gKeep > 0.48) {
        vec2 gOff = (vec2(hash21(gCell + 3.1), hash21(gCell + 9.7)) - 0.5) * 0.36;
        float gDist = length(gLocal - gOff);
        float gRadius = 0.16 + 0.13 * hash21(gCell + 21.4);
        float gDisc = smoothstep(gRadius, gRadius * 0.22, gDist);

        vec3 facing = normalize(vec3(
          (hash21(gCell + 41.2) - 0.5) * 1.18,
          (hash21(gCell + 53.8) - 0.5) * 1.18,
          0.82
        ));
        float gSpec = pow(max(dot(facing, H), 0.0), 240.0);
        float gBias = hash21(gCell + 71.5);
        vec3 sparkCol = mix(foilPalette(gBias + uTilt.x * 0.35 + uTilt.y * 0.25, uFoilMode), vec3(1.0), 0.42);
        col += sparkCol * gDisc * gSpec * (4.8 * (1.0 + uMusicPulse * 0.55)) * (0.55 + 0.75 * insideFrame);
      }

      // 柔和镜面高光斑
      vec3 surfN = normalize(vec3(0.0, 0.0, 1.0));
      float broadSpec = pow(max(dot(surfN, H), 0.0), 14.0);
      float hotSpot = exp(-dot(uv - (0.5 + vec2(-L.x, L.y) * 0.28), uv - (0.5 + vec2(-L.x, L.y) * 0.28)) * 7.5);
      col += mix(vec3(1.0), foilCol, 0.35) * (broadSpec * 0.12 + hotSpot * 0.10);

      // 极细外边缘金属光泽勾勒
      float edgeRim = smoothstep(0.025, 0.0, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
      col += mix(foilCol, vec3(1.0), 0.3) * edgeRim * (0.14 + 0.32 * sheenStrength);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  const FRONT_FRAG = `
    precision highp float;
    varying vec2 vUv;

    uniform sampler2D uDiffuse;
    uniform sampler2D uDepth;
    uniform vec2 uTilt;
    uniform float uFoilMode;
    uniform vec2 uTexelSize;

    vec3 foilPalette(float t, float mode) {
      if (mode < 0.5) {
        return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }
      if (mode < 1.5) {
        float s = 0.5 + 0.5 * sin(6.28318 * t);
        vec3 cyan = vec3(0.18, 0.88, 0.78);
        vec3 violet = vec3(0.55, 0.40, 1.00);
        vec3 pink = vec3(0.96, 0.44, 0.78);
        return s < 0.5
          ? mix(cyan, violet, s * 2.0)
          : mix(violet, pink, (s - 0.5) * 2.0);
      }
      float g = 0.5 + 0.5 * cos(6.28318 * t);
      vec3 deepBronze = vec3(0.42, 0.25, 0.06);
      vec3 richGold = vec3(0.88, 0.66, 0.22);
      vec3 paleGold = vec3(1.00, 0.94, 0.70);
      return g < 0.55
        ? mix(deepBronze, richGold, g / 0.55)
        : mix(richGold, paleGold, (g - 0.55) / 0.45);
    }

    float edgeAnchor(vec2 uv) {
      float fx = smoothstep(0.0, 0.085, min(uv.x, 1.0 - uv.x));
      float fy = smoothstep(0.0, 0.068, min(uv.y, 1.0 - uv.y));
      return fx * fy;
    }

    float sampleHeight(vec2 uv) {
      return texture2D(uDepth, clamp(uv, 0.0, 1.0)).r * edgeAnchor(uv);
    }

    void main() {
      vec2 uv = vUv;
      float eFade = edgeAnchor(uv);

      // 与背面共用的物理光学向量
      vec3 V = normalize(vec3(-uTilt.x, uTilt.y, 1.0));
      vec3 L = normalize(vec3(0.35 - 1.6 * uTilt.x, 0.55 + 1.6 * uTilt.y, 0.75));
      vec3 H = normalize(L + V);

      // 14 步 Parallax Occlusion Mapping（POM）光线步进 + 平滑插值
      const int STEPS = 14;
      float depthScale = 0.046 * eFade;
      vec2 rayDir = vec2(uTilt.x, -uTilt.y) * depthScale;
      float stepSize = 1.0 / float(STEPS);

      float curLayer = 1.0;
      float prevLayer = 1.0;
      vec2 curUv = uv;
      vec2 prevUv = uv;
      float curHeight = sampleHeight(curUv);
      float prevHeight = curHeight;

      for (int i = 0; i < STEPS; i++) {
        if (curHeight >= curLayer) break;
        prevLayer = curLayer;
        prevUv = curUv;
        prevHeight = curHeight;
        curLayer -= stepSize;
        curUv = clamp(uv + rayDir * (1.0 - curLayer), 0.0, 1.0);
        curHeight = sampleHeight(curUv);
      }

      // 步间线性插值消除阶梯撕裂
      float afterDiff = curHeight - curLayer;
      float beforeDiff = prevLayer - prevHeight;
      float weight = clamp(afterDiff / max(afterDiff + beforeDiff, 0.0001), 0.0, 1.0);
      vec2 pomUv = mix(curUv, prevUv, weight);
      float hCenter = sampleHeight(pomUv);

      // 极轻微的次表面 RGB 色散（仅作用于凸起区域，确保文字花色清晰锐利）
      vec2 disp = vec2(uTilt.x, -uTilt.y) * 0.0028 * hCenter * eFade;
      vec3 baseCol;
      baseCol.r = texture2D(uDiffuse, clamp(pomUv + disp, 0.0, 1.0)).r;
      baseCol.g = texture2D(uDiffuse, pomUv).g;
      baseCol.b = texture2D(uDiffuse, clamp(pomUv - disp, 0.0, 1.0)).b;

      // 从深度图有限差分估算立体浮雕法线
      vec2 tx = uTexelSize * 2.2;
      float hL = sampleHeight(pomUv - vec2(tx.x, 0.0));
      float hR = sampleHeight(pomUv + vec2(tx.x, 0.0));
      float hD = sampleHeight(pomUv - vec2(0.0, tx.y));
      float hU = sampleHeight(pomUv + vec2(0.0, tx.y));
      vec3 N = normalize(vec3((hL - hR) * 11.5, (hD - hU) * 14.5, 1.0));

      // 浮雕漫反射 + 柔和立体阴影（底槽更深邃，凸起受光更明亮）
      float diff = max(dot(N, L), 0.0);
      float ao = 0.72 + 0.34 * hCenter;
      vec3 col = baseCol * (0.68 + 0.42 * diff) * ao;

      // 浮雕坡面高光
      float spec = pow(max(dot(N, H), 0.0), 42.0);
      float huePhase = dot(H.xy, vec2(1.05, -0.85)) + dot(pomUv - 0.5, vec2(0.42, 0.52)) + hCenter * 0.38;
      vec3 foilCol = foilPalette(huePhase, uFoilMode);

      // 克制的角度响应扫光带（不遮挡牌面数字与花色清晰度）
      float band = dot(pomUv - 0.5, normalize(vec2(0.70, 0.71))) + dot(H.xy, vec2(0.85, -0.72)) * 0.55;
      float sweep = smoothstep(0.32, 0.0, abs(band));
      float coatMask = mix(0.14, 0.52, smoothstep(0.28, 0.85, hCenter));
      col += foilCol * sweep * coatMask * 0.34;
      col += mix(vec3(1.0), foilCol, 0.45) * spec * (0.28 + 0.55 * hCenter);

      // 边缘烫金/全息反光框（围绕卡片外缘，保持边界利落）
      float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
      float rimLine = smoothstep(0.026, 0.004, edgeDist) * smoothstep(0.0, 0.004, edgeDist);
      float rimSweep = 0.35 + 0.65 * smoothstep(0.55, 0.0, abs(band));
      col += mix(foilCol, vec3(1.0, 0.98, 0.94), 0.25) * rimLine * rimSweep * 0.48;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  // ==================== 程序化高精占位纹理 & 对齐深度图 ====================

  const SUIT_COLOR = {
    spade: { ink: '#dce4ff', accent: '#8b7bff', glow: 'rgba(139, 123, 255, 0.42)' },
    heart: { ink: '#ff96b8', accent: '#f472b6', glow: 'rgba(244, 114, 182, 0.42)' },
    club: { ink: '#b8f5e6', accent: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.40)' },
    diamond: { ink: '#ffe5a3', accent: '#f5be48', glow: 'rgba(245, 190, 72, 0.42)' },
    'joker-black': { ink: '#c4d8ff', accent: '#60a5fa', glow: 'rgba(96, 165, 250, 0.42)' },
    'joker-red': { ink: '#ffbc9c', accent: '#fb7185', glow: 'rgba(251, 113, 133, 0.45)' }
  };

  function traceRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function traceSuit(ctx, suit, cx, cy, size) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();

    if (suit === 'spade') {
      ctx.moveTo(0, -size * 1.02);
      ctx.bezierCurveTo(size * 0.12, -size * 0.72, size * 0.94, -size * 0.18, size * 0.88, size * 0.28);
      ctx.bezierCurveTo(size * 0.84, size * 0.68, size * 0.34, size * 0.74, size * 0.14, size * 0.45);
      ctx.quadraticCurveTo(size * 0.18, size * 0.80, size * 0.36, size * 0.98);
      ctx.lineTo(-size * 0.36, size * 0.98);
      ctx.quadraticCurveTo(-size * 0.18, size * 0.80, -size * 0.14, size * 0.45);
      ctx.bezierCurveTo(-size * 0.34, size * 0.74, -size * 0.84, size * 0.68, -size * 0.88, size * 0.28);
      ctx.bezierCurveTo(-size * 0.94, -size * 0.18, -size * 0.12, -size * 0.72, 0, -size * 1.02);
    } else if (suit === 'heart') {
      ctx.moveTo(0, size * 0.96);
      ctx.bezierCurveTo(-size * 0.98, size * 0.28, -size * 1.06, -size * 0.56, -size * 0.48, -size * 0.82);
      ctx.bezierCurveTo(-size * 0.16, -size * 0.96, 0, -size * 0.66, 0, -size * 0.44);
      ctx.bezierCurveTo(0, -size * 0.66, size * 0.16, -size * 0.96, size * 0.48, -size * 0.82);
      ctx.bezierCurveTo(size * 1.06, -size * 0.56, size * 0.98, size * 0.28, 0, size * 0.96);
    } else if (suit === 'club') {
      const r = size * 0.42;
      ctx.moveTo(0, -size * 0.96);
      ctx.arc(0, -size * 0.44, r, -Math.PI * 0.5, Math.PI * 1.5);
      ctx.moveTo(size * 0.48 + r, size * 0.12);
      ctx.arc(size * 0.48, size * 0.12, r, 0, Math.PI * 2);
      ctx.moveTo(-size * 0.48 + r, size * 0.12);
      ctx.arc(-size * 0.48, size * 0.12, r, 0, Math.PI * 2);
      ctx.moveTo(-size * 0.12, size * 0.10);
      ctx.lineTo(size * 0.12, size * 0.10);
      ctx.quadraticCurveTo(size * 0.18, size * 0.72, size * 0.36, size * 0.98);
      ctx.lineTo(-size * 0.36, size * 0.98);
      ctx.quadraticCurveTo(-size * 0.18, size * 0.72, -size * 0.12, size * 0.10);
    } else if (suit === 'diamond') {
      ctx.moveTo(0, -size * 1.04);
      ctx.quadraticCurveTo(size * 0.36, -size * 0.32, size * 0.86, 0);
      ctx.quadraticCurveTo(size * 0.36, size * 0.32, 0, size * 1.04);
      ctx.quadraticCurveTo(-size * 0.36, size * 0.32, -size * 0.86, 0);
      ctx.quadraticCurveTo(-size * 0.36, -size * 0.32, 0, -size * 1.04);
    } else {
      // Joker：王冠八角星徽章
      const spikes = 8;
      for (let i = 0; i < spikes * 2; i += 1) {
        const rad = i % 2 === 0 ? size * 1.02 : size * 0.44;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }

    ctx.closePath();
    ctx.restore();
  }

  function drawCornerIndex(ctx, card, color, isDepth) {
    const isJoker = card.suit.startsWith('joker');
    const padX = 48;
    const padY = 58;

    const drawOne = (flipped) => {
      ctx.save();
      if (flipped) {
        ctx.translate(TEX_W, TEX_H);
        ctx.rotate(Math.PI);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;

      if (isJoker) {
        ctx.font = '700 26px "Space Mono", ui-monospace, monospace';
        const letters = ['J', 'O', 'K', 'E', 'R'];
        letters.forEach((ch, idx) => {
          ctx.fillText(ch, padX, padY + idx * 28);
        });
      } else {
        ctx.font = '700 64px "Poppins", "Segoe UI", sans-serif';
        ctx.fillText(card.rank, padX, padY + 4);
        traceSuit(ctx, card.suit, padX, padY + 60, 21);
        ctx.fill();
      }
      if (!isDepth && !isJoker) {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.2;
        traceSuit(ctx, card.suit, padX, padY + 60, 21);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawOne(false);
    drawOne(true);
  }

  // 快速两轮可分离盒状模糊（近似高斯模糊，用于平滑深度图 3D 坡度）
  function blurDepthCanvas(canvas, radii) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    const src = new Float32Array(w * h);
    const tmp = new Float32Array(w * h);

    for (let i = 0; i < w * h; i += 1) {
      src[i] = data[i * 4];
    }

    for (const r of radii) {
      const win = r * 2 + 1;
      // 水平扫描
      for (let y = 0; y < h; y += 1) {
        const row = y * w;
        let sum = src[row] * (r + 1);
        for (let x = 1; x <= r; x += 1) sum += src[row + Math.min(w - 1, x)];
        for (let x = 0; x < w; x += 1) {
          tmp[row + x] = sum / win;
          const outIdx = Math.max(0, x - r);
          const inIdx = Math.min(w - 1, x + r + 1);
          sum += src[row + inIdx] - src[row + outIdx];
        }
      }
      // 垂直扫描
      for (let x = 0; x < w; x += 1) {
        let sum = tmp[x] * (r + 1);
        for (let y = 1; y <= r; y += 1) sum += tmp[Math.min(h - 1, y) * w + x];
        for (let y = 0; y < h; y += 1) {
          src[y * w + x] = sum / win;
          const outIdx = Math.max(0, y - r);
          const inIdx = Math.min(h - 1, y + r + 1);
          sum += tmp[inIdx * w + x] - tmp[outIdx * w + x];
        }
      }
    }

    for (let i = 0; i < w * h; i += 1) {
      const v = Math.max(0, Math.min(255, Math.round(src[i])));
      data[i * 4] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  function generateProceduralCard(card) {
    const palette = SUIT_COLOR[card.suit] || SUIT_COLOR.spade;
    const isJoker = card.suit.startsWith('joker');

    // -------- 正面漫反射贴图 --------
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = TEX_W;
    diffCanvas.height = TEX_H;
    const dctx = diffCanvas.getContext('2d');

    // 深色背景渐变
    const bgGrad = dctx.createRadialGradient(TEX_W * 0.5, TEX_H * 0.44, 40, TEX_W * 0.5, TEX_H * 0.5, TEX_H * 0.68);
    bgGrad.addColorStop(0, '#1c2444');
    bgGrad.addColorStop(0.62, '#10152a');
    bgGrad.addColorStop(1, '#070a16');
    dctx.fillStyle = bgGrad;
    dctx.fillRect(0, 0, TEX_W, TEX_H);

    // 放射细纹暗底
    dctx.save();
    dctx.translate(TEX_W / 2, TEX_H / 2);
    dctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    dctx.lineWidth = 1.2;
    for (let i = 0; i < 36; i += 1) {
      const a = (i * Math.PI) / 18;
      dctx.beginPath();
      dctx.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
      dctx.lineTo(Math.cos(a) * 520, Math.sin(a) * 520);
      dctx.stroke();
    }
    dctx.restore();

    // 精细几何双层边框
    dctx.strokeStyle = palette.accent;
    dctx.globalAlpha = 0.65;
    dctx.lineWidth = 4;
    traceRoundRect(dctx, 20, 20, TEX_W - 40, TEX_H - 40, 24);
    dctx.stroke();

    dctx.globalAlpha = 0.34;
    dctx.lineWidth = 1.8;
    traceRoundRect(dctx, 34, 34, TEX_W - 68, TEX_H - 68, 16);
    dctx.stroke();
    dctx.globalAlpha = 1;

    // 内层拱形勋章框
    dctx.save();
    const archGrad = dctx.createLinearGradient(0, 120, TEX_W, TEX_H - 120);
    archGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
    archGrad.addColorStop(0.5, palette.glow.replace('0.42', '0.16').replace('0.40', '0.16').replace('0.45', '0.18'));
    archGrad.addColorStop(1, 'rgba(0,0,0,0.22)');
    traceRoundRect(dctx, 96, 130, TEX_W - 192, TEX_H - 260, 160);
    dctx.fillStyle = archGrad;
    dctx.fill();
    dctx.strokeStyle = palette.ink;
    dctx.globalAlpha = 0.42;
    dctx.lineWidth = 2.6;
    dctx.stroke();
    dctx.restore();

    // 轨道圆环装饰
    dctx.save();
    dctx.translate(TEX_W / 2, TEX_H / 2);
    dctx.strokeStyle = palette.ink;
    dctx.globalAlpha = 0.28;
    dctx.lineWidth = 2;
    dctx.beginPath();
    dctx.arc(0, 0, 162, 0, Math.PI * 2);
    dctx.stroke();

    dctx.setLineDash([6, 10]);
    dctx.globalAlpha = 0.34;
    dctx.beginPath();
    dctx.arc(0, 0, 182, 0, Math.PI * 2);
    dctx.stroke();
    dctx.setLineDash([]);
    dctx.restore();

    // 经典扑克牌点数（2–10）标准对称排布坐标（归一化至牌面内区 [-1..1]）
    const PIP_LAYOUTS = {
      '2': [[0, -0.78], [0, 0.78, 1]],
      '3': [[0, -0.78], [0, 0], [0, 0.78, 1]],
      '4': [[-0.58, -0.76], [0.58, -0.76], [-0.58, 0.76, 1], [0.58, 0.76, 1]],
      '5': [[-0.58, -0.76], [0.58, -0.76], [0, 0], [-0.58, 0.76, 1], [0.58, 0.76, 1]],
      '6': [[-0.58, -0.76], [0.58, -0.76], [-0.58, 0], [0.58, 0], [-0.58, 0.76, 1], [0.58, 0.76, 1]],
      '7': [[-0.58, -0.76], [0.58, -0.76], [0, -0.38], [-0.58, 0], [0.58, 0], [-0.58, 0.76, 1], [0.58, 0.76, 1]],
      '8': [[-0.58, -0.76], [0.58, -0.76], [0, -0.38], [-0.58, 0], [0.58, 0], [0, 0.38, 1], [-0.58, 0.76, 1], [0.58, 0.76, 1]],
      '9': [[-0.58, -0.82], [0.58, -0.82], [-0.58, -0.28], [0.58, -0.28], [0, 0], [-0.58, 0.28, 1], [0.58, 0.28, 1], [-0.58, 0.82, 1], [0.58, 0.82, 1]],
      '10': [[-0.58, -0.82], [0.58, -0.82], [0, -0.54], [-0.58, -0.28], [0.58, -0.28], [-0.58, 0.28, 1], [0.58, 0.28, 1], [0, 0.54, 1], [-0.58, 0.82, 1], [0.58, 0.82, 1]]
    };

    const pipPositions = PIP_LAYOUTS[card.rank] || null;
    const isCourt = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';

    // 中央花色群（2–10 标准对称排布 / A 巨型浮雕徽章 / JQK 华丽宫廷徽章 / Joker 星芒冠冕）
    dctx.save();
    const mainGrad = dctx.createLinearGradient(TEX_W * 0.3, TEX_H * 0.3, TEX_W * 0.72, TEX_H * 0.7);
    mainGrad.addColorStop(0, '#ffffff');
    mainGrad.addColorStop(0.35, palette.ink);
    mainGrad.addColorStop(0.75, palette.accent);
    mainGrad.addColorStop(1, '#31265f');

    if (pipPositions) {
      const pipSize = pipPositions.length >= 8 ? 34 : 39;
      pipPositions.forEach(([px, py, flip]) => {
        const cx = TEX_W / 2 + px * 136;
        const cy = TEX_H / 2 + py * 212;
        dctx.save();
        dctx.translate(cx, cy);
        if (flip) dctx.rotate(Math.PI);
        dctx.shadowColor = palette.glow;
        dctx.shadowBlur = 18;
        traceSuit(dctx, card.suit, 0, 0, pipSize);
        dctx.fillStyle = mainGrad;
        dctx.fill();
        dctx.shadowBlur = 0;
        dctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        dctx.lineWidth = 2;
        dctx.stroke();
        dctx.restore();
      });
    } else if (isCourt) {
      // 宫廷牌（J / Q / K）：精致双线内框 + 上下字母纹章 + 中央花色雕塑
      traceRoundRect(dctx, 134, 174, TEX_W - 268, TEX_H - 348, 22);
      dctx.strokeStyle = palette.ink;
      dctx.globalAlpha = 0.48;
      dctx.lineWidth = 2;
      dctx.stroke();
      dctx.globalAlpha = 1;

      dctx.shadowColor = palette.glow;
      dctx.shadowBlur = 28;
      traceSuit(dctx, card.suit, TEX_W / 2, TEX_H / 2, 92);
      dctx.fillStyle = mainGrad;
      dctx.fill();
      dctx.shadowBlur = 0;
      dctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      dctx.lineWidth = 2.4;
      dctx.stroke();

      dctx.textAlign = 'center';
      dctx.textBaseline = 'middle';
      dctx.font = '700 44px "Poppins", "Segoe UI", sans-serif';
      dctx.fillStyle = palette.ink;
      dctx.fillText(card.rank, TEX_W / 2, 232);
      dctx.save();
      dctx.translate(TEX_W / 2, TEX_H - 232);
      dctx.rotate(Math.PI);
      dctx.fillText(card.rank, 0, 0);
      dctx.restore();
    } else {
      dctx.shadowColor = palette.glow;
      dctx.shadowBlur = 32;
      traceSuit(dctx, card.suit, TEX_W / 2, TEX_H / 2, isJoker ? 124 : 118);
      dctx.fillStyle = mainGrad;
      dctx.fill();

      dctx.shadowBlur = 0;
      dctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      dctx.lineWidth = 2.8;
      dctx.stroke();

      traceSuit(dctx, card.suit, TEX_W / 2, TEX_H / 2, isJoker ? 80 : 74);
      dctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      dctx.lineWidth = 2;
      dctx.stroke();

      if (isJoker) {
        dctx.beginPath();
        dctx.arc(TEX_W / 2, TEX_H / 2, 30, 0, Math.PI * 2);
        dctx.fillStyle = '#0e1326';
        dctx.fill();
        dctx.strokeStyle = '#ffffff';
        dctx.lineWidth = 2.5;
        dctx.stroke();
      }
    }
    dctx.restore();

    // 底部铭文
    dctx.save();
    dctx.textAlign = 'center';
    dctx.textBaseline = 'middle';
    dctx.font = '600 17px "Space Mono", ui-monospace, monospace';
    dctx.fillStyle = 'rgba(244, 246, 251, 0.76)';
    dctx.fillText(`SHYI.ME · NO.${card.number}`, TEX_W / 2, TEX_H - 76);
    dctx.restore();

    // 顶部与底部四角点数
    drawCornerIndex(dctx, card, palette.ink, false);

    // -------- 严格对齐的灰度深度图 --------
    const depthCanvas = document.createElement('canvas');
    depthCanvas.width = TEX_W;
    depthCanvas.height = TEX_H;
    const zctx = depthCanvas.getContext('2d');

    zctx.fillStyle = 'rgb(18, 18, 18)';
    zctx.fillRect(0, 0, TEX_W, TEX_H);

    zctx.save();
    zctx.translate(TEX_W / 2, TEX_H / 2);
    zctx.strokeStyle = 'rgb(40, 40, 40)';
    zctx.lineWidth = 2.4;
    for (let i = 0; i < 36; i += 1) {
      const a = (i * Math.PI) / 18;
      zctx.beginPath();
      zctx.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
      zctx.lineTo(Math.cos(a) * 520, Math.sin(a) * 520);
      zctx.stroke();
    }
    zctx.restore();

    zctx.strokeStyle = 'rgb(138, 138, 138)';
    zctx.lineWidth = 9;
    traceRoundRect(zctx, 20, 20, TEX_W - 40, TEX_H - 40, 24);
    zctx.stroke();

    zctx.strokeStyle = 'rgb(112, 112, 112)';
    zctx.lineWidth = 4;
    traceRoundRect(zctx, 34, 34, TEX_W - 68, TEX_H - 68, 16);
    zctx.stroke();

    traceRoundRect(zctx, 96, 130, TEX_W - 192, TEX_H - 260, 160);
    zctx.fillStyle = 'rgb(92, 92, 92)';
    zctx.fill();
    zctx.strokeStyle = 'rgb(162, 162, 162)';
    zctx.lineWidth = 8;
    zctx.stroke();

    zctx.save();
    zctx.translate(TEX_W / 2, TEX_H / 2);
    zctx.strokeStyle = 'rgb(172, 172, 172)';
    zctx.lineWidth = 7;
    zctx.beginPath();
    zctx.arc(0, 0, 162, 0, Math.PI * 2);
    zctx.stroke();
    zctx.restore();

    if (pipPositions) {
      const pipSize = pipPositions.length >= 8 ? 34 : 39;
      pipPositions.forEach(([px, py, flip]) => {
        const cx = TEX_W / 2 + px * 136;
        const cy = TEX_H / 2 + py * 212;
        zctx.save();
        zctx.translate(cx, cy);
        if (flip) zctx.rotate(Math.PI);
        traceSuit(zctx, card.suit, 0, 0, pipSize);
        zctx.fillStyle = 'rgb(236, 236, 236)';
        zctx.fill();
        zctx.restore();
      });
    } else if (isCourt) {
      traceRoundRect(zctx, 134, 174, TEX_W - 268, TEX_H - 348, 22);
      zctx.strokeStyle = 'rgb(178, 178, 178)';
      zctx.lineWidth = 6;
      zctx.stroke();

      traceSuit(zctx, card.suit, TEX_W / 2, TEX_H / 2, 92);
      zctx.fillStyle = 'rgb(242, 242, 242)';
      zctx.fill();

      // J/Q/K 字母保持浅微凸防止拉伸变形
      zctx.save();
      zctx.textAlign = 'center';
      zctx.textBaseline = 'middle';
      zctx.font = '700 44px "Poppins", "Segoe UI", sans-serif';
      zctx.fillStyle = 'rgb(122, 122, 122)';
      zctx.fillText(card.rank, TEX_W / 2, 232);
      zctx.translate(TEX_W / 2, TEX_H - 232);
      zctx.rotate(Math.PI);
      zctx.fillText(card.rank, 0, 0);
      zctx.restore();
    } else {
      traceSuit(zctx, card.suit, TEX_W / 2, TEX_H / 2, isJoker ? 124 : 118);
      zctx.fillStyle = 'rgb(218, 218, 218)';
      zctx.fill();

      traceSuit(zctx, card.suit, TEX_W / 2, TEX_H / 2, isJoker ? 80 : 74);
      zctx.fillStyle = 'rgb(252, 252, 252)';
      zctx.fill();

      if (isJoker) {
        zctx.beginPath();
        zctx.arc(TEX_W / 2, TEX_H / 2, 30, 0, Math.PI * 2);
        zctx.fillStyle = 'rgb(150, 150, 150)';
        zctx.fill();
      }
    }

    // 四角点数与铭文采用浅平浮雕/平面蚀刻高度，确保大角度倾斜时文字始终锐利不变形
    drawCornerIndex(zctx, card, 'rgb(64, 64, 64)', true);
    zctx.save();
    zctx.textAlign = 'center';
    zctx.textBaseline = 'middle';
    zctx.font = '600 17px "Space Mono", ui-monospace, monospace';
    zctx.fillStyle = 'rgb(26, 26, 26)';
    zctx.fillText(`SHYI.ME · NO.${card.number}`, TEX_W / 2, TEX_H - 76);
    zctx.restore();

    // 两轮近似高斯模糊，形成顺滑 3D 浮雕斜坡
    blurDepthCanvas(depthCanvas, [5, 3]);

    return { diffCanvas, depthCanvas };
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  const cardAssetCache = new Map();
  async function resolveCardAssets(card) {
    if (cardAssetCache.has(card.id)) return cardAssetCache.get(card.id);

    let procedural = null;
    const ensureProcedural = () => {
      if (!procedural) procedural = generateProceduralCard(card);
      return procedural;
    };

    let diffuseSource;
    let depthSource;

    if (card.frontImage) {
      try {
        diffuseSource = await loadImage(card.frontImage);
      } catch {
        diffuseSource = ensureProcedural().diffCanvas;
      }
    } else {
      diffuseSource = ensureProcedural().diffCanvas;
    }

    if (card.depthMap) {
      try {
        depthSource = await loadImage(card.depthMap);
      } catch {
        depthSource = ensureProcedural().depthCanvas;
      }
    } else {
      depthSource = ensureProcedural().depthCanvas;
    }

    const result = {
      diffuseSource,
      depthSource,
      width: diffuseSource.width || TEX_W,
      height: diffuseSource.height || TEX_H,
      dataUrl: null
    };
    cardAssetCache.set(card.id, result);
    return result;
  }

  // ==================== 原生 WebGL 封装 ====================

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createProgram(gl, vertSrc, fragSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function createQuadBuffer(gl) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    return buf;
  }

  function createTexture(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  // 离屏生成精细卡背雕花纹饰与 SHYI.ME 极简暗纹徽标（R = 雕花与双边框，G = SHYI.ME 徽标）
  function createBackOrnamentCanvas() {
    const c = document.createElement('canvas');
    c.width = TEX_W;
    c.height = TEX_H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, TEX_W, TEX_H);

    // 斜向防伪雕花细线底纹（裁切于内框内）
    ctx.save();
    traceRoundRect(ctx, 48, 48, TEX_W - 96, TEX_H - 96, 18);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.24)';
    ctx.lineWidth = 1.1;
    const step = 18;
    for (let d = -TEX_H; d < TEX_W + TEX_H; d += step) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + TEX_H * 0.72, TEX_H);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(d, TEX_H);
      ctx.lineTo(d + TEX_H * 0.72, 0);
      ctx.stroke();
    }
    ctx.restore();

    // 双层暗金/镭射雕花内边框
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.85)';
    ctx.lineWidth = 2.6;
    traceRoundRect(ctx, 36, 36, TEX_W - 72, TEX_H - 72, 22);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.62)';
    ctx.lineWidth = 1.5;
    traceRoundRect(ctx, 48, 48, TEX_W - 96, TEX_H - 96, 16);
    ctx.stroke();

    // 四角卷草对称装饰纹
    const drawCornerFlourish = (cx, cy, sx, sy) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      ctx.strokeStyle = 'rgba(255, 0, 0, 0.88)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 54);
      ctx.quadraticCurveTo(0, 0, 54, 0);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(8, 36);
      ctx.quadraticCurveTo(12, 12, 36, 8);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 0, 0, 0.9)';
      ctx.beginPath();
      ctx.arc(16, 16, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawCornerFlourish(54, 54, 1, 1);
    drawCornerFlourish(TEX_W - 54, 54, -1, 1);
    drawCornerFlourish(54, TEX_H - 54, 1, -1);
    drawCornerFlourish(TEX_W - 54, TEX_H - 54, -1, -1);

    // 居中暗纹双环徽章框
    ctx.save();
    ctx.translate(TEX_W / 2, TEX_H / 2);
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.68)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 128, 178, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 140, 190, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 居中 SHYI.ME 极简暗纹徽标（写入 G 通道保持锐利金属反光）
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    traceRoundRect(ctx, TEX_W / 2 - 92, TEX_H / 2 - 22, 184, 44, 22);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = 'rgb(0, 255, 0)';
    ctx.font = '700 22px "Space Mono", ui-monospace, monospace';
    ctx.fillText('SHYI.ME', TEX_W / 2, TEX_H / 2 + 1);

    ctx.font = '600 13px "Space Mono", ui-monospace, monospace';
    ctx.fillText('✦  HOLO ARCHIVE  ✦', TEX_W / 2, TEX_H / 2 + 150);
    ctx.fillText('✦  EST. 2026  ✦', TEX_W / 2, TEX_H / 2 - 150);
    ctx.restore();

    return c;
  }

  function createRenderer(canvas, fragSrc, mode) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: false })
      || canvas.getContext('webgl', { alpha: false, antialias: true, preserveDrawingBuffer: false });
    if (!gl) return null;

    const program = createProgram(gl, COMMON_VERT, fragSrc);
    if (!program) return null;

    gl.useProgram(program);
    const quad = createQuadBuffer(gl);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      uTilt: gl.getUniformLocation(program, 'uTilt'),
      uFoilMode: gl.getUniformLocation(program, 'uFoilMode'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uMusicPulse: gl.getUniformLocation(program, 'uMusicPulse'),
      uTexelSize: gl.getUniformLocation(program, 'uTexelSize'),
      uDiffuse: gl.getUniformLocation(program, 'uDiffuse'),
      uDepth: gl.getUniformLocation(program, 'uDepth'),
      uBackArt: gl.getUniformLocation(program, 'uBackArt')
    };

    let diffuseTex = null;
    let depthTex = null;
    let backArtTex = null;
    if (mode === 'front') {
      diffuseTex = createTexture(gl);
      depthTex = createTexture(gl);
      gl.uniform1i(uniforms.uDiffuse, 0);
      gl.uniform1i(uniforms.uDepth, 1);
      gl.uniform2f(uniforms.uTexelSize, 1 / TEX_W, 1 / TEX_H);
    } else if (mode === 'back') {
      backArtTex = createTexture(gl);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, backArtTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createBackOrnamentCanvas());
      gl.uniform1i(uniforms.uBackArt, 0);
    }

    return {
      gl,
      canvas,
      program,
      uniforms,
      uploadAssets(assets) {
        if (mode !== 'front') return;
        gl.useProgram(program);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, diffuseTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, assets.diffuseSource);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, depthTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, assets.depthSource);
        gl.uniform2f(uniforms.uTexelSize, 1 / assets.width, 1 / assets.height);
      },
      resize(cssW, cssH, dpr) {
        const w = Math.max(1, Math.round(cssW * dpr));
        const h = Math.max(1, Math.round(cssH * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
      },
      draw(tiltX, tiltY, foilMode, timeSec, musicPulse = 0) {
        gl.useProgram(program);
        gl.uniform2f(uniforms.uTilt, tiltX, tiltY);
        gl.uniform1f(uniforms.uFoilMode, foilMode);
        if (uniforms.uTime) gl.uniform1f(uniforms.uTime, timeSec);
        if (uniforms.uMusicPulse) gl.uniform1f(uniforms.uMusicPulse, musicPulse);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      dispose() {
        if (diffuseTex) gl.deleteTexture(diffuseTex);
        if (depthTex) gl.deleteTexture(depthTex);
        if (backArtTex) gl.deleteTexture(backArtTex);
        gl.deleteBuffer(quad);
        gl.deleteProgram(program);
      }
    };
  }

  // ==================== 本地图鉴收集进度（localStorage） ====================

  const COLLECTED_KEY = 'shyi_holo_collected_v1';
  function loadCollectedSet() {
    try {
      const raw = localStorage.getItem(COLLECTED_KEY);
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return new Set(Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : []);
    } catch {
      return new Set();
    }
  }

  function saveCollectedSet(set) {
    try {
      localStorage.setItem(COLLECTED_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }

  // ==================== DOM 搭建与交互控制器 ====================

  function mountHoloDeck() {
    if (document.getElementById('holo-deck-root')) return;

    const collected = loadCollectedSet();
    const toolbox = window.SHYI_TOOLBOX;

    const foilButtonsHtml = FOIL_ORDER.map((id) => {
      const f = DATA.foils[id] || { id, label: id };
      return `<button type="button" class="holo-deck-foil-btn" data-foil="${f.id}">${f.label}</button>`;
    }).join('');

    const panelInnerHtml = `
      <div class="holo-deck-panel">
        <div class="holo-deck-panel-head">
          <span class="holo-deck-panel-sub">双面全息 · 3D 浮雕</span>
          <span class="holo-deck-collection-badge" id="holo-deck-drawer-progress">已收集 ${collected.size}/${DATA.cards.length}</span>
        </div>
        <button type="button" class="holo-deck-stack-btn" id="holo-deck-stack-btn" aria-label="随机抽取一张扑克牌">
          <span class="holo-deck-mini-card holo-deck-mini-card--1" aria-hidden="true"></span>
          <span class="holo-deck-mini-card holo-deck-mini-card--2" aria-hidden="true"></span>
          <span class="holo-deck-mini-card holo-deck-mini-card--3" aria-hidden="true">
            <span class="holo-deck-mini-emblem">✦</span>
            <span class="holo-deck-mini-mark">SHYI.ME</span>
          </span>
        </button>
        <button type="button" class="holo-deck-draw-btn" id="holo-deck-draw-btn">随机抽一张</button>
        <div class="holo-deck-draw-hint">点击牌堆开启 3D 全息观览</div>
      </div>
    `;

    if (toolbox) {
      toolbox.registerTab({
        id: 'deck',
        label: '炫彩牌堆',
        order: 10,
        mount(panelEl) {
          panelEl.innerHTML = panelInnerHtml;
        }
      });
    }

    const root = document.createElement('div');
    root.id = 'holo-deck-root';
    root.className = 'holo-deck-root';
    root.innerHTML = `
      <div class="holo-deck-modal" id="holo-deck-modal" role="dialog" aria-modal="true" aria-labelledby="holo-deck-card-title" data-foil="prism" aria-hidden="true">
        <div class="holo-deck-ambient-glow" aria-hidden="true"></div>
        <span class="holo-deck-collection-badge holo-deck-modal-top-badge" id="holo-deck-modal-progress">已收集 ${collected.size}/${DATA.cards.length}</span>
        <button type="button" class="holo-deck-close" id="holo-deck-close" aria-label="关闭观览">&times;</button>
        <div class="holo-deck-stage" id="holo-deck-stage">
          <div class="holo-deck-card-entry" id="holo-deck-card-entry">
            <div class="holo-deck-card" id="holo-deck-card" role="button" tabindex="0" aria-label="全息扑克牌，点击或按空格翻转正反面">
              <div class="holo-deck-face holo-deck-face--front" id="holo-deck-face-front">
                <canvas class="holo-deck-canvas" id="holo-deck-front-canvas"></canvas>
              </div>
              <div class="holo-deck-face holo-deck-face--back" id="holo-deck-face-back">
                <canvas class="holo-deck-canvas" id="holo-deck-back-canvas"></canvas>
              </div>
            </div>
          </div>
        </div>
        <div class="holo-deck-hud">
          <div class="holo-deck-meta">
            <span class="holo-deck-card-num" id="holo-deck-card-num">01</span>
            <span class="holo-deck-card-title" id="holo-deck-card-title">—</span>
            <span class="holo-deck-card-side" id="holo-deck-card-side">正面 · 3D</span>
          </div>
          <div class="holo-deck-controls">
            <button type="button" class="holo-deck-btn" id="holo-deck-flip-btn">翻转卡牌</button>
            <button type="button" class="holo-deck-btn" id="holo-deck-redraw-btn">再抽一张</button>
            <div class="holo-deck-foil-group" role="group" aria-label="镀膜效果切换">
              ${foilButtonsHtml}
            </div>
          </div>
          <div class="holo-deck-tip">悬停倾斜体验视差 · 拖动甩动或单击翻转 · Esc 关闭</div>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    const stackBtn = document.getElementById('holo-deck-stack-btn');
    const drawBtn = document.getElementById('holo-deck-draw-btn');
    const drawerProgressEl = document.getElementById('holo-deck-drawer-progress');
    const modalProgressEl = document.getElementById('holo-deck-modal-progress');
    const modal = document.getElementById('holo-deck-modal');
    const closeBtn = document.getElementById('holo-deck-close');
    const stage = document.getElementById('holo-deck-stage');
    const cardEntry = document.getElementById('holo-deck-card-entry');
    const cardEl = document.getElementById('holo-deck-card');
    const faceFront = document.getElementById('holo-deck-face-front');
    const faceBack = document.getElementById('holo-deck-face-back');
    const frontCanvas = document.getElementById('holo-deck-front-canvas');
    const backCanvas = document.getElementById('holo-deck-back-canvas');
    const cardNumEl = document.getElementById('holo-deck-card-num');
    const cardTitleEl = document.getElementById('holo-deck-card-title');
    const cardSideEl = document.getElementById('holo-deck-card-side');
    const flipBtn = document.getElementById('holo-deck-flip-btn');
    const redrawBtn = document.getElementById('holo-deck-redraw-btn');
    const foilButtons = Array.from(root.querySelectorAll('.holo-deck-foil-btn'));

    function updateCollectionBadges() {
      const text = `已收集 ${collected.size}/${DATA.cards.length}`;
      const done = collected.size >= DATA.cards.length;
      [drawerProgressEl, modalProgressEl].forEach((el) => {
        if (!el) return;
        el.textContent = text;
        el.classList.toggle('is-complete', done);
      });
    }
    updateCollectionBadges();

    // WebGL 初始化（懒建于首次打开弹窗，支持自动降级）
    let frontRenderer = null;
    let backRenderer = null;
    let glInitialized = false;
    let useFallback = false;
    let fallbackFrontImg = null;

    function initWebGLIfNeeded() {
      if (glInitialized) return;
      glInitialized = true;
      try {
        frontRenderer = createRenderer(frontCanvas, FRONT_FRAG, 'front');
        backRenderer = createRenderer(backCanvas, BACK_FRAG, 'back');
        if (!frontRenderer || !backRenderer) {
          throw new Error('WebGL unavailable');
        }
      } catch {
        useFallback = true;
        root.classList.add('is-fallback');
        frontCanvas.style.display = 'none';
        backCanvas.style.display = 'none';

        fallbackFrontImg = document.createElement('img');
        fallbackFrontImg.className = 'holo-deck-fallback-img';
        fallbackFrontImg.alt = '';
        fallbackFrontImg.draggable = false;
        const sheen = document.createElement('div');
        sheen.className = 'holo-deck-fallback-sheen';
        faceFront.append(fallbackFrontImg, sheen);

        const backSheen = document.createElement('div');
        backSheen.className = 'holo-deck-fallback-sheen';
        faceBack.append(backSheen);
      }
    }

    // ==================== 状态与物理变量 ====================

    let modalOpen = false;
    let currentCard = null;
    let currentFoil = 'prism';
    let lastDrawnId = null;
    let dealToken = 0;

    // 旋转角与弹簧物理状态
    const spring = {
      pitch: 0,
      pitchVel: 0,
      targetPitch: 0,
      yaw: 0,
      yawVel: 0,
      targetYaw: 0,
      flipBase: 0,      // 目标翻面基准（0 / 180 / 360... 的整数倍 180）
      dragOffset: 0,    // 拖拽叠加角
      currentFlip: 0,   // 当前渲染翻转角
      flipVel: 0        // 翻转角速度（deg/s）
    };

    let hoveringCard = false;
    let pointerDragging = false;
    let pointerMoved = false;
    let pointerId = null;
    let dragStartX = 0;
    let lastDragX = 0;
    let lastDragTime = 0;
    let dragVelocityDeg = 0;

    // 渲染循环与自适应 DPR
    let rafId = 0;
    let lastFrameTime = 0;
    let animStartTime = 0;
    let currentDpr = Math.min(window.devicePixelRatio || 1, 2);
    let slowFrameCount = 0;

    function updateSideLabel() {
      const normalized = ((Math.round(spring.flipBase / 180) % 2) + 2) % 2;
      cardSideEl.textContent = normalized === 0 ? '正面 · 3D' : '背面 · 全息';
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

    function pickRandomCard() {
      const pool = DATA.cards;
      if (pool.length === 1) return pool[0];
      let next = pool[Math.floor(Math.random() * pool.length)];
      if (next.id === lastDrawnId) {
        const idx = (pool.indexOf(next) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
        next = pool[idx];
      }
      lastDrawnId = next.id;
      return next;
    }

    async function applyCard(card, startBackFirst = false) {
      currentCard = card;
      if (card?.id && !collected.has(card.id)) {
        collected.add(card.id);
        saveCollectedSet(collected);
        updateCollectionBadges();
      }
      cardNumEl.textContent = card.number || '—';
      cardTitleEl.textContent = card.title || `${card.suit} ${card.rank}`;
      setFoil(card.foil || 'prism');

      spring.pitch = 0;
      spring.pitchVel = 0;
      spring.targetPitch = 0;
      spring.yaw = 0;
      spring.yawVel = 0;
      spring.targetYaw = 0;
      spring.dragOffset = 0;
      spring.flipVel = 0;
      spring.flipBase = startBackFirst ? 180 : 0;
      spring.currentFlip = startBackFirst ? 180 : 0;
      updateSideLabel();

      const myToken = ++dealToken;
      const assets = await resolveCardAssets(card);
      if (myToken !== dealToken) return;

      if (!useFallback && frontRenderer) {
        frontRenderer.uploadAssets(assets);
      } else if (fallbackFrontImg) {
        if (assets.diffuseSource instanceof HTMLCanvasElement) {
          if (!assets.dataUrl) assets.dataUrl = assets.diffuseSource.toDataURL('image/png');
          fallbackFrontImg.src = assets.dataUrl;
        } else if (assets.diffuseSource && assets.diffuseSource.src) {
          fallbackFrontImg.src = assets.diffuseSource.src;
        }
      }
    }

    function syncCanvasSize() {
      if (useFallback || !frontRenderer || !backRenderer) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      frontRenderer.resize(rect.width, rect.height, currentDpr);
      backRenderer.resize(rect.width, rect.height, currentDpr);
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

    function tick(now) {
      rafId = 0;
      if (!modalOpen || document.hidden) return;

      const rawDtMs = now - lastFrameTime;
      const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));
      lastFrameTime = now;

      // 自适应 DPR：若连续帧耗时 > 28ms 自动降采样保护流畅度
      if (!useFallback && rawDtMs > 28) {
        slowFrameCount += 1;
        if (slowFrameCount >= 8 && currentDpr > 1.0) {
          currentDpr = currentDpr > 1.35 ? 1.25 : 1.0;
          slowFrameCount = 0;
          syncCanvasSize();
        }
      } else {
        slowFrameCount = Math.max(0, slowFrameCount - 1);
      }

      const elapsed = (now - animStartTime) / 1000;

      // 静置呼吸微动（尊重 prefers-reduced-motion）
      if (!hoveringCard && !pointerDragging) {
        if (reducedMotionQuery.matches) {
          spring.targetPitch = 0;
          spring.targetYaw = 0;
        } else {
          spring.targetPitch = Math.sin(elapsed * 1.15) * 4.2 + Math.sin(elapsed * 0.52) * 1.8;
          spring.targetYaw = Math.cos(elapsed * 0.88) * 6.5 + Math.sin(elapsed * 0.43) * 2.4;
        }
      }

      // 弹簧阻尼物理模型（倾斜角）
      const stiffness = 190;
      const damping = 18;
      const ax = (spring.targetPitch - spring.pitch) * stiffness - spring.pitchVel * damping;
      const ay = (spring.targetYaw - spring.yaw) * stiffness - spring.yawVel * damping;
      spring.pitchVel += ax * dt;
      spring.pitch += spring.pitchVel * dt;
      spring.yawVel += ay * dt;
      spring.yaw += spring.yawVel * dt;

      // 翻转角阻尼（拖拽时直接跟随，松手后惯性回弹/翻面）
      if (pointerDragging) {
        spring.currentFlip = spring.flipBase + spring.dragOffset;
      } else {
        const flipStiffness = 155;
        const flipDamping = 17;
        const af = (spring.flipBase - spring.currentFlip) * flipStiffness - spring.flipVel * flipDamping;
        spring.flipVel += af * dt;
        spring.currentFlip += spring.flipVel * dt;
      }

      const totalYaw = spring.yaw + spring.currentFlip;
      cardEl.style.transform = `rotateX(${spring.pitch.toFixed(3)}deg) rotateY(${totalYaw.toFixed(3)}deg)`;

      // 归一化倾角传入 WebGL 着色器（与 CSS rotateX / rotateY 物理视角方向严格一致）
      const normTiltX = Math.max(-1, Math.min(1, spring.yaw / 24));
      const normTiltY = Math.max(-1, Math.min(1, -spring.pitch / 20));
      const flipRad = (spring.currentFlip * Math.PI) / 180;
      const sinFlip = Math.sin(flipRad);
      // 翻面瞬间给着色器叠一点动态光带位移
      const effectiveTiltX = Math.max(-1.1, Math.min(1.1, normTiltX + sinFlip * 0.28));
      const foilIdx = FOIL_INDEX[currentFoil] ?? 0;

      if (useFallback) {
        cardEl.style.setProperty('--holo-deck-rx', `${spring.pitch.toFixed(2)}deg`);
        cardEl.style.setProperty('--holo-deck-ry', `${totalYaw.toFixed(2)}deg`);
        cardEl.style.setProperty('--holo-deck-tilt-x', effectiveTiltX.toFixed(3));
        cardEl.style.setProperty('--holo-deck-tilt-y', normTiltY.toFixed(3));
      } else if (frontRenderer && backRenderer) {
        const facingFront = Math.cos(flipRad) >= -0.08;
        const facingBack = Math.cos(flipRad) <= 0.08;
        const musicPulse = toolbox ? toolbox.getMusicPulse(elapsed).pulse : 0;
        // 仅绘制当前可见面，节省一半片元着色器开销
        if (facingFront) {
          frontRenderer.draw(effectiveTiltX, normTiltY, foilIdx, elapsed, musicPulse);
        }
        if (facingBack) {
          backRenderer.draw(-effectiveTiltX, normTiltY, foilIdx, elapsed, musicPulse);
        }
      }

      rafId = requestAnimationFrame(tick);
    }

    function openModal() {
      initWebGLIfNeeded();
      if (toolbox) toolbox.close();
      modalOpen = true;
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      syncCanvasSize();
      const picked = pickRandomCard();
      applyCard(picked, false);
      startLoop();
      cardEl.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        if (modalOpen) cardEl.focus({ preventScroll: true });
      });
      setTimeout(() => {
        if (modalOpen) cardEl.focus({ preventScroll: true });
      }, 60);
    }

    function closeModal() {
      if (!modalOpen) return;
      modalOpen = false;
      hoveringCard = false;
      pointerDragging = false;
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      stopLoop();
      if (toolbox) toolbox.focusEar();
    }

    function flipCard() {
      spring.flipBase += 180;
      spring.flipVel += 220;
      updateSideLabel();
    }

    function redrawCard() {
      if (cardEntry.classList.contains('is-dealing')) return;
      cardEntry.classList.add('is-dealing');
      setTimeout(() => {
        const next = pickRandomCard();
        applyCard(next, false).finally(() => {
          requestAnimationFrame(() => {
            cardEntry.classList.remove('is-dealing');
          });
        });
      }, 210);
    }

    // ==================== 事件绑定 ====================

    if (stackBtn) {
      stackBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openModal();
      });
    }

    if (drawBtn) {
      drawBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openModal();
      });
    }

    closeBtn.addEventListener('click', closeModal);

    // 仅当按下起点就在遮罩空白处时才允许关闭弹窗（彻底修复拖拽甩牌到边缘松手误退回主页）
    let backdropPointerDown = false;
    let suppressBackdropClickUntil = 0;

    modal.addEventListener('pointerdown', (e) => {
      backdropPointerDown = e.target === modal;
    });

    modal.addEventListener('click', (e) => {
      if (e.target !== modal) {
        backdropPointerDown = false;
        return;
      }
      if (performance.now() < suppressBackdropClickUntil) {
        backdropPointerDown = false;
        return;
      }
      if (backdropPointerDown) {
        backdropPointerDown = false;
        closeModal();
      }
    });

    flipBtn.addEventListener('click', flipCard);
    redrawBtn.addEventListener('click', redrawCard);

    foilButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        setFoil(btn.dataset.foil);
      });
    });

    // 悬停倾斜微动（Pointer Move）
    stage.addEventListener('pointermove', (e) => {
      if (!modalOpen || pointerDragging) return;
      if (e.pointerType === 'touch') return;
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      hoveringCard = true;
      spring.targetYaw = Math.max(-1, Math.min(1, nx)) * 22;
      spring.targetPitch = Math.max(-1, Math.min(1, -ny)) * 18;
    });

    stage.addEventListener('pointerleave', () => {
      hoveringCard = false;
    });

    // 拖拽甩动翻转 & 点击翻转（绑定在 stage + window 追踪，大幅提升鼠标翻转手感且永不误关弹窗）
    const DEG_PER_PX = 0.95;

    function handleStagePointerDown(e) {
      if (!modalOpen || e.button === 2) return;
      e.preventDefault();
      backdropPointerDown = false;
      pointerDragging = true;
      pointerMoved = false;
      pointerId = e.pointerId;
      dragStartX = e.clientX;
      lastDragX = e.clientX;
      lastDragTime = performance.now();
      dragVelocityDeg = 0;
      spring.dragOffset = 0;
      spring.flipVel = 0;
      try {
        stage.setPointerCapture(pointerId);
      } catch {
        // Ignore capture failure
      }
    }

    function handleStagePointerMove(e) {
      if (!pointerDragging || e.pointerId !== pointerId) return;
      const totalDx = e.clientX - dragStartX;
      if (Math.abs(totalDx) > 8) pointerMoved = true;

      const now = performance.now();
      const dtSec = Math.max(0.004, (now - lastDragTime) / 1000);
      const stepDx = e.clientX - lastDragX;
      const instVel = (stepDx * DEG_PER_PX) / dtSec;
      dragVelocityDeg = dragVelocityDeg * 0.45 + instVel * 0.55;
      lastDragX = e.clientX;
      lastDragTime = now;

      spring.dragOffset = totalDx * DEG_PER_PX;
      const rect = stage.getBoundingClientRect();
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      spring.targetPitch = Math.max(-1, Math.min(1, -ny)) * 10;
    }

    function endDrag(e) {
      if (!pointerDragging || (e.pointerId !== undefined && e.pointerId !== pointerId)) return;
      pointerDragging = false;
      suppressBackdropClickUntil = performance.now() + 340;
      backdropPointerDown = false;
      try {
        stage.releasePointerCapture(pointerId);
      } catch {
        // Ignore
      }
      pointerId = null;

      if (!pointerMoved) {
        spring.dragOffset = 0;
        flipCard();
        return;
      }

      const dragged = spring.dragOffset;
      spring.currentFlip = spring.flipBase + dragged;
      spring.dragOffset = 0;
      spring.flipVel = Math.max(-1050, Math.min(1050, dragVelocityDeg));

      // 轻拖过 45° 或顺手一甩（≥200°/s）即可丝滑翻转 180°
      if (Math.abs(dragged) >= 45 || Math.abs(dragVelocityDeg) >= 200) {
        const dir = dragged !== 0 ? Math.sign(dragged) : Math.sign(dragVelocityDeg);
        spring.flipBase += dir * 180;
        updateSideLabel();
      }
    }

    stage.addEventListener('pointerdown', handleStagePointerDown);
    window.addEventListener('pointermove', handleStagePointerMove, { passive: true });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // 键盘捕获监听（阻止 Space 误触背景音乐播放/暂停）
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
          const onButton = active instanceof Element && active !== cardEl && active.closest('button');
          if (onButton) return;
          e.preventDefault();
          e.stopPropagation();
          flipCard();
        }
      },
      true
    );

    // 页面不可见时彻底停止 rAF 渲染循环
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else if (modalOpen) {
        startLoop();
      }
    });

    window.addEventListener(
      'resize',
      () => {
        if (modalOpen) syncCanvasSize();
      },
      { passive: true }
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHoloDeck);
  } else {
    mountHoloDeck();
  }
})();
