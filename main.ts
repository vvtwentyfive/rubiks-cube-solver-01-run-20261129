// Two-phase (Kociemba) Rubik's Cube solver, written from scratch for
// rubiks-cube-solver-01-run-20261129. Node 22, stdlib only, no network.
// Deterministic: search is budgeted by node count, never by clock; no randomness.
//
// Input : $MAKEFUN_INPUT_DIR/<id>/cube.txt  (default /input), 54 facelets, order U,R,F,D,L,B.
// Output: $MAKEFUN_OUTPUT_DIR/<id>/solution.txt (default /output), HTM moves, whitespace separated.

import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';

// --- Cube model -------------------------------------------------------------
// Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7)
// Edges:   UR UF UL UB DR DF DL DB FR FL BL BR (0..11)
// A move number m = face*3 + power, power 0 = quarter CW, 1 = half, 2 = quarter CCW.
// BASIC[f] is the cubie permutation/orientation delta of one CW quarter turn of face f,
// per the kit cube spec (program/generator/subject/cube.mjs).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

function solvedCube() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// c = c * m (cubie multiplication, corners then edges)
function multiplyInto(c, m) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = c.cp[from]; co[to] = (c.co[from] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = c.ep[from]; eo[to] = (c.eo[from] + m.eo[to]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  return c;
}
function applyMove(c, move) {
  const face = BASIC[(move / 3) | 0];
  const times = (move % 3) + 1;
  for (let k = 0; k < times; k++) multiplyInto(c, face);
  return c;
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function invertCube(c) {
  const inv = solvedCube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}
function invertMoves(moves) {
  const out = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i];
    out.push(((m / 3) | 0) * 3 + (2 - (m % 3)));
  }
  return out;
}

// --- Facelet parsing --------------------------------------------------------
const fIdx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fIdx('U', 9), fIdx('R', 1), fIdx('F', 3)], [fIdx('U', 7), fIdx('F', 1), fIdx('L', 3)],
  [fIdx('U', 1), fIdx('L', 1), fIdx('B', 3)], [fIdx('U', 3), fIdx('B', 1), fIdx('R', 3)],
  [fIdx('D', 3), fIdx('F', 9), fIdx('R', 7)], [fIdx('D', 1), fIdx('L', 9), fIdx('F', 7)],
  [fIdx('D', 7), fIdx('B', 9), fIdx('L', 7)], [fIdx('D', 9), fIdx('R', 9), fIdx('B', 7)],
];
const EDGE_FACELET = [
  [fIdx('U', 6), fIdx('R', 2)], [fIdx('U', 8), fIdx('F', 2)], [fIdx('U', 4), fIdx('L', 2)], [fIdx('U', 2), fIdx('B', 2)],
  [fIdx('D', 6), fIdx('R', 8)], [fIdx('D', 2), fIdx('F', 8)], [fIdx('D', 4), fIdx('L', 8)], [fIdx('D', 8), fIdx('B', 8)],
  [fIdx('F', 6), fIdx('R', 4)], [fIdx('F', 4), fIdx('L', 6)], [fIdx('B', 6), fIdx('L', 4)], [fIdx('B', 4), fIdx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function cubeFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// --- Coordinates ------------------------------------------------------------
const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CORNER = 40320, N_UDEDGE = 40320, N_SLICEPERM = 24;
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM = [];
for (let n = 0; n < 13; n++) { BINOM.push([]); for (let k = 0; k < 13; k++) BINOM[n].push(k === 0 || k === n ? 1 : (k > n ? 0 : BINOM[n - 1][k - 1] + BINOM[n - 1][k])); }

function getTwist(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function setTwist(c, t) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; sum += c.co[i]; t = (t / 3) | 0; }
  c.co[7] = (3 - (sum % 3)) % 3;
}
function getFlip(c) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + c.eo[i]; return f; }
function setFlip(c, f) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = f % 2; sum += c.eo[i]; f = (f / 2) | 0; }
  c.eo[11] = sum % 2;
}
function getSlice(c) {
  let s = 0, k = 1;
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) { s += BINOM[i][k]; k++; }
  return s;
}
function setSlice(c, s) {
  const pos = [];
  let k = 4;
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (s >= BINOM[i][k]) { s -= BINOM[i][k]; pos.push(i); k--; }
  }
  pos.reverse();
  const rest = [];
  for (let i = 0; i < 12; i++) if (!pos.includes(i)) rest.push(i);
  for (let i = 0; i < 4; i++) c.ep[pos[i]] = 8 + i;
  for (let i = 0; i < 8; i++) c.ep[rest[i]] = i;
}
const G1_SLICE = getSlice(solvedCube()); // 494: slice edges home

function permToIndex(p, n) {
  let idx = 0;
  const used = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let v = 0; v < p[i]; v++) if (!used[v]) smaller++;
    idx += smaller * FACT[n - 1 - i];
    used[p[i]] = true;
  }
  return idx;
}
function indexToPerm(idx, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = (idx / FACT[n - 1 - i]) | 0;
    idx -= k * FACT[n - 1 - i];
    p[i] = avail.splice(k, 1)[0];
  }
  return p;
}
function getCornerPerm(c) { return permToIndex(c.cp, 8); }
function setCornerPerm(c, idx) { c.cp = indexToPerm(idx, 8); }
function getUDEdgePerm(c) { return permToIndex(c.ep.slice(0, 8), 8); }
function setUDEdgePerm(c, idx) { const p = indexToPerm(idx, 8); for (let i = 0; i < 8; i++) c.ep[i] = p[i]; }
function getSlicePerm(c) { return permToIndex(c.ep.slice(8).map((v) => v - 8), 4); }
function setSlicePerm(c, idx) { const p = indexToPerm(idx, 4); for (let i = 0; i < 4; i++) c.ep[8 + i] = p[i] + 8; }

// --- Move + pruning tables (generated at runtime) ---------------------------
// Phase-2 moves (G1): U U2 U' D D2 D' R2 F2 L2 B2
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const P2_INDEX = new Map(P2_MOVES.map((m, i) => [m, i]));

function buildCoordMoveTable(n, get, set, moves) {
  const table = new Int32Array(n * moves.length);
  const c = solvedCube();
  for (let i = 0; i < n; i++) {
    set(c, i);
    for (let mi = 0; mi < moves.length; mi++) {
      const d = cloneCube(c);
      applyMove(d, moves[mi]);
      table[i * moves.length + mi] = get(d);
    }
  }
  return table;
}
function buildPruning(nA, nB, moveA, moveB, nMoves, goalA, goalB) {
  const size = nA * nB;
  const dist = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  let qh = 0, qt = 0;
  const start = goalA * nB + goalB;
  dist[start] = 0; queue[qt++] = start;
  while (qh < qt) {
    const cur = queue[qh++];
    const a = (cur / nB) | 0, b = cur % nB;
    const d = dist[cur] + 1;
    for (let mi = 0; mi < nMoves; mi++) {
      const na = moveA[a * nMoves + mi], nb = moveB[b * nMoves + mi];
      const nidx = na * nB + nb;
      if (dist[nidx] === -1) { dist[nidx] = d; queue[qt++] = nidx; }
    }
  }
  return dist;
}

const ALL18 = [];
for (let m = 0; m < 18; m++) ALL18.push(m);

let twistMove, flipMove, sliceMove, cornerMove, udEdgeMove, slicePermMove;
let pruneTwistSlice, pruneFlipSlice, pruneCornerSlice, pruneUDEdgeSlice;

function initTables() {
  twistMove = buildCoordMoveTable(N_TWIST, getTwist, setTwist, ALL18);
  flipMove = buildCoordMoveTable(N_FLIP, getFlip, setFlip, ALL18);
  sliceMove = buildCoordMoveTable(N_SLICE, getSlice, setSlice, ALL18);
  cornerMove = buildCoordMoveTable(N_CORNER, getCornerPerm, setCornerPerm, P2_MOVES);
  udEdgeMove = buildCoordMoveTable(N_UDEDGE, getUDEdgePerm, setUDEdgePerm, P2_MOVES);
  slicePermMove = buildCoordMoveTable(N_SLICEPERM, getSlicePerm, setSlicePerm, P2_MOVES);
  pruneTwistSlice = buildPruning(N_TWIST, N_SLICE, twistMove, sliceMove, 18, 0, G1_SLICE);
  pruneFlipSlice = buildPruning(N_FLIP, N_SLICE, flipMove, sliceMove, 18, 0, G1_SLICE);
  pruneCornerSlice = buildPruning(N_CORNER, N_SLICEPERM, cornerMove, slicePermMove, 10, 0, 0);
  pruneUDEdgeSlice = buildPruning(N_UDEDGE, N_SLICEPERM, udEdgeMove, slicePermMove, 10, 0, 0);
}

// --- Search -----------------------------------------------------------------
// Face axis: U/D = 0, R/L = 1, F/B = 2. Faces: U0 R1 F2 D3 L4 B5.
const AXIS = [0, 1, 2, 0, 1, 2];

function phase1Bound(twist, flip, slice) {
  const a = pruneTwistSlice[twist * N_SLICE + slice];
  const b = pruneFlipSlice[flip * N_SLICE + slice];
  return a > b ? a : b;
}
function phase2Bound(corner, udEdge, slicePerm) {
  const a = pruneCornerSlice[corner * N_SLICEPERM + slicePerm];
  const b = pruneUDEdgeSlice[udEdge * N_SLICEPERM + slicePerm];
  return a > b ? a : b;
}

// Phase-2 IDA*: returns move array (<= maxDepth) or null. Budgeted by nodes.
function searchPhase2(corner, udEdge, slicePerm, maxDepth, budget) {
  if (corner === 0 && udEdge === 0 && slicePerm === 0) return [];
  const path = [];
  let found = null;
  function dfs(c, u, s, depthLeft, prevFace) {
    if (found) return true;
    if (budget.nodes <= 0) return false;
    budget.nodes--;
    if (c === 0 && u === 0 && s === 0) { found = path.slice(); return true; }
    if (depthLeft === 0) return false;
    if (phase2Bound(c, u, s) > depthLeft) return false;
    for (let mi = 0; mi < 10; mi++) {
      const move = P2_MOVES[mi];
      const face = (move / 3) | 0;
      if (face === prevFace) continue;
      if (prevFace >= 0 && AXIS[face] === AXIS[prevFace] && face < prevFace) continue;
      path.push(move);
      if (dfs(cornerMove[c * 10 + mi], udEdgeMove[u * 10 + mi], slicePermMove[s * 10 + mi], depthLeft - 1, face)) return true;
      path.pop();
      if (budget.nodes <= 0) return false;
    }
    return false;
  }
  for (let d = phase2Bound(corner, udEdge, slicePerm); d <= maxDepth; d++) {
    if (dfs(corner, udEdge, slicePerm, d, -1)) return found;
    if (budget.nodes <= 0) return null;
  }
  return null;
}

// Merge/cancel adjacent same-face moves.
function simplify(moves) {
  const stack = []; // [face, quarterTurns 1..3]
  for (const m of moves) {
    const face = (m / 3) | 0;
    const q = (m % 3) + 1;
    if (stack.length && stack[stack.length - 1][0] === face) {
      const total = (stack[stack.length - 1][1] + q) % 4;
      stack.pop();
      if (total !== 0) stack.push([face, total]);
    } else {
      stack.push([face, q]);
    }
  }
  return stack.map(([face, q]) => face * 3 + (q - 1));
}

// Solve one cube. Enumerates phase-1 solutions by increasing depth and keeps
// the best total; also solves the inverse cube and takes the shorter answer.
function solveOne(cube, nodeBudget) {
  if (isSolved(cube)) return [];
  const budget = { nodes: nodeBudget };
  let best = null;
  let bestLen = 31;

  function tryCube(c) {
    const twist0 = getTwist(c), flip0 = getFlip(c), slice0 = getSlice(c);
    const path = [];
    const startDepth = phase1Bound(twist0, flip0, slice0);
    for (let d1 = startDepth; d1 < bestLen; d1++) {
      let solutionsAtDepth = 0;
      const dfs = (twist, flip, slice, depthLeft, prevFace) => {
        if (budget.nodes <= 0) return;
        budget.nodes--;
        if (depthLeft === 0) {
          if (twist === 0 && flip === 0 && slice === G1_SLICE) {
            solutionsAtDepth++;
            const g1 = cloneCube(c);
            for (const m of path) applyMove(g1, m);
            const maxP2 = bestLen - 1 - path.length;
            const cp2 = getCornerPerm(g1), ue2 = getUDEdgePerm(g1), sp2 = getSlicePerm(g1);
            if (maxP2 >= 0 && phase2Bound(cp2, ue2, sp2) <= maxP2) {
              const p2 = searchPhase2(cp2, ue2, sp2, maxP2, budget);
              if (p2) {
                const total = simplify(path.concat(p2));
                if (total.length < bestLen) { best = total; bestLen = total.length; }
              }
            }
          }
          return;
        }
        if (phase1Bound(twist, flip, slice) > depthLeft) return;
        for (let move = 0; move < 18; move++) {
          const face = (move / 3) | 0;
          if (face === prevFace) continue;
          if (prevFace >= 0 && AXIS[face] === AXIS[prevFace] && face < prevFace) continue;
          path.push(move);
          dfs(twistMove[twist * 18 + move], flipMove[flip * 18 + move], sliceMove[slice * 18 + move], depthLeft - 1, face);
          path.pop();
          if (budget.nodes <= 0) return;
          if (solutionsAtDepth >= 2000) return;
        }
      };
      dfs(twist0, flip0, slice0, d1, -1);
      if (budget.nodes <= 0) break;
      if (d1 + 1 >= bestLen) break;
    }
  }

  tryCube(cube);
  if (budget.nodes > 0 && bestLen > 16) {
    const before = best;
    const beforeLen = bestLen;
    best = null; bestLen = beforeLen; // only accept strictly shorter from inverse
    tryCube(invertCube(cube));
    if (best) {
      const invSol = simplify(invertMoves(best));
      if (invSol.length < beforeLen) return invSol;
    }
    return before;
  }
  return best;
}

// --- Main -------------------------------------------------------------------
const NODE_BUDGET_PER_CUBE = 12000000;

function main() {
  initTables();
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  let ids = [];
  try { ids = readdirSync(inDir).sort(); } catch { ids = []; }
  for (const id of ids) {
    let text = '';
    try { text = readFileSync(join(inDir, id, 'cube.txt'), 'utf8').trim(); } catch { continue; }
    const cube = cubeFromFacelets(text);
    let moves = [];
    if (cube) {
      const sol = solveOne(cube, NODE_BUDGET_PER_CUBE);
      if (sol) moves = sol;
    }
    const outPath = join(outDir, id);
    mkdirSync(outPath, { recursive: true });
    writeFileSync(join(outPath, 'solution.txt'), moves.map(moveName).join(' ') + (moves.length ? '\n' : ''));
  }
}

main();
