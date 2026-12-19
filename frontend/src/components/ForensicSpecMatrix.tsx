/**
 * Landing-screen "5-Point Forensic Engine Armed" calibrated threshold spec matrix.
 *
 * Replaces plain feature blurbs with the exact mathematical formulas and
 * Pass / Watch / Red Flag thresholds enforced by `backend/checks.py`.
 */

import { Activity, Calculator, FileWarning, GitCompareArrows, ShieldCheck } from "lucide-react";

const SPECS = [
  {
    icon: Activity,
    name: "Cash Conversion",
    formula: "OCF / PAT",
    pass: "≥ 0.80x",
    watch: "0.50x to <0.80x",
    flag: "< 0.50x",
  },
  {
    icon: GitCompareArrows,
    name: "Receivables Divergence",
    formula: "Rec YoY% − Rev YoY%",
    pass: "≤ +10.0 pts",
    watch: "+10.0 to +30.0 pts",
    flag: "> +30.0 pts",
  },
  {
    icon: FileWarning,
    name: "Footnote Debt Recon.",
    formula: "|Note − BS| / BS Debt",
    pass: "≤ 1.00%",
    watch: "1.00% to 5.00%",
    flag: "> 5.00%",
  },
  {
    icon: ShieldCheck,
    name: "Related-Party Exposure",
    formula: "RPT Total / Revenue",
    pass: "≤ 10.0%",
    watch: "10.0% to 15.0%",
    flag: "> 15.0%",
  },
  {
    icon: Calculator,
    name: "Cross-Footing Audit",
    formula: "|Reported − Computed|",
    pass: "= ₹0 Cr",
    watch: "Exact check",
    flag: "> ₹0 Cr",
  },
];

export function ForensicSpecMatrix() {
  return (
    <section
      aria-label="5-Point Forensic Engine Armed"
      className="rounded-xl border border-line bg-surface overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-elevated px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-pass" />
          <h2 className="text-sm font-bold text-ink">5-Point Forensic Engine Armed</h2>
        </div>
        <span className="font-mono text-xs text-ink-muted">
          Missing footnotes → Needs source (never defaulted to 0)
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-canvas/70 text-xs text-ink-muted">
            <tr>
              <th className="px-5 py-2.5 font-semibold">Check</th>
              <th className="px-4 py-2.5 font-semibold">Formula</th>
              <th className="px-4 py-2.5 font-semibold text-pass">Pass</th>
              <th className="px-4 py-2.5 font-semibold text-watch">Watch</th>
              <th className="px-5 py-2.5 font-semibold text-flag">Red Flag</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {SPECS.map((spec) => {
              const Icon = spec.icon;
              return (
                <tr key={spec.name} className="hover:bg-parchment/30">
                  <td className="px-5 py-3 font-semibold text-ink whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <Icon className="h-4 w-4 text-cyan-accent shrink-0" />
                      {spec.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-secondary whitespace-nowrap">
                    {spec.formula}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-pass whitespace-nowrap">
                    {spec.pass}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-watch whitespace-nowrap">
                    {spec.watch}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs font-medium text-flag whitespace-nowrap">
                    {spec.flag}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
