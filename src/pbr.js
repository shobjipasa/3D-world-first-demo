// Scanned PBR surfaces (Poly Haven, CC0) prepared in Blender: 2k albedo, 1k GL normal + roughness.
// One GPU texture per file; Batch UVs are 3 m per unit, so repeat = 3 / the scan's real size.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const lin = (v) => Math.pow(v / 255, 2.2);
// [Poly Haven id, real tile size m, mean sRGB of the albedo (measured) for calibrated tints]
const SETS = {
  plaster: ['painted_plaster_wall', 2, [171, 163, 160]],
  brick: ['red_brick', 1.4, [142, 103, 80]],
  concrete: ['rough_concrete', 1.23, [184, 181, 156]],
  asphalt: ['asphalt_02', 3, [90, 90, 85]],
  paving: ['concrete_pavement_03', 2.1, [140, 130, 120]],
  terrazzo: ['terrazzo_tiles', 2, [137, 109, 87]],
  wood: ['wood_table_001', 1.5, [62, 25, 10]],
  grass: ['leafy_grass', 2, [151, 131, 89]],
  dirt: ['grass_path_2', 1, [141, 129, 99]],
};
const cache = new Map();
function tex(file, rep, srgb) {
  if (!cache.has(file)) {
    const t = loader.load('tex/' + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(rep, rep);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(file, t);
  }
  return cache.get(file);
}

// Material params for a scanned set, tinted so its mean albedo lands on `target` (sRGB 0-255).
export function pbr(set, target, { rough = 1, normal = 1 } = {}) {
  const [id, size, mean] = SETS[set], rep = 3 / size;
  return {
    map: tex(`${id}_Diffuse_2k.jpg`, rep, true),
    normalMap: tex(`${id}_nor_gl_1k.jpg`, rep, false),
    roughnessMap: tex(`${id}_Rough_1k.jpg`, rep, false),
    roughness: rough, normalScale: new THREE.Vector2(normal, normal),
    color: new THREE.Color().setRGB(...target.map((t, i) => lin(t) / lin(mean[i])), THREE.LinearSRGBColorSpace),
  };
}

const NOISE = /* glsl */`
varying vec3 vWPos;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return 0.5 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.2 * vn(p * 4.01 + 3.7); }
`;

// Weathering in the albedo: large-scale variation that hides tiling, and (walls) rain streaks that
// run down from every slab/chajja line plus splash-back dirt along the plinth. extra: GLSL run after it.
export function weather(mat, { grime = 0, macro = 1, detile = 0, extra = '', decl = '', uniforms = {} } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp4 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4;
      #endif
      vWPos = (modelMatrix * wp4).xyz;`);
    sh.fragmentShader = NOISE + decl +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 mp = vec2(vWPos.x + 0.6 * vWPos.z, vWPos.y - 0.45 * vWPos.z);
        #ifdef USE_MAP
          // second, rotated and scaled sample of the albedo, faded in by noise: hides the tile grid from the air
          vec2 ruv = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.37 + vec2(0.31, 0.17);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(map, ruv).rgb, ${detile.toFixed(2)} * smoothstep(0.25, 0.75, vn(mp * 0.09)));
        #endif
        diffuseColor.rgb *= mix(1.0, mix(0.84, 1.08, fbm(mp * 0.11)) * mix(0.95, 1.04, vn(mp * 0.7)), ${macro.toFixed(2)});
        float below = (1.0 - fract((vWPos.y - 0.45) / 3.6)) * 3.6;   // metres under the next slab line
        float streak = smoothstep(0.3, 0.85, vn(vec2((vWPos.x + vWPos.z) * 2.6, vWPos.y * 0.35)));
        float g = exp(-below / 1.5) * streak * 0.6 + (1.0 - smoothstep(0.0, 1.2, vWPos.y)) * 0.55;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.58, 0.53), clamp(g, 0.0, 0.7) * ${grime.toFixed(2)});
        ${extra}
      }`);
  };
  mat.customProgramCacheKey = () => `weather${grime}${macro}${detile}${extra.length}`;
  return mat;
}
