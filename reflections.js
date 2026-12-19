import * as THREE from 'https://esm.sh/three@0.187.0';

// Soft window reflections shared by glass and liquids. Keep the rest of the machine lighting unchanged.
function reflectionMap() {
  const width = 256, height = 128;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const reflection = Math.exp(-(((y - 82) / 22) ** 4)) *
        (Math.exp(-(((x - 130) / 10) ** 4)) + 0.6 * Math.exp(-(((x - 48) / 16) ** 4)));
      const light = 5 + 230 * reflection + 115 * Math.exp(-(((x - 192) / 5) ** 4) - ((y - 74) / 26) ** 2);
      const i = (y * width + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = light;
      pixels[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, width, height);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  return map;
}

export const reflections = reflectionMap();
