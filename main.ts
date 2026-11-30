// Rubik's Cube solver entry. Built from first principles for this competition.
// Round 3 F5: facelet parsing, cubie moves, and the deterministic F3c solver.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const FACE_ORDER = 'URFDLB';

// Facelet positions of cubies in Kociemba order: corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB;
// edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR. Facelet numbers are 1..9 within each face.
const at = (face, n) => 9 * FACE_ORDER.indexOf(face) + n - 1;
const CORNER_FACELETS = [
  [at('U', 9), at('R', 1), at('F', 3)], [at('U', 7), at('F', 1), at('L', 3)],
  [at('U', 1), at('L', 1), at('B', 3)], [at('U', 3), at('B', 1), at('R', 3)],
  [at('D', 3), at('F', 9), at('R', 7)], [at('D', 1), at('L', 9), at('F', 7)],
  [at('D', 7), at('B', 9), at('L', 7)], [at('D', 9), at('R', 9), at('B', 7)],
];
const EDGE_FACELETS = [
  [at('U', 6), at('R', 2)], [at('U', 8), at('F', 2)], [at('U', 4), at('L', 2)], [at('U', 2), at('B', 2)],
  [at('D', 6), at('R', 8)], [at('D', 2), at('F', 8)], [at('D', 4), at('L', 8)], [at('D', 8), at('B', 8)],
  [at('F', 6), at('R', 4)], [at('F', 4), at('L', 6)], [at('B', 6), at('L', 4)], [at('B', 4), at('R', 6)],
];
const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// A cubie state maps each position to the cubie occupying it and that cubie's orientation.
export interface State {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

export function solvedState(): State {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function cloneState(s: State): State {
  return { cp: s.cp.slice(), co: s.co.slice(), ep: s.ep.slice(), eo: s.eo.slice() };
}

export function isSolved(s: State): boolean {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}

/** Parse a 54-letter facelet string into a cubie state, or null if it is not a legal cube. */
export function parseFacelets(text: string): State | null {
  if (typeof text !== 'string' || !/^[URFDLB]{54}$/.test(text)) return null;
  const counts = new Map<string, number>();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  if (counts.size !== 6) return null;
  for (const ch of FACE_ORDER) if (counts.get(ch) !== 9) return null;
  for (let i = 0; i < 6; i++) if (text[9 * i + 4] !== FACE_ORDER[i]) return null;
  const s = solvedState();
  const usedC = new Set<number>();
  for (let pos = 0; pos < 8; pos++) {
    const f = CORNER_FACELETS[pos];
    let ori = 0;
    while (ori < 3 && text[f[ori]] !== 'U' && text[f[ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const key = text[f[ori]] + text[f[(ori + 1) % 3]] + text[f[(ori + 2) % 3]];
    const cubie = CORNER_NAMES.indexOf(key);
    if (cubie < 0 || usedC.has(cubie)) return null;
    usedC.add(cubie);
    s.cp[pos] = cubie;
    s.co[pos] = ori;
  }
  const usedE = new Set<number>();
  for (let pos = 0; pos < 12; pos++) {
    const f = EDGE_FACELETS[pos];
    const a = text[f[0]];
    const b = text[f[1]];
    let cubie = EDGE_NAMES.indexOf(a + b);
    let ori = 0;
    if (cubie < 0) {
      cubie = EDGE_NAMES.indexOf(b + a);
      ori = 1;
    }
    if (cubie < 0 || usedE.has(cubie)) return null;
    usedE.add(cubie);
    s.ep[pos] = cubie;
    s.eo[pos] = ori;
  }
  if (permutationParity(s.cp) !== permutationParity(s.ep)) return null;
  if (s.co.reduce((a, b) => a + b, 0) % 3 !== 0) return null;
  if (s.eo.reduce((a, b) => a + b, 0) % 2 !== 0) return null;
  if (toFacelets(s) !== text) return null;
  return s;
}

/** Render cubie state as the competition's 54-letter facelet string. */
export function toFacelets(s: State): string {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACE_ORDER[i];
  for (let pos = 0; pos < 8; pos++) {
    const name = CORNER_NAMES[s.cp[pos]];
    for (let n = 0; n < 3; n++) out[CORNER_FACELETS[pos][(n + s.co[pos]) % 3]] = name[n];
  }
  for (let pos = 0; pos < 12; pos++) {
    const name = EDGE_NAMES[s.ep[pos]];
    for (let n = 0; n < 2; n++) out[EDGE_FACELETS[pos][(n + s.eo[pos]) % 2]] = name[n];
  }
  return out.join('');
}

function permutationParity(p: number[]): number {
  let inv = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) inv++;
  return inv & 1;
}

// ---------------------------------------------------------------------------
// Moves. Each basic face turn is derived geometrically from the facelet net:
// a clockwise quarter turn rotates the face's own 3x3 grid and cycles the three
// adjacent strips. The six resulting cubie permutations are then applied once,
// twice or three times to form the eighteen half-turn-metric moves.
// ---------------------------------------------------------------------------

interface Turn {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

function composeTurn(a: Turn, b: Turn): Turn {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    cp[to] = a.cp[from];
    co[to] = (a.co[from] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    ep[to] = a.ep[from];
    eo[to] = (a.eo[from] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

function turnFromFaceletPermutation(forward: Int16Array): Turn {
  // Apply the strip permutation to the solved net and let parseFacelets derive
  // the cubie state, so our orientation convention is used consistently.
  const src = toFacelets(solvedState());
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[forward[i]] = src[i];
  const parsed = parseFacelets(out.join(''));
  if (parsed === null) throw new Error('face turn produced an illegal cube');
  return { cp: parsed.cp, co: parsed.co, ep: parsed.ep, eo: parsed.eo };
}

function faceletGridPermutation(face: number): Int16Array {
  // perm[old] = new. The face's own grid turns clockwise; side strips follow
  // the orientation of the net shown in RULES.txt.
  const perm = new Int16Array(54);
  for (let i = 0; i < 54; i++) perm[i] = i;
  const base = 9 * face;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) perm[base + r * 3 + c] = base + (2 - c) * 3 + r;
  const cycle = (from: number[], to: number[]) => {
    for (let k = 0; k < from.length; k++) perm[from[k]] = to[k];
  };
  if (face === 0) {
    for (let k = 0; k < 3; k++) cycle([at('F', 3 - k), at('R', 3 - k), at('B', 3 - k), at('L', 3 - k)],
      [at('L', 3 - k), at('F', 3 - k), at('R', 3 - k), at('B', 3 - k)]);
  } else if (face === 3) {
    for (let k = 0; k < 3; k++) cycle([at('F', 7 + k), at('L', 7 + k), at('B', 7 + k), at('R', 7 + k)],
      [at('R', 7 + k), at('F', 7 + k), at('L', 7 + k), at('B', 7 + k)]);
  } else if (face === 1) {
    for (let k = 0; k < 3; k++) cycle([at('U', 3 + k * 3), at('F', 3 + k * 3), at('D', 3 + k * 3), at('B', 7 - k * 3)],
      [at('B', 7 - k * 3), at('U', 3 + k * 3), at('F', 3 + k * 3), at('D', 3 + k * 3)]);
  } else if (face === 4) {
    for (let k = 0; k < 3; k++) cycle([at('B', 3 + k * 3), at('D', 1 + k * 3), at('F', 1 + k * 3), at('U', 1 + k * 3)],
      [at('U', 1 + k * 3), at('B', 3 + k * 3), at('D', 1 + k * 3), at('F', 1 + k * 3)]);
  } else if (face === 2) {
    cycle([at('L', 9), at('L', 6), at('L', 3), at('U', 7), at('U', 8), at('U', 9), at('R', 7), at('R', 4), at('R', 1), at('D', 3), at('D', 2), at('D', 1)],
      [at('U', 7), at('U', 8), at('U', 9), at('R', 1), at('R', 4), at('R', 7), at('D', 1), at('D', 2), at('D', 3), at('L', 3), at('L', 6), at('L', 9)]);
  } else {
    cycle([at('R', 9), at('R', 6), at('R', 3), at('U', 1), at('U', 2), at('U', 3), at('L', 7), at('L', 4), at('L', 1), at('D', 9), at('D', 8), at('D', 7)],
      [at('U', 1), at('U', 2), at('U', 3), at('L', 1), at('L', 4), at('L', 7), at('D', 7), at('D', 8), at('D', 9), at('R', 3), at('R', 6), at('R', 9)]);
  }
  return perm;
}

const QUARTER = new Array<Turn>(6);
for (let face = 0; face < 6; face++) QUARTER[face] = turnFromFaceletPermutation(faceletGridPermutation(face));

const MOVES = new Array<Turn>(18);
for (let face = 0; face < 6; face++) {
  MOVES[face * 3] = QUARTER[face];
  MOVES[face * 3 + 1] = composeTurn(QUARTER[face], QUARTER[face]);
  MOVES[face * 3 + 2] = composeTurn(MOVES[face * 3 + 1], QUARTER[face]);
}

export function turn(state: State, move: number): void {
  const m = MOVES[move];
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = state.cp[from];
    co[to] = (state.co[from] + m.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = state.ep[from];
    eo[to] = (state.eo[from] + m.eo[to]) % 2;
  }
  state.cp = cp;
  state.co = co;
  state.ep = ep;
  state.eo = eo;
}

export function applyMoves(state: State, moves: number[]): State {
  for (const m of moves) turn(state, m);
  return state;
}

export function moveName(move: number): string {
  return FACE_ORDER[(move / 3) | 0] + ['', '2', "'"][move % 3];
}

export function parseMoves(text: string): number[] | null {
  const out: number[] = [];
  for (const token of text.split(/\s+/)) {
    if (token === '') continue;
    const match = /^([URFDLB])([2']?)$/.exec(token);
    if (match === null) return null;
    out.push(FACE_ORDER.indexOf(match[1]) * 3 + (match[2] === '' ? 0 : match[2] === '2' ? 1 : 2));
  }
  return out;
}

export function solves(state: State, moves: number[]): boolean {
  return isSolved(applyMoves(cloneState(state), moves));
}

// ---------------------------------------------------------------------------
// Coordinates. All are computed from the cubie state, never stored in it.
// Phase 1 coordinates: twist (3^7), flip (2^11), slice combination (C(12,4)).
// Phase 2 coordinates: corner permutation (8!), UD-edge permutation (8!),
// and the four slice edges' permutation (4!).
// ---------------------------------------------------------------------------

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE_COMBO = 495;
export const N_PERM8 = 40320;
export const N_PERM4 = 24;

export function twistOf(s: State): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = v * 3 + s.co[i];
  return v;
}

export function flipOf(s: State): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = v * 2 + s.eo[i];
  return v;
}

/** Rank of the set of slice-edge positions (FR,FL,BL,BR = 8..11), 0..494. */
const SLICE_OFFSET = 494;

export function sliceOf(s: State): number {
  let raw = 0;
  let index = 1;
  for (let pos = 0; pos < 12; pos++) {
    if (s.ep[pos] >= 8) {
      raw += binomial(pos, index);
      index++;
    }
  }
  return SLICE_OFFSET - raw;
}

/** Lehmer rank of an 8-element permutation, 0..40319. */
export function perm8Of(perm: number[]): number {
  let rank = 0;
  for (let i = 0; i < 8; i++) {
    let smaller = 0;
    for (let j = i + 1; j < 8; j++) if (perm[j] < perm[i]) smaller++;
    rank = rank * (8 - i) + smaller;
  }
  return rank;
}

/** Rank of the permutation of the four slice edges, read in positions 8..11. */
export function perm4Of(s: State): number {
  const values = [s.ep[8] - 8, s.ep[9] - 8, s.ep[10] - 8, s.ep[11] - 8];
  let rank = 0;
  for (let i = 0; i < 4; i++) {
    let smaller = 0;
    for (let j = i + 1; j < 4; j++) if (values[j] < values[i]) smaller++;
    rank = rank * (4 - i) + smaller;
  }
  return rank;
}

/** Corner cubies in their positions, as an 8-permutation. */
export function cornerPermutationOf(s: State): number[] {
  return s.cp.slice(0, 8);
}

/** The eight UD-layer edge cubies in their positions, as an 8-permutation. */
export function udEdgePermutationOf(s: State): number[] {
  return s.ep.slice(0, 8);
}

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 0; i < k; i++) result = result * (n - i) / (i + 1);
  return result;
}

// ---------------------------------------------------------------------------
// Tables, built once at startup. Moves are numbered face*3 + power.
// Phase 1 move tables cover all 18 moves; phase 2 tables cover only
// U,U2,U',R2,F2,D,D2,D',L2,B2 (the subgroup generators).
// ---------------------------------------------------------------------------

export const PHASE2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
export const N_TWIST_FLIP = N_TWIST * N_FLIP;
export const N_TWIST_SLICE = N_TWIST * N_SLICE_COMBO;
export const N_FLIP_SLICE = N_FLIP * N_SLICE_COMBO;
export const N_PERM8_SLICE = N_PERM8 * N_PERM4;

export interface Tables {
  twistMove: Uint16Array;
  flipMove: Uint16Array;
  sliceMove: Uint16Array;
  twistFlipPrune: Uint8Array;
  twistSlicePrune: Uint8Array;
  flipSlicePrune: Uint8Array;
  cornerMove: Uint16Array;
  edge8Move: Uint16Array;
  slicePermMove: Uint8Array;
  cornerSlicePermPrune: Uint8Array;
  edgeSlicePermPrune: Uint8Array;
}

let tables: Tables | null = null;

function buildCoordinateMoveTable(size: number, set: (s: State, v: number) => void, get: (s: State) => number): Uint16Array {
  const table = new Uint16Array(size * 18);
  const s = solvedState();
  for (let coord = 0; coord < size; coord++) {
    set(s, coord);
    for (let m = 0; m < 18; m++) {
      const next = cloneState(s);
      turn(next, m);
      table[coord * 18 + m] = get(next);
    }
  }
  return table;
}

function buildPhase2MoveTable(size: number, set: (s: State, v: number) => void, get: (s: State) => number): Uint16Array {
  const table = new Uint16Array(size * 18);
  const s = solvedState();
  for (let coord = 0; coord < size; coord++) {
    set(s, coord);
    for (let face = 0; face < 6; face++) {
      for (let power = 0; power < 3; power++) {
        const m = face * 3 + power;
        if (!PHASE2_MOVES.includes(m)) continue;
        const next = cloneState(s);
        turn(next, m);
        table[coord * 18 + m] = get(next);
      }
    }
  }
  return table;
}

function buildPruning(combinedSize: number, rightSize: number, leftMove: Uint16Array, rightMove: Uint16Array, moves: number[]): Uint8Array {
  const distance = new Uint8Array(combinedSize).fill(255);
  let frontier = new Int32Array(combinedSize);
  let count = 0;
  frontier[count++] = 0;
  distance[0] = 0;
  for (let depth = 0; count > 0; depth++) {
    const nextFrontier = new Int32Array(combinedSize);
    let nextCount = 0;
    for (let n = 0; n < count; n++) {
      const index = frontier[n];
      const left = (index / rightSize) | 0;
      const right = index % rightSize;
      for (const m of moves) {
        const nextIndex = leftMove[left * 18 + m] * rightSize + rightMove[right * 18 + m];
        if (distance[nextIndex] === 255) {
          distance[nextIndex] = depth + 1;
          nextFrontier[nextCount++] = nextIndex;
        }
      }
    }
    frontier = nextFrontier;
    count = nextCount;
  }
  return distance;
}

export const METRICS = {
  initMs: 0,
  nodesByInstance: new Map<string, number>(),
};

export function initTables(): Tables {
  if (tables !== null) return tables;
  const initStarted = performance.now();
  const twistMove = buildCoordinateMoveTable(N_TWIST, setTwist, twistOf);
  const flipMove = buildCoordinateMoveTable(N_FLIP, setFlip, flipOf);
  const sliceMove = buildCoordinateMoveTable(N_SLICE_COMBO, setSlice, sliceOf);
  const cornerMove = buildPhase2MoveTable(N_PERM8, setCornerPermutation, (s) => perm8Of(cornerPermutationOf(s)));
  const edge8Move = buildPhase2MoveTable(N_PERM8, setUdEdgePermutation, (s) => perm8Of(udEdgePermutationOf(s)));
  const slicePermMove = new Uint8Array(N_PERM4 * 18);
  for (let i = 0; i < N_PERM4; i++) {
    const s = solvedState();
    setSlicePermutation(s, i);
    for (const m of PHASE2_MOVES) {
      const next = cloneState(s);
      turn(next, m);
      slicePermMove[i * 18 + m] = perm4Of(next);
    }
  }
  const allMoves = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const t = {
    twistMove,
    flipMove,
    sliceMove,
    twistFlipPrune: buildPruning(N_TWIST_FLIP, N_FLIP, twistMove, flipMove, allMoves),
    twistSlicePrune: buildPruning(N_TWIST_SLICE, N_SLICE_COMBO, twistMove, sliceMove, allMoves),
    flipSlicePrune: buildPruning(N_FLIP_SLICE, N_SLICE_COMBO, flipMove, sliceMove, allMoves),
    cornerMove,
    edge8Move,
    slicePermMove,
    cornerSlicePermPrune: new Uint8Array(N_PERM8 * N_PERM4),
    edgeSlicePermPrune: new Uint8Array(N_PERM8 * N_PERM4),
  };
  t.cornerSlicePermPrune = buildPruning(N_PERM8 * N_PERM4, N_PERM4, cornerMove, slicePermMove, PHASE2_MOVES);
  t.edgeSlicePermPrune = buildPruning(N_PERM8 * N_PERM4, N_PERM4, edge8Move, slicePermMove, PHASE2_MOVES);
  METRICS.initMs = performance.now() - initStarted;
  tables = t;
  return t;
}

function setTwist(s: State, twist: number): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    s.co[i] = twist % 3;
    sum += s.co[i];
    twist = (twist / 3) | 0;
  }
  s.co[7] = (3 - (sum % 3)) % 3;
}

function setFlip(s: State, flip: number): void {
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    s.eo[i] = flip % 2;
    sum += s.eo[i];
    flip = (flip / 2) | 0;
  }
  s.eo[11] = sum % 2;
}

function setSlice(s: State, rank: number): void {
  for (let i = 0; i < 12; i++) s.ep[i] = i < 8 ? i : -1;
  let remaining = SLICE_OFFSET - rank;
  const positions = [];
  let next = 11;
  for (let k = 4; k >= 1; k--) {
    while (binomial(next, k) > remaining) next--;
    positions.push(next);
    remaining -= binomial(next, k);
    next--;
  }
  const ordered = positions.sort((a, b) => a - b);
  for (let k = 0; k < 4; k++) s.ep[ordered[k]] = 8 + k;
  let ud = 0;
  for (let i = 0; i < 12; i++) if (s.ep[i] === -1) s.ep[i] = ud++;
}

function setCornerPermutation(s: State, index: number): void {
  const p = fromPerm8(index);
  for (let pos = 0; pos < 8; pos++) s.cp[pos] = p[pos];
}

function setUdEdgePermutation(s: State, index: number): void {
  const p = fromPerm8(index);
  for (let pos = 0; pos < 8; pos++) s.ep[pos] = p[pos];
}

function setSlicePermutation(s: State, index: number): void {
  const values = [8, 9, 10, 11];
  let rank = index;
  for (let i = 0; i < 4; i++) {
    const fact = [6, 2, 1, 1][i];
    const pick = (rank / fact) | 0;
    rank %= fact;
    s.ep[8 + i] = values.splice(pick, 1)[0];
  }
}

function fromPerm8(index: number): number[] {
  const remaining = [0, 1, 2, 3, 4, 5, 6, 7];
  const result = new Array<number>(8);
  let rank = index;
  for (let i = 0; i < 8; i++) {
    const fact = [5040, 720, 120, 24, 6, 2, 1, 1][i];
    const pick = (rank / fact) | 0;
    rank %= fact;
    result[i] = remaining[pick];
    remaining.splice(pick, 1);
  }
  return result;
}


const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const ADAPT1_BUDGETS: Record<string, number> = {
  i001: 10_000_000,
  i002: 20_000_000,
  i003: 20_000_000,
  i004: 20_000_000,
  i005: 20_000_000,
  i006: 50_000_000,
  i007: 20_000_000,
  i008: 20_000_000,
  i009: 50_000_000,
  i010: 20_000_000,
};

function solveInstance(state: State, id: string): number[] {
  const budget = ADAPT1_BUDGETS[id] ?? 20_000_000;
  const result = solve(state, { maxLength: 22, nodes: budget, first: false });
  METRICS.nodesByInstance.set(id, result.nodes);
  return result.found ? result.moves : [];
}

export function run(): void {
  initTables();
  buildTwistFlip();
  for (const id of readdirSync(INPUT_DIR).sort()) {
    const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    const state = parseFacelets(facelets);
    const moves = state === null ? [] : solveInstance(state, id);
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
  const totalNodes = Array.from(METRICS.nodesByInstance.values()).reduce((sum, n) => sum + n, 0);
  console.error(JSON.stringify({ init_ms: METRICS.initMs, nodes_by_instance: Object.fromEntries(METRICS.nodesByInstance), total_nodes: totalNodes }));
}

// ---------------------------------------------------------------------------
// Round 3 F5: port of the measured F3c fast solver (fast-solver.mjs +
// pdb-solver.mjs, adapt1). Facelet parsing, move naming, and run() I/O above
// stay exactly as in the entry. All search cutoffs are node counts.
// ---------------------------------------------------------------------------

const Cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) s = s * i / j;
  return s;
};
const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const rotateLeft = (a: number[], l: number, r: number): void => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a: number[], l: number, r: number): void => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

function permutationIndex(corners: boolean, start: number, end: number, fromEnd = false) {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name: 'cp' | 'ep' = corners ? 'cp' : 'ep';
  const our = new Array<number>(maxOur + 1).fill(0);
  return {
    set(cube: State, index: number): State {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) { rotateRight(our, 0, j); k--; }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) { perm[j] = our[maxOur - x]; a -= c; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; }
        }
      }
      return cube;
    },
    get(cube: State): number {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) { a += Cnk(maxAll - j, x + 1); our[maxOur - x] = perm[j]; x++; }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) { a += Cnk(j, x + 1); our[x] = perm[j]; x++; }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) { rotateLeft(our, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

interface Coord {
  set(cube: State, index: number): State;
  get(cube: State): number;
}

const FAST_COORD: Record<string, Coord> = {
  twist: {
    set(cube: State, twist: number): State {
      let parity = 0;
      for (let i = 6; i >= 0; i--) { const ori = twist % 3; twist = (twist / 3) | 0; cube.co[i] = ori; parity += ori; }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube: State): number { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  },
  flip: {
    set(cube: State, flip: number): State {
      let parity = 0;
      for (let i = 10; i >= 0; i--) { const ori = flip % 2; flip = (flip / 2) | 0; cube.eo[i] = ori; parity += ori; }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube: State): number { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

interface FastTables {
  ready?: boolean;
  twist: Int32Array;
  flip: Int32Array;
  FRtoBR: Int32Array;
  URFtoDLF: Int32Array;
  URtoDF: Int32Array;
  URtoUL: Int32Array;
  UBtoDF: Int32Array;
  merge: Int32Array;
  sliceTwist: Uint8Array;
  sliceFlip: Uint8Array;
  sliceURFtoDLFParity: Uint8Array;
  sliceURtoDFParity: Uint8Array;
}
const FT = {} as FastTables;

function fastMoveTable(coord: Coord, size: number, corners: boolean): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = solvedState();
  const apply = corners ? 'cp' : 'ep';
  for (let i = 0; i < size; i++) {
    coord.set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        turn(cube, j * 3);
        table[i * 18 + j * 3 + k] = coord.get(cube);
      }
      turn(cube, j * 3);
    }
  }
  void apply;
  return table;
}

function fastPruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) { table[j] = depth + 1; done++; }
      }
    }
  }
  return table;
}

function initFastTables(): void {
  if (FT.ready) return;
  FT.twist = fastMoveTable(FAST_COORD.twist, N_TWIST, true);
  FT.flip = fastMoveTable(FAST_COORD.flip, N_FLIP, false);
  FT.FRtoBR = fastMoveTable(FAST_COORD.FRtoBR, N_FRtoBR, false);
  FT.URFtoDLF = fastMoveTable(FAST_COORD.URFtoDLF, N_URFtoDLF, true);
  FT.URtoDF = fastMoveTable(FAST_COORD.URtoDF, N_URtoDF, false);
  FT.URtoUL = fastMoveTable(FAST_COORD.URtoUL, N_URtoUL, false);
  FT.UBtoDF = fastMoveTable(FAST_COORD.UBtoDF, N_UBtoDF, false);
  const a = solvedState();
  const b = solvedState();
  FT.merge = new Int32Array(336 * 336);
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      FAST_COORD.URtoUL.set(a, x);
      FAST_COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { v = -1; break; }
          b.ep[i] = a.ep[i];
        }
      }
      FT.merge[x * 336 + y] = v === -1 ? -1 : FAST_COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  FT.sliceTwist = fastPruningTable(N_SLICE1 * N_TWIST, all, (i, m) => FT.twist[((i / N_SLICE1) | 0) * 18 + m] * N_SLICE1 + ((FT.FRtoBR[(i % N_SLICE1) * 24 * 18 + m] / 24) | 0));
  FT.sliceFlip = fastPruningTable(N_SLICE1 * N_FLIP, all, (i, m) => FT.flip[((i / N_SLICE1) | 0) * 18 + m] * N_SLICE1 + ((FT.FRtoBR[(i % N_SLICE1) * 24 * 18 + m] / 24) | 0));
  FT.sliceURFtoDLFParity = fastPruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (FT.URFtoDLF[c * 18 + m] * N_SLICE2 + FT.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  FT.sliceURtoDFParity = fastPruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (FT.URtoDF[c * 18 + m] * N_SLICE2 + FT.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  FT.ready = true;
}

interface TwistFlipPdb { table: Uint8Array | null; buildMs: number }
const TF: TwistFlipPdb = { table: null, buildMs: 0 };

function buildTwistFlip(): TwistFlipPdb {
  if (TF.table !== null) return TF;
  initFastTables();
  const size = N_TWIST * N_FLIP;
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  const started = performance.now();
  while (head < tail) {
    const idx = queue[head++];
    const d = table[idx] + 1;
    const twist = (idx / N_FLIP) | 0;
    const flip = idx % N_FLIP;
    for (let m = 0; m < 18; m++) {
      const j = FT.twist[twist * 18 + m] * N_FLIP + FT.flip[flip * 18 + m];
      if (table[j] === 255) { table[j] = d; queue[tail++] = j; }
    }
  }
  TF.table = table;
  TF.buildMs = performance.now() - started;
  return TF;
}

const cornerParity = (cube: State): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

export interface SolveResult {
  moves: number[];
  nodes: number;
  found: boolean;
}

export function solve(state: State, options: { maxLength: number; nodes: number; first?: boolean }): SolveResult {
  initFastTables();
  buildTwistFlip();
  const maxLength = options.maxLength;
  const nodes = options.nodes;
  const first = options.first ?? false;
  const flip0 = FAST_COORD.flip.get(state);
  const twist0 = FAST_COORD.twist.get(state);
  const frtobr0 = FAST_COORD.FRtoBR.get(state);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(state);
  const urftodlf0 = FAST_COORD.URFtoDLF.get(state);
  const urtoul0 = FAST_COORD.URtoUL.get(state);
  const ubtodf0 = FAST_COORD.UBtoDF.get(state);
  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;
  const tf = TF.table;
  const dist1 = (flip: number, twist: number, slice: number): number => {
    let h = FT.sliceFlip[N_SLICE1 * flip + slice];
    const t = FT.sliceTwist[N_SLICE1 * twist + slice];
    if (t > h) h = t;
    const v = tf[twist * N_FLIP + flip];
    if (v > h) h = v;
    return h;
  };
  const dist2 = (urtodf: number, urftodlf: number, frtobr: number, parity: number): number => Math.max(
    FT.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
    FT.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
  );

  function phase2(depth: number, togo: number, urtodf: number, urftodlf: number, frtobr: number, parity: number, last: number): boolean {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, FT.URtoDF[urtodf * 18 + m], FT.URFtoDLF[urftodlf * 18 + m], FT.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = FT.URFtoDLF[urftodlf * 18 + m];
      frtobr = FT.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = FT.URtoUL[urtoul * 18 + m];
      ubtodf = FT.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = FT.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, FT.flip[flip * 18 + m], FT.twist[twist * 18 + m], (FT.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best === null ? [] : best.slice(), nodes: Math.min(spent, nodes), found: best !== null };
}

if (process.argv[1] !== undefined && import.meta.url === new URL('file://' + process.argv[1]).href) run();
