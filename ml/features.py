"""Turns a CV and a job into four numbers. Every number compares the CV with the job."""
import re

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

NAMES = ["Job words found in the CV", "Similar to the job post", "Similar to CVs HR shortlisted for this job", "Years of experience"]
WORD = r"(?u)\b[a-z]{3,}\b"


def clean(cv: str) -> str:
    # "[removed]" would itself say "something about this person was hidden", so drop it too
    return cv.replace("[removed]", " ").lower()


def keyword_share(cv: str, keywords: list[str]) -> float:
    text = clean(cv)
    return sum(bool(re.search(rf"\b{re.escape(k)}", text)) for k in keywords) / len(keywords)


def years(cv: str) -> int:
    found = re.search(r"(\d+)\+? years", cv)
    return min(int(found.group(1)), 10) if found else 0


class Features:
    """Learns word weights, and what shortlisted CVs look like, from the training pairs only."""

    def __init__(self, jobs: dict):
        self.jobs = jobs

    def fit(self, pairs, labels):
        self.tfidf = TfidfVectorizer(token_pattern=WORD, stop_words="english", sublinear_tf=True)
        cvs = self.tfidf.fit_transform(pairs.cv.map(clean))
        self.job_vectors = {k: self.tfidf.transform([j["jd"].lower()]) for k, j in self.jobs.items()}
        self.looks_right = {}
        for job in self.jobs:
            mine, yes = (pairs.job == job).to_numpy(), labels == 1
            self.looks_right[job] = np.asarray(cvs[mine & yes].mean(axis=0) - cvs[mine & ~yes].mean(axis=0)).ravel()
        return self

    def transform(self, pairs) -> np.ndarray:
        cvs = self.tfidf.transform(pairs.cv.map(clean))
        return np.array([[
            keyword_share(row.cv, self.jobs[row.job]["keywords"]),
            (cvs[i] @ self.job_vectors[row.job].T).toarray()[0, 0],
            (cvs[i] @ self.looks_right[row.job]).item(),
            years(row.cv),
        ] for i, row in enumerate(pairs.itertuples())])
