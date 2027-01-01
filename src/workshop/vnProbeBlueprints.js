// Canonical Von Neumann Probe (VNProbe) starter assembly and buildable Workshop
// module blueprints — all valid `ulg.workshop.emergent-assembly.v1` assemblies with
// zero role tags: capabilities emerge strictly from real physical mass, materials,
// geometry, coils, and nuclear fuel.
import {
  ULG_WORKSHOP_ASSEMBLY_SCHEMA,
  compileWorkshopAssembly,
  normalizeWorkshopAssembly
} from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import { resolveWorkshopMaterial } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import { computeAssemblyElementalBom } from '../sim/resourceEconomy.js';

let nextModuleCounter = 1;

/**
 * Starter Von Neumann Probe (~4.2 m span, physically welded titanium-iron chassis,
 * copper magnetic drive coil, tungsten nozzle, silicon solar wing, aluminum cargo hopper,
 * NdFeB field ring). Compiles cleanly on ULG2 Workshop's 40-OOM engine.
 */
export function createStarterVnProbeAssembly(name = 'VNProbe Mk-I') {
  return normalizeWorkshopAssembly({
    schema: ULG_WORKSHOP_ASSEMBLY_SCHEMA,
    id: 'vnprobe-mk1',
    name,
    description: 'Self-replicating Von Neumann Probe seed craft (Ti/Fe hull, Cu coil, W nozzle, Si wings, Al hopper)',
    environment: 'deep_space',
    floorEnabled: false,
    gravityEnabled: false,
    workingScaleM: 4.0,
    parts: [
      {
        id: 'hull-core',
        name: 'Titanium Pressure Hull',
        shape: 'Box',
        material: 'Ti',
        pos: [0, 0, 0],
        rotDeg: [0, 0, 0],
        scale: [0.55, 0.42, 0.90],
        weldGroupId: 'vnprobe-frame',
        tempK: 280
      },
      {
        id: 'nozzle-main',
        name: 'Tungsten Thruster Nozzle',
        shape: 'Cone',
        material: 'W',
        pos: [0, 0, -1.16],
        rotDeg: [90, 0, 0],
        scale: [0.34, 0.28, 0.34],
        weldGroupId: 'vnprobe-frame',
        tempK: 420
      },
      {
        id: 'coil-drive',
        name: 'Copper Lorentz Coil',
        shape: 'Torus',
        material: 'Cu',
        pos: [0, 0, -0.92],
        rotDeg: [90, 0, 0],
        scale: [0.46, 0.08, 0.46],
        coilCurrentA: 650,
        weldGroupId: 'vnprobe-frame',
        tempK: 310
      },
      {
        id: 'field-ring',
        name: 'NdFeB Stator Ring',
        shape: 'Tube',
        material: 'Nd2Fe14B',
        pos: [0, 0, -0.78],
        rotDeg: [90, 0, 0],
        scale: [0.40, 0.07, 0.40],
        innerRadiusRatio: 0.72,
        magnetizationT: [0, 0, 1.15],
        weldGroupId: 'vnprobe-frame',
        tempK: 295
      },
      {
        id: 'solar-port',
        name: 'Silicon Array Port',
        shape: 'Box',
        material: 'Si',
        pos: [-1.25, 0, 0.08],
        rotDeg: [0, 0, 0],
        scale: [0.72, 0.03, 0.46],
        weldGroupId: 'vnprobe-frame',
        tempK: 285
      },
      {
        id: 'solar-stbd',
        name: 'Silicon Array Starboard',
        shape: 'Box',
        material: 'Si',
        pos: [1.25, 0, 0.08],
        rotDeg: [0, 0, 0],
        scale: [0.72, 0.03, 0.46],
        weldGroupId: 'vnprobe-frame',
        tempK: 285
      },
      {
        id: 'cargo-bay',
        name: 'Aluminum Ore Hopper',
        shape: 'Cylinder',
        material: 'Al',
        pos: [0, 0.56, 0.15],
        rotDeg: [0, 0, 0],
        scale: [0.38, 0.16, 0.38],
        weldGroupId: 'vnprobe-frame',
        tempK: 275
      },
      {
        id: 'collector-nose',
        name: 'Iron Mass-Driver Fore',
        shape: 'Cylinder',
        material: 'Fe',
        pos: [0, 0, 1.05],
        rotDeg: [90, 0, 0],
        scale: [0.22, 0.18, 0.22],
        weldGroupId: 'vnprobe-frame',
        tempK: 290
      }
    ]
  });
}

/**
 * Buildable Workshop module templates players can fabricate and weld onto their
 * VNProbe (or spawn as standalone orbital structures) strictly after collecting
 * the required elemental mass.
 */
export const VNPROBE_MODULE_BLUEPRINTS = Object.freeze([
  Object.freeze({
    id: 'ion-thruster-pod',
    name: 'Ion Thruster Pod',
    category: 'Propulsion',
    description: 'Copper-coil Lorentz thruster with tungsten nozzle for higher acceleration.',
    part: Object.freeze({
      shape: 'Tube',
      material: 'W',
      scale: [0.24, 0.32, 0.24],
      innerRadiusRatio: 0.64,
      rotDeg: [90, 0, 0],
      coilCurrentA: 900,
      cavityFill: 'none',
      weldGroupId: 'vnprobe-frame',
      tempK: 420
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0, 0.18],
        shape: 'Torus',
        material: 'Cu',
        scale: [0.28, 0.06, 0.28],
        rotDeg: [90, 0, 0],
        coilCurrentA: 1200,
        weldGroupId: 'vnprobe-frame',
        tempK: 315
      })
    ])
  }),
  Object.freeze({
    id: 'mining-laser-emitter',
    name: 'Mining Beam Emitter',
    category: 'Harvesting',
    description: 'Copper + silicon phased optics head that increases elemental extraction rate.',
    part: Object.freeze({
      shape: 'Cylinder',
      material: 'Cu',
      scale: [0.16, 0.34, 0.16],
      rotDeg: [90, 0, 0],
      coilCurrentA: 480,
      weldGroupId: 'vnprobe-frame',
      tempK: 310
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0, 0.34],
        shape: 'Sphere',
        material: 'SiO2',
        scale: [0.12, 0.12, 0.12],
        rotDeg: [0, 0, 0],
        weldGroupId: 'vnprobe-frame',
        tempK: 300
      })
    ])
  }),
  Object.freeze({
    id: 'cargo-hopper-tank',
    name: 'Aluminum Cargo Hopper',
    category: 'Storage',
    description: 'Expanded Al/Fe storage canister increasing maximum harvested mass capacity.',
    part: Object.freeze({
      shape: 'Cylinder',
      material: 'Al',
      scale: [0.46, 0.36, 0.46],
      rotDeg: [0, 0, 0],
      weldGroupId: 'vnprobe-frame',
      tempK: 270
    }),
    extraParts: Object.freeze([])
  }),
  Object.freeze({
    id: 'solar-collector-wing',
    name: 'Silicon Solar Wing',
    category: 'Power',
    description: 'Large crystalline silicon photovoltaic fin boosting power and mining draw.',
    part: Object.freeze({
      shape: 'Box',
      material: 'Si',
      scale: [0.95, 0.03, 0.55],
      rotDeg: [0, 0, 0],
      weldGroupId: 'vnprobe-frame',
      tempK: 295
    }),
    extraParts: Object.freeze([])
  }),
  Object.freeze({
    id: 'fission-power-core',
    name: 'Compact Fission Core',
    category: 'Power',
    description: 'High-density UO2/Be power cell supplying huge deep-space power far from stars.',
    part: Object.freeze({
      shape: 'Cylinder',
      material: 'UO2',
      isotope: 'U-235',
      scale: [0.18, 0.24, 0.18],
      rotDeg: [0, 0, 0],
      weldGroupId: 'vnprobe-frame',
      tempK: 680
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0, 0],
        shape: 'Tube',
        material: 'Fe',
        scale: [0.28, 0.30, 0.28],
        innerRadiusRatio: 0.72,
        rotDeg: [0, 0, 0],
        weldGroupId: 'vnprobe-frame',
        tempK: 480
      })
    ])
  }),
  Object.freeze({
    id: 'orbital-beacon-relay',
    name: 'Orbital Beacon Relay',
    category: 'Network',
    description: 'Ti/Au communications relay visible across the PeerCompute star-system mesh.',
    part: Object.freeze({
      shape: 'Cone',
      material: 'Ti',
      scale: [0.25, 0.45, 0.25],
      rotDeg: [0, 0, 0],
      weldGroupId: 'orbital-beacon',
      tempK: 265
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0.48, 0],
        shape: 'Sphere',
        material: 'Au',
        scale: [0.10, 0.10, 0.10],
        rotDeg: [0, 0, 0],
        weldGroupId: 'orbital-beacon',
        tempK: 270
      })
    ])
  }),
  Object.freeze({
    id: 'planetary-core-drill',
    name: 'Rotary Core Drill Rig',
    category: 'Harvesting',
    description: 'SiC auger cone with Ti stabilizer collar & high-torque Cu drive coil for surface drilling.',
    part: Object.freeze({
      shape: 'Cone',
      material: 'SiC',
      scale: [0.20, 0.38, 0.20],
      rotDeg: [180, 0, 0],
      weldGroupId: 'vnprobe-frame',
      tempK: 340
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0.26, 0],
        shape: 'Tube',
        material: 'Ti',
        scale: [0.26, 0.16, 0.26],
        innerRadiusRatio: 0.68,
        rotDeg: [0, 0, 0],
        weldGroupId: 'vnprobe-frame',
        tempK: 295
      }),
      Object.freeze({
        offset: [0, 0.16, 0],
        shape: 'Torus',
        material: 'Cu',
        scale: [0.28, 0.06, 0.28],
        rotDeg: [0, 0, 0],
        coilCurrentA: 820,
        weldGroupId: 'vnprobe-frame',
        tempK: 315
      })
    ])
  }),
  Object.freeze({
    id: 'thermal-radiator-fin',
    name: 'SiC/C Thermal Radiator',
    category: 'Thermal',
    description: 'Accordion carbon-carbon IR louver fin with twin SiC heat-pipe rails that cools nuclear and close-star craft.',
    part: Object.freeze({
      shape: 'Box',
      material: 'C',
      scale: [0.96, 0.025, 0.54],
      rotDeg: [0, 0, 0],
      weldGroupId: 'vnprobe-frame',
      tempK: 340
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0.02, 0.24],
        shape: 'Box',
        material: 'SiC',
        scale: [0.94, 0.032, 0.07],
        rotDeg: [0, 0, 0],
        weldGroupId: 'vnprobe-frame',
        tempK: 355
      }),
      Object.freeze({
        offset: [0, 0.02, -0.24],
        shape: 'Box',
        material: 'SiC',
        scale: [0.94, 0.032, 0.07],
        rotDeg: [0, 0, 0],
        weldGroupId: 'vnprobe-frame',
        tempK: 355
      })
    ])
  }),
  Object.freeze({
    id: 'child-vnprobe-replica',
    name: 'Child VNProbe Seed',
    category: 'Replication',
    description: 'A complete self-replicated Von Neumann Probe unit built from gathered elements.',
    part: Object.freeze({
      shape: 'Box',
      material: 'Ti',
      scale: [0.45, 0.35, 0.70],
      rotDeg: [0, 0, 0],
      weldGroupId: 'child-probe',
      tempK: 280
    }),
    extraParts: Object.freeze([
      Object.freeze({
        offset: [0, 0, -0.82],
        shape: 'Cone',
        material: 'W',
        scale: [0.24, 0.22, 0.24],
        rotDeg: [90, 0, 0],
        coilCurrentA: 550,
        weldGroupId: 'child-probe',
        tempK: 390
      }),
      Object.freeze({
        offset: [0.78, 0, 0],
        shape: 'Box',
        material: 'Si',
        scale: [0.46, 0.025, 0.34],
        rotDeg: [0, 0, 0],
        weldGroupId: 'child-probe',
        tempK: 280
      }),
      Object.freeze({
        offset: [-0.78, 0, 0],
        shape: 'Box',
        material: 'Si',
        scale: [0.46, 0.025, 0.34],
        rotDeg: [0, 0, 0],
        weldGroupId: 'child-probe',
        tempK: 280
      })
    ])
  })
]);

export function getBlueprintById(blueprintId) {
  return VNPROBE_MODULE_BLUEPRINTS.find((bp) => bp.id === blueprintId) || null;
}

/**
 * Instantiates a blueprint's parts as a standalone preview assembly to compute its
 * exact elemental Bill of Materials before building.
 */
export function computeBlueprintBom(blueprintId) {
  const bp = getBlueprintById(blueprintId);
  if (!bp) return null;
  const parts = instantiateBlueprintParts(bp, [0, 0, 0], 'preview');
  return computeAssemblyElementalBom({
    schema: ULG_WORKSHOP_ASSEMBLY_SCHEMA,
    id: `preview-${bp.id}`,
    name: bp.name,
    environment: 'deep_space',
    parts
  });
}

export function instantiateBlueprintParts(blueprint, anchorPos = [0, 0, 0], idPrefix = null) {
  const bp = typeof blueprint === 'string' ? getBlueprintById(blueprint) : blueprint;
  if (!bp) throw new Error(`Unknown VNProbe blueprint: ${blueprint}`);
  const stamp = idPrefix || `${bp.id}-${nextModuleCounter++}`;
  const out = [
    {
      ...bp.part,
      id: `${stamp}-0`,
      name: bp.name,
      pos: [anchorPos[0], anchorPos[1], anchorPos[2]],
      rotDeg: [...(bp.part.rotDeg || [0, 0, 0])],
      scale: [...(bp.part.scale || [0.2, 0.2, 0.2])]
    }
  ];
  (bp.extraParts || []).forEach((ep, idx) => {
    const off = ep.offset || [0, 0, 0];
    out.push({
      shape: ep.shape,
      material: ep.material,
      isotope: ep.isotope || null,
      scale: [...(ep.scale || [0.15, 0.15, 0.15])],
      rotDeg: [...(ep.rotDeg || [0, 0, 0])],
      coilCurrentA: ep.coilCurrentA || 0,
      magnetizationT: ep.magnetizationT ? [...ep.magnetizationT] : [0, 0, 0],
      innerRadiusRatio: ep.innerRadiusRatio ?? 0.65,
      cavityFill: ep.cavityFill || 'none',
      weldGroupId: ep.weldGroupId || bp.part.weldGroupId || 'vnprobe-frame',
      tempK: ep.tempK || 290,
      id: `${stamp}-${idx + 1}`,
      name: `${bp.name} Sub-${idx + 1}`,
      pos: [anchorPos[0] + off[0], anchorPos[1] + off[1], anchorPos[2] + off[2]]
    });
  });
  return out;
}

/**
 * Computes the next non-overlapping anchor offset for an appended blueprint.
 * Wide thin wing/fin blueprints (solar arrays, thermal radiators) mount in exact
 * Port/Starboard mirror pairs (±1.52 m) cleanly clear of the core hull/torus.
 */
export function computeNextBlueprintAnchorPos(baseAssembly, blueprint) {
  const parts = Array.isArray(baseAssembly?.parts) ? baseAssembly.parts : [];
  const bp = typeof blueprint === 'string' ? getBlueprintById(blueprint) : blueprint;
  const scale = Array.isArray(bp?.part?.scale) ? bp.part.scale : [0.2, 0.2, 0.2];
  const maxSpan = Math.max(Number(scale[0]) || 0, Number(scale[2]) || 0);
  const minThick = Math.min(Number(scale[0]) || 1, Number(scale[1]) || 1, Number(scale[2]) || 1);
  if (bp?.id && maxSpan >= 0.75 && minThick <= 0.05) {
    const prefix = `${bp.id}-`;
    let wingIdx = 0;
    for (const p of parts) {
      const pid = String(p?.id || '');
      if (pid.startsWith(prefix) && pid.endsWith('-0')) wingIdx += 1;
    }
    const side = wingIdx % 2 === 0 ? -1 : 1;
    const pair = Math.floor(wingIdx / 2);
    return [
      side * (1.52 + pair * 0.35),
      0.24 + (pair % 2) * 0.36,
      -0.58 - pair * 0.42
    ];
  }
  const count = parts.length;
  const side = count % 2 === 0 ? 1 : -1;
  const slot = Math.floor(count / 2);
  return [
    side * (0.9 + (slot % 3) * 0.45),
    (slot % 2) * 0.55 - 0.15,
    -0.55 - Math.floor(slot / 3) * 0.55
  ];
}

/**
 * Returns an updated assembly with the chosen blueprint attached at an outward
 * non-overlapping offset relative to the current assembly.
 */
export function appendBlueprintToAssembly(assembly, blueprintId, anchorPos = null) {
  const base = normalizeWorkshopAssembly(assembly);
  const bp = getBlueprintById(blueprintId);
  if (!bp) throw new Error(`Unknown blueprint: ${blueprintId}`);
  const pos = anchorPos || computeNextBlueprintAnchorPos(base, bp);
  const added = instantiateBlueprintParts(bp, pos);
  return normalizeWorkshopAssembly({
    ...base,
    parts: [...base.parts, ...added]
  });
}

/**
 * Derives emergent VNProbe flight, power, harvesting, and cargo capabilities directly
 * from the compiled ULG2 Workshop assembly physics (mass, coils, fissile mass, volume).
 */
export function deriveProbeCapabilitiesFromAssembly(rawAssembly, {
  localSolarFluxWM2 = 1361.0
} = {}) {
  const normalized = normalizeWorkshopAssembly(rawAssembly || createStarterVnProbeAssembly());
  const bom = computeAssemblyElementalBom(normalized);
  let compiled = null;
  try {
    compiled = compileWorkshopAssembly(normalized);
  } catch {
    compiled = null;
  }

  let coilThrustN = 0;
  let solarPowerW = 0;
  let solarAreaM2 = 0;
  let nuclearPowerW = 0;
  let miningPowerW = 0;
  let cargoVolM3 = 0;
  let sensorVolM3 = 0;
  let sunlitAreaM2 = 0;
  let radiatorAreaM2 = 0;
  let structureKg = 0;
  let propulsionKg = 0;
  let powerThermalKg = 0;
  let payloadKg = 0;
  let totalParts = normalized.parts.length;

  for (let i = 0; i < normalized.parts.length; i += 1) {
    const p = normalized.parts[i];
    const pBom = bom.parts[i];
    const mat = resolveWorkshopMaterial(p.material, p.isotope, p.polytopeId);
    const vol = pBom?.volumeM3 || 0;
    const mass = pBom?.totalMassKg || 0;
    const sy = Math.max(0.01, Number(p.scale?.[1]) || 0.1);
    const sx = Math.max(0.01, Number(p.scale?.[0]) || 0.1);
    const sz = Math.max(0.01, Number(p.scale?.[2]) || 0.1);
    const faceAreaM2 = Math.max(sx * sy, sx * sz, sy * sz) * 4;
    const geomTwoSided = faceAreaM2 * 2;
    sunlitAreaM2 += geomTwoSided;
    const aspectThin = Math.min(sx, sy, sz) / Math.max(sx, sy, sz);
    let radMult = 1.0;
    if (aspectThin <= 0.12) {
      if (p.material === 'C') radMult = 38.0;
      else if (p.material === 'SiC') radMult = 20.0;
      else if (p.material === 'Fe') radMult = 6.0;
    }
    radiatorAreaM2 += geomTwoSided * radMult;

    // Lorentz / electrothermal propulsion from real coil currents and refractory nozzles
    const iCoil = Math.abs(Number(p.coilCurrentA) || 0);
    if (iCoil > 1) {
      coilThrustN += iCoil * 48.0 * (mat.meltingPointK > 2000 || mat.meltTempK > 2000 ? 1.45 : 1.0);
    } else if (p.shape === 'Cone' && (mat.meltTempK || 0) > 2500) {
      coilThrustN += 14_000;
    }

    // Power: crystalline silicon / semiconductor panels scale with inverse-square solar flux
    if (p.material === 'Si' || p.material === 'GaAs') {
      solarPowerW += faceAreaM2 * Math.max(0.0, Number(localSolarFluxWM2) || 0) * 0.24;
      solarAreaM2 += faceAreaM2;
    }
    // Nuclear power: actinide/fissile isotopes (U-235, Pu-239, UO2, Th)
    if (p.material === 'UO2' || p.material === 'U' || p.material === 'Pu' || p.material === 'Th' || p.isotope === 'U-235' || p.isotope === 'Pu-239') {
      nuclearPowerW += p.material === 'Th' ? Math.max(40_000, mass * 8_000) : Math.max(50_000, mass * 12_000);
    }
    // Mining optics: conductive coils + dielectric lenses (`SiO2`, `LiF`) or refractory SiC/W drill augers
    if ((p.material === 'Cu' && iCoil > 50) || p.material === 'SiO2') {
      miningPowerW += 18_000 + vol * 2.5e5;
    }
    if ((p.material === 'SiC' && (p.shape === 'Cone' || p.shape === 'Cylinder')) || (p.material === 'W' && p.shape === 'Cone')) {
      miningPowerW += 22_000;
    }
    // Cargo capacity: lightweight structural alloys (`Al`, `Ti`, `Fe`, `C`) contribute usable volume
    if (p.material === 'Al' || p.material === 'C') {
      cargoVolM3 += vol * 320.0;
    } else if (p.material === 'Fe' || p.material === 'Ti') {
      cargoVolM3 += vol * 40.0;
    }
    if (p.material === 'Au' || p.material === 'Si') {
      sensorVolM3 += vol + faceAreaM2 * 0.05;
    }

    // Mutually exclusive 4-bucket subsystem mass breakdown (sums exactly to bom.totalMassKg)
    const isPropulsion = Math.abs(Number(p.coilCurrentA) || 0) > 1
      || ((p.shape === 'Cone' || p.shape === 'Tube') && ((mat.meltTempK || mat.meltingPointK || 0) > 2500 || p.material === 'W'));
    const isPowerThermal = p.material === 'UO2' || p.material === 'U' || p.material === 'Pu' || p.material === 'Th'
      || p.isotope === 'U-235' || p.isotope === 'Pu-239'
      || p.material === 'Si' || p.material === 'GaAs'
      || (aspectThin <= 0.12 && (p.material === 'C' || p.material === 'SiC' || p.material === 'Fe'));
    const isPayload = p.material === 'SiO2' || p.material === 'LiF' || p.material === 'Au' || p.material === 'AlON'
      || (p.material === 'SiC' && (p.shape === 'Cone' || p.shape === 'Cylinder'))
      || (p.material === 'Al' && (p.shape === 'Cylinder' || p.shape === 'Tube'));
    if (isPropulsion) propulsionKg += mass;
    else if (isPowerThermal) powerThermalKg += mass;
    else if (isPayload) payloadKg += mass;
    else structureKg += mass;
  }

  const totalMassKg = Math.max(50, bom.totalMassKg);
  const busPowerW = 15_000;
  const powerW = busPowerW + solarPowerW + nuclearPowerW;
  // Generous game-playable electric/reaction drive envelope scaled by physical thrust/mass
  const thrustN = Math.max(120_000, coilThrustN * 18.0 + Math.min(powerW, 5e6) * 0.35);
  const maxAccelMS2 = Math.max(1.5, Math.min(450, thrustN / totalMassKg));
  const miningRateKgS = Math.max(120, 180 + (miningPowerW * 0.025) + (powerW * 0.002));
  const cargoCapacityKg = Math.max(40_000, Math.round(25_000 + cargoVolM3 * 2_800));
  const sensorRangeM = Math.max(2e11, 4e11 + sensorVolM3 * 2.5e11);
  sunlitAreaM2 = Math.max(12, sunlitAreaM2);
  radiatorAreaM2 = Math.max(12, radiatorAreaM2);

  return Object.freeze({
    partCount: totalParts,
    bodyCount: compiled?.bodyCount ?? 1,
    totalMassKg,
    busPowerW,
    powerW,
    solarPowerW,
    solarAreaM2,
    nuclearPowerW,
    thrustN,
    maxAccelMS2,
    miningRateKgS,
    cargoCapacityKg,
    sensorRangeM,
    sunlitAreaM2,
    radiatorAreaM2,
    massBreakdown: Object.freeze({
      structureKg,
      propulsionKg,
      powerThermalKg,
      payloadKg,
      totalKg: bom.totalMassKg
    }),
    bom
  });
}

export const VNPROBE_SHIP_PRESETS = Object.freeze([
  Object.freeze({
    id: 'deep-core-harvester',
    name: 'Deep-Core Harvester',
    description: 'Twin Cu/SiO2 mining beams, twin Al cargo canisters, wide Si solar wings.'
  }),
  Object.freeze({
    id: 'fusion-tug',
    name: 'Superconducting Fusion Tug',
    description: 'Ti/W frame, Nb3Sn toroidal magnet, UO2 U-235 core, high-current Cu Lorentz coils.'
  }),
  Object.freeze({
    id: 'alon-recon-scout',
    name: 'AlON Optical Recon Scout',
    description: 'Lightweight Ti chassis, transparent AlON spinel dome, SiC shields, Au relay.'
  }),
  Object.freeze({
    id: 'surface-geology-lander',
    name: 'Planetary Geology Lander',
    description: 'Wide-stance Ti skids, SiC rotary core drill auger, Cu torque coil, Al sample bay.'
  })
]);

export function createPresetShipAssembly(presetId) {
  const baseEnv = {
    schema: ULG_WORKSHOP_ASSEMBLY_SCHEMA,
    environment: 'deep_space',
    floorEnabled: false,
    gravityEnabled: false,
    workingScaleM: 4.0
  };
  if (presetId === 'deep-core-harvester') {
    return normalizeWorkshopAssembly({
      ...baseEnv,
      id: 'preset-deep-core-harvester',
      name: 'Deep-Core Harvester',
      description: 'Heavy elemental mining & cargo hauling VNProbe refit.',
      parts: [
        { id: 'hull', name: 'Ti Core Chassis', shape: 'Box', material: 'Ti', pos: [0, 0, 0], rotDeg: [0, 0, 0], scale: [0.62, 0.45, 0.92], weldGroupId: 'vnprobe-frame', tempK: 280 },
        { id: 'cargo-port', name: 'Al Ore Hopper Port', shape: 'Cylinder', material: 'Al', pos: [-0.72, 0.42, 0.0], rotDeg: [0, 0, 0], scale: [0.34, 0.42, 0.34], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'cargo-stbd', name: 'Al Ore Hopper Stbd', shape: 'Cylinder', material: 'Al', pos: [0.72, 0.42, 0.0], rotDeg: [0, 0, 0], scale: [0.34, 0.42, 0.34], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'mine-l', name: 'Cu Emitter Port', shape: 'Cylinder', material: 'Cu', pos: [-0.32, -0.1, 1.05], rotDeg: [90, 0, 0], scale: [0.16, 0.34, 0.16], coilCurrentA: 640, weldGroupId: 'vnprobe-frame', tempK: 310 },
        { id: 'lens-l', name: 'SiO2 Optic Port', shape: 'Sphere', material: 'SiO2', pos: [-0.32, -0.1, 1.38], rotDeg: [0, 0, 0], scale: [0.12, 0.12, 0.12], weldGroupId: 'vnprobe-frame', tempK: 295 },
        { id: 'mine-r', name: 'Cu Emitter Stbd', shape: 'Cylinder', material: 'Cu', pos: [0.32, -0.1, 1.05], rotDeg: [90, 0, 0], scale: [0.16, 0.34, 0.16], coilCurrentA: 640, weldGroupId: 'vnprobe-frame', tempK: 310 },
        { id: 'lens-r', name: 'SiO2 Optic Stbd', shape: 'Sphere', material: 'SiO2', pos: [0.32, -0.1, 1.38], rotDeg: [0, 0, 0], scale: [0.12, 0.12, 0.12], weldGroupId: 'vnprobe-frame', tempK: 295 },
        { id: 'wing-l', name: 'Si Array Port', shape: 'Box', material: 'Si', pos: [-1.45, 0, 0], rotDeg: [0, 0, 0], scale: [0.95, 0.03, 0.56], weldGroupId: 'vnprobe-frame', tempK: 290 },
        { id: 'wing-r', name: 'Si Array Stbd', shape: 'Box', material: 'Si', pos: [1.45, 0, 0], rotDeg: [0, 0, 0], scale: [0.95, 0.03, 0.56], weldGroupId: 'vnprobe-frame', tempK: 290 },
        { id: 'nozzle', name: 'W Main Nozzle', shape: 'Cone', material: 'W', pos: [0, 0, -1.16], rotDeg: [90, 0, 0], scale: [0.32, 0.28, 0.32], weldGroupId: 'vnprobe-frame', tempK: 420 }
      ]
    });
  }
  if (presetId === 'fusion-tug') {
    return normalizeWorkshopAssembly({
      ...baseEnv,
      id: 'preset-fusion-tug',
      name: 'Superconducting Fusion Tug',
      description: 'High-thrust nuclear-electric deep-space pusher.',
      parts: [
        { id: 'hull', name: 'Ti Spine Truss', shape: 'Box', material: 'Ti', pos: [0, 0, 0.1], rotDeg: [0, 0, 0], scale: [0.50, 0.40, 1.05], weldGroupId: 'vnprobe-frame', tempK: 280 },
        { id: 'core', name: 'UO2 Fissile Core', shape: 'Cylinder', material: 'UO2', isotope: 'U-235', pos: [0, 0, -0.35], rotDeg: [90, 0, 0], scale: [0.22, 0.28, 0.22], weldGroupId: 'vnprobe-frame', tempK: 680 },
        { id: 'sc-coil', name: 'Nb3Sn Magnet Torus', shape: 'Torus', material: 'Nb3Sn', pos: [0, 0, -0.78], rotDeg: [90, 0, 0], scale: [0.62, 0.11, 0.62], coilCurrentA: 2400, weldGroupId: 'vnprobe-frame', tempK: 10 },
        { id: 'cu-ring', name: 'Cu Lorentz Stator', shape: 'Torus', material: 'Cu', pos: [0, 0, -1.04], rotDeg: [90, 0, 0], scale: [0.54, 0.09, 0.54], coilCurrentA: 1800, weldGroupId: 'vnprobe-frame', tempK: 315 },
        { id: 'nozzle', name: 'W Exhaust Bell', shape: 'Tube', material: 'W', pos: [0, 0, -1.32], rotDeg: [90, 0, 0], scale: [0.42, 0.36, 0.42], innerRadiusRatio: 0.68, weldGroupId: 'vnprobe-frame', tempK: 520 },
        { id: 'rad-l', name: 'Fe Radiator Port', shape: 'Box', material: 'Fe', pos: [-1.05, 0, 0.2], rotDeg: [0, 0, 0], scale: [0.56, 0.04, 0.68], weldGroupId: 'vnprobe-frame', tempK: 340 },
        { id: 'rad-r', name: 'Fe Radiator Stbd', shape: 'Box', material: 'Fe', pos: [1.05, 0, 0.2], rotDeg: [0, 0, 0], scale: [0.56, 0.04, 0.68], weldGroupId: 'vnprobe-frame', tempK: 340 }
      ]
    });
  }
  if (presetId === 'alon-recon-scout') {
    return normalizeWorkshopAssembly({
      ...baseEnv,
      id: 'preset-alon-recon-scout',
      name: 'AlON Optical Recon Scout',
      description: 'Fast transparent-spinel optical surveyor with SiC heat shields.',
      parts: [
        { id: 'hull', name: 'Ti Scout Body', shape: 'Box', material: 'Ti', pos: [0, 0, 0], rotDeg: [0, 0, 0], scale: [0.40, 0.30, 0.68], weldGroupId: 'vnprobe-frame', tempK: 275 },
        { id: 'dome', name: 'AlON Sensor Dome', shape: 'Sphere', material: 'AlON', pos: [0, 0.14, 0.72], rotDeg: [0, 0, 0], scale: [0.28, 0.24, 0.28], weldGroupId: 'vnprobe-frame', tempK: 265 },
        { id: 'shield-l', name: 'SiC Heat Shield Port', shape: 'Box', material: 'SiC', pos: [-0.62, 0, 0.35], rotDeg: [0, 20, 0], scale: [0.34, 0.04, 0.45], weldGroupId: 'vnprobe-frame', tempK: 300 },
        { id: 'shield-r', name: 'SiC Heat Shield Stbd', shape: 'Box', material: 'SiC', pos: [0.62, 0, 0.35], rotDeg: [0, -20, 0], scale: [0.34, 0.04, 0.45], weldGroupId: 'vnprobe-frame', tempK: 300 },
        { id: 'dish', name: 'Au Telemetry Relay', shape: 'Sphere', material: 'Au', pos: [0, 0.48, -0.15], rotDeg: [0, 0, 0], scale: [0.16, 0.16, 0.16], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'wing-l', name: 'Si Wing Port', shape: 'Box', material: 'Si', pos: [-1.05, 0, -0.1], rotDeg: [0, 0, 0], scale: [0.58, 0.025, 0.38], weldGroupId: 'vnprobe-frame', tempK: 280 },
        { id: 'wing-r', name: 'Si Wing Stbd', shape: 'Box', material: 'Si', pos: [1.05, 0, -0.1], rotDeg: [0, 0, 0], scale: [0.58, 0.025, 0.38], weldGroupId: 'vnprobe-frame', tempK: 280 },
        { id: 'coil', name: 'Cu Micro-Drive', shape: 'Torus', material: 'Cu', pos: [0, 0, -0.78], rotDeg: [90, 0, 0], scale: [0.32, 0.06, 0.32], coilCurrentA: 800, weldGroupId: 'vnprobe-frame', tempK: 310 }
      ]
    });
  }
  if (presetId === 'surface-geology-lander') {
    return normalizeWorkshopAssembly({
      ...baseEnv,
      id: 'preset-surface-geology-lander',
      name: 'Planetary Geology Lander',
      description: 'Wide-stance planetary drill & mineral assay lander.',
      parts: [
        { id: 'hull', name: 'Ti Lander Body', shape: 'Box', material: 'Ti', pos: [0, 0.12, 0], rotDeg: [0, 0, 0], scale: [0.64, 0.36, 0.64], weldGroupId: 'vnprobe-frame', tempK: 280 },
        { id: 'skid-l', name: 'Ti Landing Skid Port', shape: 'Box', material: 'Ti', pos: [-0.82, -0.52, 0], rotDeg: [0, 0, 0], scale: [0.14, 0.08, 0.88], weldGroupId: 'vnprobe-frame', tempK: 265 },
        { id: 'skid-r', name: 'Ti Landing Skid Stbd', shape: 'Box', material: 'Ti', pos: [0.82, -0.52, 0], rotDeg: [0, 0, 0], scale: [0.14, 0.08, 0.88], weldGroupId: 'vnprobe-frame', tempK: 265 },
        { id: 'strut-lf', name: 'Ti Landing Strut Port Fwd', shape: 'Cylinder', material: 'Ti', pos: [-0.66, -0.33, 0.42], rotDeg: [0, 0, -45], scale: [0.055, 0.24, 0.055], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'strut-la', name: 'Ti Landing Strut Port Aft', shape: 'Cylinder', material: 'Ti', pos: [-0.66, -0.33, -0.42], rotDeg: [0, 0, -45], scale: [0.055, 0.24, 0.055], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'strut-rf', name: 'Ti Landing Strut Stbd Fwd', shape: 'Cylinder', material: 'Ti', pos: [0.66, -0.33, 0.42], rotDeg: [0, 0, 45], scale: [0.055, 0.24, 0.055], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'strut-ra', name: 'Ti Landing Strut Stbd Aft', shape: 'Cylinder', material: 'Ti', pos: [0.66, -0.33, -0.42], rotDeg: [0, 0, 45], scale: [0.055, 0.24, 0.055], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'drill-auger', name: 'SiC Core Drill Auger', shape: 'Cone', material: 'SiC', pos: [0, -0.32, 0], rotDeg: [180, 0, 0], scale: [0.20, 0.28, 0.20], weldGroupId: 'vnprobe-frame', tempK: 340 },
        { id: 'drill-nose', name: 'SiC Heat Shield Collar', shape: 'Cylinder', material: 'SiC', pos: [0, -0.18, 0], rotDeg: [0, 0, 0], scale: [0.28, 0.12, 0.28], weldGroupId: 'vnprobe-frame', tempK: 315 },
        { id: 'drill-coil', name: 'Cu Torque Drive Coil', shape: 'Torus', material: 'Cu', pos: [0, -0.24, 0], rotDeg: [0, 0, 0], scale: [0.34, 0.07, 0.34], coilCurrentA: 920, weldGroupId: 'vnprobe-frame', tempK: 310 },
        { id: 'sample-bay', name: 'Al Sample Canister', shape: 'Cylinder', material: 'Al', pos: [0, 0.62, 0], rotDeg: [0, 0, 0], scale: [0.36, 0.28, 0.36], weldGroupId: 'vnprobe-frame', tempK: 270 },
        { id: 'fin-l', name: 'Si Fin Port', shape: 'Box', material: 'Si', pos: [-1.18, 0.22, 0], rotDeg: [0, 0, 14], scale: [0.58, 0.03, 0.42], weldGroupId: 'vnprobe-frame', tempK: 285 },
        { id: 'fin-r', name: 'Si Fin Stbd', shape: 'Box', material: 'Si', pos: [1.18, 0.22, 0], rotDeg: [0, 0, -14], scale: [0.58, 0.03, 0.42], weldGroupId: 'vnprobe-frame', tempK: 285 }
      ]
    });
  }
  return createStarterVnProbeAssembly();
}

/**
 * Computes physical vertical clearance [m] from assembly origin to its lowest
 * rotated part face (skids, nozzles, belly core drills) so landed craft sit flush
 * on curved SPH planetary terrain without clipping underground.
 */
export function computeAssemblyBottomClearanceM(assembly) {
  if (!assembly || !Array.isArray(assembly.parts) || assembly.parts.length === 0) return 0.55;
  const degToRad = Math.PI / 180;
  let minY = 0;
  for (const p of assembly.parts) {
    const py = Number(p?.pos?.[1]) || 0;
    const sx = Math.max(0.01, Number(p?.scale?.[0]) || 0.1);
    const sy = Math.max(0.01, Number(p?.scale?.[1]) || 0.1);
    const sz = Math.max(0.01, Number(p?.scale?.[2]) || 0.1);
    const rx = (Number(p?.rotDeg?.[0]) || 0) * degToRad;
    const ry = (Number(p?.rotDeg?.[1]) || 0) * degToRad;
    const rz = (Number(p?.rotDeg?.[2]) || 0) * degToRad;
    const cx = Math.cos(rx);
    const sxR = Math.sin(rx);
    const cy = Math.cos(ry);
    const syR = Math.sin(ry);
    const cz = Math.cos(rz);
    const szR = Math.sin(rz);
    // Row 1 (world Y) of R = Rz(rz) * Ry(ry) * Rx(rx)
    const r10 = szR * cy;
    const r11 = cz * cx + szR * syR * sxR;
    const r12 = -cz * sxR + szR * syR * cx;
    const halfY = Math.abs(r10) * sx + Math.abs(r11) * sy + Math.abs(r12) * sz;
    minY = Math.min(minY, py - halfY);
  }
  return Math.max(0.45, Math.min(2.5, -minY + 0.05));
}

function computeAssemblyHalfExtentZ(p, degToRad) {
  const sx = Math.max(0.01, Number(p?.scale?.[0]) || 0.1);
  const sy = Math.max(0.01, Number(p?.scale?.[1]) || 0.1);
  const sz = Math.max(0.01, Number(p?.scale?.[2]) || 0.1);
  const rx = (Number(p?.rotDeg?.[0]) || 0) * degToRad;
  const ry = (Number(p?.rotDeg?.[1]) || 0) * degToRad;
  const cx = Math.cos(rx);
  const sxR = Math.sin(rx);
  const cy = Math.cos(ry);
  const syR = Math.sin(ry);
  // Row 2 (world Z) of R = Rz(rz) * Ry(ry) * Rx(rx): [-sin(ry), cos(ry)*sin(rx), cos(ry)*cos(rx)]
  return Math.abs(-syR) * sx + Math.abs(cy * sxR) * sy + Math.abs(cy * cx) * sz;
}

/**
 * Computes physical aft (-Z) nozzle extent [m] from assembly origin to its aft-most
 * rotated part face so exhaust plumes erupt flush from each craft's tungsten nozzle bell.
 */
export function computeAssemblyAftNozzleOffsetM(assembly) {
  if (!assembly || !Array.isArray(assembly.parts) || assembly.parts.length === 0) return 1.12;
  const degToRad = Math.PI / 180;
  let minZ = 0;
  for (const p of assembly.parts) {
    const pz = Number(p?.pos?.[2]) || 0;
    const halfZ = computeAssemblyHalfExtentZ(p, degToRad);
    minZ = Math.min(minZ, pz - halfZ);
  }
  return Math.max(0.75, Math.min(3.0, -minZ));
}

/**
 * Computes physical bow (+Z) emitter extent [m] from assembly origin to its forward-most
 * rotated part face so mining beams anchor cleanly on each craft's bow tip.
 */
export function computeAssemblyBowOffsetM(assembly) {
  if (!assembly || !Array.isArray(assembly.parts) || assembly.parts.length === 0) return 1.05;
  const degToRad = Math.PI / 180;
  let maxZ = 0;
  for (const p of assembly.parts) {
    const pz = Number(p?.pos?.[2]) || 0;
    const halfZ = computeAssemblyHalfExtentZ(p, degToRad);
    maxZ = Math.max(maxZ, pz + halfZ);
  }
  return Math.max(0.65, Math.min(3.0, maxZ));
}
