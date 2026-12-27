import * as THREE from 'three';

export const WORDS = [
  'higanbana', 'hana', 'yume', 'inochi', 'aka', 'kaze', 'tsuki', 'aki', 'kioku', 'eien',
  'saikai', 'tamashii', 'omoide', 'honoo', 'tenjou', 'kokoro', 'namida', 'hoshi', 'yoru', 'sora',
  'ai', 'wakare', 'inori', 'hikari', 'jounetsu', 'negai', 'kisetsu', 'manjushage',
];
export const POEM = ['aki no hi', 'higan no kaze', 'tsuki no hikari', 'omoide', 'mata aou', 'sayonara'];
const FONT = '700 130px Baskerville, "Hoefler Text", "Times New Roman", serif';
const WIDTH = 2048;
const LINE = 128;

export function wordAtlas(renderer, list) {
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = FONT;
  const spots = [];
  let row = 0;
  let x = 0;
  for (const word of list) {
    const width = Math.ceil(measure.measureText(word).width) + 28;
    if (x > 0 && x + width > WIDTH) {
      row++;
      x = 0;
    }
    spots.push({ word, row, x, width });
    x += width;
  }

  const lines = row + 1;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = LINE * lines;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.textBaseline = 'alphabetic';
  c.font = FONT;
  const entries = spots.map(({ word, row, x, width }) => {
    c.fillText(word, x + 14, row * LINE + 97);
    return { rect: [x / WIDTH, row / lines, width / WIDTH, 1 / lines], aspect: width / LINE };
  });

  const atlas = new THREE.CanvasTexture(canvas);
  atlas.flipY = false;
  atlas.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return { atlas, entries };
}
