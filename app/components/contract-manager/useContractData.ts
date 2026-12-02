import { useState, useEffect } from "react";
import type { ContractRecord } from "@/app/lib/contractStore";
import type { PlotMasterRecord } from "@/app/lib/plotMasterData";

/**
 * Hook para gerenciar os dados de contratos e plots mestres
 */
export function useContractData() {
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [plotMasterList, setPlotMasterList] = useState<PlotMasterRecord[]>([]);

  const loadContractsAndPlots = async () => {
    try {
      const resContracts = await fetch(`/api/r2/copy-contract?t=${Date.now()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (resContracts.ok) {
        const dataContracts = await resContracts.json();
        if (Array.isArray(dataContracts.contracts)) {
          setContracts(dataContracts.contracts);
        }
      }

      const resPlots = await fetch("/api/plot-lookup", {
        credentials: "include",
        cache: "no-store",
      });
      if (resPlots.ok) {
        const dataPlots = await resPlots.json();
        if (dataPlots.plots && dataPlots.plots.length > 0) {
          setPlotMasterList(dataPlots.plots);
        }
      }
    } catch {
      // Ignorar falhas silenciosas
    }
  };

  useEffect(() => {
    let active = true;
    const fetchInitial = async () => {
      try {
        const resContracts = await fetch(`/api/r2/copy-contract?t=${Date.now()}`, {
          credentials: "include",
          cache: "no-store",
        });
        if (active && resContracts.ok) {
          const dataContracts = await resContracts.json();
          if (Array.isArray(dataContracts.contracts)) {
            setContracts(dataContracts.contracts);
          }
        }

        const resPlots = await fetch("/api/plot-lookup", {
          credentials: "include",
          cache: "no-store",
        });
        if (active && resPlots.ok) {
          const dataPlots = await resPlots.json();
          if (dataPlots.plots && dataPlots.plots.length > 0) {
            setPlotMasterList(dataPlots.plots);
          }
        }
      } catch {
        // Ignorar falhas silenciosas
      }
    };
    void fetchInitial();
    return () => {
      active = false;
    };
  }, []);

  return {
    contracts,
    setContracts,
    plotMasterList,
    loadContractsAndPlots,
  };
}
