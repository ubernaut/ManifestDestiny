// Unified single-canvas 40-OOM WebGPU renderer for Manifest Destiny.
// Shares ONE GPUDevice and ONE WebGPU canvas context with ULG2's
// `createWorkshopRendererWebGpu(device, canvas)`:
//   - Astrophysics modes (`BIG_BANG`, `GALAXY_SELECT`, `NEBULAR_GENESIS`,
//     `SYSTEM_PREVIEW`, `PROBE_PLAY`): custom zero-copy GPU pipelines rendering
//     Planck cosmic fireball, TreePM cosmic web, spiral galaxy arms/H II knots,
//     5-species nebular coalescence disk, Dekker f32x2 asteroid belt, lit FBM +
//     live ULG2 3D SPH differentiated planetary geology maps, rings, atmospheres,
//     instanced 3D multi-part VNProbes/satellites, mining beams & sparks.
//   - `WORKSHOP_BUILD`: delegates directly to ULG2's canonical Workshop PBR +
//     Schroeder volumetric renderer!
import { createWorkshopRendererWebGpu } from '@ulg/src/demos/ulgWorkshopRenderer.js';
import { mat4LookAt, mat4Mul, mat4Perspective } from './picking.js';

const MAX_SPHERES = 128;
const SPHERE_INSTANCE_FLOATS = 20;
const MAX_BOXES = 256;
const BOX_INSTANCE_FLOATS = 12; // pos(3)+emissive(1), scale(3)+0(1), color(3)+0(1)
const MAX_LINE_VERTS = 16384;
const MAX_RING_INSTANCES = 16;

const BACKDROP_WGSL = /* wgsl */ `
struct FrameU {
  vp : mat4x4<f32>,
  eye : vec4<f32>,
  right : vec4<f32>,
  up : vec4<f32>,
  cosmo : vec4<f32>, // (cmbTempNorm, modeId, timeS, boxScale)
  starLight : vec4<f32>, // (x, y, z, particleOffset)
  tint : vec4<f32>, // (r, g, b, alphaMul)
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

fn blackbodyTint(tempNorm : f32) -> vec3<f32> {
  let c0 = vec3<f32>(0.012, 0.018, 0.042);
  let c1 = vec3<f32>(0.22, 0.04, 0.03);
  let c2 = vec3<f32>(0.95, 0.36, 0.08);
  let c3 = vec3<f32>(1.0, 0.88, 0.66);
  if (tempNorm < 0.33) { return mix(c0, c1, tempNorm / 0.33); }
  if (tempNorm < 0.66) { return mix(c1, c2, (tempNorm - 0.33) / 0.33); }
  return mix(c2, c3, (tempNorm - 0.66) / 0.34);
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let d = in.uv - vec2<f32>(0.5, 0.5);
  let r2 = dot(d, d);
  let radial = exp(-r2 * 3.8);
  let cmb = clamp(uFrame.cosmo.x, 0.0, 1.0);
  let t = uFrame.cosmo.z;

  let band = exp(-pow((in.uv.y - 0.5 + (in.uv.x - 0.5) * 0.35) * 4.8, 2.0));
  var col = vec3<f32>(0.010, 0.016, 0.036) + vec3<f32>(0.024, 0.036, 0.075) * band * 0.75 + vec3<f32>(0.012, 0.022, 0.048) * radial;

  // Crisp smooth circular background starfield
  let starGrid = vec2<f32>(220.0, 124.0);
  let g = floor(in.uv * starGrid);
  let gf = fract(in.uv * starGrid) - vec2<f32>(0.5, 0.5);
  let h = hash21(g);
  if (h > 0.992) {
    let dist = length(gf) * 2.2;
    let pt = exp(-dist * dist * 4.5);
    let twinkle = 0.76 + 0.24 * sin(t * 1.4 + h * 190.0);
    let tempMix = fract(h * 113.7);
    let scol = mix(vec3<f32>(0.68, 0.80, 1.0), vec3<f32>(1.0, 0.86, 0.64), tempMix);
    col += scol * ((h - 0.992) / 0.008) * pt * twinkle * (1.0 - cmb * 0.78);
  }

  if (cmb > 0.01) {
    let bb = blackbodyTint(cmb);
    let wave = 0.90 + 0.10 * sin(in.uv.x * 16.0 + t * 0.7) * cos(in.uv.y * 12.0 - t * 0.5);
    let fireball = bb * (0.28 + 0.82 * radial) * wave;
    col = mix(col, fireball, clamp(cmb * 1.15, 0.0, 0.95));
  }

  col += uFrame.tint.rgb * (uFrame.tint.a * exp(-r2 * 28.0));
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
@group(0) @binding(0) var<uniform> uFrame : FrameU;
@group(0) @binding(1) var<storage, read> data : array<f32>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) local : vec2<f32>,
  @location(1) color : vec3<f32>,
  @location(2) alpha : f32,
};

@vertex
fn vs_main(@builtin(vertex_index) vid : u32, @builtin(instance_index) iid : u32) -> VOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0)
  );
  let q = quad[vid];
  let mode = u32(round(uFrame.cosmo.y));
  let boxScale = uFrame.cosmo.w;
  var p = vec3<f32>(0.0);
  var col = vec3<f32>(0.7, 0.85, 1.0);
  var size = 0.14;
  var alpha = 0.72;

  if (mode == 0u) {
    let o = iid * 16u;
    let halfB = boxScale * 0.5;
    p = (vec3<f32>(data[o], data[o + 1u], data[o + 2u]) - vec3<f32>(halfB)) * (14.0 / max(1.0, boxScale));
    let cmb = clamp(uFrame.cosmo.x, 0.0, 1.0);
    let dens = clamp(data[o + 3u] * 0.85 + length(vec3<f32>(data[o + 4u], data[o + 5u], data[o + 6u])) * 0.15, 0.1, 2.5);
    let coolCol = mix(vec3<f32>(0.24, 0.45, 1.0), vec3<f32>(0.96, 0.78, 0.55), clamp(dens * 0.48, 0.0, 1.0));
    let hotCol = mix(vec3<f32>(1.0, 0.36, 0.12), vec3<f32>(1.0, 0.92, 0.70), cmb);
    col = mix(coolCol, hotCol, cmb * 0.85);
    size = mix(0.11, 0.24, clamp(dens * 0.35 + cmb * 0.4, 0.0, 1.0));
    alpha = mix(0.32, 0.75, clamp(dens * 0.45, 0.0, 1.0));
  } else if (mode == 1u) {
    let o = iid * 8u;
    let pop = data[o + 7u];
    if (pop < 0.0) {
      var hide : VOut;
      hide.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0);
      hide.local = q;
      hide.color = vec3<f32>(0.0);
      hide.alpha = 0.0;
      return hide;
    }
    p = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
    if (iid == 0u) {
      col = vec3<f32>(1.0, 0.85, 0.58);
      size = 0.52;
      alpha = 1.0;
    } else if (pop < 0.30) {
      col = mix(vec3<f32>(1.0, 0.72, 0.38), vec3<f32>(1.0, 0.90, 0.68), pop / 0.30);
      size = 0.11;
      alpha = 0.68;
    } else if (pop > 0.78) {
      col = vec3<f32>(1.0, 0.42, 0.72);
      size = 0.18;
      alpha = 0.82;
    } else {
      col = mix(vec3<f32>(0.90, 0.92, 1.0), vec3<f32>(0.48, 0.76, 1.0), (pop - 0.30) / 0.48);
      size = 0.095;
      alpha = 0.60;
    }
  } else if (mode == 2u) {
    let o = iid * 16u;
    p = vec3<f32>(data[o], data[o + 1u], data[o + 2u]);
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
    size = mix(0.08, 0.20, clamp(data[o + 3u] * 0.28, 0.0, 1.0));
    alpha = 0.58 * clamp(uFrame.tint.a, 0.05, 1.0);
  } else {
    let offset = u32(round(uFrame.starLight.w));
    let o = (iid + offset) * 16u;
    p = vec3<f32>(data[o] + data[o + 4u], data[o + 1u] + data[o + 5u], data[o + 2u] + data[o + 6u]) * boxScale;
    col = vec3<f32>(0.70, 0.66, 0.62);
    size = 0.06;
    alpha = 0.72;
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
  if (r2 > 1.0) { discard; }
  let falloff = exp(-r2 * 4.2);
  return vec4<f32>(in.color * falloff * in.alpha, falloff * in.alpha);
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
  sphMeta : vec4<f32>, // (bodyInstIdx, mapW, mapH, seaLevelNorm)
};
struct SphereInst {
  posR : vec4<f32>,
  c0Kind : vec4<f32>,
  c1Atm : vec4<f32>,
  extra : vec4<f32>, // (coolingProgress, selected, emissive, hasOcean)
  aux : vec4<f32>,   // (seed, 0, 0, 0)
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

@vertex
fn vs_main(@location(0) vPos : vec3<f32>, @builtin(instance_index) iid : u32) -> VOut {
  let inst = insts[iid];
  let wp = inst.posR.xyz + vPos * inst.posR.w;
  var o : VOut;
  o.pos = uFrame.vp * vec4<f32>(wp, 1.0);
  o.wPos = wp;
  o.nObj = normalize(vPos);
  o.idx = iid;
  return o;
}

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

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  let inst = insts[in.idx];
  let n = normalize(in.nObj);
  let vDir = normalize(uFrame.eye.xyz - in.wPos);
  let lDir = normalize(uFrame.starLight.xyz - in.wPos);
  let kind = u32(round(inst.c0Kind.w));
  let atm = inst.c1Atm.w;
  let cool = clamp(inst.extra.x, 0.0, 1.0);
  let selected = inst.extra.y;
  let emissive = inst.extra.z;
  let seed = inst.aux.x;
  let t = uFrame.cosmo.z;

  if (kind == 0u || emissive > 0.85) {
    let gran = fbm(n * 5.2 + vec3<f32>(t * 0.25, seed, 0.0));
    let limb = pow(max(0.0, dot(n, vDir)), 0.45);
    let col = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp(gran * 0.9 + limb * 0.55, 0.0, 1.0));
    return vec4<f32>(col * (1.2 + emissive * 0.45), 1.0);
  }

  var albedo = inst.c0Kind.rgb;
  var specAmt = 0.08;
  var crackGlow = 0.0;

  let useSphMap = (i32(in.idx) == i32(round(uFrame.sphMeta.x))) && (uFrame.sphMeta.y > 1.0);
  if (useSphMap) {
    // Live ULG2 3D 5-species SPH differentiated spherical geology map!
    let mw = u32(uFrame.sphMeta.y);
    let mh = u32(uFrame.sphMeta.z);
    let seaLvl = uFrame.sphMeta.w;
    let u = fract(atan2(n.z, n.x) / 6.2831853 + 0.5);
    let v = clamp(acos(clamp(n.y, -1.0, 1.0)) / 3.14159265, 0.0, 0.999);
    let ix = min(mw - 1u, u32(u * f32(mw)));
    let iy = min(mh - 1u, u32(v * f32(mh)));
    let g = sphGeo[iy * mw + ix];
    let elev = g.x;
    let comp = clamp(g.y, 0.0, 1.0);
    let therm = clamp(g.z, 0.0, 1.0);
    let moist = clamp(g.w, 0.0, 1.0);
    if (inst.extra.w > 0.5 && elev < seaLvl) {
      let depthF = clamp(elev / max(0.05, seaLvl), 0.0, 1.0);
      albedo = mix(vec3<f32>(0.02, 0.12, 0.36), vec3<f32>(0.08, 0.38, 0.64), depthF);
      specAmt = 0.72;
    } else {
      let highland = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp(comp * 0.8 + (elev - seaLvl) * 1.4, 0.0, 1.0));
      let lush = mix(highland, vec3<f32>(0.18, 0.48, 0.24), clamp(moist * 0.65 * inst.extra.w, 0.0, 0.72));
      albedo = lush;
      if (elev > seaLvl + 0.32 || abs(n.y) > 0.80) {
        albedo = mix(albedo, vec3<f32>(0.90, 0.94, 0.99), clamp((elev - seaLvl - 0.28) * 3.0 + (abs(n.y) - 0.78) * 3.5, 0.0, 0.88));
      }
    }
    crackGlow = max(0.0, therm - 0.45) * 1.8 * (1.0 - cool * 0.65);
  } else if (kind == 2u) {
    let swirl = fbm(n * 3.8 + vec3<f32>(seed, t * 0.03, 0.0));
    let band = sin((n.y * 14.0 + swirl * 3.2)) * 0.5 + 0.5;
    albedo = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, band);
    specAmt = 0.04;
  } else {
    let elev = fbm(n * 3.6 + vec3<f32>(seed * 3.1, seed * 1.7, 0.0));
    let lat = abs(n.y);
    if (inst.extra.w > 0.5 && elev < 0.46) {
      albedo = mix(vec3<f32>(0.04, 0.16, 0.42), vec3<f32>(0.10, 0.34, 0.58), elev / 0.46);
      specAmt = 0.62;
    } else {
      albedo = mix(inst.c1Atm.rgb, inst.c0Kind.rgb, clamp((elev - 0.35) * 2.2, 0.0, 1.0));
    }
    if (lat > 0.78 && cool > 0.55) {
      albedo = mix(albedo, vec3<f32>(0.88, 0.93, 0.98), clamp((lat - 0.78) * 5.0, 0.0, 0.9));
    }
    if (cool < 0.99) {
      let crack = smoothstep(0.58, 0.72, fbm(n * 7.2 + vec3<f32>(seed, 0.0, 0.0)));
      crackGlow = crack * (1.0 - cool) * 2.0;
    }
  }

  let ndl = max(0.0, dot(n, lDir));
  let hVec = normalize(lDir + vDir);
  let spec = pow(max(0.0, dot(n, hVec)), 28.0) * specAmt * ndl;
  let fres = pow(1.0 - max(0.0, dot(n, vDir)), 3.2);
  let rimCol = mix(inst.c0Kind.rgb, vec3<f32>(0.42, 0.74, 1.0), 0.6) * fres * (atm * 0.95 + 0.12);
  let lavaCol = vec3<f32>(1.0, 0.38, 0.06) * crackGlow;
  let lit = albedo * (0.16 + 1.08 * ndl) + vec3<f32>(spec) + rimCol + lavaCol;

  let selFres = pow(1.0 - max(0.0, dot(n, vDir)), 4.6);
  let selRim = vec3<f32>(0.35, 0.92, 1.0) * selFres * selected * 0.65;
  return vec4<f32>(lit + selRim, 1.0);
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
  let edgeFade = smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.88, u);
  return vec4<f32>(rInst.colInner.rgb * band, edgeFade * 0.52);
}
`;

function buildSphereMesh(latSeg = 24, lonSeg = 36) {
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
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return {
    vertices: new Float32Array(verts),
    indices: new Uint16Array(indices),
    indexCount: indices.length
  };
}

function buildUnitBoxMesh() {
  // 24 verts (pos[3], normal[3]) for crisp flat-shaded metallic spacecraft parts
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
  const context = workshopRenderer.context;
  const format = workshopRenderer.format;

  const frameBuf = device.createBuffer({
    label: 'md-frame-uniforms',
    size: 192, // mat4 (64) + 8 x vec4 (128)
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  });

  const dummyParticleBuf = device.createBuffer({
    label: 'md-dummy-particles',
    size: 256,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  });

  const dummySphGeoBuf = device.createBuffer({
    label: 'md-dummy-sph-geo',
    size: 64,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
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
    size: MAX_RING_INSTANCES * 8 * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
  });

  const lineVertBuf = device.createBuffer({
    label: 'md-line-verts',
    size: MAX_LINE_VERTS * 7 * 4,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
  });

  const sphereMesh = buildSphereMesh(24, 36);
  const sphereVb = device.createBuffer({ size: sphereMesh.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(sphereVb, 0, sphereMesh.vertices);
  const sphereIb = device.createBuffer({ size: sphereMesh.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(sphereIb, 0, sphereMesh.indices);

  const boxMesh = buildUnitBoxMesh();
  const boxVb = device.createBuffer({ size: boxMesh.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(boxVb, 0, boxMesh.vertices);
  const boxIb = device.createBuffer({ size: boxMesh.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(boxIb, 0, boxMesh.indices);

  // Pipelines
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

  const ptMod = device.createShaderModule({ code: PARTICLE_WGSL });
  const ptPipe = device.createRenderPipeline({
    layout: 'auto',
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

  let depthTex = null;
  let depthW = 0;
  let depthH = 0;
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

  function getParticleBindGroup(buf) {
    const key = buf || dummyParticleBuf;
    let bg = ptBgCache.get(key);
    if (!bg) {
      bg = device.createBindGroup({
        layout: ptPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: frameBuf } },
          { binding: 1, resource: { buffer: key } }
        ]
      });
      ptBgCache.set(key, bg);
    }
    return bg;
  }

  function getSphereBindGroup(sphGeoBuf) {
    const key = sphGeoBuf || dummySphGeoBuf;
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
    target,
    up = [0, 1, 0],
    fovYRad = 0.85,
    cmbTempNorm = 0,
    particleMode = 0,
    particleBuffer = null,
    particleCount = 0,
    particleOffset = 0,
    boxScale = 1,
    alphaMul = 1,
    timeS = 0,
    starLightPos = [0, 0, 0],
    glowTint = [0.2, 0.45, 0.9, 0.0],
    sphMap = null,
    sphBodyInstanceIdx = -1,
    spheres = [],
    partBoxes = [],
    rings = [],
    lineVerts = null
  }) {
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    const aspect = w / h;
    const proj = mat4Perspective(fovYRad, aspect, 0.1, 400.0);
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
    f32.set([cmbTempNorm, particleMode, timeS, boxScale], 28);
    f32.set([starLightPos[0], starLightPos[1], starLightPos[2], particleOffset], 32);
    f32.set([glowTint[0], glowTint[1], glowTint[2], alphaMul], 36);
    f32.set([hasSph ? sphBodyInstanceIdx : -1, hasSph ? sphMap.width : 0, hasSph ? sphMap.height : 0, hasSph ? sphMap.seaLevelNorm : 0.45], 40);
    device.queue.writeBuffer(frameBuf, 0, f32);

    const spCount = Math.min(MAX_SPHERES, spheres.length);
    if (spCount > 0) {
      const spData = new Float32Array(spCount * SPHERE_INSTANCE_FLOATS);
      for (let i = 0; i < spCount; i += 1) {
        const s = spheres[i];
        const o = i * SPHERE_INSTANCE_FLOATS;
        spData[o + 0] = s.pos[0]; spData[o + 1] = s.pos[1]; spData[o + 2] = s.pos[2]; spData[o + 3] = s.radius;
        spData[o + 4] = s.color0[0]; spData[o + 5] = s.color0[1]; spData[o + 6] = s.color0[2]; spData[o + 7] = s.kind ?? 1;
        spData[o + 8] = s.color1[0]; spData[o + 9] = s.color1[1]; spData[o + 10] = s.color1[2]; spData[o + 11] = s.atm ?? 0.15;
        spData[o + 12] = s.cooling ?? 1.0; spData[o + 13] = s.selected ? 1.0 : 0.0; spData[o + 14] = s.emissive ?? 0.0; spData[o + 15] = s.hasOcean ? 1.0 : 0.0;
        spData[o + 16] = s.seed ?? (i + 1) * 1.37;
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
      const rData = new Float32Array(rCount * 8);
      for (let i = 0; i < rCount; i += 1) {
        const r = rings[i];
        const o = i * 8;
        rData[o + 0] = r.pos[0]; rData[o + 1] = r.pos[1]; rData[o + 2] = r.pos[2]; rData[o + 3] = r.outerRadius;
        rData[o + 4] = r.color[0]; rData[o + 5] = r.color[1]; rData[o + 6] = r.color[2]; rData[o + 7] = r.innerRatio;
      }
      device.queue.writeBuffer(ringInstBuf, 0, rData);
    }

    let lineCount = 0;
    if (lineVerts && lineVerts.length >= 14) {
      lineCount = Math.min(MAX_LINE_VERTS, Math.floor(lineVerts.length / 7));
      device.queue.writeBuffer(lineVertBuf, 0, lineVerts.subarray(0, lineCount * 7));
    }

    const colorView = context.getCurrentTexture().createView();
    const dView = ensureDepthTex(w, h).createView();
    const enc = device.createCommandEncoder({ label: 'md-space-render' });
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: colorView,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: { r: 0.01, g: 0.015, b: 0.035, a: 1 }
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

    if (spCount > 0) {
      pass.setPipeline(spPipe);
      pass.setBindGroup(0, getSphereBindGroup(hasSph ? sphMap.buffer : dummySphGeoBuf));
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

    if (particleBuffer && particleCount > 0) {
      pass.setPipeline(ptPipe);
      pass.setBindGroup(0, getParticleBindGroup(particleBuffer));
      pass.draw(6, particleCount);
    }

    pass.end();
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
    for (const b of [frameBuf, dummyParticleBuf, dummySphGeoBuf, sphereInstBuf, boxInstBuf, ringInstBuf, lineVertBuf, sphereVb, sphereIb, boxVb, boxIb]) {
      try { b.destroy(); } catch { /* ignore */ }
    }
    try { workshopRenderer.dispose(); } catch { /* ignore */ }
  }

  return Object.freeze({
    context,
    format,
    workshopRenderer,
    renderSpaceScene,
    renderWorkshopScene,
    dispose
  });
}
