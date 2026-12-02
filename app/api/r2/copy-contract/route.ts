import { getObjectFromR2, uploadToR2 } from "@/app/lib/r2";
import { addContract, updateContract, deleteContract, loadContractsFromR2, saveContractsToR2, ContractRecord, ContractMetadata, ContractLotItem, ContractPlotItem } from "@/app/lib/contractStore";
import { getPublishedPlots, loadPublishedPlotsFromR2, type PublishedPlotRecord } from "@/app/lib/clientPortalStore";
import { getAuthenticatedSession } from "@/app/lib/auth";

function sanitizeSegment(value: string, fallback: string): string {
  if (!value || !value.trim()) return fallback;
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .replace(/_+/g, "_")
    .toUpperCase() || fallback;
}

interface IncomingPlotInput {
  plotId?: string;
  producer?: string;
  supplier?: string;
  farm?: string;
  hectares?: number | string;
}

interface IncomingLotInput {
  lotNumber?: string;
  region?: string;
  plots?: Array<string | IncomingPlotInput>;
  finalClient?: string;
  traceability?: string;
  packKg?: number | string;
  bags?: number | string;
  poRef?: string;
}

async function resolveRealPlotGeojson(
  plotId: string,
  sourceKey: string,
  publishedPlots: PublishedPlotRecord[],
  props: { CLIENTE: string; CONTRATO: string; LOTE: string; HECTARES: number }
): Promise<string | null> {
  const matched = publishedPlots.find((p) => p.plotId === plotId);

  if (matched?.geometry) {
    return JSON.stringify({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { PLOT_ID: plotId, ...props },
          geometry: matched.geometry,
        },
      ],
    });
  }

  // Tenta carregar o GeoJSON real já salvo no R2 (chave do índice publicado ou chave canônica)
  const candidateKeys = [matched?.geojsonKey, sourceKey].filter((k): k is string => Boolean(k));
  for (const candidateKey of candidateKeys) {
    const existingBuffer = await getObjectFromR2(candidateKey);
    if (existingBuffer && existingBuffer.length > 0) {
      return existingBuffer.toString("utf8");
    }
  }

  return null;
}

function isTestEnvironmentRequest(request: Request): boolean {
  try {
    const host = (new URL(request.url).hostname || "").toLowerCase();
    return (
      host === "teste.fafeu.online" ||
      host.startsWith("teste.") ||
      host.endsWith(".workers.dev") ||
      host === "localhost" ||
      host === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

async function processContractLots(
  lots: IncomingLotInput[],
  clientName: string,
  cleanClient: string,
  cleanContractCode: string,
  allowMissingGeojson = false
): Promise<{ processedLots: ContractLotItem[]; missingPlots: string[] }> {
  await loadPublishedPlotsFromR2();
  const publishedPlots = getPublishedPlots();
  const processedLots: ContractLotItem[] = [];
  const missingPlots: string[] = [];

  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i];
    const lotNumber = lot.lotNumber?.trim() || `LOTE_${String(i + 1).padStart(2, "0")}`;
    const cleanLot = sanitizeSegment(lotNumber, `LOTE_${i + 1}`);
    const cleanRegion = sanitizeSegment(lot.region || "GERAL", "GERAL");

    const rawPlots = Array.isArray(lot.plots) ? lot.plots : [];
    const processedPlots: ContractPlotItem[] = [];

    for (let j = 0; j < rawPlots.length; j++) {
      const plotObj = rawPlots[j];
      const rawPlotId = typeof plotObj === "string" ? plotObj : plotObj.plotId || "";
      const plotId = sanitizeSegment(rawPlotId, `TALHAO_${j + 1}`);

      const producer = typeof plotObj === "object" ? (plotObj.producer || plotObj.supplier || "PRODUTOR") : "PRODUTOR";
      const supplier = typeof plotObj === "object" ? (plotObj.supplier || producer) : "FORNECEDOR";
      const farm = typeof plotObj === "object" ? (plotObj.farm || "FAZENDA") : "FAZENDA";
      const hectares = typeof plotObj === "object" ? (Number(plotObj.hectares) || 0) : 0;

      const cleanProducer = sanitizeSegment(producer, "PRODUTOR");
      const cleanSupplier = sanitizeSegment(supplier, "FORNECEDOR");
      const cleanFarm = sanitizeSegment(farm, "FAZENDA");

      const sourceKey = `mapping_eudr_data/${cleanRegion}/${cleanProducer}/${cleanFarm}/${plotId}.geojson`;
      const targetKey = `contratos_clientes/${cleanClient}/${cleanContractCode}/${cleanLot}/${plotId}.geojson`;

      const geojsonContent = await resolveRealPlotGeojson(plotId, sourceKey, publishedPlots, {
        CLIENTE: clientName.trim(),
        CONTRATO: cleanContractCode,
        LOTE: cleanLot,
        HECTARES: hectares,
      });

      if (!geojsonContent) {
        if (allowMissingGeojson) {
          processedPlots.push({
            plotId,
            producer: cleanProducer,
            supplier: cleanSupplier,
            farm: cleanFarm,
            hectares,
            sourceGeojsonKey: "",
            targetGeojsonKey: "",
          });
          continue;
        }
        missingPlots.push(plotId);
        continue;
      }

      // Copiar o arquivo GeoJSON real para a nuvem Cloudflare R2
      const uploadRes = await uploadToR2(targetKey, geojsonContent, "application/geo+json");
      if (!uploadRes?.success) {
        throw new Error(
          uploadRes?.error || `Falha ao gravar o GeoJSON do talhão ${plotId} no Cloudflare R2.`
        );
      }

      processedPlots.push({
        plotId,
        producer: cleanProducer,
        supplier: cleanSupplier,
        farm: cleanFarm,
        hectares,
        sourceGeojsonKey: sourceKey,
        targetGeojsonKey: targetKey,
      });
    }

    processedLots.push({
      id: `lot-${Date.now()}-${i}`,
      lotNumber: cleanLot,
      region: cleanRegion,
      plots: processedPlots,
      finalClient: typeof lot.finalClient === "string" && lot.finalClient.trim() ? lot.finalClient.trim().slice(0, 120) : undefined,
      traceability: typeof lot.traceability === "string" && lot.traceability.trim() ? lot.traceability.trim().slice(0, 300) : undefined,
      packKg: Number(lot.packKg) > 0 ? Number(lot.packKg) : undefined,
      bags: Number(lot.bags) > 0 ? Number(lot.bags) : undefined,
      poRef: typeof lot.poRef === "string" && lot.poRef.trim() ? lot.poRef.trim().slice(0, 80) : undefined,
    });
  }

  return { processedLots, missingPlots };
}

interface IncomingContractBody extends ContractMetadata {
  id?: string;
  contractCode?: string;
  clientName?: string;
  lots?: IncomingLotInput[];
  createdBy?: string;
}

function extractContractMetadata(body: IncomingContractBody): ContractMetadata {
  const cleanStr = (val?: string, max = 160) =>
    typeof val === "string" && val.trim() ? val.trim().slice(0, max) : undefined;
  const cleanNum = (val?: number) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  return {
    officialContractKey: cleanStr(body.officialContractKey, 300),
    officialContractName: cleanStr(body.officialContractName, 180),
    contractDate: cleanStr(body.contractDate, 30),
    harvestYear: cleanStr(body.harvestYear, 30),
    totalBags: cleanNum(body.totalBags),
    netWeightKg: cleanNum(body.netWeightKg),
    ncmCode: cleanStr(body.ncmCode, 30),
    incoterm: cleanStr(body.incoterm, 20),
    portOfOrigin: cleanStr(body.portOfOrigin, 100),
    destinationPort: cleanStr(body.destinationPort, 100),
    consignee: cleanStr(body.consignee, 140),
    finalClient: cleanStr(body.finalClient, 140),
    ddsReferenceNumber: cleanStr(body.ddsReferenceNumber, 60),
    shipmentDate: cleanStr(body.shipmentDate, 30),
    requiredDocuments: cleanStr(body.requiredDocuments, 400),
    notes: cleanStr(body.notes, 600),
  };
}

export async function POST(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória." },
        { status: 401 }
      );
    }

    if (session.role !== "admin" && session.role !== "user") {
      return Response.json(
        { error: "Acesso proibido. Apenas administradores e equipe operacional podem criar contratos." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as IncomingContractBody;
    const {
      contractCode = "",
      clientName = "",
      lots = [],
      createdBy = session.fullName || session.userKey,
    } = body;
    const metadata = extractContractMetadata(body);

    if (!contractCode.trim() || !clientName.trim() || !Array.isArray(lots) || lots.length === 0) {
      return new Response(
        JSON.stringify({ error: "contractCode, clientName e ao menos 1 lote são obrigatórios." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const cleanContractCode = sanitizeSegment(contractCode, "");
    if (!cleanContractCode) {
      return Response.json({ error: "Código de contrato inválido." }, { status: 400 });
    }
    const cleanClient = sanitizeSegment(clientName, "CLIENTE");

    // Garantir sincronização com os contratos salvos no Cloudflare R2
    const existingContracts = await loadContractsFromR2();
    const isDuplicate = existingContracts.some((c) => c.contractCode === cleanContractCode);

    if (isDuplicate) {
      return new Response(
        JSON.stringify({ error: `Já existe um contrato cadastrado com o código "${cleanContractCode}". Por favor, informe um código de contrato diferente.` }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      );
    }

    const allowMissingGeojson = isTestEnvironmentRequest(request);
    const { processedLots, missingPlots } = await processContractLots(
      lots,
      clientName,
      cleanClient,
      cleanContractCode,
      allowMissingGeojson
    );

    if (missingPlots.length > 0) {
      return Response.json(
        {
          error: `Geometria real não encontrada no R2 para o(s) talhão(ões): ${missingPlots.join(", ")}. Publique os polígonos oficiais antes de gerar o pacote do contrato.`,
          missingPlots,
        },
        { status: 422 }
      );
    }

    const record: ContractRecord = {
      id: `cnt-${Date.now()}`,
      contractCode: cleanContractCode,
      clientName: clientName.trim(),
      lots: processedLots,
      createdAt: new Date().toISOString(),
      createdBy,
      ...metadata,
      finalClient: metadata.finalClient || clientName.trim(),
    };

    addContract(record);
    const saved = await saveContractsToR2();
    if (!saved) {
      return Response.json(
        { error: "Falha ao gravar o índice de contratos no Cloudflare R2. Verifique o binding R2_BUCKET." },
        { status: 500 }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Contrato ${cleanContractCode} para o cliente ${clientName} criado com sucesso no R2.`,
        record,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao criar pacote do contrato no R2.";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória." },
        { status: 401 }
      );
    }

    if (session.role !== "admin" && session.role !== "user") {
      return Response.json(
        { error: "Acesso proibido. Apenas administradores e equipe operacional podem atualizar contratos." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as IncomingContractBody;
    const {
      id = "",
      contractCode = "",
      clientName = "",
      lots = [],
      createdBy = session.fullName || session.userKey,
    } = body;
    const metadata = extractContractMetadata(body);

    if (!id || !contractCode.trim() || !clientName.trim() || !Array.isArray(lots) || lots.length === 0) {
      return new Response(
        JSON.stringify({ error: "id, contractCode, clientName e ao menos 1 lote são obrigatórios para edição." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const cleanContractCode = sanitizeSegment(contractCode, "");
    if (!cleanContractCode) {
      return Response.json({ error: "Código de contrato inválido." }, { status: 400 });
    }
    const cleanClient = sanitizeSegment(clientName, "CLIENTE");

    // Carrega índice atual do R2 antes de atualizar para não sobrescrever contratos em cold start
    await loadContractsFromR2();

    const allowMissingGeojson = isTestEnvironmentRequest(request);
    const { processedLots, missingPlots } = await processContractLots(
      lots,
      clientName,
      cleanClient,
      cleanContractCode,
      allowMissingGeojson
    );

    if (missingPlots.length > 0) {
      return Response.json(
        {
          error: `Geometria real não encontrada no R2 para o(s) talhão(ões): ${missingPlots.join(", ")}. Publique os polígonos oficiais antes de atualizar o contrato.`,
          missingPlots,
        },
        { status: 422 }
      );
    }

    const record: ContractRecord = {
      id,
      contractCode: cleanContractCode,
      clientName: clientName.trim(),
      lots: processedLots,
      createdAt: new Date().toISOString(),
      createdBy,
      ...metadata,
      finalClient: metadata.finalClient || clientName.trim(),
    };

    updateContract(id, record);
    const saved = await saveContractsToR2();
    if (!saved) {
      return Response.json(
        { error: "Falha ao atualizar o índice de contratos no Cloudflare R2. Verifique o binding R2_BUCKET." },
        { status: 500 }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Contrato ${cleanContractCode} para o cliente ${clientName} atualizado com sucesso no R2.`,
        record,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao atualizar contrato no R2.";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória para consultar contratos." },
        { status: 401 }
      );
    }

    const allContracts = await loadContractsFromR2();
    let visibleContracts = allContracts;

    if (session.role === "client") {
      if (!session.clientName) {
        return Response.json({ contracts: [] });
      }
      const clientUpper = session.clientName.trim().toUpperCase();
      visibleContracts = allContracts.filter(
        (c) => c.clientName.trim().toUpperCase() === clientUpper
      );
    }

    return new Response(JSON.stringify({ contracts: visibleContracts }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Erro ao carregar contratos.";
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória." },
        { status: 401 }
      );
    }

    if (session.role !== "admin" && session.role !== "user") {
      return Response.json(
        { error: "Acesso proibido. Apenas administradores e equipe operacional podem excluir contratos." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";

    if (!id) {
      return new Response(JSON.stringify({ error: "ID do contrato é obrigatório." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    await loadContractsFromR2();
    deleteContract(id);
    const saved = await saveContractsToR2();
    if (!saved) {
      return Response.json(
        { error: "Falha ao atualizar o índice de contratos no Cloudflare R2 após exclusão." },
        { status: 500 }
      );
    }

    return new Response(
      JSON.stringify({ success: true, message: `Contrato ${id} excluído com sucesso.` }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao excluir contrato.";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
