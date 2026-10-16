"use client";

import type { MapbiomasCheck } from "../lib/types";
import { useTranslation } from "../hooks/useTranslation";

type Props = {
  carConfirmed: boolean;
  onCarConfirmedChange: (checked: boolean) => void;
  mapbiomasConfirmed: boolean;
  onMapbiomasConfirmedChange: (checked: boolean) => void;
  mapbiomasCheck: MapbiomasCheck;
};

export function HumanValidationCard({
  carConfirmed,
  onCarConfirmedChange,
  mapbiomasConfirmed,
  onMapbiomasConfirmedChange,
  mapbiomasCheck,
}: Props) {
  const { tr } = useTranslation();
  return (
    <article className="side-card checklist-card">
      <p className="section-kicker">{tr("Controles obrigatórios", "Required checks")}</p>
      <h3>{tr("Validação humana", "Human validation")}</h3>

      <label className="check-row">
        <input
          type="checkbox"
          checked={carConfirmed}
          onChange={(e) => onCarConfirmedChange(e.target.checked)}
        />
        <span>
          <strong>{tr("CAR conferido", "CAR verified")}</strong>
          <small>{tr("Registro localizado e KML correto.", "Registry found and KML correct.")}</small>
        </span>
      </label>
      <a
        className="text-link"
        href="https://www.registrorural.com.br/"
        target="_blank"
        rel="noreferrer"
      >
        {tr("Abrir Registro Rural ↗", "Open Rural Registry ↗")}
      </a>

      <label className="check-row">
        <input
          type="checkbox"
          disabled={!mapbiomasCheck.checkedAt}
          checked={mapbiomasConfirmed}
          onChange={(e) => onMapbiomasConfirmedChange(e.target.checked)}
        />
        <span>
          <strong>{tr("Resultado MapBiomas revisado", "MapBiomas result reviewed")}</strong>
          <small>
            {mapbiomasCheck.checkedAt
              ? tr("Confirme após interpretar a consulta automática.", "Confirm after interpreting the automatic check.")
              : tr("Faça a consulta automática antes de confirmar.", "Run the automatic check before confirming.")}
          </small>
        </span>
      </label>
      {(mapbiomasCheck.verificationUrl || mapbiomasCheck.mapbiomasUrl) && (
        <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "4px" }}>
          <a
            className="text-link"
            href={mapbiomasCheck.mapbiomasUrl || (mapbiomasCheck.verificationUrl.includes("mapbiomas") ? mapbiomasCheck.verificationUrl : "https://plataforma.brasil.mapbiomas.org/?theme=coverage_lclu")}
            target="_blank"
            rel="noreferrer"
          >
            🇧🇷 {tr("Abrir no MapBiomas Brasil ↗", "Open in MapBiomas Brazil ↗")}
          </a>
          <a
            className="text-link"
            href={mapbiomasCheck.gfwUrl || (mapbiomasCheck.verificationUrl.includes("globalforestwatch") ? mapbiomasCheck.verificationUrl : "https://www.globalforestwatch.org/map/")}
            target="_blank"
            rel="noreferrer"
            style={{ color: "var(--accent, #0284c7)" }}
          >
            🌍 {tr("Abrir no Global Forest Watch ↗", "Open in Global Forest Watch ↗")}
          </a>
        </div>
      )}
    </article>
  );
}
