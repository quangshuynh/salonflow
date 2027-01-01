import { getExport } from "@/features/account/queries";
import { logFailure } from "@/lib/log";

/** The salon's own records as a file. Row-level security decides whose those are. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    const file = await getExport((await params).file);
    if (!file) return new Response("There's no such file.", { status: 404, headers });
    return new Response(file.body, {
      headers: {
        ...headers,
        "Content-Type": file.type,
        "Content-Disposition": `attachment; filename="${file.name}"`,
      },
    });
  } catch (error) {
    logFailure("account", "export", error);
    return new Response("Couldn't prepare this file.", { status: 500, headers });
  }
}
