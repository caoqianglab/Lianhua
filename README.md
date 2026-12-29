# Lianhua

**When RNA and protein measurements separate pathology groups equally well, do they identify the same people?**

[Download for Windows x64](https://github.com/caoqianglab/Lianhua/releases/latest/download/Lianhua-Windows-x64.zip) · [Example CSV](web/example.csv) · [Source archive](https://github.com/caoqianglab/Lianhua/archive/refs/tags/v1.0.0.zip)

![Lianhua local workspace in a mountain landscape](docs/workspace.png)

A biomarker assay can discriminate two pathology groups while changing the membership of a research subset. Lianhua measures this discrepancy on paired specimens. One view links each person’s position in both assays to the selection boundary, the pathology label and the set of patients retained after switching assays.

## A first analysis

1. Extract the Windows archive. Start **Lianhua.exe** and leave its console open. A browser opens on a private loopback port. The analysis runs locally. Press Ctrl+C in the console to stop.
2. Choose **Open synthetic example**. In the Willow cohort, compare River and Brook at the top 20%. The fixtures illustrate how much patient membership can change when both assays track the same binary label.
3. In **Patient overlap**, select a point on the cutoff curve or move the slider from 5% to 50%. Follow a discrepant group from the paired-rank plot to the patient list. The nominal cutoff expands to include all ties.
4. Open **Pathology** for the two areas under the receiver operating characteristic curve (AUC), their paired difference and uncertainty. **All groups** compares markers across cohorts and exports the summary. **Patient list** exports the records matching the active filters. Keep patient-level exports in the approved research environment.
5. Use **Print report** for a local review copy. Replace the example with your own CSV at any time.

![Analysis of the synthetic example](docs/example.png)

## Input

One row represents one cohort, patient and marker. Use UTF-8 CSV and the six headers below in any order. The example is simulated. It contains no participant records.

| Field | Meaning |
|---|---|
| cohort | Study or analysis stratum with one defined binary endpoint |
| id | A unique pseudonymous patient key within a cohort and marker |
| marker | A matched transcript and total protein with identifiers resolved upstream |
| rna | Numeric RNA measurement. Larger values rank higher |
| protein | Numeric protein measurement in its own assay units |
| label | Pathology status, 1 for positive, 0 for negative, blank for unknown |

Leave missing measurements empty. Zero is a measurement. Duplicate patient keys within a marker and conflicting labels across markers are rejected. If a study has several endpoints, analyze each in its own file. Each group requires 2–12,000 complete pairs. A file can contain up to 75,000 rows and 500 groups within 8 MB.

## How the comparison works

**Which patients remain?** For a fraction *f* of *n* complete pairs, rank each assay separately and include everyone at or above the largest ceil(*fn*)th value. Let A and B denote the resulting lists. Retention is |A ∩ B| / |A|, with RNA as the starting assay. The Jaccard index uses the union as the denominator. Midranks give Spearman correlation. Constant measurements have no defined rank correlation.

**How much overlap follows from pathology alone?** Suppose a class contains *n* people, with *a* and *b* selected by the two assays. Random reassignment of the protein measurements inside that class gives an expected overlap of *ab/n*. The smallest and largest attainable counts are max(0, *a+b−n*) and min(*a,b*). Summing across classes preserves both AUCs exactly. Lianhua reports the excess above this conditional expectation and the exact upper-tail probability from the convolution of two hypergeometric distributions. This calculation requires both classes and complete labels on paired rows.

**How well does each assay distinguish the labels?** Labeled complete pairs contribute to AUC, with half credit for ties. Lianhua uses paired DeLong inference for protein AUC minus RNA AUC, reporting a 95% normal interval bounded by −1 and 1. Inference requires two or more observations per class and positive variance. Benjamini–Hochberg adjustment runs separately across eligible groups for each test at the displayed fraction. Exploring multiple fractions is descriptive.

The analysis concerns high-rank membership within a research cohort. A percentile is a study design choice. It does not establish a diagnostic cutoff, therapeutic indication or interchangeability of laboratory methods.

## Optional assistant

Select **Assistant**, choose DeepSeek, OpenAI or Gemini, confirm an available model ID and paste your key. Review the summary and question before sending. The provider receives the marker, numeric summary and user question. Keep personal and confidential information out of the marker name and question. The local application clears the key field on send or close, has no key store and makes no automatic provider call. Provider availability, retention policies and charges depend on your account. Computation and exports work offline.

## Run from source

Python 3.10 or newer with the standard library suffices.

```console
python lianhua.py
python -m unittest discover -s tests -v
```

To build the Windows executable, install PyInstaller 6 in an isolated environment and run `python -m PyInstaller --onefile --name Lianhua --add-data "web:web" lianhua.py`. Use `python lianhua.py --no-open` for a printed local URL.

For programmatic use, `analysis.analyze(csv_text, fraction=0.20)` returns a dictionary of group summaries, cutoff curves and paired records. Unavailable statistics are returned as `None`.

## Statistical sources and reuse

- [DeLong et al. (1988)](https://pubmed.ncbi.nlm.nih.gov/3203132/) on comparing correlated receiver operating characteristic curves.
- [Benjamini and Hochberg (1995)](https://doi.org/10.1111/j.2517-6161.1995.tb02031.x) on false discovery rate control.

Lianhua is distributed under the [MIT License](LICENSE). If it contributes to a publication, please cite **caoqianglab. Lianhua, version 1.0.0** and link to the [versioned release](https://github.com/caoqianglab/Lianhua/releases/tag/v1.0.0).
