export function showWebGpuFallback(message, title = 'WebGPU required') {
  document.getElementById('startup')?.remove();
  const div = document.createElement('div');
  div.role = 'alert';
  div.className = 'webgpu-fallback';
  const box = document.createElement('div');
  const h1 = document.createElement('h1');
  h1.textContent = title;
  const p = document.createElement('p');
  p.textContent = message;
  const retry = document.createElement('button');
  retry.className = 'btn primary';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => window.location.reload());
  box.append(h1, p, retry);
  div.append(box);
  document.body.append(div);
  retry.focus();
}

export async function requestGraphicsDevice() {
  if (!navigator.gpu) {
    showWebGpuFallback('Manifest Destiny runs real-time ULG2 WebGPU astrophysics & Workshop shaders. Please use a WebGPU-capable browser.');
    return null;
  }

  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) {
      showWebGpuFallback('No compatible WebGPU adapter was found on this device.');
      return null;
    }
    return await adapter.requestDevice();
  } catch (err) {
    showWebGpuFallback(`WebGPU initialization failed: ${err?.message || err}`);
    return null;
  }
}
