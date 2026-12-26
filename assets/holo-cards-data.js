/* 完整 54 张标准炫彩扑克牌组配置
 *
 * 后续替换真实卡面插画与深度图的方法：
 * 1. 将卡面图片（PNG/WebP，建议比例 5:7，例如 800×1120）和对应的灰度深度图
 *    （可用 Depth Anything V2 生成或手绘；白色=凸起前景，黑色=凹陷背景）
 *    放入 `assets/cards/` 目录。
 * 2. 在对应卡牌对象中填入路径，例如：
 *      frontImage: 'assets/cards/spade-a.webp',
 *      depthMap: 'assets/cards/spade-a-depth.webp',
 * 3. 组件会自动加载真实图片并套用同一套 WebGL POM 3D 立体浮雕 + 全息镀膜，
 *    无需修改任何着色器或组件代码。任一字段为 `null` 时会自动使用高清程序化占位图。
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

  const SUITS = [
    {
      key: 'spade',
      name: '黑桃',
      foilOrder: ['prism', 'aurora', 'gold'],
      titles: {
        A: '星穹之刃', 2: '双影长矛', 3: '三曜棱矢', 4: '四象方阵', 5: '五芒星盾',
        6: '六弦暗流', 7: '七星秘仪', 8: '八荒风标', 9: '九霄寒锋', 10: '十方天枢',
        J: '霜刃侍从', Q: '霜羽女皇', K: '暮影君王'
      }
    },
    {
      key: 'heart',
      name: '红桃',
      foilOrder: ['aurora', 'prism', 'gold'],
      titles: {
        A: '绯夜之心', 2: '双生潮汐', 3: '三色极光', 4: '四时暖烬', 5: '五瓣琉璃',
        6: '六月晚霞', 7: '七彩梦境', 8: '八音回响', 9: '九重霓虹', 10: '十里花焰',
        J: '星火骑士', Q: '幻彩玫瑰', K: '极光圣王'
      }
    },
    {
      key: 'club',
      name: '梅花',
      foilOrder: ['gold', 'aurora', 'prism'],
      titles: {
        A: '曜石之冕', 2: '双叶晨露', 3: '三叶秘徽', 4: '四季青铜', 5: '五重年轮',
        6: '六角苔印', 7: '七曜松纹', 8: '八卦古印', 9: '九曲藤章', 10: '十叠冠冕',
        J: '辉光游侠', Q: '翠影祭司', K: '铸金权杖'
      }
    },
    {
      key: 'diamond',
      name: '方片',
      foilOrder: ['prism', 'gold', 'aurora'],
      titles: {
        A: '折射棱晶', 2: '双面镜曜', 3: '三棱光谱', 4: '四方金箔', 5: '五彩晶簇',
        6: '六面水晶', 7: '七色折光', 8: '八棱星钻', 9: '九曜金沙', 10: '十面华冕',
        J: '流金斥候', Q: '晨曦灵主', K: '琉璃星主'
      }
    }
  ];

  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const CARDS = [];
  let seq = 1;

  SUITS.forEach((suit) => {
    RANKS.forEach((rank, idx) => {
      const foil = suit.foilOrder[idx % suit.foilOrder.length];
      CARDS.push({
        id: `${suit.key}-${rank.toLowerCase()}`,
        number: String(seq).padStart(2, '0'),
        rank,
        suit: suit.key,
        title: `${suit.name} ${rank} · ${suit.titles[rank]}`,
        foil,
        frontImage: null,
        depthMap: null
      });
      seq += 1;
    });
  });

  // 大小王（53 / 54）
  CARDS.push({
    id: 'joker-black',
    number: '53',
    rank: 'JOKER',
    suit: 'joker-black',
    title: '小王 · 银月幻戏',
    foil: 'aurora',
    frontImage: null,
    depthMap: null
  });
  CARDS.push({
    id: 'joker-red',
    number: '54',
    rank: 'JOKER',
    suit: 'joker-red',
    title: '大王 · 日冕愚者',
    foil: 'prism',
    frontImage: null,
    depthMap: null
  });

  window.HOLO_CARDS_DATA = {
    foils: FOIL_PRESETS,
    foilOrder: ['prism', 'aurora', 'gold'],
    cards: CARDS
  };
})();
