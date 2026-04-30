import { adminJson } from "../../_shared/proxy";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ documentID: string }> }
) {
  const { documentID } = await params;
  const id = documentID?.trim?.() ?? "";
  return adminJson(`/admin/documents/${encodeURIComponent(id)}`, "DELETE");
}
