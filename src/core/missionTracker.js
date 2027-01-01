// Pure, zero-DOM explorer mission tracker guiding players across the full
// Manifest Destiny 40-OOM loop from Big Bang genesis to landing & self-replication.

export const MISSION_STEPS = Object.freeze([
  Object.freeze({
    id: 'genesis_16gyr',
    title: 'Reach 16.0 Gyr Universe',
    hint: 'Watch the Big Bang expand and cool to 16.0 Gyr, or warp ahead.'
  }),
  Object.freeze({
    id: 'pick_mote',
    title: 'Pick a Spiral Star Mote',
    hint: 'Wait for spiral arms to settle, then click any luminous star mote.'
  }),
  Object.freeze({
    id: 'nebula_coalesce',
    title: 'Coalesce Star System',
    hint: 'Simulate nebular collapse to form planets around your chosen star.'
  }),
  Object.freeze({
    id: 'inspect_world',
    title: 'Inspect Cooled World',
    hint: 'Click a cooled planet or moon to inspect its 3D SPH geology, minerals & tectonics.'
  }),
  Object.freeze({
    id: 'deploy_probe',
    title: 'Deploy 4 m VNProbe',
    hint: 'Deploy your 4-meter Von Neumann probe beside a target world.'
  }),
  Object.freeze({
    id: 'land_planet',
    title: 'Land VNProbe on a Planet',
    hint: 'Descend onto a solid planet, moon, or asteroid to core-drill SPH minerals.'
  }),
  Object.freeze({
    id: 'harvest_ore',
    title: 'Harvest 10 t Elements',
    hint: 'Activate the mining laser or surface core drill (H) to gather 10,000 kg.'
  }),
  Object.freeze({
    id: 'fabricate_upgrade',
    title: 'Fabricate Workshop Module',
    hint: 'Open the Workshop (B) and fabricate or refit a module from harvested mass.'
  }),
  Object.freeze({
    id: 'replicate_probe',
    title: 'Replicate Child VNProbe',
    hint: 'Manufacture a self-replicating Child VNProbe Seed in the Workshop.'
  })
]);

export const HARVEST_TARGET_KG = 10_000;

export function evaluateMissionProgress(ctx = {}) {
  const peakHarvestedKg = Number(ctx.peakHarvestedKg) || 0;
  const fabricatedCount = Number(ctx.fabricatedCount) || 0;
  const childProbeCount = Number(ctx.childProbeCount) || 0;

  const doneById = {
    genesis_16gyr: Boolean(ctx.reached16Gyr),
    pick_mote: Boolean(ctx.hasPickedStar),
    nebula_coalesce: Boolean(ctx.hasSystem),
    inspect_world: Boolean(ctx.hasInspectedBody),
    deploy_probe: Boolean(ctx.hasDeployedProbe),
    land_planet: Boolean(ctx.hasLandedOnPlanet),
    harvest_ore: peakHarvestedKg >= HARVEST_TARGET_KG,
    fabricate_upgrade: fabricatedCount >= 1,
    replicate_probe: childProbeCount >= 1
  };

  let activeAssigned = false;
  let completedCount = 0;
  let currentStep = null;

  const steps = MISSION_STEPS.map((def) => {
    const done = Boolean(doneById[def.id]);
    if (done) completedCount += 1;
    const active = !done && !activeAssigned;
    if (active) {
      activeAssigned = true;
      currentStep = { id: def.id, title: def.title, hint: def.hint };
    }
    return {
      id: def.id,
      title: def.title,
      hint: def.hint,
      done,
      active
    };
  });

  const totalCount = steps.length;
  return {
    steps,
    completedCount,
    totalCount,
    currentStep,
    allComplete: completedCount === totalCount
  };
}
