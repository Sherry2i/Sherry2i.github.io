/* 全息炫彩扑克牌组配置
 *
 * 后续替换真实卡面插画与深度图的方法：
 * 1. 将卡面图片（PNG/WebP，建议比例 5:7，例如 800×1120）和对应的灰度深度图
 *    （可用 Depth Anything V2 生成或手绘；白色=凸起前景，黑色=凹陷背景）
 *    放入 `assets/cards/` 目录。
 * 2. 在下方对应卡牌对象中填入路径，例如：
 *      frontImage: 'assets/cards/spade-a.webp',
 *      depthMap: 'assets/cards/spade-a-depth.webp',
 * 3. 组件会自动加载真实图片并直接套用同一套 WebGL POM 3D 立体浮雕 + 全息镀膜，
 *    无需修改任何着色器或组件代码。任一字段保持为 `null` 时会自动使用高清程序化占位图。
 */
(() => {
  const FOIL_PRESETS = {
    prism: {
      id: 'prism',
      label: 'Prism',
      title: '全光谱棱镜'
    },
    aurora: {
      id: 'aurora',
      label: 'Aurora',
      title: '极光青紫粉'
    },
    gold: {
      id: 'gold',
      label: 'Gold',
      title: '暗金鎏光'
    }
  };

  const CARDS = [
    {
      id: 'spade-a',
      number: '01',
      rank: 'A',
      suit: 'spade',
      title: '黑桃 A · 星穹之刃',
      foil: 'prism',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'heart-a',
      number: '02',
      rank: 'A',
      suit: 'heart',
      title: '红桃 A · 绯夜之心',
      foil: 'aurora',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'club-a',
      number: '03',
      rank: 'A',
      suit: 'club',
      title: '梅花 A · 曜石之冕',
      foil: 'gold',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'diamond-a',
      number: '04',
      rank: 'A',
      suit: 'diamond',
      title: '方片 A · 折射棱晶',
      foil: 'prism',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'spade-k',
      number: '05',
      rank: 'K',
      suit: 'spade',
      title: '黑桃 K · 暮影君王',
      foil: 'gold',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'heart-k',
      number: '06',
      rank: 'K',
      suit: 'heart',
      title: '红桃 K · 极光圣王',
      foil: 'aurora',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'club-k',
      number: '07',
      rank: 'K',
      suit: 'club',
      title: '梅花 K · 铸金权杖',
      foil: 'gold',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'diamond-k',
      number: '08',
      rank: 'K',
      suit: 'diamond',
      title: '方片 K · 琉璃星主',
      foil: 'prism',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'spade-q',
      number: '09',
      rank: 'Q',
      suit: 'spade',
      title: '黑桃 Q · 霜羽女皇',
      foil: 'aurora',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'heart-q',
      number: '10',
      rank: 'Q',
      suit: 'heart',
      title: '红桃 Q · 幻彩玫瑰',
      foil: 'prism',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'club-j',
      number: '11',
      rank: 'J',
      suit: 'club',
      title: '梅花 J · 辉光游侠',
      foil: 'aurora',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'diamond-j',
      number: '12',
      rank: 'J',
      suit: 'diamond',
      title: '方片 J · 流金斥候',
      foil: 'gold',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'joker-black',
      number: '13',
      rank: 'JOKER',
      suit: 'joker-black',
      title: '小王 · 银月幻戏',
      foil: 'aurora',
      frontImage: null,
      depthMap: null
    },
    {
      id: 'joker-red',
      number: '14',
      rank: 'JOKER',
      suit: 'joker-red',
      title: '大王 · 日冕愚者',
      foil: 'prism',
      frontImage: null,
      depthMap: null
    }
  ];

  window.HOLO_CARDS_DATA = {
    foils: FOIL_PRESETS,
    foilOrder: ['prism', 'aurora', 'gold'],
    cards: CARDS
  };
})();
