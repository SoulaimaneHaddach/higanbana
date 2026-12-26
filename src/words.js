import * as THREE from 'three';

const WORDS = [
  'higanbana', 'hana', 'yume', 'inochi', 'aka', 'kaze', 'tsuki', 'aki', 'kioku', 'eien',
  'saikai', 'tamashii', 'omoide', 'honoo', 'tenjou', 'kokoro', 'namida', 'hoshi', 'yoru', 'sora',
  'ai', 'wakare', 'inori', 'hikari', 'jounetsu', 'negai', 'kisetsu', 'manjushage',
];
const WIDTH = 2048;
const LINE = 128;
const LINES = 8;

export function wordAtlas(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = LINE * LINES;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.textBaseline = 'alphabetic';
  c.font = '700 130px Baskerville, "Hoefler Text", "Times New Roman", serif';

  let x = 0;
  let line = 0;
  const words = WORDS.map((word) => {
    const width = Math.ceil(c.measureText(word).width) + 28;
    if (x + width > WIDTH) {
      x = 0;
      line++;
    }
    c.fillText(word, x + 14, line * LINE + 97);
    const rect = [x / WIDTH, line / LINES, width / WIDTH, 1 / LINES];
    x += width;
    return { rect, aspect: width / LINE };
  });

  const atlas = new THREE.CanvasTexture(canvas);
  atlas.flipY = false;
  atlas.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return { atlas, words };
}
