# Rubik's Cube Solver — two-phase (Kociemba), from scratch

[![bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/vvtwentyfive/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/vvtwentyfive/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

An original two-phase Kociemba solver for the 3×3×3 cube, implemented from
scratch in a single `main.ts` (Node 22, stdlib only, no network, no installs).

## Algorithm

- **Cubie model** — corners/edges as permutation + orientation arrays
  (cp/co/ep/eo) matching the kit cube spec; facelet strings (54 letters,
  order U,R,F,D,L,B) are parsed into cubies.
- **Coordinates** — phase 1: corner twist (3⁷), edge flip (2¹¹), UD-slice
  combination (C(12,4)); phase 2: corner permutation (8!), UD-edge
  permutation (8!), slice permutation (4!). All move tables and pruning
  tables (twist×slice, flip×slice, corner×slice-perm, UD-edge×slice-perm)
  are generated at runtime by BFS in well under a second.
- **Search** — phase-1 IDA* into the G1 subgroup, enumerating several
  phase-1 solutions per depth (not just the first); each is completed by a
  phase-2 IDA* inside G1. Total-length targets increase until no shorter
  solution can exist, the inverse cube is also solved and the shorter
  answer kept, and the final sequence is simplified (adjacent same-face
  moves merged/cancelled).
- **Determinism** — search is budgeted by node count only; the program
  never reads the clock and uses no randomness, so repeated runs produce
  byte-identical output.

## I/O

Reads `$MAKEFUN_INPUT_DIR/<id>/cube.txt` (default `/input`) and writes
`$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (default `/output`) with HTM moves
separated by whitespace.

## License

MIT — see `LICENSE`.
