"use client";

import React, { useMemo } from "react";
import type { GeometryData } from "../lib/eudr";
import { evaluateTracesStandard, type TracesCheckStatus } from "../lib/tracesStandard";
import { useTranslation } from "../hooks/useTranslation";

interface TracesStandardCardProps {
  geometry: GeometryData | null;
  plotId?: string;
}

const STATUS_STYLE: Record<TracesCheckStatus, { icon: string; bg: string; border: string; color: string }> = {
  ok: {
    icon: "✅",
    bg: "rgba(16, 185, 129, 0.08)",
    border: "rgba(16, 185, 129, 0.25)",
    color: "#10b981",
  },
  warning: {
    icon: "⚠️",
    bg: "rgba(245, 158, 11, 0.08)",
    border: "rgba(245, 158, 11, 0.28)",
    color: "#f59e0b",
  },
  fail: {
    icon: "❌",
    bg: "rgba(239, 68, 68, 0.08)",
    border: "rgba(239, 68, 68, 0.3)",
    color: "#ef4444",
  },
};

export function TracesStandardCard({ geometry, plotId }: TracesStandardCardProps) {
  const { locale, tr } = useTranslation();

  const report = useMemo(
    () => evaluateTracesStandard(geometry, plotId),
    [geometry, plotId]
  );

  if (!report) return null;

  const badgeStyle =
    report.overallStatus === "compliant"
      ? { bg: "rgba(16, 185, 129, 0.14)", color: "#10b981", text: tr("No padrão TRACES NT", "TRACES NT Compliant") }
      : report.overallStatus === "attention"
        ? { bg: "rgba(245, 158, 11, 0.14)", color: "#f59e0b", text: tr("Atenção em recomendações", "Recommendations to review") }
        : { bg: "rgba(239, 68, 68, 0.14)", color: "#ef4444", text: tr("Fora do padrão TRACES NT", "Non-compliant with TRACES NT") };

  return (
    <section
      style={{
        background: "var(--bg-surface, var(--surface))",
        border: "1px solid var(--border-subtle, var(--line))",
        borderRadius: "16px",
        padding: "18px 20px",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--text-primary, var(--ink))" }}>
            🇪🇺 {tr("Conferência do Padrão TRACES NT (RFC 7946 / EUDR)", "TRACES NT Standard Check (RFC 7946 / EUDR)")}
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "12px", color: "var(--text-secondary, var(--muted))" }}>
            {tr(
              "Exibição diagnóstica em tela. O arquivo GeoJSON exportado mantém exatamente o padrão atual.",
              "On-screen diagnostic view. Exported GeoJSON keeps the exact current structure."
            )}
          </p>
        </div>

        <span
          style={{
            padding: "5px 12px",
            borderRadius: "999px",
            fontSize: "12px",
            fontWeight: 700,
            background: badgeStyle.bg,
            color: badgeStyle.color,
          }}
        >
          {badgeStyle.text} ({report.passedCount}/{report.totalCount})
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "10px",
        }}
      >
        {report.checks.map((item) => {
          const st = STATUS_STYLE[item.status];
          return (
            <div
              key={item.id}
              style={{
                background: st.bg,
                border: `1px solid ${st.border}`,
                borderRadius: "10px",
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px", fontWeight: 700, color: st.color }}>
                <span>{st.icon}</span>
                <span>{locale === "en" ? item.labelEn : item.labelPt}</span>
              </div>
              <div style={{ fontSize: "11.5px", color: "var(--text-secondary, var(--muted))", lineHeight: 1.4 }}>
                {locale === "en" ? item.detailEn : item.detailPt}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
