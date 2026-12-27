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


## Build historical observations from Cricsheet JSON

Cricsheet publishes downloadable ball-by-ball JSON archives for supported competitions and formats. This repository includes a reproducible dataset builder that samples the existing `heuristic-v1` chase estimate once per completed over in the second innings and labels it against the actual match outcome. It excludes matches without a decisive winner, unsupported formats, invalid targets and snapshots after the chase is decided.

1. Download a limited-overs JSON archive from [Cricsheet downloads](https://cricsheet.org/downloads/).
2. Extract the archive into a directory, for example `data/cricsheet/t20s/`.
3. Build observations:

```bash
node server/scripts/build-cricsheet-win-probability-dataset.js data/cricsheet/t20s data/win-probability-history.json
```

4. Train and evaluate the match-grouped isotonic mapping:

```bash
node server/scripts/calibrate-win-probability.js data/win-probability-history.json data/win-probability-calibration.json
```

5. Inspect the holdout Brier score and expected calibration error. Only deploy the artifact if both improve on the untouched holdout and the dataset contains at least 500 over-level observations across 20 distinct matches. A broader competition sample is recommended.

Cricsheet data is published under the Open Data Commons Attribution License (ODC-By). Preserve attribution to [Cricsheet](https://cricsheet.org/) when redistributing derived datasets. The repository does not bundle third-party match data or a pre-trained calibration artifact. A script and a valid data source do not themselves prove calibration: the model remains labelled heuristic until the artifact has actually been generated, reviewed and enabled.
