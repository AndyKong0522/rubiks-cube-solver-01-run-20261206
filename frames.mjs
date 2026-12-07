import { Cube, FACES } from './cube.mjs';

// Each face supplies its outward normal, screen right and screen down.
const x = [1, 0, 0], y = [0, 1, 0], z = [0, 0, 1];
const nx = [-1, 0, 0], ny = [0, -1, 0], nz = [0, 0, -1];
const frames = [[y, x, z], [x, nz, ny], [z, x, ny], [ny, x, nz], [nx, z, ny], [nz, nx, ny]];
const cycle = ([a, b, c]) => [c, a, b];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const faceAfterCycle = frames.map(([normal]) => frames.findIndex(([axis]) => dot(axis, cycle(normal)) === 1));
const stickerAfterCycle = new Uint8Array(54);
for (let f = 0; f < 6; f++) {
  const [normal, right, down] = frames[f];
  const target = faceAfterCycle[f];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const position = cycle(normal.map((value, i) => value + (col - 1) * right[i] + (row - 1) * down[i]));
      const targetRow = 1 + dot(position, frames[target][2]);
      const targetCol = 1 + dot(position, frames[target][1]);
      stickerAfterCycle[9 * f + 3 * row + col] = 9 * target + 3 * targetRow + targetCol;
    }
  }
}

function cycleCube(cube) {
  const original = cube.toFacelets();
  const rotated = new Array(54);
  for (let i = 0; i < 54; i++) {
    rotated[stickerAfterCycle[i]] = FACES[faceAfterCycle[FACES.indexOf(original[i])]];
  }
  return Cube.fromFacelets(rotated.join(''));
}

export function invert(cube) {
  const inverse = new Cube();
  for (let i = 0; i < 8; i++) {
    inverse.cp[cube.cp[i]] = i;
    inverse.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inverse.ep[cube.ep[i]] = i;
    inverse.eo[cube.ep[i]] = cube.eo[i];
  }
  return inverse;
}

export const inverseMove = move => move + 2 - 2 * (move % 3);

export function cubeViews(cube) {
  const views = [];
  let state = cube;
  let names = [0, 1, 2, 3, 4, 5];
  for (let axis = 0; axis < 3; axis++) {
    const namesForAxis = names;
    const mapMove = move => namesForAxis[Math.floor(move / 3)] * 3 + move % 3;
    views.push({ state, restore: moves => moves.map(mapMove) });
    views.push({ state: invert(state), restore: moves => moves.map(mapMove).reverse().map(inverseMove) });
    if (axis === 2) break;
    state = cycleCube(state);
    names = names.map((_, f) => names[faceAfterCycle.indexOf(f)]);
  }
  return views;
}
