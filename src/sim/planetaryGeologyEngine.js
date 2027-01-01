// First-principles planetary geochemistry, plate tectonics, volcanism & landing-site
// analyzer driven directly by ULG2's 5-species 3D SPH spherical geology map
// (`vec4(elevNorm, crustComp, thermalVolc, moistureRiver)`) and parent-nebula chemistry
// (`[Fe/H]`, `C/O`, `r / r_snow`, `systemAgeGyr`). Zero hardcoded planet names!
import { clamp } from '../core/deterministicRng.js';

const COMPASS_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function idxToLatLonDeg(ix, iy, width, height) {
  const lonDeg = ((ix + 0.5) / width - 0.5) * 360.0;
  const latDeg = (0.5 - (iy + 0.5) / height) * 180.0;
  return { latDeg, lonDeg };
}

function angDistDeg(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat * 0.5) ** 2
    + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon * 0.5) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(Math.max(0, a)))) * (180 / Math.PI);
}

function compassName(latDeg, lonDeg, idx, prefix) {
  const norm = ((Math.round((lonDeg + 180) / 45) % 8) + 8) % 8;
  const hemi = latDeg >= 0 ? 'Borealis' : 'Australis';
  return `${prefix} ${COMPASS_LABELS[norm]}-${idx + 1} ${hemi}`;
}

export function isCryoWorldEffective(genesisParams = {}, bodySpec = {}) {
  const clsStr = String(bodySpec?.planetClass || '').toLowerCase();
  const isRockyOrVolcanic = clsStr.includes('volcanic') || clsStr.includes('lava') || clsStr.includes('rocky') || clsStr.includes('iron') || clsStr.includes('silicate') || clsStr.includes('terrestrial') || clsStr.includes('carbon') || clsStr.includes('carbide');
  if (isRockyOrVolcanic) return false;
  const tempK = Number(genesisParams?.tempK ?? bodySpec?.tempK) || 288;
  return Boolean(genesisParams?.isCryoWorld) || tempK < 205;
}

function classifyTectonicRegime({ genesisParams, orogenicFrac, riftFrac, differentiationIndex, bodySpec }) {
  const isMinor = Boolean(genesisParams?.isMinorBody || bodySpec?.isMinorBody || bodySpec?.isCluster);
  const mobility = Number(genesisParams?.tectonicMobility) || 0.25;
  const tempK = Number(genesisParams?.tempK ?? bodySpec?.tempK) || 288;
  const isCryo = isCryoWorldEffective(genesisParams, bodySpec);
  const isMagma = Boolean(genesisParams?.isMagmaOcean) || tempK > 1100;
  const surfZ = Number(genesisParams?.surfZ ?? bodySpec?.surfZ) || 14;

  if (isMinor) return 'Fractured Rubble-Pile Crust';
  if (isMagma || (surfZ === 16 && mobility > 0.7)) return 'Tidal Magmatic Tectonics';
  if (isCryo && mobility > 0.28) return 'Cryo-Tectonic Ice Shell';
  if (mobility >= 0.52 && (orogenicFrac > 0.03 || riftFrac > 0.02 || genesisParams?.hasOcean)) {
    return 'Mobile-Lid Plate Tectonics';
  }
  if (mobility >= 0.28 || differentiationIndex > 0.48) return 'Episodic Overturn Lid';
  return 'Stagnant-Lid Cratered Crust';
}

function deriveMineralsAndWorkshopMaterials({
  genesisParams,
  nebulaEnv,
  hydrothermalIndex,
  volcanicFrac,
  differentiationIndex,
  bodySpec
}) {
  const cToO = clamp(Number(nebulaEnv?.cToO ?? genesisParams?.cToO ?? bodySpec?.cToO) || 0.55, 0.2, 1.2);
  const metSolar = Math.max(0.05, Number(nebulaEnv?.metallicitySolar ?? genesisParams?.metallicitySolar) || 1.0);
  const feCoreFrac = clamp(Number(genesisParams?.feCoreFrac) || 0.28, 0.04, 0.78);
  const isCryo = isCryoWorldEffective(genesisParams, bodySpec);
  const isCarbon = Boolean(genesisParams?.isCarbonRich) || cToO >= 0.78 || /carbon|carbide/.test(String(bodySpec?.planetClass || '').toLowerCase());
  const isMetallic = feCoreFrac > 0.44 || String(bodySpec?.planetClass || '').includes('iron');

  let raw = [];
  if (isCryo) {
    raw = [
      { id: 'water-ice', name: 'Water Ice-Ih', formula: 'H2O', w: 0.48, workshopMaterials: ['H2O', 'Li6D'], elements: ['H', 'O'] },
      { id: 'clathrate', name: 'Methane Clathrate', formula: 'H2O·CH4', w: 0.20 + Math.max(0, cToO - 0.5) * 0.25, workshopMaterials: ['C'], elements: ['C', 'H', 'O'] },
      { id: 'ammonia-hydrate', name: 'Ammonia Hydrate', formula: 'NH3·H2O', w: 0.14, workshopMaterials: ['AlON'], elements: ['N', 'H', 'O'] },
      { id: 'silicate-core', name: 'Enstatite Regolith', formula: 'MgSiO3', w: 0.12 + feCoreFrac * 0.2, workshopMaterials: ['Si', 'Mg'], elements: ['Mg', 'Si', 'O'] },
      { id: 'vent-sulfide', name: 'Vent Pyrite/Metal', formula: 'FeS / Ni', w: 0.06 + hydrothermalIndex * 0.3 + volcanicFrac * 0.2, workshopMaterials: ['Fe', 'Ni', 'Cu'], elements: ['Fe', 'Ni', 'S', 'Cu'] }
    ];
  } else if (isCarbon) {
    raw = [
      { id: 'graphite', name: 'Graphite / Diamond', formula: 'C', w: 0.34 + (cToO - 0.75) * 0.35, workshopMaterials: ['C'], elements: ['C'] },
      { id: 'moissanite', name: 'Moissanite', formula: 'SiC', w: 0.28 + differentiationIndex * 0.14, workshopMaterials: ['SiC', 'Si'], elements: ['Si', 'C'] },
      { id: 'titanium-carbide', name: 'Titanium Carbide', formula: 'TiC', w: 0.12 + Math.min(0.18, metSolar * 0.06), workshopMaterials: ['Ti', 'C'], elements: ['Ti', 'C'] },
      { id: 'iron-carbide', name: 'Cohenite / Fe-Ni', formula: 'Fe3C', w: 0.16 + feCoreFrac * 0.25, workshopMaterials: ['Fe', 'Ni'], elements: ['Fe', 'Ni', 'C'] },
      { id: 'refractory-sulfide', name: 'Tungsten / Pegmatite', formula: 'WS2 / NbC', w: 0.06 + hydrothermalIndex * 0.25 + volcanicFrac * 0.25, workshopMaterials: ['W', 'Nb3Sn', 'UO2'], elements: ['W', 'U', 'Nb'] }
    ];
  } else if (isMetallic) {
    raw = [
      { id: 'kamacite', name: 'Kamacite / Taenite', formula: 'Fe-Ni', w: 0.44 + feCoreFrac * 0.35, workshopMaterials: ['Fe', 'Ni'], elements: ['Fe', 'Ni'] },
      { id: 'troilite', name: 'Troilite', formula: 'FeS', w: 0.18, workshopMaterials: ['Fe'], elements: ['Fe', 'S'] },
      { id: 'ilmenite', name: 'Ilmenite', formula: 'FeTiO3', w: 0.14 + metSolar * 0.04, workshopMaterials: ['Ti', 'Fe'], elements: ['Fe', 'Ti', 'O'] },
      { id: 'olivine', name: 'Forsterite Olivine', formula: '(Mg,Fe)2SiO4', w: 0.15, workshopMaterials: ['Mg', 'Si'], elements: ['Mg', 'Fe', 'Si', 'O'] },
      { id: 'refractory-alloy', name: 'Refractory W / Co-Ni', formula: 'W / Co', w: 0.07 + volcanicFrac * 0.22 + hydrothermalIndex * 0.18, workshopMaterials: ['W', 'Cu', 'UO2'], elements: ['W', 'Cu', 'U'] }
    ];
  } else {
    const felsicBias = clamp(Number(genesisParams?.felsicCrustFrac) || 0.2, 0.05, 0.45);
    raw = [
      { id: 'olivine', name: 'Forsterite Olivine', formula: '(Mg,Fe)2SiO4', w: 0.26 + (1 - felsicBias) * 0.16, workshopMaterials: ['Mg', 'Fe', 'Si'], elements: ['Mg', 'Fe', 'Si', 'O'] },
      { id: 'enstatite', name: 'Basaltic Enstatite', formula: 'MgSiO3', w: 0.24, workshopMaterials: ['Si', 'Mg'], elements: ['Mg', 'Si', 'O'] },
      { id: 'plagioclase', name: 'Plagioclase / Quartz', formula: 'CaAl2Si2O8', w: 0.18 + felsicBias * 0.38, workshopMaterials: ['Al', 'Si', 'AlON'], elements: ['Al', 'Si', 'Ca', 'O'] },
      { id: 'ilmenite', name: 'Ilmenite / Magnetite', formula: 'FeTiO3 / Fe3O4', w: 0.14 + feCoreFrac * 0.24, workshopMaterials: ['Ti', 'Fe'], elements: ['Fe', 'Ti', 'O'] },
      { id: 'hydrothermal', name: 'Hydrothermal Sulfides', formula: 'CuFeS2 / LiAlSi2O6', w: 0.06 + hydrothermalIndex * 0.55 + volcanicFrac * 0.28, workshopMaterials: ['Cu', 'Li6D', 'W'], elements: ['Cu', 'Li', 'W', 'S'] },
      { id: 'pegmatite-u', name: 'Uraninite / Zircon', formula: 'UO2 / ZrSiO4', w: 0.03 + Math.min(0.09, metSolar * 0.03) + differentiationIndex * 0.06, workshopMaterials: ['UO2', 'Zr', 'Nb3Sn'], elements: ['U', 'Zr', 'Nb', 'O'] }
    ];
  }

  const totalW = raw.reduce((s, r) => s + Math.max(0.001, r.w), 0) || 1;
  const minerals = raw
    .map((r) => ({
      id: r.id,
      name: r.name,
      formula: r.formula,
      fraction: Math.max(0.001, r.w) / totalW,
      workshopMaterials: Object.freeze([...r.workshopMaterials]),
      elements: Object.freeze([...r.elements])
    }))
    .sort((a, b) => b.fraction - a.fraction);

  const matSet = [];
  for (const m of minerals) {
    for (const wm of m.workshopMaterials) {
      if (!matSet.includes(wm)) matSet.push(wm);
    }
  }
  return { minerals: Object.freeze(minerals), workshopMaterials: Object.freeze(matSet.slice(0, 8)) };
}

/**
 * Analyzes an evolved 3D SPH spherical geology map (`geoF32` of size `width * height * 4`:
 * `elevNorm, crustComp, thermalVolc, moistureRiver`) into real tectonic metrics, active
 * volcanoes, complex minerals, matching ULG2 Workshop materials, and enriched landing sites.
 */
export function analyzeSphGeologySnapshot({
  geoF32 = null,
  width = 0,
  height = 0,
  genesisParams = {},
  sphTelemetry = null,
  bodySpec = {},
  nebulaEnv = null
} = {}) {
  const seaLevel = Number.isFinite(Number(genesisParams?.seaLevelNorm))
    ? Number(genesisParams.seaLevelNorm)
    : -1.5;
  const hasOcean = Boolean(genesisParams?.hasOcean);
  const isCryo = isCryoWorldEffective(genesisParams, bodySpec);
  const isMagma = Boolean(genesisParams?.isMagmaOcean) || (Number(genesisParams?.tempK ?? bodySpec?.tempK) || 288) > 1100;

  let oceanCount = 0;
  let orogenicCount = 0;
  let riftCount = 0;
  let volcCount = 0;
  let hydroSum = 0;
  let elevSum = 0;
  let cellCount = 0;

  const hotCandidates = [];
  let maxElevPt = { elev: -1e9, ix: 0, iy: 0, comp: 0.5, therm: 0.1 };
  let minElevPt = { elev: 1e9, ix: 0, iy: 0, comp: 0.5, therm: 0.1 };
  let bestFelsicPt = { score: -1e9, ix: 0, iy: 0, elev: 0.5, comp: 0.5, therm: 0.1 };
  let bestPlainPt = { score: -1e9, ix: 0, iy: 0, elev: 0.5, comp: 0.5, therm: 0.1 };

  const hasGrid = Boolean(geoF32 && geoF32.length >= width * height * 4 && width >= 4 && height >= 4);
  if (hasGrid) {
    const strideX = Math.max(1, Math.floor(width / 64));
    const strideY = Math.max(1, Math.floor(height / 32));
    for (let iy = 1; iy < height - 1; iy += strideY) {
      for (let ix = 0; ix < width; ix += strideX) {
        const o = (iy * width + ix) * 4;
        const elev = geoF32[o + 0];
        const comp = clamp(geoF32[o + 1], 0, 1);
        const therm = clamp(geoF32[o + 2], 0, 1);
        const moist = clamp(geoF32[o + 3], 0, 1);

        const ixR = (ix + 1) % width;
        const elevR = geoF32[(iy * width + ixR) * 4];
        const elevD = geoF32[((iy + 1) * width + ix) * 4];
        const grad = Math.hypot(elevR - elev, elevD - elev);

        cellCount += 1;
        elevSum += elev;
        if (hasOcean && elev < seaLevel) oceanCount += 1;
        if (grad > 0.12) orogenicCount += 1;
        if (therm > 0.48 && elev < (hasOcean ? seaLevel + 0.18 : 0.48)) riftCount += 1;
        if (therm > 0.56) {
          volcCount += 1;
          hotCandidates.push({ ix, iy, elev, comp, therm, moist });
        }
        hydroSum += therm * moist;

        if (elev > maxElevPt.elev) maxElevPt = { elev, ix, iy, comp, therm };
        if (elev < minElevPt.elev) minElevPt = { elev, ix, iy, comp, therm };
        const felsicScore = comp * 0.7 + elev * 0.45 - (hasOcean && elev < seaLevel ? 1.5 : 0);
        if (felsicScore > bestFelsicPt.score) bestFelsicPt = { score: felsicScore, ix, iy, elev, comp, therm };
        const plainScore = 1.0 - grad * 3.0 - Math.abs(therm - 0.15) - (hasOcean && elev < seaLevel ? 2.0 : 0);
        if (plainScore > bestPlainPt.score) bestPlainPt = { score: plainScore, ix, iy, elev, comp, therm };
      }
    }
  }

  const safeCells = Math.max(1, cellCount);
  const oceanFrac = hasGrid ? (oceanCount / safeCells) : (hasOcean ? 0.65 : 0.0);
  const continentFrac = Math.max(0, 1 - oceanFrac);
  const orogenicFrac = hasGrid ? (orogenicCount / safeCells) : clamp((Number(genesisParams?.tectonicMobility) || 0.2) * 0.18, 0.01, 0.35);
  const riftFrac = hasGrid ? (riftCount / safeCells) : clamp((Number(genesisParams?.radiogenicHeat) || 0.3) * 0.08, 0, 0.25);
  const volcanicFrac = hasGrid ? (volcCount / safeCells) : clamp((Number(genesisParams?.radiogenicHeat) || 0.2) * 0.12, 0.01, 0.45);
  const hydrothermalIndex = hasGrid ? (hydroSum / safeCells) : (hasOcean ? clamp(volcanicFrac * 1.4, 0.02, 0.6) : 0.01);
  const differentiationIndex = clamp(
    Number(sphTelemetry?.differentiationIndex)
    || (0.35 + (Number(genesisParams?.feCoreFrac) || 0.25) * 0.9 + (Number(genesisParams?.tectonicMobility) || 0.2) * 0.25),
    0.05,
    0.99
  );

  // Extract distinct volcanic hotspot centers (minimum 22° separation across sphere)
  hotCandidates.sort((a, b) => b.therm - a.therm);
  const volcanoes = [];
  for (const c of hotCandidates) {
    if (volcanoes.length >= 5) break;
    const { latDeg, lonDeg } = idxToLatLonDeg(c.ix, c.iy, width, height);
    if (volcanoes.some((v) => angDistDeg(v.latDeg, v.lonDeg, latDeg, lonDeg) < 22)) continue;
    const kind = isCryo
      ? 'Cryovolcanic Plume'
      : (isMagma
        ? 'Magma Caldera'
        : (hasOcean && c.elev < seaLevel
          ? 'Mid-Ocean Rift Vent'
          : (c.elev > 0.65 ? 'Subduction Stratovolcano' : 'Shield Volcano')));
    volcanoes.push(Object.freeze({
      name: compassName(latDeg, lonDeg, volcanoes.length, isCryo ? 'Geyser' : 'Mons'),
      latDeg: Number(latDeg.toFixed(1)),
      lonDeg: Number(lonDeg.toFixed(1)),
      peakThermal: Number(c.therm.toFixed(3)),
      elevNorm: Number(c.elev.toFixed(3)),
      kind
    }));
  }
  if (volcanoes.length === 0 && (Number(genesisParams?.radiogenicHeat) || 0) > 0.32 && !genesisParams?.isMinorBody) {
    volcanoes.push(Object.freeze({
      name: isCryo ? 'Geyser S-1 Australis' : 'Mons E-1 Borealis',
      latDeg: -14.0,
      lonDeg: 42.0,
      peakThermal: Number(clamp(genesisParams.radiogenicHeat * 0.55, 0.4, 0.95).toFixed(3)),
      elevNorm: 0.72,
      kind: isCryo ? 'Cryovolcanic Plume' : (isMagma ? 'Magma Caldera' : 'Shield Volcano')
    }));
  }

  const tectonicRegime = classifyTectonicRegime({ genesisParams, orogenicFrac, riftFrac, differentiationIndex, bodySpec });
  const plateCountEst = genesisParams?.isMinorBody
    ? 1
    : Math.max(1, Math.min(20, Math.round(2 + (Number(genesisParams?.tectonicMobility) || 0.2) * 14 + orogenicFrac * 18)));
  const volcanicFluxTW = Number(Math.max(0.1, (Number(genesisParams?.radiogenicHeat) || 0.25) * (volcanoes.length + 1) * 4.2 + volcanicFrac * 24).toFixed(1));

  const { minerals, workshopMaterials } = deriveMineralsAndWorkshopMaterials({
    genesisParams,
    nebulaEnv,
    hydrothermalIndex,
    volcanicFrac,
    differentiationIndex,
    bodySpec
  });

  // Build 3-4 SPH-anchored landing sites directly from map extrema & volcanic hotspots!
  const sites = [];
  if (volcanoes.length > 0) {
    const v0 = volcanoes[0];
    sites.push({
      id: 'site-volcanic-caldera',
      name: `${v0.name} Rim`,
      biome: isCryo ? 'Cryo-Vent Field' : 'Volcanic Rift Caldera',
      latDeg: v0.latDeg,
      lonDeg: v0.lonDeg,
      elevNorm: v0.elevNorm,
      thermalVolc: v0.peakThermal,
      crustComp: 0.52,
      enrichmentMultipliers: Object.freeze(isCryo ? { O: 1.4, C: 1.5, Ni: 1.6 } : { Ti: 1.85, Cu: 1.9, W: 1.75, U: 1.6 })
    });
  }
  const fLL = hasGrid ? idxToLatLonDeg(bestFelsicPt.ix, bestFelsicPt.iy, width, height) : { latDeg: 28, lonDeg: -35 };
  sites.push({
    id: 'site-felsic-highland',
    name: compassName(fLL.latDeg, fLL.lonDeg, 0, 'Highland'),
    biome: isCryo ? 'Water-Ice Ridge' : 'Felsic Highland Ridge',
    latDeg: Number(fLL.latDeg.toFixed(1)),
    lonDeg: Number(fLL.lonDeg.toFixed(1)),
    elevNorm: Number((hasGrid ? bestFelsicPt.elev : 0.78).toFixed(3)),
    thermalVolc: Number((hasGrid ? bestFelsicPt.therm : 0.14).toFixed(3)),
    crustComp: Number((hasGrid ? bestFelsicPt.comp : 0.82).toFixed(3)),
    enrichmentMultipliers: Object.freeze(isCryo ? { H: 1.45, O: 1.35, Si: 1.4 } : { Al: 1.8, Si: 1.55, Li: 1.85 })
  });
  const mLL = hasGrid ? idxToLatLonDeg(minElevPt.ix, minElevPt.iy, width, height) : { latDeg: -22, lonDeg: 118 };
  sites.push({
    id: 'site-impact-basin',
    name: compassName(mLL.latDeg, mLL.lonDeg, 0, 'Basin'),
    biome: hasOcean ? 'Coastal Impact Shelf' : 'Iron-Rich Crater Basin',
    latDeg: Number(mLL.latDeg.toFixed(1)),
    lonDeg: Number(mLL.lonDeg.toFixed(1)),
    elevNorm: Number((hasGrid ? minElevPt.elev : 0.18).toFixed(3)),
    thermalVolc: Number((hasGrid ? minElevPt.therm : 0.08).toFixed(3)),
    crustComp: Number((hasGrid ? minElevPt.comp : 0.25).toFixed(3)),
    enrichmentMultipliers: Object.freeze({ Fe: 1.75, Ni: 1.85, Mg: 1.4 })
  });
  const pLL = hasGrid ? idxToLatLonDeg(bestPlainPt.ix, bestPlainPt.iy, width, height) : { latDeg: 12, lonDeg: -108 };
  sites.push({
    id: 'site-landing-plain',
    name: compassName(pLL.latDeg, pLL.lonDeg, 0, 'Planitia'),
    biome: isCryo ? 'Smooth Cryo-Plain' : 'Surveyed Basalt Plain',
    latDeg: Number(pLL.latDeg.toFixed(1)),
    lonDeg: Number(pLL.lonDeg.toFixed(1)),
    elevNorm: Number((hasGrid ? bestPlainPt.elev : 0.45).toFixed(3)),
    thermalVolc: Number((hasGrid ? bestPlainPt.therm : 0.10).toFixed(3)),
    crustComp: Number((hasGrid ? bestPlainPt.comp : 0.50).toFixed(3)),
    enrichmentMultipliers: Object.freeze({ Si: 1.25, Fe: 1.2, Al: 1.2, C: 1.3 })
  });

  return Object.freeze({
    fromSphGrid: hasGrid,
    tectonicRegime,
    plateCountEst,
    orogenicFrac: Number(orogenicFrac.toFixed(3)),
    riftFrac: Number(riftFrac.toFixed(3)),
    oceanFrac: Number(oceanFrac.toFixed(3)),
    continentFrac: Number(continentFrac.toFixed(3)),
    volcanicFrac: Number(volcanicFrac.toFixed(3)),
    hydrothermalIndex: Number(hydrothermalIndex.toFixed(3)),
    differentiationIndex: Number(differentiationIndex.toFixed(3)),
    meanElevNorm: Number((elevSum / safeCells).toFixed(3)),
    activeVolcanoCount: volcanoes.length,
    volcanicFluxTW,
    volcanoes: Object.freeze(volcanoes),
    minerals,
    workshopMaterials,
    landingSites: Object.freeze(sites.map((s) => Object.freeze(s)))
  });
}

/**
 * Converts planetary latitude/longitude degrees into a unit normal matching
 * `SPHERE_WGSL`'s equirectangular convention (`atan2(n.z, n.x)`, `acos(n.y)`).
 */
export function latLonDegToUnitNormal(latDeg, lonDeg) {
  const latR = (Number(latDeg) || 0) * (Math.PI / 180);
  const lonR = (Number(lonDeg) || 0) * (Math.PI / 180);
  const c = Math.cos(latR);
  return [c * Math.cos(lonR), Math.sin(latR), c * Math.sin(lonR)];
}

/**
 * Applies a chosen SPH landing site's mineral enrichment multipliers to a body's
 * elemental profile while strictly renormalizing fractions to sum to 1.0!
 */
export function applySiteMineralEnrichment(baseElementalProfile, landingSite) {
  const srcMap = baseElementalProfile?.fractions || baseElementalProfile?.elements;
  if (!srcMap || !landingSite?.enrichmentMultipliers) {
    return baseElementalProfile;
  }
  const mults = landingSite.enrichmentMultipliers;
  const weighted = {};
  let sum = 0;
  for (const [sym, frac] of Object.entries(srcMap)) {
    const f = Math.max(0, Number(frac) || 0);
    if (f <= 0) continue;
    const m = Math.max(0.1, Number(mults[sym]) || 1.0);
    weighted[sym] = f * m;
    sum += weighted[sym];
  }
  if (sum <= 1e-12) return baseElementalProfile;
  const normalized = {};
  for (const [sym, w] of Object.entries(weighted)) {
    normalized[sym] = w / sum;
  }
  const zLookup = new Map();
  if (Array.isArray(baseElementalProfile?.ranked)) {
    for (const r of baseElementalProfile.ranked) {
      if (r?.symbol) zLookup.set(r.symbol, r.z || 0);
    }
  }
  const ranked = Object.entries(normalized)
    .sort((a, b) => b[1] - a[1])
    .map(([symbol, fraction]) => Object.freeze({ symbol, z: zLookup.get(symbol) || 0, fraction }));
  const topElements = ranked.slice(0, 6);
  return Object.freeze({
    ...baseElementalProfile,
    fractions: Object.freeze(normalized),
    elements: Object.freeze(normalized),
    ranked: Object.freeze(ranked),
    topElements: Object.freeze(topElements)
  });
}
