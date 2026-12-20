/**
 * Public Landing Page (`/`) matching AuditTrace-Implementation-Spec-FINAL.pdf §3.1.
 *
 * Pure black `#000000` canvas, Revolut-inspired minimal restraint, glowing
 * Integrity Orb with floating verdict cards, 4-stat band, Five Checks section,
 * Proof Layers section, Pricing cards, Closing CTA, and Footer.
 */

import type { AppRoute } from "../types/audit";
import { Chip, PillButton, VerdictPill } from "./ui/primitives";

interface LandingPageProps {
  onNavigate: (route: AppRoute, query?: string) => void;
  onEnterDemo: () => void;
}

const STAT_CARDS = [
  { value: "5", label: "Forensic checks on every filing" },
  { value: "₹0", label: "Cross-foot tolerance — exact or flagged" },
  { value: "100%", label: "Deterministic math — AI never computes" },
  { value: "3", label: "Proof layers — code, cells, page quotes" },
];

const CHECK_CARDS = [
  {
    name: "Cash Conversion",
    formula: "OCF / PAT",
    question: "Is profit turning into cash, or only paper?",
  },
  {
    name: "Receivables Divergence",
    formula: "Rec YoY% − Rev YoY%",
    question: "Are customers paying slower than sales grow?",
  },
  {
    name: "Footnote Debt Recon.",
    formula: "|Note − BS| / BS Debt",
    question: "Does hidden footnote debt match the balance sheet?",
  },
  {
    name: "Related-Party Exposure",
    formula: "RPT / Revenue",
    question: "How much revenue comes from insiders?",
  },
  {
    name: "Cross-Footing Audit",
    formula: "|Reported − Computed|",
    question: "Do the totals actually add up? Exact to the rupee.",
  },
];

const PROOF_CARDS = [
  {
    layer: "LAYER 1",
    title: "Executed Python",
    text: "Every verdict shows the exact code that ran and its output. Re-run it yourself.",
    examples: ["OCF / PAT = 25,438 / 20,939 → 1.21x"],
  },
  {
    layer: "LAYER 2",
    title: "Cell coordinates",
    text: "Each number traces to Sheet!Cell with its formula — no floating claims.",
    examples: ["CashFlow!C7", "PnL!C9"],
  },
  {
    layer: "LAYER 3",
    title: "Page citations",
    text: "Verbatim PDF quotes with page numbers, side by side with the spreadsheet.",
    examples: ["[Page 2] Infosys 9M FY26"],
  },
];

export function LandingPage({ onNavigate, onEnterDemo }: LandingPageProps) {
  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div style={{ background: "var(--bg-landing)", minHeight: "100vh", color: "var(--text-primary)" }}>
      {/* Top navigation */}
      <header
        style={{
          maxWidth: 1080,
          margin: "0 auto",
          padding: "14px 18px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 28 }}>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            style={{
              background: "transparent",
              border: "none",
              color: "#ffffff",
              fontSize: 19,
              fontWeight: 800,
              letterSpacing: "-0.02em",
              cursor: "pointer",
              padding: 0,
            }}
          >
            AuditTrace
          </button>

          <nav style={{ display: "flex", alignItems: "center", gap: 20 }}>
            {[
              { label: "Product", id: "product" },
              { label: "Checks", id: "checks" },
              { label: "Proof", id: "proof" },
              { label: "Pricing", id: "pricing" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className="at-transition"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-secondary)",
                  fontSize: 13.5,
                  fontWeight: 500,
                  cursor: "pointer",
                  padding: "4px 2px",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = "#ffffff")}
                onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-secondary)")}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            onClick={() => onNavigate("/signin", "mode=login")}
            className="at-transition"
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-secondary)",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
              padding: "6px 10px",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#ffffff")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-secondary)")}
          >
            Log in
          </button>
          <PillButton variant="white" size="sm" onClick={() => onNavigate("/signin", "mode=signup")}>
            Sign up
          </PillButton>
        </div>
      </header>

      {/* Hero section */}
      <section
        id="product"
        style={{
          maxWidth: 1080,
          margin: "0 auto",
          padding: "44px 18px 28px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 36,
        }}
      >
        <div style={{ flex: "1 1 320px", minWidth: 260, maxWidth: 560 }}>
          <h1
            style={{
              margin: 0,
              fontSize: "clamp(32px, 6vw, 54px)",
              fontWeight: 800,
              lineHeight: 1.04,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            Verify filings.
            <br />
            Trust every number.
          </h1>
          <p
            style={{
              margin: "18px 0 26px",
              fontSize: 15,
              lineHeight: 1.55,
              color: "var(--text-secondary)",
              maxWidth: 510,
            }}
          >
            AuditTrace AI cross-checks corporate filings against their own spreadsheets — five
            forensic checks, deterministic math, and proof for every verdict. AI plans. Python
            computes. You decide.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <PillButton variant="white" onClick={() => onNavigate("/signin", "mode=signup")}>
              Get started
            </PillButton>
            <PillButton variant="outline" onClick={onEnterDemo}>
              View live demo
            </PillButton>
          </div>
        </div>

        {/* Integrity orb visual (decorative) */}
        <div
          style={{
            flex: "0 1 300px",
            minWidth: 240,
            display: "flex",
            justifyContent: "center",
            padding: "20px 18px",
          }}
        >
          <div
            style={{
              position: "relative",
              width: 250,
              height: 250,
              borderRadius: "50%",
              background:
                "conic-gradient(from 210deg, #3a3f52, #14161f 30%, #565e7d 55%, #14161f 80%, #3a3f52)",
              boxShadow:
                "inset 0 0 0 26px #0b0c12, inset 0 0 60px rgba(79, 107, 255, 0.35), 0 0 80px rgba(79, 107, 255, 0.10)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 52,
                borderRadius: "50%",
                background: "radial-gradient(circle at 35% 30%, #2b3350, #0b0c12)",
                border: "1px solid #2a2f42",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                padding: 12,
              }}
            >
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                }}
              >
                INTEGRITY
              </span>
              <span
                className="font-mono tabular-nums"
                style={{
                  marginTop: 4,
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "#ffffff",
                  lineHeight: 1.05,
                }}
              >
                100/100
              </span>
              <span
                style={{
                  marginTop: 6,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: "var(--pass)",
                }}
              >
                5/5 checks pass
              </span>
            </div>

            {/* Floating Pass card */}
            <div
              className="at-orb-float"
              style={{
                position: "absolute",
                bottom: 8,
                left: -24,
                background: "var(--surface)",
                border: "1px solid var(--border-strong)",
                borderRadius: 12,
                padding: "9px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 5,
                boxShadow: "0 10px 30px rgba(0, 0, 0, 0.55)",
              }}
            >
              <VerdictPill status="pass" />
              <span className="font-mono tabular-nums" style={{ fontSize: 11.5, color: "#ffffff" }}>
                Cash conversion 1.21x
              </span>
            </div>

            {/* Floating Red Flag card */}
            <div
              className="at-orb-float-delayed"
              style={{
                position: "absolute",
                top: 12,
                right: -18,
                background: "var(--surface)",
                border: "1px solid var(--border-strong)",
                borderRadius: 12,
                padding: "9px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 5,
                boxShadow: "0 10px 30px rgba(0, 0, 0, 0.55)",
              }}
            >
              <VerdictPill status="red_flag" />
              <span className="font-mono tabular-nums" style={{ fontSize: 11.5, color: "#ffffff" }}>
                Gap ₹250 Cr
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Stat band */}
      <section
        style={{
          maxWidth: 1080,
          margin: "0 auto",
          padding: "20px 18px 40px",
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        {STAT_CARDS.map((stat) => (
          <div
            key={stat.value + stat.label}
            className="at-card"
            style={{ flex: "1 1 180px", padding: "13px 15px" }}
          >
            <div
              className="font-mono tabular-nums"
              style={{ fontSize: 22, fontWeight: 800, color: "#ffffff", lineHeight: 1.2 }}
            >
              {stat.value}
            </div>
            <div style={{ marginTop: 4, fontSize: 12, color: "var(--text-muted)" }}>
              {stat.label}
            </div>
          </div>
        ))}
      </section>

      {/* Five checks section */}
      <section
        id="checks"
        style={{
          borderTop: "1px solid var(--section-line)",
          padding: "46px 18px",
        }}
      >
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <h2
            style={{
              margin: 0,
              fontSize: "clamp(22px, 4vw, 34px)",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            Five checks. Zero guesswork.
          </h2>
          <p
            style={{
              margin: "10px 0 22px",
              fontSize: 14.5,
              lineHeight: 1.55,
              color: "var(--text-secondary)",
              maxWidth: 680,
            }}
          >
            Every filing runs the same forensic battery — the checks an auditor would run, executed
            by sandboxed Python against the filing&apos;s own numbers.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))",
              gap: 10,
            }}
          >
            {CHECK_CARDS.map((check) => (
              <div
                key={check.name}
                className="at-card at-transition"
                style={{ padding: "15px 15px", display: "flex", flexDirection: "column", gap: 8 }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--border-strong)")}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
              >
                <div style={{ fontSize: 14, fontWeight: 650, color: "#ffffff" }}>{check.name}</div>
                <div
                  className="font-mono"
                  style={{ fontSize: 12, color: "var(--accent-link)" }}
                >
                  {check.formula}
                </div>
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: "var(--text-muted)" }}>
                  {check.question}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Proof, not promises section */}
      <section
        id="proof"
        style={{
          borderTop: "1px solid var(--section-line)",
          padding: "46px 18px",
        }}
      >
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <h2
            style={{
              margin: "0 0 20px",
              fontSize: "clamp(22px, 4vw, 34px)",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            Proof, not promises.
          </h2>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {PROOF_CARDS.map((card) => (
              <div
                key={card.layer}
                className="at-card"
                style={{ flex: "1 1 220px", padding: "16px 16px" }}
              >
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                  }}
                >
                  {card.layer}
                </div>
                <div style={{ marginTop: 8, fontSize: 14.5, fontWeight: 650, color: "#ffffff" }}>
                  {card.title}
                </div>
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: 12.5,
                    lineHeight: 1.55,
                    color: "var(--text-muted)",
                  }}
                >
                  {card.text}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                  {card.examples.map((ex) => (
                    <span
                      key={ex}
                      className="font-mono tabular-nums"
                      style={{
                        fontSize: 11,
                        color: "var(--code)",
                        background: "var(--surface-proof)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: 6,
                        padding: "3px 7px",
                      }}
                    >
                      {ex}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing section */}
      <section
        id="pricing"
        style={{
          borderTop: "1px solid var(--section-line)",
          padding: "46px 18px",
        }}
      >
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <h2
            style={{
              margin: "0 0 20px",
              fontSize: "clamp(22px, 4vw, 34px)",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            Pricing
          </h2>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <div
              className="at-card"
              style={{
                flex: "1 1 240px",
                padding: 18,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 650, color: "var(--text-secondary)" }}>Demo</div>
              <div className="font-mono tabular-nums" style={{ fontSize: 26, fontWeight: 800 }}>
                Free
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--text-muted)", flex: 1 }}>
                All 5 sample packets, full proof drawer, follow-up recalculations.
              </p>
              <PillButton variant="outline" size="sm" onClick={onEnterDemo} style={{ alignSelf: "flex-start" }}>
                Open the live demo
              </PillButton>
            </div>

            <div
              className="at-card"
              style={{
                flex: "1 1 240px",
                padding: 18,
                borderColor: "var(--accent)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 650, color: "#ffffff" }}>Analyst</span>
                <Chip>Most popular</Chip>
              </div>
              <div className="font-mono tabular-nums" style={{ fontSize: 26, fontWeight: 800 }}>
                ₹499 <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-muted)" }}>/ month</span>
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--text-muted)", flex: 1 }}>
                Upload your own filings, saved history, report export.
              </p>
              <PillButton variant="blue" size="sm" onClick={() => onNavigate("/signin", "mode=signup")} style={{ alignSelf: "flex-start" }}>
                Get started
              </PillButton>
            </div>

            <div
              className="at-card"
              style={{
                flex: "1 1 240px",
                padding: 18,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 650, color: "var(--text-secondary)" }}>Team</div>
              <div className="font-mono tabular-nums" style={{ fontSize: 26, fontWeight: 800 }}>
                Custom
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--text-muted)", flex: 1 }}>
                Shared workspaces, API access, priority support.
              </p>
              <PillButton variant="outline" size="sm" onClick={() => onNavigate("/signin", "mode=signup")} style={{ alignSelf: "flex-start" }}>
                Talk to us
              </PillButton>
            </div>
          </div>
          <p style={{ margin: "12px 0 0", fontSize: 11.5, color: "var(--text-faint)" }}>
            Illustrative demo tiers
          </p>
        </div>
      </section>

      {/* Bottom CTA */}
      <section
        style={{
          borderTop: "1px solid var(--section-line)",
          padding: "56px 18px",
          textAlign: "center",
        }}
      >
        <h2
          style={{
            margin: "0 0 20px",
            fontSize: "clamp(24px, 4vw, 36px)",
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "#ffffff",
          }}
        >
          See it on a real filing.
        </h2>
        <PillButton variant="white" onClick={onEnterDemo}>
          Open the live demo
        </PillButton>
      </section>

      {/* Footer */}
      <footer
        style={{
          borderTop: "1px solid var(--section-line)",
          padding: "22px 18px 34px",
        }}
      >
        <div
          style={{
            maxWidth: 1080,
            margin: "0 auto",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 20 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: "#ffffff" }}>AuditTrace</span>
            {[
              { label: "Product", id: "product" },
              { label: "Checks", id: "checks" },
              { label: "Proof", id: "proof" },
              { label: "Pricing", id: "pricing" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  fontSize: 12.5,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            AuditTrace AI · Pune Finance Sprint
          </span>
        </div>
      </footer>
    </div>
  );
}
