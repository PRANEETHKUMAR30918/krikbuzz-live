# Win-probability calibration

The live endpoint currently returns a transparent `heuristic-v1` estimate. It is **not calibrated** and must not be presented as a statistically validated probability.

## Evaluation input

Prepare a JSON array of independent historical second-innings prediction snapshots. Each item must contain:

- `probability`: model batting-team win probability at the snapshot, from 0 to 1.
- `outcome`: 1 if the batting team ultimately won, otherwise 0.

Avoid multiple highly correlated snapshots from the same match in both training and holdout evaluation. Split by match, not by row, to prevent leakage.

## Run the evaluator

```bash
node server/scripts/evaluate-win-probability.js data/win-probability-history.json
```

The report includes Brier score, ten-bin reliability data and expected calibration error. It requires at least 100 outcomes before it can mark the sample as sufficient; a separate holdout set and domain review are still required before replacing the current heuristic.

No historical results dataset is bundled, so the project does not claim that its win probabilities are calibrated.
