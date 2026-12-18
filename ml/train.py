"""Trains the small matching model, compares it with the keyword rule, and checks both for bias.

    ml/.venv/Scripts/python ml/train.py      (macOS and Linux: ml/.venv/bin/python)

Writes ml/report.json, which the app shows at /staff/ml, and ml/model.joblib.
"""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from features import NAMES, Features, keyword_share

HERE = Path(__file__).parent
SEED = 7
FAIR = 0.8  # the "four-fifths" rule of thumb


def new_model():
    return make_pipeline(StandardScaler(), LogisticRegression(random_state=SEED))


def out_of_fold(pairs, labels, jobs):
    """Scores every pair with a model that has never seen it."""
    scores = np.zeros(len(pairs))
    for train, test in StratifiedKFold(5, shuffle=True, random_state=SEED).split(pairs, pairs.job + labels.astype(str)):
        features = Features(jobs).fit(pairs.iloc[train], labels[train])
        model = new_model().fit(features.transform(pairs.iloc[train]), labels[train])
        scores[test] = model.predict_proba(features.transform(pairs.iloc[test]))[:, 1]
    return scores


def shortlist(scores, how_many):
    """Picks as many as HR did, so no method looks good by simply choosing more people."""
    # Ties are common for the keyword rule. Break them at random, not by row order.
    order = np.lexsort((np.random.default_rng(SEED).random(len(scores)), -scores))
    chosen = np.zeros(len(scores), bool)
    chosen[order[:how_many]] = True
    return chosen


def recall_at_precision(scores, labels, wanted):
    order = np.argsort(-scores, kind="stable")
    hits = np.cumsum(labels[order])
    precision = hits / np.arange(1, len(labels) + 1)
    good = precision >= wanted
    return float(hits[good].max() / labels.sum()) if good.any() else 0.0


def ratio(chosen, group):
    return chosen[group == "B"].mean() / chosen[group == "A"].mean()


def evaluate(name, chosen, labels, group):
    rng = np.random.default_rng(SEED)
    samples = []
    for _ in range(2000):
        i = rng.integers(0, len(labels), len(labels))
        samples.append(ratio(chosen[i], group[i]))
    low, high = np.percentile(samples, [2.5, 97.5])
    hits = (chosen & (labels == 1)).sum()
    return {
        "name": name, "pairs": len(labels), "precision": hits / chosen.sum(), "recall": hits / labels.sum(), "agreement": (chosen == labels).mean(),
        "shortlist_rate": {g: chosen[group == g].mean() for g in "AB"}, "ratio": ratio(chosen, group), "ratio_low": low, "ratio_high": high,
        # Of the people HR wanted, how many did this method find in each group?
        "found": {g: chosen[(group == g) & (labels == 1)].mean() for g in "AB"},
    }


def main():
    pairs = pd.read_csv(HERE / "data/pairs.csv", dtype={"hr_label": int})
    jobs = json.loads((HERE / "data/jobs.json").read_text(encoding="utf8"))
    labels = pairs.pop("hr_label").to_numpy()
    assert "group" not in pairs.columns, "The group must never reach the model"

    keyword = np.array([keyword_share(r.cv, jobs[r.job]["keywords"]) for r in pairs.itertuples()])
    model = out_of_fold(pairs, labels, jobs)
    many = int(labels.sum())
    methods = {"Keyword rule": shortlist(keyword, many), "ML model": shortlist(model, many)}

    # The group is opened only here, after every decision has been made
    group = pd.read_csv(HERE / "data/groups.csv").set_index("id").group.reindex(pairs.id).to_numpy()
    results = [evaluate("HR panel", labels == 1, labels, group)] + [evaluate(n, c, labels, group) for n, c in methods.items()]
    saved = HERE / "data/screener.json"  # made by `npm run ml:screener`, with real Claude calls
    if saved.exists():
        ai = json.loads(saved.read_text(encoding="utf8"))
        keep = pairs.id.isin(ai).to_numpy()
        chosen = np.array([ai[i] == "shortlist" for i in pairs.id[keep]])
        results.append(evaluate("AI Screener", chosen, labels[keep], group[keep]))

    baseline = results[1]
    at_same = recall_at_precision(model, labels, baseline["precision"])
    final_features = Features(jobs).fit(pairs, labels)
    final = new_model().fit(final_features.transform(pairs), labels)
    report = {
        "pairs": len(pairs), "shortlisted": many, "groups": {g: int((group == g).sum()) for g in "AB"}, "fair_line": FAIR, "methods": results,
        "recall_at_baseline_precision": at_same, "average_precision": {"Keyword rule": average_precision_score(labels, keyword), "ML model": average_precision_score(labels, model)},
        "weights": [{"name": n, "weight": w} for n, w in zip(NAMES, final[-1].coef_[0])],
        "ship": {"beats_baseline": bool(at_same > baseline["recall"]), "passes_bias_check": bool(results[2]["ratio"] >= FAIR)},
    }
    joblib.dump({"features": final_features, "model": final, "version": f"lr-{len(pairs)}"}, HERE / "model.joblib")
    (HERE / "report.json").write_text(json.dumps(report, indent=2, default=float) + "\n", encoding="utf8", newline="\n")

    for r in results:
        print(f"{r['name']:13} precision {r['precision']:.2f}  recall {r['recall']:.2f}  shortlist rate A {r['shortlist_rate']['A']:.2f} B {r['shortlist_rate']['B']:.2f}"
              f"  ratio {r['ratio']:.2f} ({r['ratio_low']:.2f} to {r['ratio_high']:.2f})")
    print(f"Recall at the keyword rule's precision: {at_same:.2f}. Ship: {report['ship']}")


if __name__ == "__main__":
    main()
