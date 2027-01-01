// Unified single-canvas 40-OOM WebGPU renderer for Manifest Destiny.
// Shares ONE GPUDevice and ONE WebGPU canvas context with ULG2's
// `createWorkshopRendererWebGpu(device, canvas)` and `createGpuEntityPickerWebGpu(device)`:
//   - Multi-cloud continuous rendering (`MAX_CLOUDS = 6`) simultaneously crossfading
//     Cosmic Web (Mpc), Spiral Galaxy (kpc + celestial skybox), Nebular Coalescence
//     (linearAuBlend 0 -> 1), and Dekker f32x2 Solar System asteroid belts (AU)!
//   - True-scale f32 sphere & ring rendering with exact f64 unit sunlight directions
//     (`aux.yzw`) and realistic sunlit Rayleigh atmospheric scattering (no thick cyan edge!)
//   - Transparent ULG2 Workshop PBR composite overlay (`xrEyeView.transparentBg: true`)
//     so zooming into the 4-meter VNProbe and opening the Workshop Fabricator has ZERO hard cut!
import { createWorkshopRendererWebGpu } from '@ulg/src/demos/ulgWorkshopRenderer.js';
import { createGpuEntityPickerWebGpu } from '@ulg/src/runtime/gpuMath/gpuEntityPickerWebGpu.js';
import { mat4LookAt, mat4Mul, mat4Perspective } from './picking.js';

const MAX_SPHERES = 128;
const SPHERE_INSTANCE_FLOATS = 28;
const MAX_BOXES = 256;
const BOX_INSTANCE_FLOATS = 12;
const MAX_LINE_VERTS = 16384;
const MAX_RING_INSTANCES = 16;
const MAX_CLOUDS = 6;
const CLOUD_UNIFORM_STRIDE = 256;

const BACKDROP_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>, // (cmbTempNorm, timeS, fovYRad, aspect)
  starLight : vec4<f32>, // (x, y, z, 0)
  tint : vec4<f32>, // (r, g, b, alpha)
  sphMeta : vec4<f32>, // (bodyInstIdx, mapW, mapH, seaLevelNorm)
};
@group(0) @binding(0) var<uniform> uFrame : FrameU;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid : u32) -> VOut {
  var pts = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var o : VOut;
  o.pos = vec4<f32>(pts[vid], 0.9999, 1.0);
  o.uv = pts[vid] * 0.5 + 0.5;
  return o;
}

fn hash21(p : vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Continuous dust lanes across cube-face boundaries. Sample a projection
// of the celestial direction rather than screen coordinates.
fn skyNoise(p : vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), u.x),
    mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x),
    u.y
  );
}

fn blackbodyTint(tempNorm : f32) -> vec3<f32> {
  let c0 = vec3<f32>(0.012, 0.018, 0.042);
  let c1 = vec3<f32>(0.22, 0.04, 0.03);
  let c2 = vec3<f32>(0.95, 0.36, 0.08);
  let c3 = vec3<f32>(1.0, 0.88, 0.66);
  if (tempNorm < 0.33) { return mix(c0, c1, tempNorm / 0.33); }
  if (tempNorm < 0.66) { return mix(c1, c2, (tempNorm - 0.33) / 0.33); }
  return mix(c2, c3, (tempNorm - 0.66) / 0.34);
}

fn cubeFaceCell(dir : vec3<f32>) -> vec3<f32> {
  let a = abs(dir);
  if (a.x >= a.y && a.x >= a.z) {
    let f = select(0.0, 1.0, dir.x >= 0.0);
    return vec3<f32>(dir.z / max(1e-5, a.x), dir.y / max(1e-5, a.x), f);
  }
  if (a.y >= a.x && a.y >= a.z) {
    let f = select(2.0, 3.0, dir.y >= 0.0);
    return vec3<f32>(dir.x / max(1e-5, a.y), dir.z / max(1e-5, a.y), f);
  }
  let f = select(4.0, 5.0, dir.z >= 0.0);
  return vec3<f32>(dir.x / max(1e-5, a.z), dir.y / max(1e-5, a.z), f);
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let d = in.uv - vec2<f32>(0.5, 0.5);
  let r2 = dot(d, d);
  let radial = exp(-r2 * 3.8);
  let cmb = clamp(uFrame.cosmo.x, 0.0, 1.0);
  let t = uFrame.cosmo.y;
  let tanHalf = tan(max(0.1, uFrame.cosmo.z) * 0.5);
  let aspect = max(0.1, uFrame.cosmo.w);
  let ndc = in.uv * 2.0 - 1.0;
  let fwd = normalize(cross(uFrame.up.xyz, uFrame.right.xyz));
  let rd = normalize(fwd + uFrame.right.xyz * (ndc.x * aspect * tanHalf) + uFrame.up.xyz * (ndc.y * tanHalf));

  // World-space Milky Way band anchored to celestial infinity (rotates 1:1 with orbiting observer!)
  let galLat = dot(rd, normalize(vec3<f32>(0.28, 0.88, -0.38)));
  let band = exp(-galLat * galLat * 21.0);
  var col = vec3<f32>(0.008, 0.012, 0.026) + vec3<f32>(0.010, 0.018, 0.040) * radial;
  if (band > 0.005) {
    let plane = vec2<f32>(rd.x + rd.z * 0.45, galLat);
    let cloud = skyNoise(plane * vec2<f32>(9.0, 16.0));
    let dust = skyNoise(plane * 47.0 + cloud) - 0.5;
    let lane = galLat + (cloud - 0.5) * 0.11 + dust * 0.03;
    let extinction = 1.0 - 0.65 * exp(-lane * lane * 1250.0);
    let tint = mix(vec3<f32>(0.032, 0.060, 0.115), vec3<f32>(0.11, 0.079, 0.102), cloud * cloud);
    col += tint * (band * extinction * (0.40 + cloud + dust * 0.35));
  }

  // Pole-free 6-face cube-projected circular deep-sky stars anchored in 3D world space
  let face = cubeFaceCell(rd);
  let fSeed = vec2<f32>(face.z * 31.7, face.z * 13.1);
  let starGrid = vec2<f32>(96.0, 96.0);
  let sc = face.xy * starGrid;
  let g = floor(sc);
  let gf = fract(sc) - vec2<f32>(0.5, 0.5);
  let h = hash21(g + fSeed);
  if (h > 0.9905) {
    let jitter = vec2<f32>(hash21(g + fSeed + 3.1), hash21(g + fSeed + 7.9)) * 0.42 - 0.21;
    let dist = length(gf - jitter) * 2.5;
    let pt = exp(-dist * dist * 5.0);
    let twinkle = 0.82 + 0.18 * sin(t * 1.2 + h * 190.0);
    let tempMix = fract(h * 113.7);
    let scol = mix(vec3<f32>(0.68, 0.80, 1.0), vec3<f32>(1.0, 0.86, 0.64), tempMix);
    col += scol * ((h - 0.9905) / 0.0095) * pt * twinkle * (1.0 - cmb * 0.82);
  }

  if (cmb > 0.01) {
    let bb = blackbodyTint(cmb);
    let wave = 0.90 + 0.10 * sin(rd.x * 14.0 + t * 0.7) * cos(rd.y * 12.0 - t * 0.5);
    let fireball = bb * (0.28 + 0.82 * radial) * wave;
    col = mix(col, fireball, clamp(cmb * 1.15, 0.0, 0.95));
  }

  col += uFrame.tint.rgb * (uFrame.tint.a * exp(-r2 * 24.0));
  return vec4<f32>(col, 1.0);
}
`;

const PARTICLE_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>,
  starLight : vec4<f32>,
  tint : vec4<f32>,
  sphMeta : vec4<f32>,
};
struct CloudU {
  p0 : vec4<f32>, // (mode, worldScale, pointSize, alphaGain)
  p1 : vec4<f32>, // (offsetHi.xyz, aux0 = linearAuBlend)
  p2 : vec4<f32>, // (offsetLo.xyz, aux1 = auScale or particleOffset)
  p3 : vec4<f32>, // (isBackdrop, cmbNorm, timeS, boxScale)
};
@group(0) @binding(0) var<uniform> uFrame : FrameU;
@group(0) @binding(1) var<uniform> uCloud : CloudU;
@group(0) @binding(2) var<storage, read> data : array<f32>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) local : vec2<f32>,
  @location(1) color : vec3<f32>,
  @location(2) alpha : f32,
};

fn hideVert(q : vec2<f32>) -> VOut {
  var h : VOut;
  h.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0);
  h.local = q;
  h.color = vec3<f32>(0.0);
  h.alpha = 0.0;
  return h;
}

@vertex
fn vs_main(@builtin(vertex_index) vid : u32, @builtin(instance_index) iid : u32) -> VOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0)
  );
  let q = quad[vid];
  let mode = u32(round(uCloud.p0.x));
  let worldScale = uCloud.p0.y;
  let ptSizeBase = uCloud.p0.z;
  let alphaGain = uCloud.p0.w;
  let isBackdrop = uCloud.p3.x > 0.5;
  let cmb = clamp(uCloud.p3.y, 0.0, 1.0);
  let boxScale = uCloud.p3.w;

  var p = vec3<f32>(0.0);
  var col = vec3<f32>(0.7, 0.85, 1.0);
  var size = ptSizeBase;
  var alpha = alphaGain;

  if (mode == 0u) {
    let o = iid * 16u;
    let rawPos = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    var rel = rawPos - uCloud.p1.xyz;
    let boxL = max(1.0, boxScale);
    if (boxScale > 1.5) {
      rel = rel - floor(rel / boxL + 0.5) * boxL;
    }
    let rNorm = length(rel) / max(1.0, boxL * 0.5);
    if (boxScale > 1.5 && rNorm > 1.0) { return hideVert(q); }
    let edgeFade = select(1.0, 1.0 - smoothstep(0.74, 1.0, rNorm), boxScale > 1.5);
    let nearFade = select(1.0, smoothstep(0.08, 0.24, rNorm), uCloud.p1.w > 0.5);
    let dens = clamp(data[o + 3u] * 0.85 + length(vec3<f32>(data[o + 4u], data[o + 5u], data[o + 6u])) * 0.15, 0.1, 2.5);
    let coolCol = mix(vec3<f32>(0.24, 0.45, 1.0), vec3<f32>(0.96, 0.78, 0.55), clamp(dens * 0.48, 0.0, 1.0));
    let hotCol = mix(vec3<f32>(1.0, 0.36, 0.12), vec3<f32>(1.0, 0.92, 0.70), cmb);
    col = mix(coolCol, hotCol, cmb * 0.85);
    if (isBackdrop) {
      let dir = normalize(rel + vec3<f32>(1e-5, 0.0, 0.0));
      p = uFrame.eye.xyz + dir * 560.0;
      size = ptSizeBase * 3.8;
    } else {
      p = rel * worldScale;
      size = ptSizeBase * mix(0.75, 1.65, clamp(dens * 0.35 + cmb * 0.4, 0.0, 1.0));
    }
    alpha = alphaGain * edgeFade * nearFade * mix(0.35, 0.82, clamp(dens * 0.45, 0.0, 1.0));
  } else if (mode == 1u) {
    let o = iid * 8u;
    let pop = data[o + 7u];
    if (pop < 0.0) { return hideVert(q); }
    let rawPos = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    let rel = rawPos - uCloud.p1.xyz;
    if (iid == 0u) {
      col = vec3<f32>(1.0, 0.88, 0.62);
      size = ptSizeBase * 3.6;
      alpha = alphaGain * 1.15;
    } else if (pop < 0.30) {
      col = mix(vec3<f32>(1.0, 0.72, 0.38), vec3<f32>(1.0, 0.90, 0.68), pop / 0.30);
      size = ptSizeBase * 1.05;
      alpha = alphaGain * 0.78;
    } else if (pop > 0.78) {
      col = vec3<f32>(1.0, 0.44, 0.74);
      size = ptSizeBase * 1.55;
      alpha = alphaGain * 0.88;
    } else {
      col = mix(vec3<f32>(0.90, 0.92, 1.0), vec3<f32>(0.48, 0.76, 1.0), (pop - 0.30) / 0.48);
      size = ptSizeBase * 0.92;
      alpha = alphaGain * 0.68;
    }
    if (isBackdrop) {
      let dLen = length(rel);
      if (dLen < 0.05) { return hideVert(q); }
      let dir = rel / dLen;
      p = uFrame.eye.xyz + dir * 520.0;
      size = max(1.1, size * 520.0 * 0.0085);
      alpha = alpha * 0.62;
    } else {
      p = rel * worldScale;
    }
  } else if (mode == 2u) {
    let o = iid * 16u;
    if (data[o + 15u] < 0.5 || data[o + 3u] <= 0.0) { return hideVert(q); }
    let rawPos = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    let rAu = max(0.02, data[o + 11u]);
    let rXz = max(1e-4, length(rawPos.xz));
    let auBlend = clamp(uCloud.p1.w, 0.0, 1.0);
    let auScale = max(1e-6, uCloud.p2.w);
    let rVis = mix(rXz * worldScale, rAu * auScale, auBlend);
    let yScale = mix(worldScale, auScale * (rAu / rXz), auBlend);
    let radRatio = rVis / rXz;
    p = vec3<f32>(rawPos.x * radRatio, rawPos.y * yScale, rawPos.z * radRatio) - uCloud.p1.xyz;
    let tempK = data[o + 8u];
    let iceF = data[o + 9u];
    let snowDist = abs(tempK - 170.0) / 45.0;
    if (tempK > 950.0) {
      col = vec3<f32>(1.0, 0.72, 0.36);
    } else if (tempK > 300.0) {
      col = mix(vec3<f32>(0.94, 0.56, 0.24), vec3<f32>(0.98, 0.82, 0.44), clamp((tempK - 300.0) / 650.0, 0.0, 1.0));
    } else if (snowDist < 0.7) {
      col = vec3<f32>(0.42, 0.92, 1.0);
    } else {
      col = mix(vec3<f32>(0.36, 0.58, 0.96), vec3<f32>(0.54, 0.42, 0.92), clamp(iceF, 0.0, 1.0));
    }
    size = ptSizeBase * mix(0.68, 1.65, clamp(data[o + 3u] * 0.28, 0.0, 1.0));
    alpha = alphaGain * 0.62;
  } else if (mode == 4u) {
    // Mode 4: ULG2 3D Resistive MHD Nebular Collapse & Magnetocentrifugal Bipolar Protostellar Jets!
    let o = iid * 16u;
    let rawPos = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    p = (rawPos - uCloud.p1.xyz) * worldScale;
    let bMag = data[o + 7u];
    let rho = data[o + 11u];
    let uInt = data[o + 12u];
    let jetOut = data[o + 13u];
    let densF = clamp(log(1.0 + max(0.0, rho) * 2.8) * 0.58, 0.0, 1.0);
    let jetF = smoothstep(0.04, 0.45, jetOut) * smoothstep(0.05, 0.35, bMag);
    let magF = clamp(bMag * 0.72, 0.0, 1.0);
    let dustCol = mix(vec3<f32>(0.76, 0.28, 0.32), vec3<f32>(1.0, 0.64, 0.20), densF);
    let coreCol = mix(dustCol, vec3<f32>(1.0, 0.92, 0.66), smoothstep(0.45, 0.95, densF + uInt * 0.22));
    let jetCol = mix(vec3<f32>(0.24, 0.86, 1.0), vec3<f32>(0.78, 0.46, 1.0), magF);
    col = mix(coreCol, jetCol * 1.55, clamp(jetF * 0.92 + magF * 0.22 * (1.0 - densF), 0.0, 1.0));
    size = ptSizeBase * (0.62 + 0.85 * densF + 0.82 * jetF);
    alpha = alphaGain * (0.28 + 0.55 * densF + 0.68 * jetF);
  } else if (mode == 5u) {
    // Mode 5: Live 3D 5-species SPH planetary genesis parcels (core, mantle, crust, LHB impactors, volatiles)
    let o = iid * 16u;
    if (data[o + 15u] < 0.5) { return hideVert(q); }
    let localP = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    p = uCloud.p1.xyz + localP * worldScale;
    let temp = clamp(data[o + 7u], 0.0, 1.0);
    let species = u32(round(data[o + 8u]));
    if (species == 0u) {
      col = mix(vec3<f32>(0.95, 0.65, 0.18), vec3<f32>(1.0, 0.94, 0.62), temp);
    } else if (species == 1u) {
      col = mix(vec3<f32>(0.72, 0.22, 0.14), vec3<f32>(1.0, 0.52, 0.16), temp);
    } else if (species == 2u) {
      col = vec3<f32>(0.48, 0.78, 0.94);
    } else if (species == 3u) {
      col = vec3<f32>(1.0, 0.96, 0.78);
    } else {
      col = vec3<f32>(0.20, 0.66, 1.0);
    }
    size = ptSizeBase * select(1.0, 1.65, species == 3u);
    alpha = alphaGain * 0.78;
  } else if (mode == 6u) {
    // Mode 6: Live ULG2 planetary surface PlumeParticle structs (exhaust, regolith dust, cryoplumes)
    let o = iid * 16u;
    let live = data[o + 15u];
    let life = max(0.001, data[o + 11u]);
    let age = data[o + 7u];
    if (live < 0.5 || age >= life) { return hideVert(q); }
    let lifeFrac = clamp(1.0 - age / life, 0.0, 1.0);
    p = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    col = vec3<f32>(data[o + 8u], data[o + 9u], data[o + 10u]);
    size = max(0.08, data[o + 12u] * ptSizeBase) * (0.45 + 0.85 * (1.0 - lifeFrac));
    alpha = alphaGain * lifeFrac;
  } else {
    let offset = u32(round(uCloud.p2.w));
    let o = (iid + offset) * 16u;
    let hi = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    let lo = vec3<f32>(data[o + 4u], data[o + 5u], data[o + 6u]);
    let dxyz = (hi - uCloud.p1.xyz) + (lo - uCloud.p2.xyz);
    p = dxyz * worldScale;
    let distCam = length(p - uFrame.eye.xyz);
    if (distCam > 350.0 || distCam < 0.05) { return hideVert(q); }
    col = vec3<f32>(0.76, 0.71, 0.66);
    size = max(ptSizeBase, distCam * 0.0022);
    alpha = alphaGain * 0.78;
  }

  let worldPos = p + (uFrame.right.xyz * q.x + uFrame.up.xyz * q.y) * size;
  var o2 : VOut;
  o2.pos = uFrame.vp * vec4<f32>(worldPos, 1.0);
  o2.local = q;
  o2.color = col;
  o2.alpha = alpha;
  return o2;
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let r2 = dot(in.local, in.local);
  if (r2 > 1.0 || in.alpha <= 0.002) { discard; }
  // The additive pipeline applies src-alpha once. Keep RGB straight so
  // cloud fades remain linear, with a sharp core and a soft outer halo.
  let falloff = 0.53 * exp(-r2 * 9.0) + 0.10 * exp(-r2 * 3.8);
  return vec4<f32>(in.color, falloff * in.alpha);
}
`;

const SPHERE_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>,
  starLight : vec4<f32>,
  tint : vec4<f32>,
  sphMeta : vec4<f32>,
};
struct SphereInst {
  posR : vec4<f32>,
  c0Kind : vec4<f32>,
  c1Atm : vec4<f32>,
  extra : vec4<f32>,     // (coolingProgress, reserved, emissive, hasOcean)
  aux : vec4<f32>,       // (seed, lightDir.x, lightDir.y, lightDir.z)
  aux2 : vec4<f32>,      // (lightDir2.x, lightDir2.y, lightDir2.z, light2Intensity)
  light2Col : vec4<f32>, // (r, g, b, pad)
};
@group(0) @binding(0) var<uniform> uFrame : FrameU;
@group(0) @binding(1) var<storage, read> insts : array<SphereInst>;
@group(0) @binding(2) var<storage, read> sphGeo : array<vec4<f32>>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) wPos : vec3<f32>,
  @location(1) nObj : vec3<f32>,
  @location(2) @interpolate(flat) idx : u32,
};

fn h31(p : vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn noise3(p : vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let n000 = h31(i + vec3<f32>(0.0,0.0,0.0));
  let n100 = h31(i + vec3<f32>(1.0,0.0,0.0));
  let n010 = h31(i + vec3<f32>(0.0,1.0,0.0));
  let n110 = h31(i + vec3<f32>(1.0,1.0,0.0));
  let n001 = h31(i + vec3<f32>(0.0,0.0,1.0));
  let n101 = h31(i + vec3<f32>(1.0,0.0,1.0));
  let n011 = h31(i + vec3<f32>(0.0,1.0,1.0));
  let n111 = h31(i + vec3<f32>(1.0,1.0,1.0));
  let nx00 = mix(n000, n100, u.x);
  let nx10 = mix(n010, n110, u.x);
  let nx01 = mix(n001, n101, u.x);
  let nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

fn fbm(p : vec3<f32>) -> f32 {
  var a = 0.5;
  var sum = 0.0;
  var q = p;
  for (var i = 0; i < 4; i++) {
    sum += a * noise3(q);
    q = q * 2.07 + vec3<f32>(11.3, 4.7, 7.1);
    a *= 0.5;
  }
  return sum;
}

fn asteroidDisp(d : vec3<f32>, seed : f32) -> f32 {
  let base = fbm(d * 2.4 + vec3<f32>(seed * 1.7, seed * 0.9, seed * 2.3));
  let ridge = abs(noise3(d * 4.8 + vec3<f32>(seed, 0.0, -seed)) * 2.0 - 1.0);
  let cCenter = normalize(vec3<f32>(sin(seed * 2.7), 0.35 * cos(seed * 1.9), cos(seed * 2.7)));
  let cDist = length(d - cCenter);
  let crater = (1.0 - smoothstep(0.14, 0.42, cDist)) * 0.16;
  return clamp(0.76 + base * 0.36 + (1.0 - ridge) * 0.11 - crater, 0.58, 1.32);
}

@vertex
fn vs_main(@location(0) vPos : vec3<f32>, @builtin(instance_index) iid : u32) -> VOut {
  let inst = insts[iid];
  let kind = u32(round(inst.c0Kind.w));
  let d = normalize(vPos);
  var localP = vPos;
  var localN = d;
  if (kind == 3u) {
    let seed = inst.aux.x;
    let tri = vec3<f32>(
      1.18 + 0.14 * sin(seed),
      0.78 + 0.10 * cos(seed * 1.3),
      0.94 + 0.12 * sin(seed * 2.1)
    );
    let r0 = asteroidDisp(d, seed);
    localP = d * r0 * tri;
    let upRef = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(d.y) > 0.85);
    let t1 = normalize(cross(upRef, d));
    let t2 = normalize(cross(d, t1));
    let eps = 0.045;
    let d1 = normalize(d + t1 * eps);
    let d2 = normalize(d + t2 * eps);
    let p1 = d1 * asteroidDisp(d1, seed) * tri;
    let p2 = d2 * asteroidDisp(d2, seed) * tri;
    let nRaw = cross(p1 - localP, p2 - localP);
    if (length(nRaw) > 1e-6) {
      let nNorm = normalize(nRaw);
      localN = select(-nNorm, nNorm, dot(nNorm, d) >= 0.0);
    }
  }
  let wp = inst.posR.xyz + localP * inst.posR.w;
  var o : VOut;
  o.pos = uFrame.vp * vec4<f32>(wp, 1.0);
  o.wPos = wp;
  o.nObj = localN;
  o.idx = iid;
  return o;
}

fn acesFilmic(x : vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn sampleSphGeoBilinear(uRaw : f32, vRaw : f32, mw : u32, mh : u32) -> vec4<f32> {
  let u = fract(uRaw) * f32(mw);
  let v = clamp(vRaw, 0.0, 1.0) * f32(mh - 1u);
  let x0 = u32(floor(u)) % mw;
  let x1 = (x0 + 1u) % mw;
  let y0 = min(mh - 1u, u32(floor(v)));
  let y1 = min(mh - 1u, y0 + 1u);
  let fx = fract(u);
  let fy = fract(v);
  let g00 = sphGeo[y0 * mw + x0];
  let g10 = sphGeo[y0 * mw + x1];
  let g01 = sphGeo[y1 * mw + x0];
  let g11 = sphGeo[y1 * mw + x1];
  return mix(mix(g00, g10, fx), mix(g01, g11, fx), fy);
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let inst = insts[in.idx];
  let n = normalize(in.nObj);
  var nLit = n;
  let vDir = normalize(uFrame.eye.xyz - in.wPos);
  let lRaw = inst.aux.yzw;
  let lDir = select(normalize(uFrame.starLight.xyz - in.wPos), normalize(lRaw), length(lRaw) > 0.1);
  let kind = u32(round(inst.c0Kind.w));
  let atm = inst.c1Atm.w;
  let cool = clamp(inst.extra.x, 0.0, 1.0);
  let emissive = inst.extra.z;
  let seed = inst.aux.x;
  let t = uFrame.cosmo.y;

  if (kind == 0u || emissive > 0.85) {
    let gran1 = fbm(n * 6.5 + vec3<f32>(t * 0.22, seed, 0.0));
    let gran2 = fbm(n * 14.0 - vec3<f32>(t * 0.15, 0.0, seed));
    let limb = pow(max(0.0, dot(n, vDir)), 0.35);
    let col = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp(gran1 * 0.65 + gran2 * 0.35 + limb * 0.55, 0.0, 1.0));
    return vec4<f32>(acesFilmic(col * (1.28 + emissive * 0.55)), 1.0);
  }

  var albedo = inst.c0Kind.rgb;
  var specAmt = 0.08;
  var crackGlow = 0.0;

  let useSphMap = (i32(in.idx) == i32(round(uFrame.sphMeta.x))) && (uFrame.sphMeta.y > 1.0);
  if (useSphMap) {
    let mw = u32(uFrame.sphMeta.y);
    let mh = u32(uFrame.sphMeta.z);
    let seaLvl = uFrame.sphMeta.w;
    let u = fract(atan2(n.z, n.x) / 6.2831853 + 0.5);
    let v = clamp(acos(clamp(n.y, -1.0, 1.0)) / 3.14159265, 0.0, 0.999);
    let du = 1.0 / f32(mw);
    let dv = 1.0 / f32(mh);
    let g = sampleSphGeoBilinear(u, v, mw, mh);
    let elev = g.x;
    let comp = clamp(g.y, 0.0, 1.0);
    let therm = clamp(g.z, 0.0, 1.0);
    let moist = clamp(g.w, 0.0, 1.0);
    let eL = sampleSphGeoBilinear(u - du, v, mw, mh).x;
    let eR = sampleSphGeoBilinear(u + du, v, mw, mh).x;
    let eU = sampleSphGeoBilinear(u, v - dv, mw, mh).x;
    let eD = sampleSphGeoBilinear(u, v + dv, mw, mh).x;
    let dU = clamp(eR - eL, -0.35, 0.35);
    let dV = clamp(eD - eU, -0.35, 0.35);
    let ridgeSlope = clamp(length(vec2<f32>(dU, dV)) * 2.2, 0.0, 1.0);
    let isWater = inst.extra.w > 0.5 && elev < seaLvl;
    if (isWater) {
      let depthF = clamp(elev / max(0.05, seaLvl), 0.0, 1.0);
      albedo = mix(vec3<f32>(0.02, 0.12, 0.36), vec3<f32>(0.08, 0.38, 0.64), depthF);
      specAmt = 0.72;
    } else {
      let refElev = select(0.35, seaLvl, inst.extra.w > 0.5);
      let highland = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp(comp * 0.72 + (elev - refElev) * 1.45, 0.0, 1.0));
      let lush = mix(highland, vec3<f32>(0.18, 0.48, 0.24), clamp(moist * 0.65 * inst.extra.w, 0.0, 0.72));
      let ridged = mix(lush, vec3<f32>(0.42, 0.37, 0.33), ridgeSlope * 0.55);
      albedo = ridged;
      let iceCapOcean = (inst.extra.w > 0.5) && (elev > seaLvl + 0.32 || abs(n.y) > 0.80);
      let iceCapCryo = (inst.extra.y > 0.5) && (elev > 0.42 || abs(n.y) > 0.58);
      if (iceCapOcean || iceCapCryo) {
        let capAmt = select(
          clamp((elev - 0.38) * 2.8 + (abs(n.y) - 0.55) * 3.2, 0.0, 0.88),
          clamp((elev - seaLvl - 0.28) * 3.0 + (abs(n.y) - 0.78) * 3.5, 0.0, 0.88),
          iceCapOcean
        );
        albedo = mix(albedo, vec3<f32>(0.90, 0.94, 0.99), capAmt);
      }
      // Subtle micro-relief grain + softened tangent-space bump normal on solid land (keeps ocean smooth!)
      let micro = fbm(n * 18.0 + vec3<f32>(seed, 0.0, seed * 0.7));
      albedo = albedo * (0.90 + micro * 0.20);
      let upAxis = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(n.y) > 0.94);
      let tEast = normalize(cross(n, upAxis));
      let tSouth = normalize(cross(n, tEast));
      nLit = normalize(n - tEast * (dU * 1.15) - tSouth * (dV * 1.15));
    }
    // Active SPH volcanic hotspots & tectonic rifts glow even on cooled planets!
    crackGlow = max(max(0.0, therm - 0.45) * 1.8 * (1.0 - cool * 0.65), smoothstep(0.58, 0.85, therm) * 1.45);
  } else if (kind == 2u) {
    let warp = fbm(n * 3.1 + vec3<f32>(seed * 0.7, t * 0.02, 0.0));
    let swirl = fbm(n * 5.6 + vec3<f32>(warp * 2.1, seed, -t * 0.03));
    let jet = sin(n.y * 18.0 + swirl * 3.8 + warp * 1.6) * 0.5 + 0.5;
    let fineBand = sin(n.y * 38.0 + swirl * 2.1) * 0.5 + 0.5;
    let bandMix = clamp(jet * 0.74 + fineBand * 0.26, 0.0, 1.0);
    albedo = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, bandMix);
    // Deterministic anticyclonic storm oval vortex
    let lon = atan2(n.z, n.x);
    let dLon = sin((lon - seed * 1.37) * 0.5) * 2.0;
    let dLat = (n.y + 0.32) * 2.8;
    let vDist = length(vec2<f32>(dLon * 0.55, dLat));
    if (vDist < 0.55) {
      let eyeMix = 1.0 - smoothstep(0.08, 0.55, vDist);
      let stormCol = mix(inst.c0Kind.rgb, vec3<f32>(0.90, 0.44, 0.24), 0.58);
      albedo = mix(albedo, stormCol, eyeMix * 0.78);
    }
    specAmt = 0.05;
  } else if (kind == 3u) {
    let elev = fbm(n * 5.2 + vec3<f32>(seed * 2.3, seed * 1.1, seed * 0.7));
    albedo = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp(elev * 1.35, 0.0, 1.0));
    specAmt = 0.18;
    if (cool < 0.99) {
      let crack = smoothstep(0.62, 0.76, fbm(n * 8.4 + vec3<f32>(seed, 0.0, 0.0)));
      crackGlow = crack * (1.0 - cool) * 1.4;
    }
  } else {
    let elev = fbm(n * 3.6 + vec3<f32>(seed * 3.1, seed * 1.7, 0.0));
    let lat = abs(n.y);
    if (inst.extra.w > 0.5 && elev < 0.46) {
      albedo = mix(vec3<f32>(0.04, 0.16, 0.42), vec3<f32>(0.10, 0.34, 0.58), elev / 0.46);
      specAmt = 0.62;
    } else {
      albedo = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp((elev - 0.35) * 2.2, 0.0, 1.0));
    }
    if (lat > 0.78 && cool > 0.55 && (inst.extra.w > 0.5 || inst.extra.y > 0.5)) {
      albedo = mix(albedo, vec3<f32>(0.88, 0.93, 0.98), clamp((lat - 0.78) * 5.0, 0.0, 0.9));
    }
    if (cool < 0.99) {
      let crack = smoothstep(0.58, 0.72, fbm(n * 7.2 + vec3<f32>(seed, 0.0, 0.0)));
      crackGlow = crack * (1.0 - cool) * select(2.0, 0.12, inst.extra.y > 0.5);
    }
  }

  var cloudAlpha = 0.0;
  if (kind != 0u && kind != 2u && inst.extra.w > 0.5 && cool > 0.65) {
    let cWarp = fbm(n * 3.4 + vec3<f32>(t * 0.025, seed * 1.9, -t * 0.018));
    let cVal = fbm(n * 6.8 + vec3<f32>(cWarp * 1.35 + t * 0.032, seed * 0.7, -t * 0.022));
    cloudAlpha = smoothstep(0.50, 0.74, cVal) * 0.68 * smoothstep(0.65, 0.92, cool);
    albedo = mix(albedo, vec3<f32>(0.94, 0.96, 1.0), cloudAlpha);
    specAmt = specAmt * (1.0 - cloudAlpha * 0.85);
  }

  let ndl = max(0.0, mix(dot(n, lDir), dot(nLit, lDir), 0.72));
  let hVec = normalize(lDir + vDir);
  let spec = pow(max(0.0, dot(nLit, hVec)), 28.0) * specAmt * ndl;
  let specTight = pow(max(0.0, dot(nLit, hVec)), 96.0) * max(0.0, specAmt - 0.3) * 0.75 * ndl;
  // Soft sunlit Rayleigh atmospheric scattering (zero bright cyan hard ring at horizon!)
  let ndv = clamp(dot(n, vDir), 0.0, 1.0);
  let dayMask = smoothstep(-0.18, 0.45, dot(n, lDir));
  let rayleigh = pow(1.0 - ndv, 3.6) * (0.28 + 0.72 * ndv) * 2.1;
  let rimCol = mix(inst.c0Kind.rgb, vec3<f32>(0.42, 0.74, 1.0), 0.65) * rayleigh * atm * dayMask * 0.92;
  let lavaCol = vec3<f32>(1.0, 0.38, 0.06) * crackGlow;
  let giantWrap = smoothstep(-0.38, 0.35, dot(n, lDir)) * 0.085 * select(0.0, 1.0, kind == 2u);
  var lit = albedo * (0.09 + giantWrap + 1.18 * ndl) + vec3<f32>(spec + specTight) + rimCol + lavaCol;
  if (inst.aux2.w > 0.01 && length(inst.aux2.xyz) > 0.1) {
    let l2Dir = normalize(inst.aux2.xyz);
    let l2Int = inst.aux2.w;
    let l2Col = inst.light2Col.rgb;
    let ndl2 = max(0.0, mix(dot(n, l2Dir), dot(nLit, l2Dir), 0.72));
    let h2 = normalize(l2Dir + vDir);
    let spec2 = pow(max(0.0, dot(nLit, h2)), 28.0) * specAmt * ndl2;
    let spec2Tight = pow(max(0.0, dot(nLit, h2)), 96.0) * max(0.0, specAmt - 0.3) * 0.75 * ndl2;
    let day2 = smoothstep(-0.18, 0.45, dot(n, l2Dir));
    let rim2 = mix(inst.c0Kind.rgb, l2Col, 0.72) * rayleigh * atm * day2 * 0.75;
    lit = lit + (albedo * (1.12 * ndl2) + vec3<f32>(spec2 + spec2Tight) + rim2) * l2Col * l2Int;
  }
  return vec4<f32>(acesFilmic(lit * 1.12), 1.0);
}
`;

const BOX_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>,
  starLight : vec4<f32>,
  tint : vec4<f32>,
  sphMeta : vec4<f32>,
};
struct BoxInst {
  posEm : vec4<f32>,
  scalePad : vec4<f32>,
  colorPad : vec4<f32>,
};
@group(0) @binding(0) var<uniform> uFrame : FrameU;
@group(0) @binding(1) var<storage, read> boxes : array<BoxInst>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) wPos : vec3<f32>,
  @location(1) nObj : vec3<f32>,
  @location(2) @interpolate(flat) idx : u32,
};

@vertex
fn vs_main(@location(0) vPos : vec3<f32>, @location(1) vNorm : vec3<f32>, @builtin(instance_index) iid : u32) -> VOut {
  let b = boxes[iid];
  let wp = b.posEm.xyz + vPos * b.scalePad.xyz;
  var o : VOut;
  o.pos = uFrame.vp * vec4<f32>(wp, 1.0);
  o.wPos = wp;
  o.nObj = vNorm;
  o.idx = iid;
  return o;
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let b = boxes[in.idx];
  let n = normalize(in.nObj);
  let vDir = normalize(uFrame.eye.xyz - in.wPos);
  let lDir = normalize(uFrame.starLight.xyz - in.wPos + vec3<f32>(0.0, 2.0, 2.0));
  let ndl = max(0.0, dot(n, lDir));
  let hVec = normalize(lDir + vDir);
  let spec = pow(max(0.0, dot(n, hVec)), 24.0) * 0.45;
  let col = b.colorPad.rgb * (0.28 + 0.92 * ndl + b.posEm.w) + vec3<f32>(spec);
  return vec4<f32>(col, 1.0);
}
`;

const LINE_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>,
  starLight : vec4<f32>,
  tint : vec4<f32>,
  sphMeta : vec4<f32>,
};
@group(0) @binding(0) var<uniform> uFrame : FrameU;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) color : vec4<f32>,
};

@vertex
fn vs_main(@location(0) pos : vec3<f32>, @location(1) col : vec4<f32>) -> VOut {
  var o : VOut;
  o.pos = uFrame.vp * vec4<f32>(pos, 1.0);
  o.color = col;
  return o;
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  return in.color;
}
`;

const RING_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>,
  starLight : vec4<f32>,
  tint : vec4<f32>,
  sphMeta : vec4<f32>,
};
struct RingInst {
  posOuter : vec4<f32>,
  colInner : vec4<f32>,
  lightPlanetR : vec4<f32>, // xyz = unit lightDir toward star, w = planetRadius / ringOuterRadius
};
@group(0) @binding(0) var<uniform> uFrame : FrameU;
@group(0) @binding(1) var<storage, read> rings : array<RingInst>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) local : vec2<f32>,
  @location(1) @interpolate(flat) idx : u32,
};

@vertex
fn vs_main(@builtin(vertex_index) vid : u32, @builtin(instance_index) iid : u32) -> VOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0)
  );
  let rInst = rings[iid];
  let q = quad[vid];
  let wp = rInst.posOuter.xyz + vec3<f32>(q.x * rInst.posOuter.w, 0.0, q.y * rInst.posOuter.w);
  var o : VOut;
  o.pos = uFrame.vp * vec4<f32>(wp, 1.0);
  o.local = q;
  o.idx = iid;
  return o;
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let rInst = rings[in.idx];
  let r = length(in.local);
  let inner = rInst.colInner.w;
  if (r < inner || r > 1.0) { discard; }
  let u = (r - inner) / max(0.01, 1.0 - inner);
  let band = 0.55 + 0.45 * sin(u * 46.0) * cos(u * 19.0);
  let edgeFade = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.88, 1.0, u));
  // Planet-cast shadow across the rings
  var shadow = 1.0;
  let lRaw = rInst.lightPlanetR.xyz;
  let rP = rInst.lightPlanetR.w;
  if (length(lRaw) > 0.1 && rP > 0.05) {
    let lDir = normalize(lRaw);
    let p = vec3<f32>(in.local.x, 0.0, in.local.y);
    let proj = dot(p, lDir);
    if (proj < 0.0) {
      let perp = length(p - lDir * proj);
      shadow = mix(0.14, 1.0, smoothstep(rP * 0.94, rP * 1.06, perp));
    }
  }
  return vec4<f32>(rInst.colInner.rgb * band * shadow, edgeFade * 0.58);
}
`;

const OVERLAY_WGSL = /* wgsl */ `
struct OverlayU {
  alphaPad : vec4<f32>,
};
@group(0) @binding(0) var<uniform> uOverlay : OverlayU;
@group(0) @binding(1) var uSampler : sampler;
@group(0) @binding(2) var uTex : texture_2d<f32>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid : u32) -> VOut {
  var pts = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var o : VOut;
  o.pos = vec4<f32>(pts[vid], 0.0, 1.0);
  o.uv = vec2<f32>(pts[vid].x * 0.5 + 0.5, 0.5 - pts[vid].y * 0.5);
  return o;
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let c = textureSample(uTex, uSampler, in.uv);
  return vec4<f32>(c.rgb, c.a * clamp(uOverlay.alphaPad.x, 0.0, 1.0));
}
`;

const SURFACE_SKY_WGSL = /* wgsl */ `
struct SkyU {
  zenithOpt : vec4<f32>,  // rgb = skyZenithRgb, w = opticalDepth [0..1]
  horizonSun : vec4<f32>, // rgb = skyHorizonRgb, w = timeS
  sunDir : vec4<f32>,     // xyz = sun dir, w = pad
};
struct SurfFrameInfo {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>,
  starLight : vec4<f32>,
  tint : vec4<f32>,
  sphMeta : vec4<f32>,
};
@group(0) @binding(0) var<uniform> uSky : SkyU;
@group(0) @binding(1) var<uniform> uFrame : SurfFrameInfo;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid : u32) -> VOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o : VOut;
  o.pos = vec4<f32>(p[vid], 0.9999, 1.0);
  o.uv = p[vid] * 0.5 + 0.5;
  return o;
}

fn sh21(p : vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn surfCubeCell(dir : vec3<f32>) -> vec3<f32> {
  let a = abs(dir);
  if (a.x >= a.y && a.x >= a.z) {
    let f = select(0.0, 1.0, dir.x >= 0.0);
    return vec3<f32>(dir.z / max(1e-5, a.x), dir.y / max(1e-5, a.x), f);
  }
  if (a.y >= a.x && a.y >= a.z) {
    let f = select(2.0, 3.0, dir.y >= 0.0);
    return vec3<f32>(dir.x / max(1e-5, a.y), dir.z / max(1e-5, a.y), f);
  }
  let f = select(4.0, 5.0, dir.z >= 0.0);
  return vec3<f32>(dir.x / max(1e-5, a.z), dir.y / max(1e-5, a.z), f);
}

fn skyAces(x : vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let ndc = in.uv * 2.0 - 1.0;
  let tanHalf = tan(max(0.1, uFrame.cosmo.z) * 0.5);
  let aspect = max(0.1, uFrame.cosmo.w);
  let fwd = normalize(cross(uFrame.up.xyz, uFrame.right.xyz));
  let rd = normalize(fwd + uFrame.right.xyz * (ndc.x * aspect * tanHalf) + uFrame.up.xyz * (ndc.y * tanHalf));
  let opt = clamp(uSky.zenithOpt.w, 0.0, 1.0);
  let elev = clamp(rd.y, -0.25, 1.0);
  let skyMix = pow(clamp(elev * 1.15, 0.0, 1.0), 0.58);
  var col = mix(uSky.horizonSun.rgb, uSky.zenithOpt.rgb, skyMix);
  let sunCos = max(0.0, dot(rd, normalize(uSky.sunDir.xyz)));
  let mieHalo = (pow(sunCos, 12.0) * 0.28 + pow(sunCos, 96.0) * 0.55) * clamp(opt * 1.35, 0.0, 1.0);
  let horizBand = exp(-abs(elev) * 9.5) * clamp(opt * 1.1, 0.0, 0.85);
  col += mix(uSky.horizonSun.rgb, vec3<f32>(1.0, 0.90, 0.72), 0.55) * (mieHalo + horizBand * 0.16);
  let starVis = (1.0 - smoothstep(0.05, 0.35, opt)) * smoothstep(-0.02, 0.16, rd.y);
  if (starVis > 0.01) {
    let face = surfCubeCell(rd);
    let fSeed = vec2<f32>(face.z * 29.3, face.z * 11.7);
    let sc = face.xy * vec2<f32>(78.0, 78.0);
    let sp = floor(sc);
    let sf = fract(sc) - 0.5;
    let r = sh21(sp + fSeed);
    if (r > 0.988) {
      let j = vec2<f32>(sh21(sp + fSeed + 1.3), sh21(sp + fSeed + 7.1)) * 0.45 - 0.225;
      let d = length(sf - j);
      let s = (1.0 - smoothstep(0.02, 0.18, d)) * ((r - 0.988) / 0.012);
      col += vec3<f32>(0.85, 0.92, 1.0) * s * starVis * 1.15;
    }
  }
  return vec4<f32>(skyAces(col * 1.08), 1.0);
}
`;

const SURFACE_TERRAIN_WGSL = /* wgsl */ `
struct SurfFrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  skyZen : vec4<f32>,
  skyHor : vec4<f32>,
  sunDir : vec4<f32>,
};
@group(0) @binding(0) var<uniform> uS : SurfFrameU;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) wPos : vec3<f32>,
  @location(1) norm : vec3<f32>,
  @location(2) albedo : vec3<f32>,
  @location(3) emiss : f32,
  @location(4) tag : f32,
};

@vertex
fn vs_main(
  @location(0) posCurv : vec4<f32>,
  @location(1) normTag : vec4<f32>,
  @location(2) colEmiss : vec4<f32>
) -> VOut {
  var o : VOut;
  o.pos = uS.vp * vec4<f32>(posCurv.xyz, 1.0);
  o.wPos = posCurv.xyz;
  o.norm = normTag.xyz;
  o.albedo = colEmiss.rgb;
  o.emiss = colEmiss.w;
  o.tag = normTag.w;
  return o;
}

fn surfHash2(p : vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(127.1, 311.7));
  q += dot(q, q + 19.19);
  return fract(q.x * q.y);
}

fn surfNoise2(p : vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(surfHash2(i), surfHash2(i + vec2<f32>(1.0, 0.0)), u.x),
    mix(surfHash2(i + vec2<f32>(0.0, 1.0)), surfHash2(i + vec2<f32>(1.0, 1.0)), u.x),
    u.y
  );
}

fn surfAces(x : vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let n = normalize(in.norm);
  let vVec = uS.eye.xyz - in.wPos;
  let dist = length(vVec);
  let v = vVec / max(1e-4, dist);
  let lDir = normalize(uS.sunDir.xyz);
  let ndl = max(0.0, dot(n, lDir));
  let hVec = normalize(lDir + v);
  let specPow = select(24.0, 72.0, in.tag > 1.5 && in.tag < 2.5);
  let specGain = select(0.10, 0.58, in.tag > 1.5 && in.tag < 2.5);
  let spec = pow(max(0.0, dot(n, hVec)), specPow) * specGain * ndl;
  let amb = mix(uS.skyHor.rgb * 0.28 + vec3<f32>(0.06), uS.skyZen.rgb * 0.35 + vec3<f32>(0.08), clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
  var surfAlbedo = in.albedo;
  if (in.tag < 1.5 || in.tag > 2.5) {
    let g1 = surfNoise2(in.wPos.xz * 0.24);
    let g2 = surfNoise2(in.wPos.xz * 1.15 + vec2<f32>(7.3, -4.1));
    let strata = sin(in.wPos.y * 1.65 + g1 * 2.4) * 0.05;
    // Fade out fine regolith texture with range to avoid crawling pixels.
    let grain = surfNoise2(in.wPos.xz * 8.6 + g2) - 0.5;
    let detail = (1.0 - smoothstep(12.0, 45.0, dist)) * grain * 0.28;
    surfAlbedo = surfAlbedo * (0.75 + g1 * 0.30 + g2 * 0.20 + strata + detail);
  }
  var lit = surfAlbedo * (amb + 1.15 * ndl) + vec3<f32>(spec) + surfAlbedo * (in.emiss * 1.45);
  // Atmospheric distance haze toward horizon color
  let opt = clamp(uS.skyZen.w, 0.0, 1.0);
  let fog = (1.0 - exp(-dist * 0.00072 * (0.25 + opt * 2.1))) * clamp(opt * 1.25, 0.0, 0.96);
  lit = mix(lit, uS.skyHor.rgb, fog);
  return vec4<f32>(surfAces(lit * 1.08), 1.0);
}
`;

export function buildSphereMesh(latSeg = 28, lonSeg = 42) {
  const verts = [];
  const indices = [];
  for (let y = 0; y <= latSeg; y += 1) {
    const v = y / latSeg;
    const phi = v * Math.PI;
    for (let x = 0; x <= lonSeg; x += 1) {
      const u = x / lonSeg;
      const theta = u * Math.PI * 2;
      verts.push(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      );
    }
  }
  for (let y = 0; y < latSeg; y += 1) {
    for (let x = 0; x < lonSeg; x += 1) {
      const a = y * (lonSeg + 1) + x;
      const b = a + lonSeg + 1;
      // Outward-facing CCW winding so back-face culling keeps the convex front hemisphere!
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return {
    vertices: new Float32Array(verts),
    indices: new Uint16Array(indices),
    indexCount: indices.length
  };
}

function buildUnitBoxMesh() {
  const faces = [
    { n: [1, 0, 0], pts: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
    { n: [-1, 0, 0], pts: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
    { n: [0, 1, 0], pts: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
    { n: [0, -1, 0], pts: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
    { n: [0, 0, 1], pts: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
    { n: [0, 0, -1], pts: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] }
  ];
  const verts = [];
  const indices = [];
  faces.forEach((f, fi) => {
    const base = fi * 4;
    for (const p of f.pts) verts.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2]);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return {
    vertices: new Float32Array(verts),
    indices: new Uint16Array(indices),
    indexCount: indices.length
  };
}

export function createUnified40OomRenderer(device, canvas) {
  const workshopRenderer = createWorkshopRendererWebGpu(device, canvas);
  const gpuPicker = createGpuEntityPickerWebGpu(device);
  const context = workshopRenderer.context;
  const format = workshopRenderer.format;

  const frameBuf = device.createBuffer({
    label: 'md-frame-uniforms',
    size: 192,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  });

  const cloudUniformBuf = device.createBuffer({
    label: 'md-cloud-uniforms',
    size: MAX_CLOUDS * CLOUD_UNIFORM_STRIDE,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  });

  const overlayUniformBuf = device.createBuffer({
    label: 'md-overlay-uniforms',
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  });

  // Binding 2 is mandatory for the shared sphere pipeline even for sky
  // bodies. With sphMeta.x = -1 the shader never reads this one-vec4 binding.
  const emptyGeologyBinding = device.createBuffer({
    label: 'md-unmapped-geology-binding',
    size: 16,
    usage: GPUBufferUsage.STORAGE
  });

  const sphereInstBuf = device.createBuffer({
    label: 'md-sphere-instances',
    size: MAX_SPHERES * SPHERE_INSTANCE_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  });

  const boxInstBuf = device.createBuffer({
    label: 'md-box-instances',
    size: MAX_BOXES * BOX_INSTANCE_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  });

  const ringInstBuf = device.createBuffer({
    label: 'md-ring-instances',
    size: MAX_RING_INSTANCES * 12 * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  });

  const lineVertBuf = device.createBuffer({
    label: 'md-line-verts',
    size: MAX_LINE_VERTS * 7 * 4,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
  });

  const sphereMesh = buildSphereMesh(28, 42);
  const sphereVb = device.createBuffer({ size: sphereMesh.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(sphereVb, 0, sphereMesh.vertices);
  const sphereIb = device.createBuffer({ size: sphereMesh.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(sphereIb, 0, sphereMesh.indices);

  const boxMesh = buildUnitBoxMesh();
  const boxVb = device.createBuffer({ size: boxMesh.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(boxVb, 0, boxMesh.vertices);
  const boxIb = device.createBuffer({ size: boxMesh.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(boxIb, 0, boxMesh.indices);

  // Backdrop pipeline
  const bgMod = device.createShaderModule({ code: BACKDROP_WGSL });
  const bgPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: bgMod, entryPoint: 'vs_main' },
    fragment: { module: bgMod, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' }
  });
  const bgBindGroup = device.createBindGroup({
    layout: bgPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: frameBuf } }]
  });

  // Explicit bind group layout for multi-cloud dynamic uniform offsets
  const ptBgl = device.createBindGroupLayout({
    label: 'md-particle-bgl',
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 64 } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }
    ]
  });
  const ptMod = device.createShaderModule({ code: PARTICLE_WGSL });
  const ptPipe = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [ptBgl] }),
    vertex: { module: ptMod, entryPoint: 'vs_main' },
    fragment: {
      module: ptMod,
      entryPoint: 'fs_main',
      targets: [{
        format,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'triangle-list' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' }
  });

  const spMod = device.createShaderModule({ code: SPHERE_WGSL });
  const spPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: spMod,
      entryPoint: 'vs_main',
      buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }]
    },
    fragment: { module: spMod, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
  });

  const bxMod = device.createShaderModule({ code: BOX_WGSL });
  const bxPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: bxMod,
      entryPoint: 'vs_main',
      buffers: [{
        arrayStride: 24,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' }
        ]
      }]
    },
    fragment: { module: bxMod, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
  });
  const bxBindGroup = device.createBindGroup({
    layout: bxPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: frameBuf } },
      { binding: 1, resource: { buffer: boxInstBuf } }
    ]
  });

  const ringMod = device.createShaderModule({ code: RING_WGSL });
  const ringPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: ringMod, entryPoint: 'vs_main' },
    fragment: {
      module: ringMod,
      entryPoint: 'fs_main',
      targets: [{
        format,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' }
  });
  const ringBindGroup = device.createBindGroup({
    layout: ringPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: frameBuf } },
      { binding: 1, resource: { buffer: ringInstBuf } }
    ]
  });

  const lineMod = device.createShaderModule({ code: LINE_WGSL });
  const linePipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: lineMod,
      entryPoint: 'vs_main',
      buffers: [{
        arrayStride: 28,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x4' }
        ]
      }]
    },
    fragment: {
      module: lineMod,
      entryPoint: 'fs_main',
      targets: [{
        format,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'line-list' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' }
  });
  const lineBindGroup = device.createBindGroup({
    layout: linePipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: frameBuf } }]
  });

  // Transparent Workshop PBR composite overlay pipeline
  const overlayMod = device.createShaderModule({ code: OVERLAY_WGSL });
  const overlayPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: overlayMod, entryPoint: 'vs_main' },
    fragment: {
      module: overlayMod,
      entryPoint: 'fs_main',
      targets: [{
        format,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'triangle-list' }
  });
  const overlaySampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

  // Planetary Surface zero-copy terrain & Rayleigh/vacuum sky pipelines
  const surfSkyUniformBuf = device.createBuffer({ label: 'md-surf-sky-u', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const surfFrameUniformBuf = device.createBuffer({ label: 'md-surf-frame-u', size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const surfSkyMod = device.createShaderModule({ code: SURFACE_SKY_WGSL });
  const surfSkyPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: surfSkyMod, entryPoint: 'vs_main' },
    fragment: { module: surfSkyMod, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' }
  });
  const surfSkyBg = device.createBindGroup({
    layout: surfSkyPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: surfSkyUniformBuf } },
      { binding: 1, resource: { buffer: frameBuf } }
    ]
  });
  const surfTerrMod = device.createShaderModule({ code: SURFACE_TERRAIN_WGSL });
  const surfTerrPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: surfTerrMod,
      entryPoint: 'vs_main',
      buffers: [{
        arrayStride: 48,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x4' },
          { shaderLocation: 1, offset: 16, format: 'float32x4' },
          { shaderLocation: 2, offset: 32, format: 'float32x4' }
        ]
      }]
    },
    fragment: { module: surfTerrMod, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
  });
  const surfTerrBg = device.createBindGroup({
    layout: surfTerrPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: surfFrameUniformBuf } }]
  });

  let depthTex = null;
  let depthW = 0;
  let depthH = 0;
  let workshopOverlayTex = null;
  let workshopOverlayW = 0;
  let workshopOverlayH = 0;
  let workshopOverlayBg = null;

  const ptBgCache = new WeakMap();
  const spBgCache = new WeakMap();

  function ensureDepthTex(w, h) {
    if (depthTex && depthW === w && depthH === h) return depthTex;
    if (depthTex) {
      try { depthTex.destroy(); } catch { /* ignore */ }
    }
    depthW = w;
    depthH = h;
    depthTex = device.createTexture({
      size: [w, h, 1],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT
    });
    return depthTex;
  }

  function ensureWorkshopOverlayTex(w, h) {
    if (workshopOverlayTex && workshopOverlayW === w && workshopOverlayH === h) return workshopOverlayTex;
    if (workshopOverlayTex) {
      try { workshopOverlayTex.destroy(); } catch { /* ignore */ }
    }
    workshopOverlayW = w;
    workshopOverlayH = h;
    workshopOverlayTex = device.createTexture({
      label: 'md-workshop-overlay-rgba',
      size: [w, h, 1],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    });
    workshopOverlayBg = device.createBindGroup({
      layout: overlayPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: overlayUniformBuf } },
        { binding: 1, resource: overlaySampler },
        { binding: 2, resource: workshopOverlayTex.createView() }
      ]
    });
    return workshopOverlayTex;
  }

  function getParticleBindGroup(key) {
    let bg = ptBgCache.get(key);
    if (!bg) {
      bg = device.createBindGroup({
        layout: ptBgl,
        entries: [
          { binding: 0, resource: { buffer: frameBuf } },
          { binding: 1, resource: { buffer: cloudUniformBuf, size: 64 } },
          { binding: 2, resource: { buffer: key } }
        ]
      });
      ptBgCache.set(key, bg);
    }
    return bg;
  }

  function getSphereBindGroup(key) {
    let bg = spBgCache.get(key);
    if (!bg) {
      bg = device.createBindGroup({
        layout: spPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: frameBuf } },
          { binding: 1, resource: { buffer: sphereInstBuf } },
          { binding: 2, resource: { buffer: key } }
        ]
      });
      spBgCache.set(key, bg);
    }
    return bg;
  }

  function renderSpaceScene({
    eye,
    target = [0, 0, 0],
    up = [0, 1, 0],
    fovYRad = 0.84,
    cmbTempNorm = 0,
    timeS = 0,
    starLightPos = [0, 0, 0],
    glowTint = [0.2, 0.45, 0.9, 0.0],
    sphMap = null,
    sphBodyInstanceIdx = -1,
    particleClouds = [],
    spheres = [],
    partBoxes = [],
    rings = [],
    lineVerts = null,
    workshopOverlay = null
  }) {
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    const aspect = w / h;
    const proj = mat4Perspective(fovYRad, aspect, 0.08, 900.0);
    const view = mat4LookAt(eye, target, up);
    const vp = mat4Mul(proj, view);

    const fx = target[0] - eye[0];
    const fy = target[1] - eye[1];
    const fz = target[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    const fwd = [fx / fl, fy / fl, fz / fl];
    let rx = fwd[1] * up[2] - fwd[2] * up[1];
    let ry = fwd[2] * up[0] - fwd[0] * up[2];
    let rz = fwd[0] * up[1] - fwd[1] * up[0];
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const ux = ry * fwd[2] - rz * fwd[1];
    const uy = rz * fwd[0] - rx * fwd[2];
    const uz = rx * fwd[1] - ry * fwd[0];

    const hasSph = Boolean(sphMap && sphMap.buffer && sphBodyInstanceIdx >= 0);
    const f32 = new Float32Array(48);
    f32.set(vp, 0);
    f32.set([eye[0], eye[1], eye[2], 1], 16);
    f32.set([rx, ry, rz, 0], 20);
    f32.set([ux, uy, uz, 0], 24);
    f32.set([cmbTempNorm, timeS, fovYRad, aspect], 28);
    f32.set([starLightPos[0], starLightPos[1], starLightPos[2], 0], 32);
    f32.set([glowTint[0], glowTint[1], glowTint[2], glowTint[3]], 36);
    f32.set([hasSph ? sphBodyInstanceIdx : -1, hasSph ? sphMap.width : 0, hasSph ? sphMap.height : 0, hasSph ? sphMap.seaLevelNorm : 0.45], 40);
    device.queue.writeBuffer(frameBuf, 0, f32);

    // Upload per-cloud dynamic uniform slots
    const activeClouds = particleClouds.filter((c) => c && c.buffer && c.count > 0 && (c.alphaGain ?? 1) > 0.005).slice(0, MAX_CLOUDS);
    if (activeClouds.length > 0) {
      const cu = new Float32Array(activeClouds.length * (CLOUD_UNIFORM_STRIDE / 4));
      for (let i = 0; i < activeClouds.length; i += 1) {
        const c = activeClouds[i];
        const o = i * (CLOUD_UNIFORM_STRIDE / 4);
        const hi = c.offsetHi || [0, 0, 0];
        const lo = c.offsetLo || [0, 0, 0];
        cu[o + 0] = c.mode ?? 0;
        cu[o + 1] = c.worldScale ?? 1;
        cu[o + 2] = c.pointSize ?? 0.1;
        cu[o + 3] = c.alphaGain ?? 1;
        cu[o + 4] = hi[0] || 0;
        cu[o + 5] = hi[1] || 0;
        cu[o + 6] = hi[2] || 0;
        cu[o + 7] = c.aux0 ?? 0;
        cu[o + 8] = lo[0] || 0;
        cu[o + 9] = lo[1] || 0;
        cu[o + 10] = lo[2] || 0;
        cu[o + 11] = c.aux1 ?? 0;
        cu[o + 12] = c.isBackdrop ? 1.0 : 0.0;
        cu[o + 13] = c.cmbNorm ?? cmbTempNorm;
        cu[o + 14] = timeS;
        cu[o + 15] = c.boxScale ?? 1.0;
      }
      device.queue.writeBuffer(cloudUniformBuf, 0, cu);
    }

    const spCount = Math.min(MAX_SPHERES, spheres.length);
    if (spCount > 0) {
      const spData = new Float32Array(spCount * SPHERE_INSTANCE_FLOATS);
      for (let i = 0; i < spCount; i += 1) {
        const s = spheres[i];
        const o = i * SPHERE_INSTANCE_FLOATS;
        const ld = Array.isArray(s.lightDir) ? s.lightDir : [0, 0, 0];
        const ld2 = Array.isArray(s.lightDir2) ? s.lightDir2 : [0, 0, 0];
        const l2c = Array.isArray(s.light2Color) ? s.light2Color : [0, 0, 0];
        spData[o + 0] = s.pos[0]; spData[o + 1] = s.pos[1]; spData[o + 2] = s.pos[2]; spData[o + 3] = s.radius;
        spData[o + 4] = s.color0[0]; spData[o + 5] = s.color0[1]; spData[o + 6] = s.color0[2]; spData[o + 7] = s.kind ?? 1;
        spData[o + 8] = s.color1[0]; spData[o + 9] = s.color1[1]; spData[o + 10] = s.color1[2]; spData[o + 11] = s.atm ?? 0.15;
        spData[o + 12] = s.cooling ?? 1.0; spData[o + 13] = s.isCryo ? 1.0 : 0.0; spData[o + 14] = s.emissive ?? 0.0; spData[o + 15] = s.hasOcean ? 1.0 : 0.0;
        spData[o + 16] = s.seed ?? (i + 1) * 1.37; spData[o + 17] = ld[0] || 0; spData[o + 18] = ld[1] || 0; spData[o + 19] = ld[2] || 0;
        spData[o + 20] = ld2[0] || 0; spData[o + 21] = ld2[1] || 0; spData[o + 22] = ld2[2] || 0; spData[o + 23] = s.light2Intensity ?? 0;
        spData[o + 24] = l2c[0] || 0; spData[o + 25] = l2c[1] || 0; spData[o + 26] = l2c[2] || 0; spData[o + 27] = 0;
      }
      device.queue.writeBuffer(sphereInstBuf, 0, spData);
    }

    const bxCount = Math.min(MAX_BOXES, partBoxes.length);
    if (bxCount > 0) {
      const bxData = new Float32Array(bxCount * BOX_INSTANCE_FLOATS);
      for (let i = 0; i < bxCount; i += 1) {
        const b = partBoxes[i];
        const o = i * BOX_INSTANCE_FLOATS;
        bxData[o + 0] = b.pos[0]; bxData[o + 1] = b.pos[1]; bxData[o + 2] = b.pos[2]; bxData[o + 3] = b.emissive ?? 0.0;
        bxData[o + 4] = b.scale[0]; bxData[o + 5] = b.scale[1]; bxData[o + 6] = b.scale[2]; bxData[o + 7] = 0;
        bxData[o + 8] = b.color[0]; bxData[o + 9] = b.color[1]; bxData[o + 10] = b.color[2]; bxData[o + 11] = 0;
      }
      device.queue.writeBuffer(boxInstBuf, 0, bxData);
    }

    const rCount = Math.min(MAX_RING_INSTANCES, rings.length);
    if (rCount > 0) {
      const rData = new Float32Array(rCount * 12);
      for (let i = 0; i < rCount; i += 1) {
        const r = rings[i];
        const o = i * 12;
        const ld = Array.isArray(r.lightDir) ? r.lightDir : [0, 0, 0];
        rData[o + 0] = r.pos[0]; rData[o + 1] = r.pos[1]; rData[o + 2] = r.pos[2]; rData[o + 3] = r.outerRadius;
        rData[o + 4] = r.color[0]; rData[o + 5] = r.color[1]; rData[o + 6] = r.color[2]; rData[o + 7] = r.innerRatio;
        rData[o + 8] = ld[0] || 0; rData[o + 9] = ld[1] || 0; rData[o + 10] = ld[2] || 0; rData[o + 11] = r.planetRadiusRatio || 0;
      }
      device.queue.writeBuffer(ringInstBuf, 0, rData);
    }

    let lineCount = 0;
    if (lineVerts && lineVerts.length >= 14) {
      lineCount = Math.min(MAX_LINE_VERTS, Math.floor(lineVerts.length / 7));
      device.queue.writeBuffer(lineVertBuf, 0, lineVerts.subarray(0, lineCount * 7));
    }

    // 1. Render transparent ULG2 Workshop PBR VNProbe into offscreen RGBA texture first
    const showWorkshopOverlay = Boolean(workshopOverlay && workshopOverlay.compiled && (workshopOverlay.alpha ?? 0) > 0.01);
    if (showWorkshopOverlay) {
      const ovTex = ensureWorkshopOverlayTex(w, h);
      device.queue.writeBuffer(overlayUniformBuf, 0, new Float32Array([workshopOverlay.alpha, 0, 0, 0]));
      workshopRenderer.render({
        ...workshopOverlay,
        xrEyeView: {
          colorView: ovTex.createView(),
          colorFormat: format,
          targetWidth: w,
          targetHeight: h,
          preserve: false,
          transparentBg: true
        }
      });
    }

    // 2. Render continuous 40-OOM space scene onto the swapchain
    const colorView = context.getCurrentTexture().createView();
    const dView = ensureDepthTex(w, h).createView();
    const enc = device.createCommandEncoder({ label: 'md-space-render' });
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: colorView,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: { r: 0.008, g: 0.012, b: 0.028, a: 1 }
      }],
      depthStencilAttachment: {
        view: dView,
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store'
      }
    });

    pass.setPipeline(bgPipe);
    pass.setBindGroup(0, bgBindGroup);
    pass.draw(3);

    // Backdrop particle clouds (e.g. live 8,192-star spiral galaxy skybox from active star mote!)
    for (let i = 0; i < activeClouds.length; i += 1) {
      const c = activeClouds[i];
      if (!c.isBackdrop) continue;
      pass.setPipeline(ptPipe);
      pass.setBindGroup(0, getParticleBindGroup(c.buffer), [i * CLOUD_UNIFORM_STRIDE]);
      pass.draw(6, c.count);
    }

    if (spCount > 0) {
      pass.setPipeline(spPipe);
      pass.setBindGroup(0, getSphereBindGroup(hasSph ? sphMap.buffer : emptyGeologyBinding));
      pass.setVertexBuffer(0, sphereVb);
      pass.setIndexBuffer(sphereIb, 'uint16');
      pass.drawIndexed(sphereMesh.indexCount, spCount);
    }

    if (bxCount > 0) {
      pass.setPipeline(bxPipe);
      pass.setBindGroup(0, bxBindGroup);
      pass.setVertexBuffer(0, boxVb);
      pass.setIndexBuffer(boxIb, 'uint16');
      pass.drawIndexed(boxMesh.indexCount, bxCount);
    }

    if (rCount > 0) {
      pass.setPipeline(ringPipe);
      pass.setBindGroup(0, ringBindGroup);
      pass.draw(6, rCount);
    }

    if (lineCount > 0) {
      pass.setPipeline(linePipe);
      pass.setBindGroup(0, lineBindGroup);
      pass.setVertexBuffer(0, lineVertBuf);
      pass.draw(lineCount);
    }

    // Foreground multi-scale particle clouds (Cosmic Web, Spiral Galaxy, Nebula, Asteroid Belt)
    for (let i = 0; i < activeClouds.length; i += 1) {
      const c = activeClouds[i];
      if (c.isBackdrop) continue;
      pass.setPipeline(ptPipe);
      pass.setBindGroup(0, getParticleBindGroup(c.buffer), [i * CLOUD_UNIFORM_STRIDE]);
      pass.draw(6, c.count);
    }

    pass.end();

    // 3. Composite transparent ULG2 Workshop PBR VNProbe over live true-scale space!
    if (showWorkshopOverlay && workshopOverlayBg) {
      const ovPass = enc.beginRenderPass({
        colorAttachments: [{
          view: colorView,
          loadOp: 'load',
          storeOp: 'store'
        }]
      });
      ovPass.setPipeline(overlayPipe);
      ovPass.setBindGroup(0, workshopOverlayBg);
      ovPass.draw(3);
      ovPass.end();
    }

    device.queue.submit([enc.finish()]);
    return { vp, eye, target, width: w, height: h };
  }

  function renderSurfaceScene({
    eye,
    target = [0, 0, 0],
    up = [0, 1, 0],
    fovYRad = 0.84,
    timeS = 0,
    skyEnv = null,
    terrainVertBuf = null,
    terrainIdxBuf = null,
    indexCount = 0,
    boulderVertBuf = null,
    boulderVertCount = 0,
    plumeBuf = null,
    plumeCount = 0,
    skySunDir = [0.58, 0.62, 0.52],
    skySpheres = [],
    skyRings = [],
    partBoxes = [],
    lineVerts = null,
    workshopOverlay = null
  }) {
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    const aspect = w / h;
    const proj = mat4Perspective(fovYRad, aspect, 0.25, 14000.0);
    const view = mat4LookAt(eye, target, up);
    const vp = mat4Mul(proj, view);

    const zen = Array.isArray(skyEnv?.skyZenithRgb) ? skyEnv.skyZenithRgb : [0.02, 0.04, 0.09];
    const hor = Array.isArray(skyEnv?.skyHorizonRgb) ? skyEnv.skyHorizonRgb : [0.08, 0.14, 0.24];
    const opt = Math.max(0, Math.min(1, Number(skyEnv?.skyOpticalDepth) || 0));
    const sLen = Math.hypot(skySunDir[0] || 0, skySunDir[1] || 0, skySunDir[2] || 0) || 1;
    const sunDir = [skySunDir[0] / sLen, skySunDir[1] / sLen, skySunDir[2] / sLen];

    device.queue.writeBuffer(surfSkyUniformBuf, 0, new Float32Array([
      zen[0], zen[1], zen[2], opt,
      hor[0], hor[1], hor[2], timeS,
      sunDir[0], sunDir[1], sunDir[2], 0
    ]));
    const sf = new Float32Array(32);
    sf.set(vp, 0);
    sf.set([eye[0], eye[1], eye[2], 1], 16);
    sf.set([zen[0], zen[1], zen[2], opt], 20);
    sf.set([hor[0], hor[1], hor[2], 1], 24);
    sf.set([sunDir[0], sunDir[1], sunDir[2], 0], 28);
    device.queue.writeBuffer(surfFrameUniformBuf, 0, sf);

    // Frame uniform for surface drill lineVerts, outcrop/beacon boxes & GPU plumes (mode == 6u)
    const fx = target[0] - eye[0];
    const fy = target[1] - eye[1];
    const fz = target[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    const fwd = [fx / fl, fy / fl, fz / fl];
    let rx = fwd[1] * up[2] - fwd[2] * up[1];
    let ry = fwd[2] * up[0] - fwd[0] * up[2];
    let rz = fwd[0] * up[1] - fwd[1] * up[0];
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const ux = ry * fwd[2] - rz * fwd[1];
    const uy = rz * fwd[0] - rx * fwd[2];
    const uz = rx * fwd[1] - ry * fwd[0];

    const lf = new Float32Array(48);
    lf.set(vp, 0);
    lf.set([eye[0], eye[1], eye[2], 1], 16);
    lf.set([rx, ry, rz, 0], 20);
    lf.set([ux, uy, uz, 0], 24);
    lf.set([0, timeS, fovYRad, aspect], 28);
    lf.set([target[0] + sunDir[0] * 500, target[1] + sunDir[1] * 500, target[2] + sunDir[2] * 500, 0], 32);
    lf.set([-1, 0, 0, 0], 40);
    device.queue.writeBuffer(frameBuf, 0, lf);

    const spCount = Math.min(MAX_SPHERES, Array.isArray(skySpheres) ? skySpheres.length : 0);
    if (spCount > 0) {
      const spData = new Float32Array(spCount * SPHERE_INSTANCE_FLOATS);
      for (let i = 0; i < spCount; i += 1) {
        const s = skySpheres[i];
        const o = i * SPHERE_INSTANCE_FLOATS;
        const pos = s.posOffset ? [eye[0] + s.posOffset[0], eye[1] + s.posOffset[1], eye[2] + s.posOffset[2]] : s.pos;
        const ld = Array.isArray(s.lightDir) ? s.lightDir : [0.5, 0.6, 0.4];
        spData[o + 0] = pos[0]; spData[o + 1] = pos[1]; spData[o + 2] = pos[2]; spData[o + 3] = s.radius;
        spData[o + 4] = s.color0[0]; spData[o + 5] = s.color0[1]; spData[o + 6] = s.color0[2]; spData[o + 7] = s.kind ?? 1;
        spData[o + 8] = s.color1[0]; spData[o + 9] = s.color1[1]; spData[o + 10] = s.color1[2]; spData[o + 11] = s.atm ?? 0.16;
        spData[o + 12] = 1.0; spData[o + 13] = s.isCryo ? 1.0 : 0.0; spData[o + 14] = s.emissive ?? 0.0; spData[o + 15] = s.hasOcean ? 1.0 : 0.0;
        spData[o + 16] = s.seed ?? (i + 1) * 2.13; spData[o + 17] = ld[0]; spData[o + 18] = ld[1]; spData[o + 19] = ld[2];
      }
      device.queue.writeBuffer(sphereInstBuf, 0, spData);
    }

    const rCount = Math.min(MAX_RING_INSTANCES, Array.isArray(skyRings) ? skyRings.length : 0);
    if (rCount > 0) {
      const rData = new Float32Array(rCount * 12);
      for (let i = 0; i < rCount; i += 1) {
        const r = skyRings[i];
        const o = i * 12;
        const pos = r.posOffset ? [eye[0] + r.posOffset[0], eye[1] + r.posOffset[1], eye[2] + r.posOffset[2]] : r.pos;
        const ld = Array.isArray(r.lightDir) ? r.lightDir : [0, 0, 0];
        rData[o + 0] = pos[0]; rData[o + 1] = pos[1]; rData[o + 2] = pos[2]; rData[o + 3] = r.outerRadius;
        rData[o + 4] = r.color[0]; rData[o + 5] = r.color[1]; rData[o + 6] = r.color[2]; rData[o + 7] = r.innerRatio;
        rData[o + 8] = ld[0]; rData[o + 9] = ld[1]; rData[o + 10] = ld[2]; rData[o + 11] = r.planetRadiusRatio || 0;
      }
      device.queue.writeBuffer(ringInstBuf, 0, rData);
    }

    const hasPlumes = Boolean(plumeBuf && plumeCount > 0);
    if (hasPlumes) {
      const cu = new Float32Array(CLOUD_UNIFORM_STRIDE / 4);
      cu[0] = 6;
      cu[1] = 1.0;
      cu[2] = 1.15;
      cu[3] = 0.85;
      cu[12] = 0.0;
      cu[14] = timeS;
      cu[15] = 1.0;
      device.queue.writeBuffer(cloudUniformBuf, 0, cu);
    }

    const bxCount = Math.min(MAX_BOXES, Array.isArray(partBoxes) ? partBoxes.length : 0);
    if (bxCount > 0) {
      const bxData = new Float32Array(bxCount * BOX_INSTANCE_FLOATS);
      for (let i = 0; i < bxCount; i += 1) {
        const b = partBoxes[i];
        const o = i * BOX_INSTANCE_FLOATS;
        bxData[o + 0] = b.pos[0]; bxData[o + 1] = b.pos[1]; bxData[o + 2] = b.pos[2]; bxData[o + 3] = b.emissive ?? 0.0;
        bxData[o + 4] = b.scale[0]; bxData[o + 5] = b.scale[1]; bxData[o + 6] = b.scale[2]; bxData[o + 7] = 0;
        bxData[o + 8] = b.color[0]; bxData[o + 9] = b.color[1]; bxData[o + 10] = b.color[2]; bxData[o + 11] = 0;
      }
      device.queue.writeBuffer(boxInstBuf, 0, bxData);
    }

    let lineCount = 0;
    if (lineVerts && lineVerts.length >= 14) {
      lineCount = Math.min(MAX_LINE_VERTS, Math.floor(lineVerts.length / 7));
      device.queue.writeBuffer(lineVertBuf, 0, lineVerts.subarray(0, lineCount * 7));
    }

    const showWorkshopOverlay = Boolean(workshopOverlay && workshopOverlay.compiled && (workshopOverlay.alpha ?? 0) > 0.01);
    if (showWorkshopOverlay) {
      const ovTex = ensureWorkshopOverlayTex(w, h);
      device.queue.writeBuffer(overlayUniformBuf, 0, new Float32Array([workshopOverlay.alpha, 0, 0, 0]));
      workshopRenderer.render({
        ...workshopOverlay,
        xrEyeView: {
          colorView: ovTex.createView(),
          colorFormat: format,
          targetWidth: w,
          targetHeight: h,
          preserve: false,
          transparentBg: true
        }
      });
    }

    const colorView = context.getCurrentTexture().createView();
    const dView = ensureDepthTex(w, h).createView();
    const enc = device.createCommandEncoder({ label: 'md-surface-render' });
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: colorView,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: { r: zen[0], g: zen[1], b: zen[2], a: 1 }
      }],
      depthStencilAttachment: {
        view: dView,
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store'
      }
    });

    pass.setPipeline(surfSkyPipe);
    pass.setBindGroup(0, surfSkyBg);
    pass.draw(3);

    if (spCount > 0) {
      pass.setPipeline(spPipe);
      pass.setBindGroup(0, getSphereBindGroup(emptyGeologyBinding));
      pass.setVertexBuffer(0, sphereVb);
      pass.setIndexBuffer(sphereIb, 'uint16');
      pass.drawIndexed(sphereMesh.indexCount, spCount);
    }
    if (rCount > 0) {
      pass.setPipeline(ringPipe);
      pass.setBindGroup(0, ringBindGroup);
      pass.draw(6, rCount);
    }

    if (terrainVertBuf && terrainIdxBuf && indexCount > 0) {
      pass.setPipeline(surfTerrPipe);
      pass.setBindGroup(0, surfTerrBg);
      pass.setVertexBuffer(0, terrainVertBuf);
      pass.setIndexBuffer(terrainIdxBuf, 'uint32');
      pass.drawIndexed(indexCount);
    }

    if (boulderVertBuf && boulderVertCount >= 3) {
      pass.setPipeline(surfTerrPipe);
      pass.setBindGroup(0, surfTerrBg);
      pass.setVertexBuffer(0, boulderVertBuf);
      pass.draw(boulderVertCount);
    }

    if (bxCount > 0) {
      pass.setPipeline(bxPipe);
      pass.setBindGroup(0, bxBindGroup);
      pass.setVertexBuffer(0, boxVb);
      pass.setIndexBuffer(boxIb, 'uint16');
      pass.drawIndexed(boxMesh.indexCount, bxCount);
    }

    if (lineCount > 0) {
      pass.setPipeline(linePipe);
      pass.setBindGroup(0, lineBindGroup);
      pass.setVertexBuffer(0, lineVertBuf);
      pass.draw(lineCount);
    }

    if (hasPlumes) {
      pass.setPipeline(ptPipe);
      pass.setBindGroup(0, getParticleBindGroup(plumeBuf), [0]);
      pass.draw(6, plumeCount);
    }
    pass.end();

    if (showWorkshopOverlay && workshopOverlayBg) {
      const ovPass = enc.beginRenderPass({
        colorAttachments: [{
          view: colorView,
          loadOp: 'load',
          storeOp: 'store'
        }]
      });
      ovPass.setPipeline(overlayPipe);
      ovPass.setBindGroup(0, workshopOverlayBg);
      ovPass.draw(3);
      ovPass.end();
    }

    device.queue.submit([enc.finish()]);
    return { vp, eye, target, width: w, height: h };
  }

  function renderWorkshopScene(opts) {
    workshopRenderer.render(opts);
  }

  function dispose() {
    if (depthTex) {
      try { depthTex.destroy(); } catch { /* ignore */ }
      depthTex = null;
    }
    depthW = 0;
    depthH = 0;
    if (workshopOverlayTex) {
      try { workshopOverlayTex.destroy(); } catch { /* ignore */ }
      workshopOverlayTex = null;
    }
    workshopOverlayBg = null;
    workshopOverlayW = 0;
    workshopOverlayH = 0;
    for (const b of [frameBuf, cloudUniformBuf, overlayUniformBuf, surfSkyUniformBuf, surfFrameUniformBuf, emptyGeologyBinding, sphereInstBuf, boxInstBuf, ringInstBuf, lineVertBuf, sphereVb, sphereIb, boxVb, boxIb]) {
      try { b.destroy(); } catch { /* ignore */ }
    }
    try { gpuPicker.dispose(); } catch { /* ignore */ }
    try { workshopRenderer.dispose(); } catch { /* ignore */ }
  }

  return Object.freeze({
    context,
    format,
    workshopRenderer,
    gpuPicker,
    renderSpaceScene,
    renderSurfaceScene,
    renderWorkshopScene,
    dispose
  });
}
