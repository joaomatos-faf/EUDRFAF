import { listR2Objects, type R2ObjectItem } from "@/app/lib/r2";
import { getContracts, loadContractsFromR2 } from "@/app/lib/contractStore";
import { getPublishedPlots, loadPublishedPlotsFromR2 } from "@/app/lib/clientPortalStore";
import { getMasterList } from "@/app/lib/plotMasterData";
import { getAuthenticatedSession, isAuthorizedForStorageKey } from "@/app/lib/auth";

type FileMeta = {
  producer?: string;
  farm?: string;
  supplier?: string;
  region?: string;
  hectares?: number;
  contractCode?: string;
};

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function sanitizeSegment(str: string): string {
  return (str || "GERAL")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .toUpperCase();
}

function categorizeFile(key: string, ext: string): string {
  const lowerKey = key.toLowerCase();
  if (
    lowerKey.startsWith("contratos_clientes/") ||
    lowerKey.startsWith("contracts/") ||
    lowerKey.includes("contrato") ||
    lowerKey.includes("contract")
  ) {
    return "Contratos EUDR";
  }
  if (
    lowerKey.startsWith("mapping_eudr_data/") ||
    lowerKey.startsWith("plots/") ||
    lowerKey.includes("plot") ||
    lowerKey.includes("talhao")
  ) {
    return "Talhões EUDR";
  }
  if (ext === "geojson" || ext === "kml" || ext === "shp") {
    return "Polígonos";
  }
  if (ext === "xlsx" || ext === "csv" || ext === "xls") {
    return "Planilhas";
  }
  if (ext === "zip" || ext === "rar" || ext === "7z" || ext === "tar" || ext === "gz") {
    return "Arquivos ZIP";
  }
  if (
    ext === "json" ||
    lowerKey.includes("users") ||
    lowerKey.includes("log") ||
    lowerKey.includes("index") ||
    lowerKey.includes("meta")
  ) {
    return "Metadados";
  }
  return "Documentos";
}

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória para consultar arquivos." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const prefix = searchParams.get("prefix") || "";
    const filterExt = searchParams.get("ext")?.toLowerCase() || "";
    const search = searchParams.get("search")?.toLowerCase() || "";
    const categoryParam = searchParams.get("category") || "";

    // 1. Lista apenas objetos que realmente existem no bucket R2.
    // Uma falha aqui é reportada como erro: nunca exibimos um catálogo inventado.
    let rawItems: R2ObjectItem[];
    try {
      rawItems = await listR2Objects(prefix, true, true);
    } catch (err) {
      console.warn("⚠️ Falha ao listar objetos do R2:", err);
      return Response.json(
        { error: "Não foi possível listar os arquivos do armazenamento R2." },
        { status: 502 }
      );
    }

    // 2. Metadados (produtor, fazenda, contrato...) indexados por chave, usados só para
    // enriquecer arquivos existentes — nunca para criar entradas.
    const metaByKey = new Map<string, FileMeta>();

    await loadContractsFromR2().catch(() => []);
    await loadPublishedPlotsFromR2().catch(() => []);

    for (const c of getContracts()) {
      metaByKey.set(`contratos_clientes/${c.contractCode}.geojson`, { contractCode: c.contractCode });
      for (const lot of c.lots || []) {
        for (const plot of lot.plots || []) {
          const meta: FileMeta = {
            producer: plot.producer,
            farm: plot.farm,
            supplier: plot.supplier,
            region: lot.region,
            hectares: plot.hectares,
            contractCode: c.contractCode,
          };
          for (const key of [
            plot.targetGeojsonKey,
            plot.sourceGeojsonKey,
            `contratos_clientes/${c.contractCode}/${plot.plotId}.geojson`,
          ]) {
            if (key && !metaByKey.has(key)) metaByKey.set(key, meta);
          }
        }
      }
    }

    for (const p of getPublishedPlots()) {
      if (p.geojsonKey && !metaByKey.has(p.geojsonKey)) {
        metaByKey.set(p.geojsonKey, {
          producer: p.producer,
          farm: p.farm,
          supplier: p.supplier,
          region: p.region,
          hectares: p.area,
          contractCode: p.contractId,
        });
      }
    }

    for (const plot of getMasterList()) {
      const masterKey = `mapping_eudr_data/${sanitizeSegment(plot.region)}/${sanitizeSegment(plot.producer)}/${sanitizeSegment(plot.farm)}/${plot.plotId}.geojson`;
      if (!metaByKey.has(masterKey)) {
        metaByKey.set(masterKey, {
          producer: plot.producer,
          farm: plot.farm,
          supplier: plot.supplier,
          region: plot.region,
          hectares: plot.hectares,
        });
      }
    }

    // Multi-tenant RBAC filter: each role only sees authorized keys
    const authorizedItems = rawItems
      .map((item) => ({ ...metaByKey.get(item.key), key: item.key, size: item.size, lastModified: item.lastModified }))
      .filter((item) =>
      isAuthorizedForStorageKey(session.role, session.clientName, item.key, "read")
    );

    let totalBytes = 0;
    const categoriesCount: Record<string, number> = {};
    const extensionsCount: Record<string, number> = {};
    const foldersSet = new Set<string>();

    const files = authorizedItems.map((item) => {
      totalBytes += item.size;
      const parts = item.key.split("/");
      const filename = parts.pop() || item.key;
      const folder = parts.length > 0 ? parts.join("/") : "raiz";
      foldersSet.add(folder);

      const ext = filename.includes(".")
        ? filename.split(".").pop()?.toLowerCase() || "outros"
        : "sem-ext";
      const category = categorizeFile(item.key, ext);

      categoriesCount[category] = (categoriesCount[category] || 0) + 1;
      extensionsCount[ext] = (extensionsCount[ext] || 0) + 1;

      return {
        key: item.key,
        filename,
        folder,
        size: item.size,
        sizeFormatted: formatBytes(item.size),
        lastModified: item.lastModified,
        extension: ext,
        category,
        producer: item.producer,
        farm: item.farm,
        supplier: item.supplier,
        region: item.region,
        hectares: item.hectares,
        contractCode: item.contractCode,
        downloadUrl: `/api/r2/download?key=${encodeURIComponent(item.key)}`,
        rawUrl: `/api/r2/download?key=${encodeURIComponent(item.key)}&raw=true`,
      };
    });

    // Apply Filters
    let filteredFiles = files;

    if (categoryParam && categoryParam !== "TODOS") {
      filteredFiles = filteredFiles.filter((f) => f.category === categoryParam);
    }

    if (filterExt && filterExt !== "TODOS") {
      filteredFiles = filteredFiles.filter((f) => f.extension === filterExt);
    }

    if (search) {
      filteredFiles = filteredFiles.filter((f) => {
        const fullSearch = `${f.key} ${f.filename} ${f.folder} ${f.category} ${f.producer || ""} ${f.farm || ""} ${f.supplier || ""} ${f.region || ""} ${f.contractCode || ""}`.toLowerCase();
        return fullSearch.includes(search);
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        total: files.length,
        filteredTotal: filteredFiles.length,
        totalBytes,
        totalSizeFormatted: formatBytes(totalBytes),
        categoriesCount,
        extensionsCount,
        foldersList: Array.from(foldersSet).sort(),
        files: filteredFiles,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    const errorMsg =
      error instanceof Error
        ? error.message
        : "Erro ao listar todos os arquivos do servidor R2.";
    return new Response(JSON.stringify({ error: errorMsg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
