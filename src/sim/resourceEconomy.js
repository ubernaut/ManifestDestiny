// First-principles elemental Bill-of-Materials (BOM), planetary resource profiling,
// and strict atomic resource-gated Workshop manufacturing ledger.
// Directly reuses ULG2's `workshopMaterialPhysics`, `workshopAssemblyCompiler`,
// and `periodicTable` atomic masses — zero fake costs or density spoofing.
import {
  ATOMIC_MASS_U,
  symbolForZ,
  zForSymbol
} from '@ulg/src/runtime/electronicStructure/periodicTable.js';
import { resolveWorkshopMaterial } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import {
  computePrimitiveVolumeAndInertia,
  normalizeWorkshopAssembly,
  normalizeWorkshopPrimitive
} from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import { clamp } from '../core/deterministicRng.js';

// Representative STP / compressed cavity fill inventories per unit bore volume (kg/m^3)
// plus exact elemental stoichiometry.
const CAVITY_FILL_SPECS = Object.freeze({
  none: null,
  h2o: Object.freeze({
    densityKgM3: 998.0,
    fractions: Object.freeze({ H: 2.01588 / 18.01528, O: 15.9994 / 18.01528 })
  }),
  fuel_air: Object.freeze({
    // Stoichiometric CH4 + O2/N2 mixture (~1.18 kg/m^3 at 1 atm; 10x compressed tank -> 11.8)
    densityKgM3: 11.8,
    fractions: Object.freeze({ C: 0.041, H: 0.014, O: 0.220, N: 0.725 })
  }),
  dt_plasma: Object.freeze({
    // Dense D-T capsule/torus gas fill (~0.25 kg/m^3 pressurized equivalent)
    densityKgM3: 0.25,
    fractions: Object.freeze({ H: 1.0 }),
    isotopes: Object.freeze({ 'H-2': 0.4, 'H-3': 0.6 })
  })
});

const MASS_EPS_KG = 1e-12;

function addMass(map, key, amount) {
  if (!(amount > 0) || !Number.isFinite(amount)) return;
  map[key] = (map[key] || 0) + amount;
}

function estimateCavityVolumeM3(part) {
  if (!part?.cavityFill || part.cavityFill === 'none') return 0;
  if (part.shape !== 'Tube') return 0;
  const sx = Math.max(0.001, Math.abs(Number(part.scale?.[0]) || 0.12));
  const sy = Math.max(0.001, Math.abs(Number(part.scale?.[1]) || 0.12));
  const sz = Math.max(0.001, Math.abs(Number(part.scale?.[2]) || 0.12));
  const rOut = 0.5 * (sx + sz);
  const rIn = rOut * clamp(Number(part.innerRadiusRatio ?? 0.65), 0.15, 0.92);
  const h = 2 * sy;
  return Math.PI * rIn * rIn * h;
}

/**
 * Computes exact elemental & isotopic Bill of Materials for a single Workshop primitive.
 * Always derives mass from `mat.rhoSolid` (ignoring any user `densityKgM3` override so
 * players cannot spoof ultra-light materials to bypass crafting costs).
 */
export function computePrimitiveElementalBom(rawPart, index = 0) {
  const part = normalizeWorkshopPrimitive(rawPart, index);
  const mat = resolveWorkshopMaterial(part.material, part.isotope, part.polytopeId);
  const rhoKgM3 = Math.max(1e-6, Number(mat.rhoSolid) || 1000);
  const { vol, mass } = computePrimitiveVolumeAndInertia(part, rhoKgM3);
  const elementsKg = {};
  const isotopesKg = {};

  const species = Array.isArray(mat.species) && mat.species.length > 0
    ? mat.species
    : [{ Z: 26, count: 1 }];

  let totalAtomicWeight = 0;
  const weighted = species.map((sp) => {
    const z = Math.max(1, Math.min(118, Math.round(Number(sp.Z) || 26)));
    const count = Math.max(1e-6, Number(sp.count) || 1);
    const isIsoMatch = Number(mat.isotopeZ) === z && Number(mat.nuclearClosure?.atomicMassU) > 0;
    const atomicWeight = isIsoMatch
      ? Number(mat.nuclearClosure.atomicMassU)
      : (ATOMIC_MASS_U[z - 1] || Math.max(1, z * 2.1));
    const w = count * atomicWeight;
    totalAtomicWeight += w;
    return { z, w, isIsoMatch };
  });

  if (totalAtomicWeight > 0) {
    for (const item of weighted) {
      const sym = symbolForZ(item.z) || `Z${item.z}`;
      const shareKg = mass * (item.w / totalAtomicWeight);
      addMass(elementsKg, sym, shareKg);
      if (item.isIsoMatch && mat.isotopeA) {
        addMass(isotopesKg, `${sym}-${Math.round(mat.isotopeA)}`, shareKg);
      }
    }
  } else {
    addMass(elementsKg, 'Fe', mass);
  }

  let cavityMassKg = 0;
  const cavitySpec = CAVITY_FILL_SPECS[part.cavityFill] || null;
  if (cavitySpec) {
    const cVol = estimateCavityVolumeM3(part);
    cavityMassKg = cVol * cavitySpec.densityKgM3;
    for (const [sym, frac] of Object.entries(cavitySpec.fractions)) {
      addMass(elementsKg, sym, cavityMassKg * frac);
    }
    if (cavitySpec.isotopes) {
      for (const [isoKey, frac] of Object.entries(cavitySpec.isotopes)) {
        addMass(isotopesKg, isoKey, cavityMassKg * frac);
      }
    }
  }

  return Object.freeze({
    partId: part.id,
    material: mat.material || part.material,
    volumeM3: vol,
    structuralMassKg: mass,
    cavityMassKg,
    totalMassKg: mass + cavityMassKg,
    elementsKg: Object.freeze(elementsKg),
    isotopesKg: Object.freeze(isotopesKg)
  });
}

/**
 * Sums exact elemental and isotopic BOM across all parts of a Workshop assembly.
 */
export function computeAssemblyElementalBom(rawAssembly) {
  const assembly = normalizeWorkshopAssembly(rawAssembly || { parts: [] });
  const elementsKg = {};
  const isotopesKg = {};
  let totalMassKg = 0;
  let totalVolumeM3 = 0;
  const parts = [];

  for (let i = 0; i < assembly.parts.length; i += 1) {
    const pBom = computePrimitiveElementalBom(assembly.parts[i], i);
    parts.push(pBom);
    totalMassKg += pBom.totalMassKg;
    totalVolumeM3 += pBom.volumeM3;
    for (const [sym, kg] of Object.entries(pBom.elementsKg)) {
      addMass(elementsKg, sym, kg);
    }
    for (const [iso, kg] of Object.entries(pBom.isotopesKg)) {
      addMass(isotopesKg, iso, kg);
    }
  }

  return Object.freeze({
    totalMassKg,
    totalVolumeM3,
    elementsKg: Object.freeze(elementsKg),
    isotopesKg: Object.freeze(isotopesKg),
    parts: Object.freeze(parts)
  });
}

/**
 * Computes exact signed elemental & isotopic BOM delta (`next - prev`).
 * Positive values must be paid from inventory; negative values are refunded.
 */
export function computeAssemblyBomDelta(prevAssembly, nextAssembly) {
  const prevBom = computeAssemblyElementalBom(prevAssembly || { parts: [] });
  const nextBom = computeAssemblyElementalBom(nextAssembly || { parts: [] });
  const allElements = new Set([
    ...Object.keys(prevBom.elementsKg),
    ...Object.keys(nextBom.elementsKg)
  ]);
  const elementsDeltaKg = {};
  const requiredElementsKg = {};
  const refundedElementsKg = {};

  for (const sym of allElements) {
    const d = (nextBom.elementsKg[sym] || 0) - (prevBom.elementsKg[sym] || 0);
    if (Math.abs(d) <= MASS_EPS_KG) continue;
    elementsDeltaKg[sym] = d;
    if (d > 0) requiredElementsKg[sym] = d;
    else refundedElementsKg[sym] = -d;
  }

  const allIsos = new Set([
    ...Object.keys(prevBom.isotopesKg),
    ...Object.keys(nextBom.isotopesKg)
  ]);
  const isotopesDeltaKg = {};
  const requiredIsotopesKg = {};
  const refundedIsotopesKg = {};
  for (const iso of allIsos) {
    const d = (nextBom.isotopesKg[iso] || 0) - (prevBom.isotopesKg[iso] || 0);
    if (Math.abs(d) <= MASS_EPS_KG) continue;
    isotopesDeltaKg[iso] = d;
    if (d > 0) requiredIsotopesKg[iso] = d;
    else refundedIsotopesKg[iso] = -d;
  }

  return Object.freeze({
    prevTotalMassKg: prevBom.totalMassKg,
    nextTotalMassKg: nextBom.totalMassKg,
    elementsDeltaKg: Object.freeze(elementsDeltaKg),
    requiredElementsKg: Object.freeze(requiredElementsKg),
    refundedElementsKg: Object.freeze(refundedElementsKg),
    isotopesDeltaKg: Object.freeze(isotopesDeltaKg),
    requiredIsotopesKg: Object.freeze(requiredIsotopesKg),
    refundedIsotopesKg: Object.freeze(refundedIsotopesKg)
  });
}

function normalizeElementMap(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const [key, val] of Object.entries(input)) {
    const kg = Number(val);
    if (Number.isFinite(kg) && kg > MASS_EPS_KG) {
      out[key] = kg;
    }
  }
  return out;
}

/**
 * Atomic elemental/isotopic cargo inventory for a player's VNProbe.
 * Never permits negative balances or silent bypasses.
 */
export function createElementalInventory(initialElementsKg = {}, {
  initialIsotopesKg = {},
  maxCapacityKg = 250_000
} = {}) {
  let elements = normalizeElementMap(initialElementsKg);
  let isotopes = normalizeElementMap(initialIsotopesKg);
  let capacityKg = Math.max(1, Number(maxCapacityKg) || 250_000);
  const listeners = new Set();

  function totalMassKg() {
    let sum = 0;
    for (const kg of Object.values(elements)) sum += kg;
    return sum;
  }

  function emit() {
    const snap = snapshot();
    for (const fn of listeners) fn(snap);
  }

  function snapshot() {
    const total = totalMassKg();
    return Object.freeze({
      elementsKg: Object.freeze({ ...elements }),
      isotopesKg: Object.freeze({ ...isotopes }),
      totalMassKg: total,
      maxCapacityKg: capacityKg,
      remainingCapacityKg: Math.max(0, capacityKg - total)
    });
  }

  function setMaxCapacityKg(nextCap) {
    capacityKg = Math.max(1, Number(nextCap) || capacityKg);
    emit();
    return capacityKg;
  }

  function getDeficits(bom) {
    const reqEls = bom?.requiredElementsKg || bom?.elementsKg || {};
    const deficits = [];
    for (const [sym, reqRaw] of Object.entries(reqEls)) {
      const req = Number(reqRaw) || 0;
      if (req <= MASS_EPS_KG) continue;
      const avail = elements[sym] || 0;
      if (avail + MASS_EPS_KG < req) {
        deficits.push(Object.freeze({
          symbol: sym,
          requiredKg: req,
          availableKg: avail,
          missingKg: req - avail
        }));
      }
    }
    deficits.sort((a, b) => b.missingKg - a.missingKg);
    return Object.freeze(deficits);
  }

  function canAfford(bom) {
    return getDeficits(bom).length === 0;
  }

  function addResources(yieldElementsKg = {}, yieldIsotopesKg = {}) {
    const availSpace = Math.max(0, capacityKg - totalMassKg());
    let requestedTotal = 0;
    for (const val of Object.values(yieldElementsKg || {})) {
      const kg = Number(val);
      if (Number.isFinite(kg) && kg > 0) requestedTotal += kg;
    }
    if (requestedTotal <= MASS_EPS_KG || availSpace <= MASS_EPS_KG) {
      return { addedKg: 0, clamped: requestedTotal > MASS_EPS_KG };
    }
    const scale = Math.min(1.0, availSpace / requestedTotal);
    let addedKg = 0;
    for (const [sym, val] of Object.entries(yieldElementsKg || {})) {
      const kg = (Number(val) || 0) * scale;
      if (kg > MASS_EPS_KG) {
        elements[sym] = (elements[sym] || 0) + kg;
        addedKg += kg;
      }
    }
    for (const [iso, val] of Object.entries(yieldIsotopesKg || {})) {
      const kg = (Number(val) || 0) * scale;
      if (kg > MASS_EPS_KG) {
        isotopes[iso] = (isotopes[iso] || 0) + kg;
      }
    }
    emit();
    return { addedKg, clamped: scale < 1.0 - 1e-9 };
  }

  function consumeForBom(bom) {
    const deficits = getDeficits(bom);
    if (deficits.length > 0) {
      return { ok: false, deficits };
    }
    const reqEls = bom?.requiredElementsKg || bom?.elementsKg || {};
    const consumedKg = {};
    for (const [sym, reqRaw] of Object.entries(reqEls)) {
      const req = Number(reqRaw) || 0;
      if (req <= MASS_EPS_KG) continue;
      const next = Math.max(0, (elements[sym] || 0) - req);
      if (next <= MASS_EPS_KG) delete elements[sym];
      else elements[sym] = next;
      consumedKg[sym] = req;
    }
    const reqIsos = bom?.requiredIsotopesKg || bom?.isotopesKg || {};
    for (const [iso, reqRaw] of Object.entries(reqIsos)) {
      const req = Number(reqRaw) || 0;
      if (req <= MASS_EPS_KG) continue;
      const next = Math.max(0, (isotopes[iso] || 0) - req);
      if (next <= MASS_EPS_KG) delete isotopes[iso];
      else isotopes[iso] = next;
    }
    emit();
    return { ok: true, deficits: Object.freeze([]), consumedKg: Object.freeze(consumedKg) };
  }

  function refundFromBom(bom, efficiency = 0.85) {
    const eff = clamp(efficiency, 0, 1);
    const refEls = bom?.refundedElementsKg || bom?.elementsKg || {};
    const scaledEls = {};
    for (const [sym, val] of Object.entries(refEls)) {
      const kg = (Number(val) || 0) * eff;
      if (kg > MASS_EPS_KG) scaledEls[sym] = kg;
    }
    const refIsos = bom?.refundedIsotopesKg || bom?.isotopesKg || {};
    const scaledIsos = {};
    for (const [iso, val] of Object.entries(refIsos)) {
      const kg = (Number(val) || 0) * eff;
      if (kg > MASS_EPS_KG) scaledIsos[iso] = kg;
    }
    return addResources(scaledEls, scaledIsos);
  }

  function hydrate(snap) {
    elements = normalizeElementMap(snap?.elementsKg);
    isotopes = normalizeElementMap(snap?.isotopesKg);
    if (Number.isFinite(Number(snap?.maxCapacityKg)) && Number(snap.maxCapacityKg) > 0) {
      capacityKg = Number(snap.maxCapacityKg);
    }
    emit();
  }

  /**
   * Trims surplus elemental cargo down to `capacityKg * targetFraction` using
   * bulk-first water-filling so rare trace elements and isotopes are preserved.
   */
  function trimExcessCargo(targetFraction = 1.0) {
    const rawFrac = Number(targetFraction);
    const frac = Number.isFinite(rawFrac) ? clamp(rawFrac, 0, 1) : 1.0;
    const targetMass = capacityKg * frac;
    const startMass = totalMassKg();
    let excessKg = startMass - targetMass;
    if (excessKg <= MASS_EPS_KG) {
      return { jettisonedKg: 0, remainingMassKg: startMass, jettisonedElementsKg: {} };
    }
    const sorted = Object.entries(elements)
      .filter(([, kg]) => kg > MASS_EPS_KG)
      .sort((a, b) => b[1] - a[1]);
    const jettisonedElementsKg = {};
    let idx = 0;
    while (excessKg > MASS_EPS_KG && idx < sorted.length) {
      const curLevel = sorted[idx][1];
      let endIdx = idx + 1;
      while (endIdx < sorted.length && Math.abs(sorted[endIdx][1] - curLevel) <= 1e-6) {
        endIdx += 1;
      }
      const nextLevel = endIdx < sorted.length ? sorted[endIdx][1] : 0;
      const tierCount = endIdx;
      const maxShed = (curLevel - nextLevel) * tierCount;
      if (maxShed >= excessKg - MASS_EPS_KG) {
        const perItem = excessKg / tierCount;
        for (let j = 0; j < tierCount; j += 1) {
          const sym = sorted[j][0];
          const shed = Math.min(sorted[j][1], perItem);
          sorted[j][1] -= shed;
          jettisonedElementsKg[sym] = (jettisonedElementsKg[sym] || 0) + shed;
        }
        excessKg = 0;
        break;
      }
      const perItem = curLevel - nextLevel;
      for (let j = 0; j < tierCount; j += 1) {
        const sym = sorted[j][0];
        sorted[j][1] = nextLevel;
        jettisonedElementsKg[sym] = (jettisonedElementsKg[sym] || 0) + perItem;
      }
      excessKg -= maxShed;
      idx = endIdx;
    }
    const prevElements = { ...elements };
    for (const [sym, kg] of sorted) {
      if (kg <= MASS_EPS_KG) delete elements[sym];
      else elements[sym] = kg;
    }
    for (const [isoKey, isoKg] of Object.entries(isotopes)) {
      const parentSym = isoKey.split('-')[0];
      if (!((jettisonedElementsKg[parentSym] || 0) > MASS_EPS_KG)) continue;
      const origParent = prevElements[parentSym] || 0;
      const nextParent = elements[parentSym] || 0;
      if (origParent <= MASS_EPS_KG || nextParent <= MASS_EPS_KG) {
        delete isotopes[isoKey];
      } else {
        const scaled = Math.min(nextParent, isoKg * (nextParent / origParent));
        if (scaled <= MASS_EPS_KG) delete isotopes[isoKey];
        else isotopes[isoKey] = scaled;
      }
    }
    emit();
    const remainingMassKg = totalMassKg();
    return {
      jettisonedKg: startMass - remainingMassKg,
      remainingMassKg,
      jettisonedElementsKg
    };
  }

  return Object.freeze({
    snapshot,
    totalMassKg,
    setMaxCapacityKg,
    getDeficits,
    canAfford,
    addResources,
    consumeForBom,
    refundFromBom,
    trimExcessCargo,
    hydrate,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  });
}

/**
 * Single centralized mutation gate for ALL Workshop building operations.
 * Verifies exact elemental deltas against inventory before accepting `nextAssembly`,
 * deducts positive requirements atomically, and refunds removed/shrunk mass.
 */
export function commitResourceGatedAssemblyMutation(
  inventory,
  prevAssembly,
  nextAssembly,
  { recycleEfficiency = 0.85 } = {}
) {
  const normalizedNext = normalizeWorkshopAssembly(nextAssembly);
  const delta = computeAssemblyBomDelta(prevAssembly, normalizedNext);
  const deficits = inventory.getDeficits(delta);
  if (deficits.length > 0) {
    return Object.freeze({
      ok: false,
      assembly: prevAssembly,
      delta,
      deficits
    });
  }
  const consumeRes = inventory.consumeForBom({
    requiredElementsKg: delta.requiredElementsKg,
    requiredIsotopesKg: delta.requiredIsotopesKg
  });
  if (!consumeRes.ok) {
    return Object.freeze({
      ok: false,
      assembly: prevAssembly,
      delta,
      deficits: consumeRes.deficits
    });
  }
  const refundRes = inventory.refundFromBom({
    refundedElementsKg: delta.refundedElementsKg,
    refundedIsotopesKg: delta.refundedIsotopesKg
  }, recycleEfficiency);

  return Object.freeze({
    ok: true,
    assembly: normalizedNext,
    delta,
    deficits: Object.freeze([]),
    refundedKg: refundRes.addedKg
  });
}

/**
 * Derives realistic, mass-conserving harvestable elemental fractions (summing to 1.0)
 * from ULG2's nebular-coalescence condensate composition, host star metallicity `[Fe/H]`,
 * `C/O` ratio, equilibrium temperature, and body class.
 */
export function derivePlanetaryElementalProfile(bodySpec = {}, starSystem = {}) {
  const comp = bodySpec.coalescedComposition || bodySpec.composition || {};
  const tempK = Number(bodySpec.tempK) || 260;
  const kind = String(bodySpec.planetClass || bodySpec.kind || '').toLowerCase();
  const feH = Number(starSystem.metallicityFeH ?? starSystem.feH ?? 0);
  const cToO = Number(bodySpec.cToO ?? starSystem.cToO ?? 0.55);
  const metalScale = clamp(Math.pow(10, feH), 0.15, 3.0);
  const mS = clamp(metalScale, 0.6, 1.65);

  const radiusM = Number(bodySpec.radiusM) > 0
    ? Number(bodySpec.radiusM)
    : (Number(bodySpec.radiusKm) > 0 ? Number(bodySpec.radiusKm) * 1000 : 0);
  const radiusKm = radiusM > 0 ? radiusM / 1000 : 0;
  const massKg = Number(bodySpec.massKg) > 0
    ? Number(bodySpec.massKg)
    : (Number(bodySpec.massSolar) > 0
      ? Number(bodySpec.massSolar) * 1.98847e30
      : (Number(bodySpec.massEarth) > 0 ? Number(bodySpec.massEarth) * 5.9722e24 : 0));
  const gSurface = (massKg > 0 && radiusM > 0)
    ? (6.67430e-11 * massKg) / (radiusM * radiusM)
    : 0;
  const isMinor = Boolean(bodySpec.isMinorBody || bodySpec.isCluster) || (radiusKm > 0 && radiusKm < 600);

  // Pull condensate fractions if present (preserved for interior/SPH/metadata consistency)
  let feFrac = Number(comp.feFrac);
  let silFrac = Number(comp.silicateFrac ?? comp.silFrac);
  let carbonFrac = Number(comp.carbonFrac);
  let h2oFrac = Number(comp.h2oIceFrac ?? comp.h2oFrac);
  let superVolFrac = Number(comp.superVolFrac);
  let gasEnvFrac = Number(comp.gasEnvelopeFrac ?? comp.gasEnvFrac);
  const hasCoalesced = [feFrac, silFrac, carbonFrac, h2oFrac, superVolFrac, gasEnvFrac]
    .some((x) => Number.isFinite(x) && x > 0);

  if (!hasCoalesced) {
    if (bodySpec.isStar) {
      feFrac = 0.002; silFrac = 0.003; carbonFrac = 0.005; h2oFrac = 0.01; superVolFrac = 0.01; gasEnvFrac = 0.97;
    } else if (/gas-giant|hot-jupiter|jupiter/.test(kind) || radiusKm >= 28_000) {
      feFrac = 0.02; silFrac = 0.04; carbonFrac = 0.02; h2oFrac = 0.06; superVolFrac = 0.06; gasEnvFrac = 0.80;
    } else if (/ice-giant|neptune|hycean/.test(kind) || radiusKm >= 16_000) {
      feFrac = 0.06; silFrac = 0.12; carbonFrac = 0.08; h2oFrac = 0.30; superVolFrac = 0.24; gasEnvFrac = 0.20;
    } else if (/metallic|iron/.test(kind)) {
      feFrac = 0.62; silFrac = 0.32; carbonFrac = 0.05; h2oFrac = 0.005; superVolFrac = 0.005; gasEnvFrac = 0.0;
    } else if (/carbon/.test(kind) || cToO > 0.82) {
      feFrac = 0.24; silFrac = 0.32; carbonFrac = 0.36; h2oFrac = 0.05; superVolFrac = 0.03; gasEnvFrac = 0.0;
    } else if (/comet|icy|cryo|ice|dwarf/.test(kind) || (tempK < 170 && !/volcanic|rocky|silicate|desert|terrestrial|super-earth/.test(kind))) {
      feFrac = 0.10; silFrac = 0.22; carbonFrac = 0.12; h2oFrac = 0.42; superVolFrac = 0.14; gasEnvFrac = 0.0;
    } else if (/ocean/.test(kind)) {
      feFrac = 0.16; silFrac = 0.34; carbonFrac = 0.08; h2oFrac = 0.36; superVolFrac = 0.06; gasEnvFrac = 0.0;
    } else {
      feFrac = 0.30; silFrac = 0.58; carbonFrac = 0.04; h2oFrac = 0.06; superVolFrac = 0.02; gasEnvFrac = 0.0;
    }
  } else {
    feFrac = Math.max(0, Number.isFinite(feFrac) ? feFrac : 0);
    silFrac = Math.max(0, Number.isFinite(silFrac) ? silFrac : 0);
    carbonFrac = Math.max(0, Number.isFinite(carbonFrac) ? carbonFrac : 0);
    h2oFrac = Math.max(0, Number.isFinite(h2oFrac) ? h2oFrac : 0);
    superVolFrac = Math.max(0, Number.isFinite(superVolFrac) ? superVolFrac : 0);
    gasEnvFrac = Math.max(0, Number.isFinite(gasEnvFrac) ? gasEnvFrac : 0);
  }
  const cSum = feFrac + silFrac + carbonFrac + h2oFrac + superVolFrac + gasEnvFrac;
  const invC = cSum > 0 ? 1.0 / cSum : 1.0;
  feFrac *= invC;
  silFrac *= invC;
  carbonFrac *= invC;
  h2oFrac *= invC;
  superVolFrac *= invC;
  gasEnvFrac *= invC;

  // Accessible surface/envelope chemistry & extraction method strictly by physical body layer
  // (never bleeding deep planetary iron cores into stars, gas giants, sub-Neptunes, or oceans!)
  let extractionMethod = 'silicate-regolith';
  let extractionLabel = isMinor ? 'Regolith Mining' : 'Crust Ablation';
  let harvestActionLabel = 'Mine Regolith';
  let orbitalRateMultiplier = isMinor ? 1.9 : clamp(1.12 / Math.sqrt(Math.max(0.5, (gSurface || 6) / 3.2)), 0.42, 1.30);
  let beamColorRgb = [0.30, 0.94, 1.0];
  let isVolatileRich = false;
  let raw = {};

  if (bodySpec.isStar) {
    extractionMethod = 'solar-plasma';
    extractionLabel = 'Corona Scoop';
    harvestActionLabel = 'Scoop Plasma';
    orbitalRateMultiplier = 0.85;
    beamColorRgb = [1.0, 0.86, 0.34];
    isVolatileRich = true;
    raw = { H: 0.72, He: 0.258, O: 0.010, C: 0.007, N: 0.005 };
  } else if (/gas-giant|hot-jupiter|jupiter/.test(kind) || radiusKm >= 28_000) {
    extractionMethod = 'gas-scoop';
    extractionLabel = 'Atmo Ram-Scoop';
    harvestActionLabel = 'Scoop Atmo';
    orbitalRateMultiplier = 1.45;
    beamColorRgb = [1.0, 0.62, 0.26];
    isVolatileRich = true;
    raw = { H: 0.73, He: 0.23, C: 0.018, N: 0.012, O: 0.010 };
  } else if (/ice-giant|neptune|hycean/.test(kind) || radiusKm >= 16_000) {
    extractionMethod = 'envelope-skim';
    extractionLabel = 'Envelope Skim';
    harvestActionLabel = 'Skim Envelope';
    orbitalRateMultiplier = 1.25;
    beamColorRgb = [0.36, 0.86, 1.0];
    isVolatileRich = true;
    raw = { H: 0.34, O: 0.34, He: 0.14, C: 0.11, N: 0.07 };
  } else if (/metallic|iron/.test(kind)) {
    extractionMethod = 'metallic-mining';
    extractionLabel = isMinor ? 'Metallic Mining' : 'Iron Ablation';
    harvestActionLabel = 'Mine Metallic';
    orbitalRateMultiplier = isMinor ? 2.4 : clamp(1.15 / Math.sqrt(Math.max(0.5, (gSurface || 8) / 4.0)), 0.55, 1.25);
    beamColorRgb = [1.0, 0.78, 0.24];
    raw = {
      Fe: 0.575,
      Ni: 0.130,
      Ti: 0.072 * mS,
      Cu: 0.056 * mS,
      Si: 0.040,
      W: 0.028 * mS,
      Nb: 0.018 * mS,
      Sn: 0.014 * mS,
      Au: 0.014 * mS,
      U: 0.014 * mS,
      Co: 0.012,
      S: 0.009,
      Ag: 0.006 * mS,
      Zr: 0.006 * mS,
      Pb: 0.003 * mS,
      Pu: 0.0025 * mS,
      H: 0.0005
    };
  } else if (/carbon/.test(kind) || cToO > 0.82) {
    extractionMethod = 'carbide-mining';
    extractionLabel = isMinor ? 'Carbide Mining' : 'Carbide Ablation';
    harvestActionLabel = 'Mine Carbides';
    orbitalRateMultiplier = isMinor ? 2.1 : clamp(1.10 / Math.sqrt(Math.max(0.5, (gSurface || 8) / 3.8)), 0.50, 1.20);
    beamColorRgb = [0.28, 0.96, 0.78];
    raw = {
      C: 0.505,
      Si: 0.215,
      Fe: 0.098,
      Ti: 0.050 * mS,
      N: 0.046,
      Ni: 0.028,
      Al: 0.022,
      W: 0.012 * mS,
      Zr: 0.008 * mS,
      Be: 0.006 * mS,
      Nb: 0.005 * mS,
      Sn: 0.004 * mS,
      H: 0.001
    };
  } else if (/comet|icy|cryo|ice|dwarf/.test(kind) || (tempK < 170 && !/volcanic|rocky|silicate|desert|terrestrial|super-earth/.test(kind))) {
    extractionMethod = 'cryo-sublimation';
    extractionLabel = isMinor ? 'Comet Sublimation' : 'Cryo Sublimation';
    harvestActionLabel = 'Sublimate Ice';
    orbitalRateMultiplier = isMinor ? 1.85 : 1.55;
    beamColorRgb = [0.50, 0.92, 1.0];
    isVolatileRich = true;
    raw = { O: 0.54, C: 0.16, H: 0.12, N: 0.10, Si: 0.04, Mg: 0.02, Fe: 0.015, S: 0.005 };
  } else if (/ocean/.test(kind)) {
    extractionMethod = 'ocean-skim';
    extractionLabel = 'Hydrosphere Skim';
    harvestActionLabel = 'Skim Ocean';
    orbitalRateMultiplier = clamp(1.05 / Math.sqrt(Math.max(0.5, (gSurface || 10) / 5.0)), 0.55, 1.15);
    beamColorRgb = [0.22, 0.78, 1.0];
    isVolatileRich = true;
    raw = {
      O: 0.555,
      H: 0.098,
      Si: 0.112,
      C: 0.058,
      Mg: 0.048,
      Al: 0.038,
      Ca: 0.024,
      Na: 0.020,
      Fe: 0.018,
      Cl: 0.014,
      K: 0.006,
      Li: 0.005 * mS,
      F: 0.004
    };
  } else if (/volcanic|lava|magma/.test(kind) || tempK > 900) {
    extractionMethod = 'magma-plume';
    extractionLabel = 'Magma Ablation';
    harvestActionLabel = 'Harvest Magma';
    orbitalRateMultiplier = clamp(1.15 / Math.sqrt(Math.max(0.5, (gSurface || 4) / 3.5)), 0.50, 1.25);
    beamColorRgb = [1.0, 0.44, 0.18];
    raw = {
      O: 0.325,
      Si: 0.230,
      Fe: 0.135,
      Mg: 0.095,
      S: 0.058,
      Al: 0.048,
      Ti: 0.032 * mS,
      Ca: 0.020,
      Cu: 0.011 * mS,
      Sn: 0.009 * mS,
      Zn: 0.008 * mS,
      F: 0.006,
      Cl: 0.006,
      Pb: 0.005 * mS,
      W: 0.005 * mS,
      Th: 0.004 * mS,
      Bi: 0.004 * mS,
      Cd: 0.003 * mS,
      U: 0.003 * mS,
      H: 0.0005
    };
  } else if (/greenhouse|venus/.test(kind)) {
    extractionMethod = 'atmo-crust-ablation';
    extractionLabel = 'Greenhouse Skim';
    harvestActionLabel = 'Skim Clouds';
    orbitalRateMultiplier = 0.55;
    beamColorRgb = [0.98, 0.76, 0.34];
    raw = { O: 0.435, C: 0.198, Si: 0.138, S: 0.060, Fe: 0.070, Al: 0.044, Mg: 0.024, Ca: 0.015, Ti: 0.007 * mS, Cl: 0.005, F: 0.004 };
  } else {
    // Default rocky / silicate terrestrial / super-earth / desert / rocky moon
    const feBias = hasCoalesced ? clamp(0.85 + feFrac * 0.5, 0.85, 1.15) : 1.0;
    const silBias = hasCoalesced ? clamp(0.85 + silFrac * 0.4, 0.85, 1.15) : 1.0;
    raw = {
      O: 0.395 * silBias,
      Si: 0.230 * silBias,
      Al: 0.096 * silBias,
      Mg: 0.076 * silBias,
      Fe: 0.068 * feBias,
      Ca: 0.046,
      Ti: 0.016 * mS,
      Na: 0.012,
      K: 0.009,
      Li: 0.008 * mS,
      Cu: 0.007 * mS,
      Ni: 0.005 * feBias,
      C: 0.005,
      H: 0.005,
      Zr: 0.005 * mS,
      Nb: 0.005 * mS,
      Sn: 0.005 * mS,
      Be: 0.004 * mS,
      Zn: 0.004 * mS,
      Th: 0.004 * mS,
      U: 0.004 * mS,
      F: 0.003,
      Nd: 0.002 * mS,
      B: 0.002
    };
  }

  let total = 0;
  for (const w of Object.values(raw)) total += w;
  const fractions = {};
  for (const [sym, w] of Object.entries(raw)) {
    if (w > 0) fractions[sym] = total > 0 ? w / total : 0;
  }

  const ranked = Object.entries(fractions)
    .sort((a, b) => b[1] - a[1])
    .map(([symbol, fraction]) => Object.freeze({ symbol, z: zForSymbol(symbol) || 0, fraction }));

  return Object.freeze({
    extractionMethod,
    extractionLabel,
    harvestActionLabel,
    orbitalRateMultiplier: Number(orbitalRateMultiplier.toFixed(3)),
    beamColorRgb: Object.freeze(beamColorRgb),
    fractions: Object.freeze(fractions),
    ranked: Object.freeze(ranked),
    topElements: Object.freeze(ranked.slice(0, 6)),
    condensates: Object.freeze({ feFrac, silFrac, carbonFrac, h2oFrac, superVolFrac, gasEnvFrac }),
    isVolatileRich
  });
}

export function formatMassKg(kg) {
  const m = Number(kg);
  if (!Number.isFinite(m) || m <= 0) return '0 g';
  if (m >= 1e9) return `${(m / 1e9).toFixed(2)} Mt`;
  if (m >= 1e6) return `${(m / 1e6).toFixed(2)} kt`;
  if (m >= 1e3) return `${(m / 1e3).toFixed(2)} t`;
  if (m >= 1) return `${m.toFixed(1)} kg`;
  if (m > 0 && m < 1e-3) return `${Math.max(1, Math.round(m * 1e6))} mg`;
  return `${(m * 1e3).toFixed(0)} g`;
}

export function recommendMiningTargetsForDeficits(deficits = [], bodies = [], { maxRecs = 3 } = {}) {
  if (!Array.isArray(deficits) || deficits.length === 0) return Object.freeze([]);
  if (!Array.isArray(bodies) || bodies.length === 0) return Object.freeze([]);
  const limit = Math.max(0, Math.floor(Number(maxRecs) || 0));
  if (limit === 0) return Object.freeze([]);

  const uniqueSymbols = [];
  const seen = new Set();
  for (const d of deficits) {
    const sym = typeof d?.symbol === 'string' ? d.symbol.trim() : '';
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);
    uniqueSymbols.push(sym);
    if (uniqueSymbols.length >= limit) break;
  }

  const enriched = bodies
    .filter((b) => b && b.id)
    .map((body) => ({
      body,
      isStar: Boolean(body.isStar),
      profile: body.elementalProfile || derivePlanetaryElementalProfile(body)
    }));

  const recs = [];
  for (const symbol of uniqueSymbols) {
    let bestNonStar = null;
    let bestStar = null;
    for (const entry of enriched) {
      const frac = Number(entry.profile?.fractions?.[symbol]) || 0;
      if (frac <= 0) continue;
      const mult = Number(entry.profile?.orbitalRateMultiplier) || 1;
      const score = frac * mult;
      const candidate = {
        symbol,
        bodyId: entry.body.id,
        bodyName: entry.body.name || entry.body.id,
        fraction: frac,
        orbitalRateMultiplier: mult,
        extractionLabel: entry.profile?.extractionLabel || 'Crust Ablation',
        score
      };
      if (entry.isStar) {
        if (!bestStar || candidate.score > bestStar.score) bestStar = candidate;
      } else if (!bestNonStar || candidate.score > bestNonStar.score) {
        bestNonStar = candidate;
      }
    }
    const chosen = bestNonStar || ((symbol === 'H' || symbol === 'He') ? bestStar : null);
    if (chosen) recs.push(Object.freeze(chosen));
  }

  return Object.freeze(recs);
}
