"""Scores CVs with the saved model. Reads [{id, job, cv}] and writes {id: score}. Never touches the database."""
import json
import sys
from pathlib import Path

import joblib
import pandas as pd

saved = joblib.load(Path(__file__).parent / "model.joblib")
cvs = pd.DataFrame(json.loads(sys.stdin.buffer.read()))
scores = saved["model"].predict_proba(saved["features"].transform(cvs))[:, 1]
print(json.dumps({"version": saved["version"], "scores": dict(zip(cvs.id, scores.round(3).tolist()))}))
