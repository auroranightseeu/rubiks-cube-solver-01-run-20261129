// Rubik's Cube solver entry. Built from first principles for this competition.
// Phase 2a: facelet parsing, cubie moves, verification, coordinates, runtime tables.
// The search driver is added in phase 2b; solve() is still a placeholder here.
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

// ---------------------------------------------------------------------------
// Entry I/O. Search is added in phase 2b; this phase writes empty answers.
// ---------------------------------------------------------------------------

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const NODE_BUDGET = 8_000_000;
const IMPROVE_BUDGET = 250_000;

function solveInstance(state: State, id: string): number[] {
  const first = solve(state, { maxLength: 22, nodes: NODE_BUDGET, first: true });
  METRICS.nodesByInstance.set(id, first.nodes);
  if (!first.found) return [];
  let best = first.moves;
  const f2Budget = Math.max(130_000, Math.min(292_000, 160_000 + 28_000 * (best.length - 17)));
  const attempt = solve(state, { maxLength: best.length - 1, nodes: f2Budget, first: false });
  METRICS.nodesByInstance.set(id, first.nodes + attempt.nodes);
  if (attempt.found && attempt.moves.length < best.length) best = attempt.moves;
  return best;
}

export function run(): void {
  initTables();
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
// Two-phase search. Every stop condition is a node count, never a clock.
// ---------------------------------------------------------------------------

const OPPOSITE_FACE = [3, 4, 5, 0, 1, 2];
const NEXT_PHASE1 = new Array<number[]>(7);
for (let last = 0; last < 7; last++) {
  const list: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== OPPOSITE_FACE[last])) {
      for (let power = 0; power < 3; power++) list.push(face * 3 + power);
    }
  }
  NEXT_PHASE1[last] = list;
}
const PHASE2_FACE_MOVES = new Array<number[]>(7);
for (let last = 0; last < 7; last++) {
  PHASE2_FACE_MOVES[last] = PHASE2_MOVES.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== OPPOSITE_FACE[last]));
}

export interface SolveResult {
  moves: number[];
  nodes: number;
  found: boolean;
}

interface SearchBudget {
  limit: number;
  used: number;
}

function inSubgroup(s: State): boolean {
  if (sliceOf(s) !== 0) return false;
  for (let pos = 0; pos < 12; pos++) {
    if (pos < 8) {
      if (s.ep[pos] >= 8) return false;
    } else if (s.ep[pos] < 8) return false;
  }
  return true;
}

function phase1Prune(t: Tables, twist: number, flip: number, slice: number): number {
  return Math.max(
    t.twistFlipPrune[twist * N_FLIP + flip],
    t.twistSlicePrune[twist * N_SLICE_COMBO + slice],
    t.flipSlicePrune[flip * N_SLICE_COMBO + slice],
  );
}

function phase2Prune(t: Tables, corner: number, edge: number, slicePerm: number): number {
  return Math.max(
    t.cornerSlicePermPrune[corner * N_PERM4 + slicePerm],
    t.edgeSlicePermPrune[edge * N_PERM4 + slicePerm],
  );
}

function phase2Search(
  t: Tables,
  state: State,
  remaining: number,
  lastFace: number,
  path: number[],
  budget: SearchBudget,
  first: boolean,
): boolean {
  const corner = perm8Of(cornerPermutationOf(state));
  const edge = perm8Of(udEdgePermutationOf(state));
  const slicePerm = perm4Of(state);
  const lower = phase2Prune(t, corner, edge, slicePerm);
  if (lower > remaining) return false;
  if (remaining === 0) return isSolved(state);
  if (budget.used >= budget.limit) return false;
  budget.used++;
  for (const move of PHASE2_FACE_MOVES[lastFace]) {
    const next = cloneState(state);
    turn(next, move);
    path.push(move);
    if (phase2Search(t, next, remaining - 1, (move / 3) | 0, path, budget, first)) return true;
    path.pop();
    if (budget.used >= budget.limit) return false;
  }
  return false;
}

function phase1Search(
  t: Tables,
  twist: number,
  flip: number,
  slice: number,
  state: State,
  remaining: number,
  lastFace: number,
  path: number[],
  budget: SearchBudget,
  first: boolean,
  result: number[] | null,
  maxPhase2: number,
): boolean {
  const lower = phase1Prune(t, twist, flip, slice);
  if (lower > remaining) return false;
  if (remaining === 0) {
    if (slice !== 0 || !inSubgroup(state)) return false;
    const phase2Path: number[] = [];
    const corner = perm8Of(cornerPermutationOf(state));
    const edge = perm8Of(udEdgePermutationOf(state));
    const slicePerm = perm4Of(state);
    let found = false;
    for (let d2 = phase2Prune(t, corner, edge, slicePerm); d2 <= maxPhase2; d2++) {
      phase2Path.length = 0;
      if (phase2Search(t, state, d2, 6, phase2Path, budget, first)) {
        found = true;
        break;
      }
    }
    if (found) {
      if (result !== null) {
        result.length = 0;
        for (const m of path) result.push(m);
        for (const m of phase2Path) result.push(m);
      }
      return true;
    }
    return false;
  }
  if (budget.used >= budget.limit) return false;
  budget.used++;
  for (const move of NEXT_PHASE1[lastFace]) {
    const face = (move / 3) | 0;
    const nextTwist = t.twistMove[twist * 18 + move];
    const nextFlip = t.flipMove[flip * 18 + move];
    const nextSlice = t.sliceMove[slice * 18 + move];
    const nextState = cloneState(state);
    turn(nextState, move);
    path.push(move);
    if (phase1Search(t, nextTwist, nextFlip, nextSlice, nextState, remaining - 1, face, path, budget, first, result, maxPhase2)) return true;
    path.pop();
    if (budget.used >= budget.limit) return false;
  }
  return false;
}

export function solve(state: State, options: { maxLength: number; nodes: number; first?: boolean }): SolveResult {
  const t = initTables();
  const first = options.first ?? false;
  const budget: SearchBudget = { limit: options.nodes, used: 0 };
  const twist = twistOf(state);
  const flip = flipOf(state);
  const slice = sliceOf(state);
  const path: number[] = [];
  const found: number[] = [];
  const maxPhase1 = Math.min(options.maxLength, 12);
  const maxPhase2 = options.maxLength - maxPhase1;
  for (let depth = phase1Prune(t, twist, flip, slice); depth <= maxPhase1; depth++) {
    if (phase1Search(t, twist, flip, slice, cloneState(state), depth, 6, path, budget, first, found, maxPhase2)) {
      return { moves: found.slice(), nodes: budget.used, found: true };
    }
    if (budget.used >= budget.limit) break;
  }
  return { moves: [], nodes: budget.used, found: false };
}

if (process.argv[1] !== undefined && import.meta.url === new URL('file://' + process.argv[1]).href) run();
