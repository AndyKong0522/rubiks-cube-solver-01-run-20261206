import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { createSolver } from './solver.mjs';

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const solve = createSolver();
for (let number = 1; number <= 10; number++) {
  const id = 'i' + String(number).padStart(3, '0');
  const facelets = readFileSync(join(input, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (!cube) throw new Error(`Invalid facelet string for ${id}`);
  const solution = solve(cube);
  if (!solution || !cube.clone().apply(solution).isSolved()) throw new Error(`No verified solution for ${id}`);
  const directory = join(output, id);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'solution.txt'), solution.map(moveName).join(' ') + '\n', 'utf8');
}
