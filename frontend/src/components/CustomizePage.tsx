/**
 * Workspace personalization and profile editor (`/customize`).
 *
 * In demo mode, customizes the demo persona and starting sample packet.
 * In registered account mode, edits the logged-in user's own profile record
 * with read-only email and no demo filing selector.
 */

import { useState, type FormEvent } from "react";
import type { AuthMode, IndustryOption, SamplePacketInfo, UserProfile } from "../types/audit";
import { PACKET_SHORT_LABELS } from "../lib/audit";
import { PillButton } from "./ui/primitives";

interface CustomizePageProps {
  authMode: AuthMode;
  profile: UserProfile;
  samples: SamplePacketInfo[];
  onSave: (profile: UserProfile) => void;
  onCancel: () => void;
}

const INDUSTRIES: IndustryOption[] = [
  "Fintech",
  "Banking",
  "Audit & Assurance",
  "Startup",
  "Investing",
];

export function CustomizePage({ authMode, profile, samples, onSave, onCancel }: CustomizePageProps) {
  const isAccount = authMode === "account";
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [email, setEmail] = useState(profile.email);
  const [company, setCompany] = useState(profile.company);
  const [industry, setIndustry] = useState<IndustryOption>(profile.industry);
  const [defaultPacketId, setDefaultPacketId] = useState(profile.defaultPacketId);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isAccount) {
      onSave({
        firstName: firstName.trim() || profile.firstName,
        lastName: lastName.trim() || profile.lastName,
        email: profile.email,
        company: company.trim() || profile.company,
        industry,
        defaultPacketId: "",
      });
      return;
    }

    onSave({
      firstName: firstName.trim() || "ASHISH",
      lastName: lastName.trim(),
      email: email.trim() || "ashishjagdale584@gmail.com",
      company: company.trim() || "AuditTrace Labs",
      industry,
      defaultPacketId: defaultPacketId || samples[0]?.sample_id || "infosys_9m_fy26",
    });
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-app)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "36px 18px",
      }}
    >
      <div style={{ width: "100%", maxWidth: 440 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 24,
            fontWeight: 750,
            letterSpacing: "-0.02em",
            color: "#ffffff",
          }}
        >
          {isAccount ? "Edit profile" : "Customize the AuditTrace demo"}
        </h1>
        <p style={{ margin: "8px 0 20px", fontSize: 13.5, lineHeight: 1.55, color: "var(--text-muted)" }}>
          {isAccount
            ? "Update your workspace profile details."
            : "Fill out this short form and the dashboard refreshes with your information."}
        </p>

        <form onSubmit={handleSubmit} className="at-card" style={{ padding: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label htmlFor="cust-first" style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
                  First name
                </label>
                <input
                  id="cust-first"
                  type="text"
                  className="at-input"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="cust-last" style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
                  Last name
                </label>
                <input
                  id="cust-last"
                  type="text"
                  className="at-input"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="cust-email" style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
                Email address
              </label>
              <input
                id="cust-email"
                type="email"
                className="at-input"
                value={email}
                readOnly={isAccount}
                disabled={isAccount}
                style={isAccount ? { opacity: 0.65, cursor: "not-allowed" } : undefined}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="cust-company" style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
                Company name
              </label>
              <input
                id="cust-company"
                type="text"
                className="at-input"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="cust-industry" style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
                Industry
              </label>
              <select
                id="cust-industry"
                className="at-input"
                value={industry}
                onChange={(e) => setIndustry(e.target.value as IndustryOption)}
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind} style={{ background: "var(--surface-raised)" }}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>

            {!isAccount && (
              <div>
                <label htmlFor="cust-packet" style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
                  Demo filing packet
                </label>
                <select
                  id="cust-packet"
                  className="at-input"
                  value={defaultPacketId}
                  onChange={(e) => setDefaultPacketId(e.target.value)}
                >
                  {samples.map((pkt) => (
                    <option key={pkt.sample_id} value={pkt.sample_id} style={{ background: "var(--surface-raised)" }}>
                      {PACKET_SHORT_LABELS[pkt.sample_id] || pkt.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
              <PillButton type="button" variant="outline" size="sm" onClick={onCancel} style={{ padding: "9px 18px" }}>
                Cancel
              </PillButton>
              <PillButton type="submit" variant="blue" size="sm" style={{ padding: "9px 20px" }}>
                {isAccount ? "Save changes" : "Submit"}
              </PillButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
