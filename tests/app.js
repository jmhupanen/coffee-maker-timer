import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

// Each test file gets its own process and a fresh instance of the app.
export async function launch(t) {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const { window } = new JSDOM(html, { url: 'http://localhost/' });
  globalThis.window = window;
  globalThis.document = window.document;
  Object.defineProperty(globalThis, 'localStorage', { value: window.localStorage, configurable: true });
  t.after(() => window.close());

  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  t.mock.method(performance, 'now', () => Date.now());

  const decoded = Promise.withResolvers();
  const warmup = 'sounds/moccamaster-warmup.mp3';
  const heaters = [];
  const drips = [];
  const recording = 'sounds/coffee-hum.mp3';
  const notes = [];
  function source(list) {
    const node = { connect(node) { this.destination = node; }, frequency: {}, start: t.mock.fn(), stop: t.mock.fn() };
    list?.push(node);
    return node;
  }
  t.mock.method(globalThis, 'fetch', async url => new Response(url));
  window.AudioContext = class {
    get currentTime() { return Date.now() / 1000; }
    suspend() {}
    resume() {}
    async decodeAudioData(bytes) {
      const url = new TextDecoder().decode(bytes);
      const success = await decoded.promise;
      if (!success && url === recording) throw new Error('Invalid MP3');
      return url;
    }
    createBufferSource() {
      const node = source();
      node.playbackRate = { value: 1 };
      node.start = t.mock.fn(() => {
        if (node.buffer === recording) drips.push(node);
        if (node.buffer === warmup) heaters.push(node);
      });
      return node;
    }
    createOscillator() { return source(notes); }
    createGain() {
      return {
        connect(node) { this.destination = node; }, disconnect() {},
        gain: {
          setValueAtTime() {}, cancelScheduledValues() {}, exponentialRampToValueAtTime() {},
          setTargetAtTime: t.mock.fn(), linearRampToValueAtTime: t.mock.fn(),
        },
      };
    }
  };

  // Keep the production UI and animation, substituting only the WebGL scene
  // and resolving the CDN import to the same Three.js version installed locally.
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === './scene.js') return next(new URL('./scene.js', import.meta.url).href);
      if (specifier === 'https://esm.sh/three@0.187.0') return next('three');
      return next(specifier);
    },
  });
  try {
    await import('../main.js');
  } finally {
    hooks.deregister();
  }

  return {
    element: id => document.getElementById(id),
    heaters, drips, notes,
    async finishAudio(success = true) {
      decoded.resolve(success);
      await setImmediate(); // Drain the decode and playback promise callbacks.
    },
  };
}
