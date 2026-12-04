# Evaluation run 2026-12-04 (retrieval)

- Commit: `0d72383`
- Embedding model and dimensions: `gemini-embedding-001` (768)
- Chat model: `gemini-3.5-flash-lite`
- Chunk size and overlap: 800 / 120
- Top K: 6
- Threshold: none (uncalibrated)
- Dataset version: v1 (30 items across 4 sample docs)

## Score Distribution & Threshold Calibration

- Groundable questions (n=24): min=0.6622, max=0.8270
- Unanswerable questions (n=6): min=0.4471, max=0.5317
- Recommended midpoint cutoff: **0.60**

| Threshold | Unanswerable refused | Groundable false refusals |
|---|---|---|
| 0.45 | 16.7% (1/6) | 0.0% (0/24) |
| 0.50 | 33.3% (2/6) | 0.0% (0/24) |
| 0.55 | 100.0% (6/6) | 0.0% (0/24) |
| 0.60 | 100.0% (6/6) | 0.0% (0/24) |
| 0.65 | 100.0% (6/6) | 0.0% (0/24) |
| 0.70 | 100.0% (6/6) | 8.3% (2/24) |

## Results

| Metric | Target | Result |
|---|---|---|
| Retrieval hit@6 | >= 80% | 100.0% (24/24) |
| NOT_FOUND accuracy (threshold) | >= 80% | Pending threshold |
| False refusal rate (threshold) | <= 10% | Pending threshold |

## Failures and changes

- **q023** (unanswerable): Score 0.5076 passed threshold none.
- **q024** (unanswerable): Score 0.4595 passed threshold none.
- **q025** (unanswerable): Score 0.4471 passed threshold none.
- **q026** (unanswerable): Score 0.5317 passed threshold none.
- **q027** (unanswerable): Score 0.5315 passed threshold none.
- **q028** (unanswerable): Score 0.5306 passed threshold none.

## Manual faithfulness check

Sentences checked: 0 (retrieval-only run).
