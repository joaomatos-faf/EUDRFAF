"use client";

import type { FormState, MapbiomasCheck, Municipality } from "../lib/types";
import { useTranslation } from "../hooks/useTranslation";

type Props = {
  form: FormState;
  locationsStatus: "loading" | "ready" | "error";
  locationSuggestionsOpen: boolean;
  municipalitySuggestions: Municipality[];
  exactMunicipalities: Municipality[];
  mapbiomasCheck: MapbiomasCheck;
  mapbiomasReady: boolean;
  onUpdate: (field: keyof FormState, value: string) => void;
  onUpdateMunicipality: (value: string) => void;
  onSelectMunicipalityState: (stateCode: string) => void;
  onSelectMunicipality: (municipality: Municipality) => void;
  onSetLocationSuggestionsOpen: (open: boolean) => void;
  onRetryLocations: () => void;
  onCheckMapbiomas: () => void;
};

export function LocationComplianceCard({
  form,
  locationsStatus,
  locationSuggestionsOpen,
  municipalitySuggestions,
  exactMunicipalities,
  mapbiomasCheck,
  mapbiomasReady,
  onUpdate,
  onUpdateMunicipality,
  onSelectMunicipalityState,
  onSelectMunicipality,
  onSetLocationSuggestionsOpen,
  onRetryLocations,
  onCheckMapbiomas,
}: Props) {
  const { locale, tr } = useTranslation();
  const numberLocale = locale === "en" ? "en-US" : "pt-BR";
  return (
    <article className="card">
      <div className="card-title">
        <span>03</span>
        <div>
          <h3>{tr("Localização e conformidade", "Location and compliance")}</h3>
          <p>
            {tr("Verificação de desmatamento e uso do solo no MapBiomas Brasil (2020–2024).", "Deforestation and land-use check on MapBiomas Brazil (2020–2024).")}
          </p>
        </div>
      </div>

      <div className="form-grid three">
        <label>
          {tr("Região", "Region")}
          <input
            value={form.region}
            onChange={(e) => onUpdate("region", e.target.value)}
            placeholder={
              locationsStatus === "loading"
                ? tr("Carregando…", "Loading…")
                : tr("Preenchida automaticamente", "Filled in automatically")
            }
          />
          <small>
            {tr("Preenchida automaticamente pelo município; você pode alterar se necessário.", "Filled in automatically from the municipality; you can change it if needed.")}
          </small>
        </label>

        <div className="location-field">
          <label htmlFor="municipality">{tr("Município *", "Municipality *")}</label>
          <input
            id="municipality"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={
              locationSuggestionsOpen && municipalitySuggestions.length > 0
            }
            value={form.municipality}
            onFocus={() => onSetLocationSuggestionsOpen(true)}
            onBlur={() =>
              window.setTimeout(() => onSetLocationSuggestionsOpen(false), 120)
            }
            onChange={(e) => {
              onUpdateMunicipality(e.target.value);
              onSetLocationSuggestionsOpen(true);
            }}
            placeholder={tr("Digite e selecione o município", "Type and select the municipality")}
          />
          {locationSuggestionsOpen && municipalitySuggestions.length > 0 && (
            <div className="municipality-suggestions" role="listbox">
              {municipalitySuggestions.map((municipality) => (
                <button
                  type="button"
                  role="option"
                  key={municipality.id}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onSelectMunicipality(municipality)}
                >
                  <strong>{municipality.name}</strong>
                  <span>
                    {municipality.stateCode} · {municipality.stateName}
                  </span>
                </button>
              ))}
            </div>
          )}
          <small>
            {locationsStatus === "loading" ? (
              tr("Carregando lista oficial do IBGE…", "Loading the official IBGE list…")
            ) : locationsStatus === "error" ? (
              <>
                {tr("Não foi possível carregar os municípios.", "Could not load the municipalities.")}{" "}
                <button
                  type="button"
                  className="location-retry"
                  onClick={onRetryLocations}
                >
                  {tr("Tentar novamente", "Try again")}
                </button>
              </>
            ) : (
              tr("Digite ao menos duas letras e clique em uma opção.", "Type at least two letters and click an option.")
            )}
          </small>
        </div>

        {exactMunicipalities.length > 1 && locationsStatus === "ready" ? (
          <label>
            {tr("Estado *", "State *")}
            <select
              value={
                exactMunicipalities.find((item) => item.stateName === form.state)
                  ?.stateCode ?? ""
              }
              onChange={(e) => onSelectMunicipalityState(e.target.value)}
            >
              <option value="">{tr("Selecione o estado", "Select the state")}</option>
              {exactMunicipalities.map((municipality) => (
                <option key={municipality.id} value={municipality.stateCode}>
                  {municipality.stateName} ({municipality.stateCode})
                </option>
              ))}
            </select>
            <small>{tr("Este nome de município existe em mais de um estado.", "This municipality name exists in more than one state.")}</small>
          </label>
        ) : (
          <label>
            {tr("Estado *", "State *")}
            <input
              value={form.state}
              readOnly={locationsStatus !== "error"}
              onChange={(e) => onUpdate("state", e.target.value)}
              placeholder={
                locationsStatus === "loading"
                  ? tr("Carregando…", "Loading…")
                  : tr("Preenchido automaticamente", "Filled in automatically")
              }
            />
          </label>
        )}

        <label>
          {tr("Data do mapeamento", "Mapping date")}
          <input
            type="date"
            value={form.mappedAt}
            onChange={(e) => onUpdate("mappedAt", e.target.value)}
          />
        </label>

        <label>
          {tr("Data da verificação", "Verification date")}
          <input
            type="date"
            value={form.checkedAt}
            onChange={(e) => onUpdate("checkedAt", e.target.value)}
          />
        </label>

        <label>
          {tr("Resultado *", "Result *")}
          <select
            value={form.compliance}
            onChange={(e) => onUpdate("compliance", e.target.value)}
          >
            <option value="">{tr("Selecione", "Select")}</option>
            <option value="Em conformidade">{tr("Em conformidade", "Compliant")}</option>
            <option value="Não conforme">{tr("Não conforme", "Non-compliant")}</option>
            <option value="Revisão necessária">{tr("Revisão necessária", "Review required")}</option>
          </select>
        </label>
      </div>

      {/* MapBiomas Panel */}
      <div className="mapbiomas-panel">
        <div>
          <strong>
            {tr("MapBiomas Brasil · Série Temporal de Cobertura e Uso (2020–2024)", "MapBiomas Brazil · Land Cover and Use Time Series (2020–2024)")}
          </strong>
          <p>
            {tr("O polígono é analisado para verificar se houve supressão de vegetação nativa ou alteração de uso da terra após o marco temporal de 31/12/2020 (EUDR).", "The polygon is analyzed for native vegetation clearing or land-use change after the 31/12/2020 EUDR cutoff date.")}
          </p>
          {!mapbiomasReady && (
            <small className="mapbiomas-prerequisite">
              {tr("Preencha código do talhão, fornecedor, município, estado e responsável pelo mapeamento.", "Fill in the plot code, supplier, municipality, state and mapping officer.")}
            </small>
          )}
        </div>
        <button
          className="secondary-button"
          disabled={!mapbiomasReady || mapbiomasCheck.status === "loading"}
          onClick={onCheckMapbiomas}
        >
          {mapbiomasCheck.status === "loading"
            ? tr("Consultando…", "Checking…")
            : mapbiomasCheck.checkedAt
            ? tr("Consultar novamente", "Check again")
            : tr("Consultar MapBiomas", "Check MapBiomas")}
        </button>
      </div>

      {/* MapBiomas Results */}
      {mapbiomasCheck.status !== "idle" &&
        mapbiomasCheck.status !== "loading" && (
          <div className={`mapbiomas-result ${mapbiomasCheck.status}`}>
            {mapbiomasCheck.status === "clear" && (
              <>
                <strong>
                  {tr("✓ Sem perda de vegetação nativa detectada (2020–2024)", "✓ No native vegetation loss detected (2020–2024)")}
                </strong>
                <p>
                  {tr("A área mantém-se em conformidade com o marco temporal EUDR, sem desmatamento ou supressão de floresta nativa.", "The area remains compliant with the EUDR cutoff date, with no deforestation or native forest clearing.")}
                </p>
              </>
            )}
            {mapbiomasCheck.status === "attention" && (
              <>
                <strong>{tr("! Alteração de cobertura vegetal detectada", "! Vegetation cover change detected")}</strong>
                <p>{tr("Revise a transição de classes de uso do solo no período:", "Review the land-use class transitions in the period:")}</p>
                <ul className="coverage-changes">
                  {mapbiomasCheck.changes.slice(0, 8).map((change, index) => (
                    <li
                      key={`${change.fromYear}-${change.toYear}-${change.className}-${index}`}
                    >
                      <b>
                        {change.fromYear}→{change.toYear}
                      </b>{" "}
                      · {change.className}:{" "}
                      {change.toHa.toLocaleString(numberLocale, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      ha
                    </li>
                  ))}
                  {mapbiomasCheck.changes.length > 8 && (
                    <li>
                      {tr("Mais", "Plus")} {mapbiomasCheck.changes.length - 8} {tr("registro(s). Consulte a análise completa no link.", "more record(s). See the full analysis at the link.")}
                    </li>
                  )}
                </ul>
              </>
            )}
            {mapbiomasCheck.status === "error" && (
              <>
                <strong>{tr("Não foi possível concluir a consulta", "The check could not be completed")}</strong>
                <p>{mapbiomasCheck.message}</p>
              </>
            )}
            {(mapbiomasCheck.verificationUrl || mapbiomasCheck.mapbiomasUrl || mapbiomasCheck.gfwUrl) && (
              <div className="verification-links-group" style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "14px", paddingTop: "14px", borderTop: "1px solid rgba(0,0,0,0.08)" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted, #64748b)" }}>
                  {tr("Auditoria Cruzada de Desmatamento & Conformidade EUDR (Multi-Plataformas):", "Cross-Platform Deforestation & EUDR Compliance Audit:")}
                </span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "8px" }}>
                  <a
                    className="verification-link"
                    href={mapbiomasCheck.mapbiomasUrl || (mapbiomasCheck.verificationUrl && mapbiomasCheck.verificationUrl.includes("mapbiomas") ? mapbiomasCheck.verificationUrl : "https://plataforma.brasil.mapbiomas.org/?theme=coverage_lclu")}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(22, 163, 74, 0.1)", color: "#15803d", textDecoration: "none", border: "1px solid rgba(22, 163, 74, 0.25)" }}
                  >
                    🇧🇷 {tr("MapBiomas Cobertura", "MapBiomas Coverage")} ↗
                  </a>

                  <a
                    className="verification-link"
                    href={mapbiomasCheck.mapbiomasAlertaUrl || "https://alerta.mapbiomas.org/"}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(217, 119, 6, 0.1)", color: "#b45309", textDecoration: "none", border: "1px solid rgba(217, 119, 6, 0.25)" }}
                  >
                    🚨 MapBiomas Alerta ↗
                  </a>

                  <a
                    className="verification-link"
                    href={mapbiomasCheck.gfwUrl || (mapbiomasCheck.verificationUrl && mapbiomasCheck.verificationUrl.includes("globalforestwatch") ? mapbiomasCheck.verificationUrl : "https://www.globalforestwatch.org/map/")}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(3, 105, 161, 0.1)", color: "#0369a1", textDecoration: "none", border: "1px solid rgba(3, 105, 161, 0.25)" }}
                  >
                    🌍 Global Forest Watch (GFW) ↗
                  </a>

                  <a
                    className="verification-link"
                    href={mapbiomasCheck.eufoUrl || "https://forest-observatory.ec.europa.eu/forest/"}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(30, 58, 138, 0.1)", color: "#1e40af", textDecoration: "none", border: "1px solid rgba(30, 58, 138, 0.25)" }}
                  >
                    🇪🇺 {tr("Observatório Europeu (EUFO)", "EU Forest Observatory (EUFO)")} ↗
                  </a>

                  <a
                    className="verification-link"
                    href={mapbiomasCheck.inpeUrl || "https://terrabrasilis.dpi.inpe.br/app/map/deforestation"}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(79, 70, 229, 0.1)", color: "#4338ca", textDecoration: "none", border: "1px solid rgba(79, 70, 229, 0.25)" }}
                  >
                    🛰️ INPE · TerraBrasilis (PRODES) ↗
                  </a>

                  <a
                    className="verification-link"
                    href={form.car ? `https://www.registrorural.com.br/` : (mapbiomasCheck.sicarUrl || "https://www.car.gov.br/#/consultar")}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(13, 148, 136, 0.1)", color: "#0f766e", textDecoration: "none", border: "1px solid rgba(13, 148, 136, 0.25)" }}
                  >
                    📋 {tr("SICAR · Cadastro Rural", "SICAR · Rural Registry")} ↗
                  </a>

                  <a
                    className="verification-link"
                    href={mapbiomasCheck.ibamaUrl || "https://servicos.ibama.gov.br/ctf/publico/areasembargadas/ConsultaPublicaAreasEmbargadas.php"}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, padding: "7px 12px", borderRadius: "6px", background: "rgba(190, 18, 60, 0.1)", color: "#be123c", textDecoration: "none", border: "1px solid rgba(190, 18, 60, 0.25)" }}
                  >
                    ⚖️ {tr("Embargos IBAMA", "IBAMA Embargoes")} ↗
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

      <label>
        {tr("Observações", "Notes")}
        <textarea
          value={form.notes}
          onChange={(e) => onUpdate("notes", e.target.value)}
          placeholder={tr("Registre evidências, ressalvas ou pendências.", "Record evidence, caveats or pending items.")}
        />
      </label>
    </article>
  );
}
