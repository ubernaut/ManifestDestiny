import { defineConfig } from 'vite';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const ulg2Root = process.env.ULG2_ROOT || '/home/cos/.cache/ulg-worktrees/ulg2-manifest-destiny';
const peercomputeRoot = process.env.PEERCOMPUTE_ROOT || '/home/cos/projects/peercompute';
const peercomputePkgRoot = join(peercomputeRoot, 'peercompute/src/peercompute');

const UNUSED_INFERENCE_VIRTUAL_ID = '\0md-unused-peercompute-inference';

function excludeUnusedPeerComputeInference() {
  return {
    name: 'md-exclude-unused-peercompute-inference',
    enforce: 'pre',
    resolveId(source, importer) {
      if (
        source.includes('@huggingface/transformers')
        || source.includes('onnxruntime-web')
        || source.includes('peercompute-diffusion-ort')
        || source.includes('@wllama/')
        || source.includes('@kaminos/webgpu-inference-kit')
        || source === 'bun-webgpu'
        || source.endsWith('/runtime/bun_webgpu.ts')
        || source.endsWith('/runtime/bun_webgpu.js')
        || (
          importer && importer.includes('/peercompute/') && !importer.includes('/networkManager/')
          && (
            source.includes('/inference/')
            || source.startsWith('../inference/')
            || source.startsWith('./inference/')
            || source.includes('sf3d')
            || source.includes('ModelInferenceService')
          )
        )
      ) {
        return UNUSED_INFERENCE_VIRTUAL_ID;
      }
      return null;
    },
    load(id) {
      if (id !== UNUSED_INFERENCE_VIRTUAL_ID) return null;
      return `
        export class ModelInferenceService {
          constructor() { throw new Error('ModelInferenceService is not bundled in Manifest Destiny.'); }
        }
        export class ResidentModelAdmission {
          constructor() { throw new Error('ResidentModelAdmission is not bundled in Manifest Destiny.'); }
        }
        export const diffusionRuntimeDefinition = null;
        export const ggufRuntimeDefinition = null;
        export const meshRuntimeDefinition = null;
        export const sf3dRuntimeDefinition = null;
        export const speechRuntimeDefinition = null;
        export const env = {};
        export const InferenceSession = null;
        export const Tensor = null;
        export async function ensureBunWebGpuInitialized() {}
        export default {};
      `;
    }
  };
}

function emitCompanionWasmForMjsAssets() {
  const generatedDir = resolve(ulg2Root, 'ulg-core/generated');
  return {
    name: 'md-emit-companion-wasm',
    generateBundle(_options, bundle) {
      const emittedWasm = new Set();
      for (const [fileName, item] of Object.entries(bundle)) {
        if (!fileName.endsWith('.mjs') || item.type !== 'asset') continue;
        const src = typeof item.source === 'string'
          ? item.source
          : Buffer.from(item.source).toString('utf8');
        for (const match of src.matchAll(/\bnew\s+URL\s*\(\s*(['"`])([^'"`]+\.wasm)\1\s*,\s*import\.meta\.url\s*\)/g)) {
          const wasmName = match[2];
          if (wasmName.includes('/') || wasmName.includes('..')) continue;
          const outPath = `${dirname(fileName)}/${wasmName}`;
          if (emittedWasm.has(outPath)) continue;
          const wasmSrcPath = resolve(generatedDir, wasmName);
          if (existsSync(wasmSrcPath)) {
            emittedWasm.add(outPath);
            this.emitFile({
              type: 'asset',
              fileName: outPath,
              source: readFileSync(wasmSrcPath)
            });
          }
        }
      }
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [excludeUnusedPeerComputeInference(), emitCompanionWasmForMjsAssets()],
  resolve: {
    alias: [
      { find: 'peercompute/core', replacement: join(peercomputePkgRoot, 'core.js') },
      { find: '../../../peercompute/peercompute/src/peercompute/core.js', replacement: join(peercomputePkgRoot, 'core.js') },
      { find: '@peercompute-root', replacement: peercomputeRoot },
      { find: '@peercompute', replacement: peercomputePkgRoot },
      { find: '@ulg-core', replacement: join(ulg2Root, 'ulg-core') },
      { find: '@ulg-view', replacement: join(ulg2Root, 'ulg-view') },
      { find: '@ulg-gpu-abi', replacement: join(ulg2Root, 'ulg-gpu-abi') },
      { find: '@ulg', replacement: ulg2Root }
    ],
    dedupe: ['three']
  },
  server: {
    host: '127.0.0.1',
    port: 5189,
    strictPort: true,
    fs: {
      allow: [repoRoot, ulg2Root, peercomputeRoot]
    },
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless'
    }
  },
  preview: {
    host: '127.0.0.1',
    port: 4189,
    strictPort: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless'
    }
  },
  worker: {
    format: 'es',
    plugins: () => [excludeUnusedPeerComputeInference()]
  },
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    target: 'esnext',
    modulePreload: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-peercompute', test: /peercompute|libp2p|@chainsafe|@multiformats|@libp2p|yjs|it-|uint8arrays/, priority: 20 },
            { name: 'vendor-three', test: /[\\/]three[\\/]/, priority: 15 },
            { name: 'vendor-ulg2', test: /ulg2-manifest-destiny/, priority: 10 }
          ]
        }
      }
    }
  }
});
