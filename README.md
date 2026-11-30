# rubiks-cube-solver-01-run-20261129

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/auroranightseeu/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/auroranightseeu/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

A deterministic two-phase Rubik's Cube solver entry for make.fun's [Build the best Rubik's Cube solver](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) bounty: it reads ten scrambled cubes and writes a move sequence for each.

## Status

The entry builds its coordinates, move tables, and pruning tables at runtime. Its search is bounded by node counts rather than wall-clock readings, so repeated runs produce byte-identical answers.

Measured on the practice set (`grade-local`, two invocations):

| Item | Value |
|---|---:|
| Score | `616.625` |
| `passed` / `answered` | `1` / `10` |
| Solution lengths | `[17,21,21,21,20,21,21,21,22,20]` |
| Total nodes | `2.708.031` |
| Single-run elapsed | `21.147 s` |
| Grade-local elapsed | `47.972 s` / `45.024 s` |
| Entry size | `28.992 B` (`du -sb`) |

## Run

```
node main.ts
```

The program reads `/input/<id>/cube.txt` for `i001` to `i010` and writes `/output/<id>/solution.txt`. For a local run outside the container, set `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR`.

## License

MIT. See [LICENSE](LICENSE).
