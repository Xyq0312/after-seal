/*
 * 《密封之后》AFTER SEAL
 * 参数与物种表
 * 所有速率单位：每小时（/h）；浓度单位：mg/L；碳量单位：mgC/L
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});

  const CONST = {
    DT: 60,                 // 固定模拟步长（秒）—— 决定可复现性
    Q10: 2.0,
    REF_T: 22,              // Q10 参考温度
    O2_PER_C: 2.667,        // mg O2 / mgC（呼吸）
    CO2_PER_C: 3.667,       // mg CO2 / mgC
    NITRIF_O2: 4.57,        // mg O2 / mgN
    C_N: 10,                // 生物量 C:N（质量比，介于藻类与水生植物之间）
    C_P: 300,               // 生物量 C:P
    LIGHT_MAX: 900,         // 满功率灯的表面 PAR（µmol/m²/s）
    AMBIENT: 6,             // 环境散射光
    LAMP_HEAT: 4.2,         // 满功率灯对水温的抬升（℃）
    KLA_OPEN: 1.6,          // 敞口复氧系数（/h）
    KLA_SEALED: 0.003,      // 密封时仅与顶空微量交换
    CO2_SAT: 0.6,           // 空气平衡 CO2（mg/L）
    DEPTH: 0.22,            // 水深（m）
    VOL_DEFAULT: 5,         // L
    BIO_PER_C: 1 / 0.09,    // 湿重 g -> 碳 mg 的换算（1g 湿 ≈ 90mgC）
  };

  /* ------------------------------------------------------------------ *
   *  物种表
   *  kind: flora(池化植物/藻) | fauna(个体动物) | micro(池化微生物)
   * ------------------------------------------------------------------ */
  const SPECIES = {

    /* ---------------- 生产者 ---------------- */
    chlorella: {
      id: 'chlorella', kind: 'flora', sub: 'algae', role: 'producer',
      name: '小球藻', latin: 'Chlorella vulgaris',
      tag: '产氧主力',
      mu: 0.110, resp: 0.005, mort: 0.0045,
      kI: 70, kC: 0.5, kN: 0.02, kP: 0.003,
      temp: [13, 33], tempOpt: 25,
      turb: 1.15, seedC: 1.2, edible: true,
      desc: '单细胞绿藻，繁殖极快。白天是瓶中的产氧主力，一旦过量，水会变绿、遮住下层的光。',
      hint: '过量 → 藻华 → 水浊 → 底层缺氧'
    },
    microcystis: {
      id: 'microcystis', kind: 'flora', sub: 'algae', role: 'producer',
      name: '微囊藻', latin: 'Microcystis aeruginosa',
      tag: '高温爆发 / 产毒',
      mu: 0.120, resp: 0.006, mort: 0.003,
      kI: 45, kC: 0.35, kN: 0.015, kP: 0.002,
      temp: [18, 34], tempOpt: 29,
      turb: 2.4, seedC: 0.8, edible: false,
      toxic: 0.0026, nfix: 0.0018,
      desc: '蓝细菌。高温、静水、高氮时压倒绿藻，并释放藻毒素；能固氮，等于绕开了氮限制。',
      hint: '高温 + 高氮 → 优势种替换'
    },
    ceratophyllum: {
      id: 'ceratophyllum', kind: 'flora', sub: 'plant', role: 'producer',
      name: '金鱼藻', latin: 'Ceratophyllum demersum',
      tag: '沉水植物',
      mu: 0.012, resp: 0.0012, mort: 0.00045,
      kI: 140, kC: 0.35, kN: 0.05, kP: 0.006,
      temp: [10, 30], tempOpt: 22,
      turb: 0.05, seedC: 18, edible: false,
      desc: '沉水植物。产氧量大、能给虾提供庇护，但需要足够的光；水一浑，它先撑不住。',
      hint: '光照不足 → 衰亡 → 藻类接管'
    },
    moss: {
      id: 'moss', kind: 'flora', sub: 'plant', role: 'producer',
      name: '爪哇莫斯', latin: 'Vesicularia dubyana',
      tag: '耐阴 / 庇护所',
      mu: 0.006, resp: 0.0010, mort: 0.00040,
      kI: 55, kC: 0.30, kN: 0.04, kP: 0.005,
      temp: [12, 30], tempOpt: 22,
      turb: 0.02, seedC: 14, edible: false,
      desc: '耐阴的附着苔藓。长得慢，但稳；是幼虾最好的藏身处。',
      hint: '低光环境的稳定器'
    },
    duckweed: {
      id: 'duckweed', kind: 'flora', sub: 'float', role: 'producer',
      name: '浮萍', latin: 'Lemna minor',
      tag: '遮光 / 吸氮',
      mu: 0.020, resp: 0.0018, mort: 0.0012,
      kI: 120, kC: 0.5, kN: 0.02, kP: 0.003,
      temp: [10, 32], tempOpt: 24,
      turb: 0.0, seedC: 4, edible: false, shade: 0.9,
      desc: '浮水植物。吸氮磷极强，但会把光挡在水面上——它救水质的方式，是饿死水下的植物。',
      hint: '净水同时遮光，是双刃剑'
    },
    hyacinth: {
      id: 'hyacinth', kind: 'flora', sub: 'float', role: 'invader',
      name: '水葫芦', latin: 'Eichhornia crassipes',
      tag: '入侵 / 疯长',
      mu: 0.030, resp: 0.0018, mort: 0.0008,
      kI: 100, kC: 0.4, kN: 0.015, kP: 0.002,
      temp: [16, 34], tempOpt: 27,
      turb: 0.0, seedC: 5, edible: false, shade: 1.6,
      desc: '入侵种。生长速度远超本土植物，几天就能盖满水面，水下从此不见天日。',
      hint: '一旦放任，水下生态先死'
    },

    /* ---------------- 消费者 ---------------- */
    shrimp: {
      id: 'shrimp', kind: 'fauna', role: 'consumer',
      name: '黑壳虾', latin: 'Neocaridina denticulata',
      tag: '清洁工 / 敏感',
      mass: 0.30, o2: 0.26, intake: 0.042,
      diet: ['biofilm', 'algae', 'detritus', 'feed'], dietW: [0.40, 0.28, 0.22, 0.10],
      o2Min: 4.0, nh3Max: 0.020, temp: [16, 29], tempOpt: 23, starve: 1.0,
      repro: 0.020, mature: 60, lifespan: 420, health: 100,
      desc: '吃藻膜和残饵的清洁工。对溶氧极敏感——它是这个瓶子里最早报警的那一个。',
      hint: '溶氧 < 4 就开始躺尸'
    },
    snail: {
      id: 'snail', kind: 'fauna', role: 'consumer',
      name: '扁卷螺', latin: 'Planorbella duryi',
      tag: '刮藻 / 繁殖快',
      mass: 0.22, o2: 0.13, intake: 0.10,
      diet: ['algae', 'biofilm'], dietW: [0.6, 0.4],
      o2Min: 2.5, nh3Max: 0.045, temp: [12, 31], tempOpt: 24, starve: 0.5,
      repro: 0.055, mature: 40, lifespan: 500, health: 100,
      desc: '贴着玻璃刮藻的螺。繁殖快、耐受强；藻被吃光之后，它们会开始互相消耗，然后饿死。',
      hint: '藻尽 → 螺饿死 → 藻反弹'
    },
    fish: {
      id: 'fish', kind: 'fauna', role: 'consumer',
      name: '斑马鱼', latin: 'Danio rerio',
      tag: '观赏 / 高耗氧',
      mass: 0.45, o2: 0.38, intake: 0.040,
      diet: ['zoo', 'feed', 'shrimp'], dietW: [0.6, 0.4, 0.05],
      o2Min: 4.5, nh3Max: 0.015, temp: [16, 30], tempOpt: 26, starve: 3.5,
      repro: 0.008, mature: 90, lifespan: 900, health: 100,
      desc: '漂亮，脆弱。耗氧和产氨都高，是"这个瓶子能不能养鱼"这道题的答案本身。',
      hint: '密封瓶里最先死的就是它'
    },
    dragonfly: {
      id: 'dragonfly', kind: 'fauna', role: 'invader',
      name: '蜻蜓幼虫', latin: 'Anisoptera larva',
      tag: '捕食者',
      mass: 0.85, o2: 0.38, intake: 0.10,
      diet: ['shrimp', 'zoo', 'snail'], dietW: [0.7, 0.2, 0.1],
      o2Min: 3.5, nh3Max: 0.03, temp: [12, 30], tempOpt: 22,
      repro: 0.0, mature: 9999, lifespan: 300, health: 100,
      desc: '水里最冷酷的猎手。它会替你控住虾口——然后在你没注意的时候，把虾吃干净。',
      hint: '生物防治的代价'
    },
    applesnail: {
      id: 'applesnail', kind: 'fauna', role: 'invader',
      name: '福寿螺', latin: 'Pomacea canaliculata',
      tag: '入侵 / 吃水草',
      mass: 1.6, o2: 0.26, intake: 0.30,
      diet: ['plants', 'algae'], dietW: [0.8, 0.2],
      o2Min: 2.0, nh3Max: 0.05, temp: [14, 34], tempOpt: 27,
      repro: 0.10, mature: 50, lifespan: 700, health: 100,
      desc: '入侵种。食谱直指沉水植物，繁殖速度惊人；一旦成势，只能靠"更狠的猎手"而不是药。',
      hint: '植物消失的第一原因'
    },

    /* ---------------- 微生物 ---------------- */
    zoo: {
      id: 'zoo', kind: 'micro', role: 'consumer',
      name: '水蚤', latin: 'Daphnia pulex',
      tag: '滤食 / 指示种',
      mu: 0.055, mort: 0.012, seedC: 0.35,
      kI: 30, kAlgae: 0.35, temp: [10, 30], tempOpt: 22,
      desc: '滤食藻类的小甲壳动物。它是水质指示生物：水蚤消失，往往比鱼先预告崩溃。',
      hint: '藻少 → 水蚤少 → 鱼饿'
    }
  };

  /* 生物的角色归一 */
  const ROLE_LABEL = {
    producer: '生产者', consumer: '消费者', decomposer: '分解者',
    invader: '入侵种', pathogen: '病原'
  };

  /* 病原 */
  const PATHOGENS = {
    vibrio: {
      id: 'vibrio', name: '弧菌', latin: 'Vibrio sp.', target: 'shrimp',
      beta: 0.055, vir: 0.035, recover: 0.012, envGrowth: 0.10,
      trigger: { o2: 4.2, temp: 26 }, color: '#c96a5a',
      desc: '条件致病菌。低氧、高温时爆发，虾先僵直、再发白。'
    },
    ich: {
      id: 'ich', name: '白点虫', latin: 'Ichthyophthirius multifiliis', target: 'fish',
      beta: 0.045, vir: 0.030, recover: 0.020, envGrowth: 0.04,
      trigger: { density: 1 }, color: '#d8d2c4',
      desc: '鱼体上的小白点。密度越高传得越快，捞走病鱼是真有效的办法。'
    },
    sapro: {
      id: 'sapro', name: '水霉', latin: 'Saprolegnia sp.', target: 'all',
      beta: 0.030, vir: 0.022, recover: 0.008, envGrowth: 0.02,
      trigger: { health: 55 }, color: '#b8b09a',
      desc: '伤口上的白毛。只有虚弱的个体才会被它击倒，是"结果"而不是"原因"。'
    }
  };

  /* 反应性：不同动物对不同病原的易感度 */
  const SUSCEPT = { shrimp: 1.0, snail: 0.25, fish: 1.0, dragonfly: 0.4, applesnail: 0.6 };

  ECO.params = { CONST, SPECIES, PATHOGENS, SUSCEPT, ROLE_LABEL };
})(typeof window !== 'undefined' ? window : globalThis);
