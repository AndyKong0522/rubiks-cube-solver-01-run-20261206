import { Cube } from './cube.mjs';

const full = Array.from({ length: 18 }, (_, i) => i);
const phaseTwo = full.filter(m => m < 3 || (m >= 9 && m < 12) || m % 3 === 1);
const turns = full.map(m => new Cube().turn(m));
const face = full.map(m => Math.floor(m / 3));
const isPhaseTwo = full.map(m => phaseTwo.includes(m));
const factorial = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const bits = new Uint8Array(4096);
for (let i = 1; i < bits.length; i++) bits[i] = bits[i >>> 1] + (i & 1);

function neighbors(moves) {
  return Array.from({ length: 7 }, (_, last) => Uint8Array.from(
    moves.keys()).filter(i => face[moves[i]] !== last && (last === 6 || face[moves[i]] !== last - 3)));
}

const neighborsOne = neighbors(full);
const neighborsTwo = neighbors(phaseTwo);

function orientation(positions, base) {
  let rank = 0;
  for (let i = 0; i < positions.length - 1; i++) rank = rank * base + positions[i];
  return rank;
}

function orientationTable(base, length, permutation, delta) {
  const count = base ** (length - 1);
  const table = new Uint16Array(count * 18);
  const positions = new Uint8Array(length);
  for (let state = 0; state < count; state++) {
    let rest = state;
    let total = 0;
    for (let i = length - 2; i >= 0; i--) {
      positions[i] = rest % base;
      total += positions[i];
      rest = Math.floor(rest / base);
    }
    positions[length - 1] = (base - total % base) % base;
    for (let m = 0; m < 18; m++) {
      const turn = turns[m];
      let rank = 0;
      for (let i = 0; i < length - 1; i++) {
        rank = rank * base + (positions[turn[permutation][i]] + turn[delta][i]) % base;
      }
      table[state * 18 + m] = rank;
    }
  }
  return table;
}

function occupancyTable(length, offset, solvedMask, moves) {
  const masks = [solvedMask];
  for (let mask = 0; mask < 1 << length; mask++) {
    if (bits[mask] === bits[solvedMask] && mask !== solvedMask) masks.push(mask);
  }
  const index = new Uint16Array(1 << length);
  masks.forEach((mask, i) => { index[mask] = i; });
  const table = new Uint16Array(masks.length * moves.length);
  for (let state = 0; state < masks.length; state++) {
    for (let m = 0; m < moves.length; m++) {
      const permutation = turns[moves[m]].ep;
      let target = 0;
      for (let i = 0; i < length; i++) {
        target |= ((masks[state] >>> (permutation[offset + i] - offset)) & 1) << i;
      }
      table[state * moves.length + m] = index[target];
    }
  }
  return { index, table };
}

function permutationRank(positions, length, offset) {
  let seen = 0;
  let rank = 0;
  for (let i = 0; i < length; i++) {
    const piece = positions[offset + i] - offset;
    const bit = 1 << piece;
    rank = rank * (length - i) + piece - bits[seen & (bit - 1)];
    seen |= bit;
  }
  return rank;
}

function permutationTable(length, offset, permutation) {
  const stride = phaseTwo.length;
  const table = new Uint16Array(factorial[length] * stride);
  const positions = new Uint8Array(length + offset);
  const target = new Uint8Array(length + offset);
  for (let state = 0; state < factorial[length]; state++) {
    const unused = Array.from({ length }, (_, i) => i + offset);
    let rest = state;
    for (let i = 0; i < length; i++) {
      const unit = factorial[length - i - 1];
      positions[offset + i] = unused.splice(Math.floor(rest / unit), 1)[0];
      rest %= unit;
    }
    for (let m = 0; m < stride; m++) {
      const turn = turns[phaseTwo[m]][permutation];
      for (let i = offset; i < offset + length; i++) target[i] = positions[turn[i]];
      table[state * stride + m] = permutationRank(target, length, offset);
    }
  }
  return table;
}

// Distances on a pair of coordinates are admissible because each move changes both together.
function distances(left, right, stride) {
  const width = right.length / stride;
  const size = left.length / stride * width;
  const distance = new Uint8Array(size).fill(255);
  const queue = new Uint32Array(size);
  distance[0] = 0;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const state = queue[head];
    const x = Math.floor(state / width) * stride;
    const y = (state % width) * stride;
    const steps = distance[state] + 1;
    for (let m = 0; m < stride; m++) {
      const target = left[x + m] * width + right[y + m];
      if (distance[target] !== 255) continue;
      distance[target] = steps;
      queue[tail++] = target;
    }
  }
  return distance;
}

function shorten(moves) {
  const result = [];
  for (const move of moves) {
    const previous = result.at(-1);
    if (face[previous] !== face[move]) {
      result.push(move);
      continue;
    }
    result.pop();
    const power = (previous % 3 + move % 3 + 2) % 4;
    if (power) result.push(face[move] * 3 + power - 1);
  }
  return result;
}

export function createSolver() {
  const twists = orientationTable(3, 8, 'cp', 'co');
  const flips = orientationTable(2, 12, 'ep', 'eo');
  const { index: sliceIndex, table: slices } = occupancyTable(12, 0, 0xf00, full);
  const corners = permutationTable(8, 0, 'cp');
  const edges = permutationTable(8, 0, 'ep');
  const middle = permutationTable(4, 8, 'ep');
  const twistSlice = distances(twists, slices, 18);
  const flipSlice = distances(flips, slices, 18);
  const twistFlip = distances(twists, flips, 18);
  const cornerMiddle = distances(corners, middle, 10);
  const edgeMiddle = distances(edges, middle, 10);

  return function solve(cube) {
    const path = new Uint8Array(32);
    let best;
    let limit = 30;
    let budget = 6_000_000;

    function finish(depth, remaining, c, e, s, last) {
      if (--budget <= 0 || cornerMiddle[c * 24 + s] > remaining || edgeMiddle[e * 24 + s] > remaining) return false;
      if (remaining === 0) return true;
      const allowed = neighborsTwo[last];
      for (let i = 0; i < allowed.length; i++) {
        const m = allowed[i];
        const move = phaseTwo[m];
        path[depth] = move;
        if (finish(depth + 1, remaining - 1, corners[c * 10 + m], edges[e * 10 + m], middle[s * 10 + m], face[move])) {
          return true;
        }
        if (budget <= 0) return false;
      }
      return false;
    }

    function enter(depth, last) {
      const state = cube.clone();
      for (let i = 0; i < depth; i++) state.turn(path[i]);
      const c = permutationRank(state.cp, 8, 0);
      const e = permutationRank(state.ep, 8, 0);
      const s = permutationRank(state.ep, 4, 8);
      const lower = Math.max(cornerMiddle[c * 24 + s], edgeMiddle[e * 24 + s]);
      for (let remaining = lower; remaining + depth < limit; remaining++) {
        if (finish(depth, remaining, c, e, s, last)) {
          best = Array.from(path.subarray(0, depth + remaining));
          limit = best.length;
          return;
        }
        if (budget <= 0) return;
      }
    }

    function align(depth, remaining, t, f, s, last) {
      if (--budget <= 0 || twistSlice[t * 495 + s] > remaining ||
          flipSlice[f * 495 + s] > remaining || twistFlip[t * 2048 + f] > remaining) return;
      if (remaining === 0) {
        if (depth === 0 || !isPhaseTwo[path[depth - 1]]) enter(depth, last);
        return;
      }
      const allowed = neighborsOne[last];
      for (let i = 0; i < allowed.length; i++) {
        const m = allowed[i];
        path[depth] = m;
        align(depth + 1, remaining - 1, twists[t * 18 + m], flips[f * 18 + m], slices[s * 18 + m], face[m]);
        if (budget <= 0 || depth + remaining >= limit) return;
      }
    }

    let mask = 0;
    for (let i = 0; i < 12; i++) if (cube.ep[i] >= 8) mask |= 1 << i;
    const t = orientation(cube.co, 3);
    const f = orientation(cube.eo, 2);
    const s = sliceIndex[mask];
    const lower = Math.max(twistSlice[t * 495 + s], flipSlice[f * 495 + s], twistFlip[t * 2048 + f]);
    for (let depth = lower; depth < limit && budget > 0; depth++) align(0, depth, t, f, s, 6);
    return best && shorten(best);
  };
}
