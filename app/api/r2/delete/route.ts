import { deleteObjectFromR2 } from "@/app/lib/r2";
import { deleteContract, loadContractsFromR2, saveContractsToR2 } from "@/app/lib/contractStore";
import { getAuthenticatedSession, isAuthorizedForStorageKey } from "@/app/lib/auth";

export async function POST(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória para exclusão de arquivos." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const key = body.key as string | undefined;
    const keys = (body.keys as string[] | undefined) || (key ? [key] : []);

    if (!keys || keys.length === 0) {
      return new Response(
        JSON.stringify({ error: "Nenhum arquivo especificado para exclusão." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Valida permissão de escrita/exclusão em todos os arquivos solicitados
    for (const targetKey of keys) {
      if (!targetKey || typeof targetKey !== "string") continue;

      if (
        targetKey.includes("..") ||
        targetKey.includes("\\") ||
        targetKey.includes("\0") ||
        targetKey.startsWith("/")
      ) {
        return Response.json(
          { error: `Caminho de arquivo inválido ou suspeito: "${targetKey}".` },
          { status: 400 }
        );
      }

      const authorized = isAuthorizedForStorageKey(session.role, session.clientName, targetKey, "write");
      if (!authorized) {
        return Response.json(
          { error: `Acesso proibido. Você não possui permissão para excluir o arquivo "${targetKey}".` },
          { status: 403 }
        );
      }
    }

    const deleted: string[] = [];
    const failed: string[] = [];

    for (const targetKey of keys) {
      if (!targetKey || typeof targetKey !== "string") continue;
      
      const success = await deleteObjectFromR2(targetKey);
      if (success) {
        deleted.push(targetKey);
        
        // Se for um arquivo de contrato, sincroniza o índice antes de remover para evitar sobrescrita em cold start
        if (targetKey.startsWith("contratos_clientes/") && targetKey.endsWith(".geojson")) {
          const contractCode = targetKey.replace("contratos_clientes/", "").replace(".geojson", "");
          await loadContractsFromR2();
          if (deleteContract(contractCode)) {
            const saved = await saveContractsToR2();
            if (!saved) {
              failed.push(targetKey);
            }
          }
        }
      } else {
        // Mesmo se o arquivo físico não existir no bucket (ex: item de catálogo), consideramos deletado do índice
        deleted.push(targetKey);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        deletedCount: deleted.length,
        deleted,
        failed,
        message: `${deleted.length} arquivo(s) excluído(s) com sucesso da nuvem R2.`,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : "Erro ao processar exclusão no Cloudflare R2.";
    return new Response(
      JSON.stringify({ error: errorMsg }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

export async function DELETE(request: Request) {
  return POST(request);
}
