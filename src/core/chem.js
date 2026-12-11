/*
 * 化学与物理辅助函数
 * 只做纯计算，不持有状态
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const { CONST } = ECO.params;

  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* 溶氧饱和浓度 mg/L（淡水多项式 + 盐度修正） */
  function o2sat(T, S) {
    T = clamp(T, 0, 40);
    let v = 14.652 - 0.41022 * T + 0.007991 * T * T - 0.000077774 * T * T * T;
    v *= (1 - 0.0055 * (S || 0));
    return clamp(v, 2, 15);
  }

  /* 碳酸一级电离常数 pKa1 随温度变化 */
  const pKa1 = T => 6.35 - 0.011 * (T - 25);

  /* 由 CO2 与 KH 求 pH（碳酸盐体系近似） */
  function phFromCO2(co2, kh, T) {
    const alk = Math.max(kh, 0.05) / 2.8;          // meq/L
    const hco3 = alk;                               // mmol/L ≈ 碱度
    const co2m = Math.max(co2, 0.02) / 44;          // mmol/L
    const ph = pKa1(T) + Math.log10(hco3 / co2m);
    return clamp(ph, 5.2, 9.6);
  }

  /* 由 pH 与 KH 反求 CO2 */
  function co2FromPH(ph, kh, T) {
    const hco3 = Math.max(kh, 0.05) / 2.8;
    const co2m = hco3 * Math.pow(10, pKa1(T) - ph);
    return clamp(co2m * 44, 0.02, 90);
  }

  /* 未离子化氨占比 */
  function nh3Fraction(ph, T) {
    const pKa = 0.09018 + 2729.92 / (T + 273.15);
    return 1 / (1 + Math.pow(10, pKa - ph));
  }

  /* 温度系数 */
  const q10 = T => Math.pow(CONST.Q10, (T - CONST.REF_T) / 10);

  /* 温度适宜度 0..1（对称钟形） */
  function tempFactor(T, range, opt) {
    const sigma = Math.max(2.5, (range[1] - range[0]) / 4.2);
    return Math.exp(-Math.pow((T - opt) / sigma, 2));
  }

  /* 光衰减系数 1/m */
  function kdOf(state) {
    const f = state.flora;
    let algae = 0;
    for (const k in f) {
      const sp = ECO.params.SPECIES[k];
      if (sp && sp.sub === 'algae') algae += f[k];
    }
    return 0.42 + 1.55 * algae + 0.32 * state.pools.detritus +
      0.25 * state.water.turb + 0.06 * state.pools.biofilm;
  }

  /* 水下某深度的光 */
  function lightAt(surface, kd, depth) {
    return surface * Math.exp(-kd * clamp(depth, 0, 1));
  }

  /* 一天中的太阳强度 0..1（由光周期决定，正午最强） */
  function dayLight(hour, photoperiod) {
    const p = clamp(photoperiod, 0, 24);
    const sunrise = 12 - p / 2;
    const sunset = 12 + p / 2;
    if (hour <= sunrise || hour >= sunset) return 0;
    const x = (hour - sunrise) / Math.max(0.001, sunset - sunrise);
    const edge = smoothstep(0, 0.06, x) * smoothstep(0, 0.06, 1 - x);
    return Math.sin(Math.PI * x) * edge;
  }

  /* 可复现随机数（mulberry32） */
  function nextRandom(state) {
    let a = (state.rng >>> 0) + 0x6D2B79F5;
    state.rng = a >>> 0;
    a = Math.imul(a ^ (a >>> 15), a | 1);
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  }

  ECO.chem = {
    clamp, lerp, smoothstep, o2sat, pKa1, phFromCO2, co2FromPH,
    nh3Fraction, q10, tempFactor, kdOf, lightAt, dayLight, nextRandom
  };
})(typeof window !== 'undefined' ? window : globalThis);
