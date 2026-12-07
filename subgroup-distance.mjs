import { FACES } from './cube.mjs';

const TWISTS = 2187;
const FLIPS = 2048;
const SLICES = 495;
const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const SYMMETRIES = 8;

// Reflect independently across any coordinate plane through the cube's center.
// These reflections preserve the U/D axis and the first sticker in the edge orientation convention.
function positionMaps(names) {
  const pieces = names.map(name => Array.from(name, letter => FACES.indexOf(letter)));
  const mask = faces => faces.reduce((result, face) => result | (1 << face), 0);
  const masks = pieces.map(mask);
  return Array.from({ length: SYMMETRIES }, (_, sym) => pieces.map(faces => {
    const reflected = faces.map(face => (sym & (1 << (face % 3))) ? (face + 3) % 6 : face);
    return masks.indexOf(mask(reflected));
  }));
}

function orientationMaps(base, positions) {
  const length = positions[0].length;
  const count = base ** (length - 1);
  const output = new Uint16Array(count * SYMMETRIES);
  const digits = new Uint8Array(length);
  for (let state = 0; state < count; state++) {
    let rest = state;
    let sum = 0;
    for (let i = length - 2; i >= 0; i--) {
      digits[i] = rest % base;
      sum += digits[i];
      rest = Math.floor(rest / base);
    }
    digits[length - 1] = (base - sum % base) % base;
    for (let sym = 0; sym < SYMMETRIES; sym++) {
      const reflected = ((sym ^ (sym >>> 1) ^ (sym >>> 2)) & 1) !== 0;
      let target = 0;
      for (let i = 0; i < length - 1; i++) {
        const digit = digits[positions[sym][i]];
        target = target * base + (reflected && digit !== 0 ? base - digit : digit);
      }
      output[state * SYMMETRIES + sym] = target;
    }
  }
  return output;
}

function sliceMaps(index, positions) {
  const output = new Uint16Array(SLICES * SYMMETRIES);
  for (let mask = 1; mask < index.length; mask++) {
    const state = index[mask];
    if (!state && mask !== 0xf00) continue;
    for (let sym = 0; sym < SYMMETRIES; sym++) {
      let target = 0;
      for (let i = 0; i < 12; i++) target |= ((mask >>> positions[sym][i]) & 1) << i;
      output[state * SYMMETRIES + sym] = index[target];
    }
  }
  return output;
}

export function buildSubgroupDistance(twists, flips, slices, sliceIndex) {
  const edgeMaps = positionMaps(EDGES);
  const twistMap = orientationMaps(3, positionMaps(CORNERS));
  const flipMap = orientationMaps(2, edgeMaps);
  const sliceMap = sliceMaps(sliceIndex, edgeMaps);
  const fold = new Uint32Array(FLIPS * SLICES);
  const representatives = [];
  const stabilizer = [];
  const canonicalTwist = new Uint16Array(256 * TWISTS);
  const seenMasks = new Uint8Array(256);

  // Keep the least (flip, slice) in each orbit, recording which reflection reached it.
  // For a pair fixed by multiple reflections, fold the twist under those reflections too.
  for (let state = 0; state < fold.length; state++) {
    const flip = Math.floor(state / SLICES) * SYMMETRIES;
    const slice = state % SLICES * SYMMETRIES;
    let lowest = state;
    let transform = 0;
    let mask = 0;
    for (let sym = 0; sym < SYMMETRIES; sym++) {
      const target = flipMap[flip + sym] * SLICES + sliceMap[slice + sym];
      if (target < lowest) {
        lowest = target;
        transform = sym;
      }
      if (target === state) mask |= 1 << sym;
    }
    if (lowest !== state) {
      fold[state] = fold[lowest] | transform;
      continue;
    }
    fold[state] = representatives.length * 16 + (mask === 1 ? 0 : 8);
    representatives.push(state);
    stabilizer.push(mask * TWISTS);
    if (!seenMasks[mask]) {
      seenMasks[mask] = 1;
      for (let t = 0; t < TWISTS; t++) {
        let best = t;
        for (let sym = 1; sym < SYMMETRIES; sym++) {
          if (mask & (1 << sym)) best = Math.min(best, twistMap[t * SYMMETRIES + sym]);
        }
        canonicalTwist[mask * TWISTS + t] = best;
      }
    }
  }

  function address(code, twist) {
    const orbit = code >>> 4;
    const normalized = twistMap[twist * SYMMETRIES + (code & 7)];
    const canonical = (code & 8) ? canonicalTwist[stabilizer[orbit] + normalized] : normalized;
    return orbit * TWISTS + canonical;
  }

  const transitions = new Uint32Array(representatives.length * 18);
  for (let orbit = 0; orbit < representatives.length; orbit++) {
    const state = representatives[orbit];
    const f = Math.floor(state / SLICES) * 18;
    const s = (state % SLICES) * 18;
    for (let m = 0; m < 18; m++) transitions[orbit * 18 + m] = fold[flips[f + m] * SLICES + slices[s + m]];
  }

  // Each two-bit entry records membership in the radius-six, seven or eight ball.
  const cells = new Uint8Array(Math.ceil(representatives.length * TWISTS / 4));
  cells[0] = 1;
  const blockSize = 1 << 18;
  const blocks = [new Uint32Array(blockSize)];
  let head = 0;
  let tail = 1;
  for (let radius = 1; radius <= 8; radius++) {
    const stop = tail;
    const stamp = Math.max(1, radius - 5);
    for (; head < stop; head++) {
      const state = blocks[Math.floor(head / blockSize)][head % blockSize];
      const orbit = Math.floor(state / TWISTS) * 18;
      const t = (state % TWISTS) * 18;
      for (let m = 0; m < 18; m++) {
        const target = address(transitions[orbit + m], twists[t + m]);
        const slot = target >>> 2;
        const shift = (target & 3) * 2;
        if ((cells[slot] >>> shift) & 3) continue;
        cells[slot] |= stamp << shift;
        if (radius < 8) {
          if (tail % blockSize === 0) blocks.push(new Uint32Array(blockSize));
          blocks[Math.floor(tail / blockSize)][tail % blockSize] = target;
          tail++;
        }
      }
    }
  }

  return function outsideBall(twist, flip, slice, remaining) {
    const state = address(fold[flip * SLICES + slice], twist);
    const stamp = (cells[state >>> 2] >>> ((state & 3) * 2)) & 3;
    return stamp === 0 || stamp > remaining - 5;
  };
}
