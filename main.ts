import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { createSolver } from './solver.mjs';

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const { findFirst, improve } = createSolver();
const entries = [];

function writeSolution(path: string, solution: number[]) {
  writeFileSync(path, solution.map(moveName).join(' ') + '\n', 'utf8');
}

for (let number = 1; number <= 10; number++) {
  const id = 'i' + String(number).padStart(3, '0');
  const facelets = readFileSync(join(input, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (!cube) throw new Error(`Invalid facelet string for ${id}`);
  const solution = findFirst(cube);
  if (!solution || !cube.clone().apply(solution).isSolved()) throw new Error(`No verified solution for ${id}`);
  const directory = join(output, id);
  mkdirSync(directory, { recursive: true });
  const path = join(directory, 'solution.txt');
  writeSolution(path, solution);
  entries.push({ cube, solution, path });
}

for (const { cube, solution, path } of entries) {
  const shorter = improve(cube, solution);
  if (shorter.length < solution.length && cube.clone().apply(shorter).isSolved()) {
    writeSolution(path, shorter);
  }
}
