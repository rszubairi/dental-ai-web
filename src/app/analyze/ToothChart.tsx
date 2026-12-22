type Detection = {
  fdi_number: string;
  detector_fdi_number?: string | null;
  suggested_fdi_number?: string | null;
  confidence: number;
  pathology?: string | null;
  pathology_confidence?: number | null;
  assessment_status?: string | null;
  depth_status?: string | null;
  findings?: string[] | null;
  review_findings?: string[] | null;
  finding_scores?: Record<string, number> | null;
};

export type AnalyzeResult = {
  model: string;
  detections: Detection[];
  missing_teeth: string[];
  uncertain_teeth?: { fdi_number: string; reason: string }[];
  absent_wisdom_teeth?: string[];
  numbering_review_quadrants?: string[];
  landmarks?: Record<string, number[][]> | null;
};

const labels: Record<string, string> = {
  caries: "Caries",
  deep_caries: "Deep caries",
  periapical_lesion: "Periapical lesion",
  impacted: "Impacted",
  restored: "Restoration",
  rct: "Root canal filling",
  filling: "Filling",
  crown: "Crown or bridge",
  possible_numbering_error: "Possible numbering error",
  possible_detector_miss: "Possible missed detection",
};

function Findings({ tooth }: { tooth: Detection }) {
  const primary = tooth.pathology;
  // Older classifiers return just one pathology. An explicit empty findings
  // list from the multilabel API takes precedence over the legacy field.
  const detected = tooth.findings ??
    (primary && primary !== "healthy" && primary !== "needs_review" ? [primary] : []);
  const review = tooth.review_findings ?? [];
  function label(key: string) {
    const score = tooth.finding_scores?.[key] ??
      (key === primary ? tooth.pathology_confidence : null);
    return (labels[key] ?? key.replaceAll("_", " ")) + (score != null ? ` · ${score.toFixed(2)}` : "");
  }
  if (!detected.length && !review.length) {
    if (tooth.assessment_status === "needs_review" || primary === "needs_review") return <>Needs review</>;
    if (tooth.assessment_status === "no_finding_detected" || primary === "healthy") return <>No finding detected</>;
    return <>No assessment available</>;
  }
  return (
    <div className="space-y-1.5">
      {detected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {detected.map((key) => (
            <span key={key} className="rounded-md bg-muted px-2 py-1">{label(key)}</span>
          ))}
        </div>
      )}
      {review.length > 0 && (
        <div className="text-amber-800 dark:text-amber-300">
          <strong>Review</strong> {review.map(key => key === "deep_caries" && tooth.depth_status === "uncertain"
            ? "Caries depth uncertain" : label(key)).join(", ")}
        </div>
      )}
    </div>
  );
}

export function ToothChart({ result }: { result: AnalyzeResult }) {
  if (result.model === "landmarks") return null;
  const quadrants = result.numbering_review_quadrants ?? [];
  const uncertain = result.uncertain_teeth ?? [];
  const wisdom = result.absent_wisdom_teeth ?? [];
  const full = result.model === "full_assessment";
  return (
    <section aria-label="Tooth chart" className="space-y-4 text-sm">
      {(quadrants.length > 0 || uncertain.length > 0) && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
          {quadrants.length > 0 && (
            <p className="font-semibold">Verify FDI numbering in {quadrants.map(q => "Q" + q).join(", ")}</p>
          )}
          {uncertain.length > 0 && (
            <>
              <h3 className="font-medium">Uncertain sites for review ({uncertain.length})</h3>
              <ul className="grid gap-1 sm:grid-cols-2">
                {uncertain.map(site => (
                  <li key={site.fdi_number}>
                    <strong>FDI {site.fdi_number}</strong> · {labels[site.reason] ?? site.reason.replaceAll("_", " ")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <div className="space-y-1">
        <p><strong>Likely missing ({result.missing_teeth.length})</strong> {result.missing_teeth.join(", ") || "None flagged"}</p>
        {wisdom.length > 0 && <p><strong>Third molars not detected</strong> {wisdom.join(", ")}</p>}
      </div>
      <div>
        <h3 className="font-semibold">Detected teeth ({result.detections.length})</h3>
        <p className="mt-1 text-xs text-muted-foreground">Model scores range from 0 to 1. They are not calibrated probabilities.</p>
      </div>
      {result.detections.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="w-14 pb-2">FDI</th>
              <th scope="col" className="w-24 pb-2">Detection</th>
              {full && <th scope="col" className="pb-2">Findings and review</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {result.detections.slice().sort((a, b) => a.fdi_number.localeCompare(b.fdi_number)).map(d => (
              <tr key={d.fdi_number}>
                <th scope="row" className="py-2 font-mono">
                  {d.fdi_number}
                  {d.suggested_fdi_number && (
                    <span className="block font-sans text-xs text-amber-800 dark:text-amber-300">
                      Check {d.suggested_fdi_number}
                    </span>
                  )}
                  {d.detector_fdi_number && (
                    <span className="block font-sans text-xs text-amber-800 dark:text-amber-300">
                      was {d.detector_fdi_number}
                    </span>
                  )}
                </th>
                <td className="py-2 tabular-nums text-muted-foreground">{d.confidence.toFixed(2)}</td>
                {full && <td className="py-2"><Findings tooth={d} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
