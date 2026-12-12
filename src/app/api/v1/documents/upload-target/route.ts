import { apiPrincipal, badRequest, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { storageConfigured, uploadTarget, type DocumentKind } from '@/server/documents';
import { canViewDocuments } from '@/lib/roles';

/**
 * Where the browser should PUT an image.
 *
 * The image never passes through the application: a presigned URL goes out, the
 * bytes go straight to S3. A serverless function with a 4.5 MB body cap is a bad
 * pipe for a phone camera photograph, and the fewer places an ID card exists the
 * better.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    if (!canViewDocuments(p)) return forbidden('Your role does not handle documents');
    if (!storageConfigured()) {
      return badRequest('Document storage is not configured on this deployment');
    }

    const body = await readBody(request);
    const customerId = num(one(body, 'customerId'));
    const kind = one(body, 'kind') as DocumentKind | undefined;
    const contentType = one(body, 'contentType');

    if (!customerId || !kind || !contentType) {
      return badRequest('customerId, kind and contentType are required');
    }

    const result = await uploadTarget(p.tenantId, { customerId, kind, contentType });
    if (!result.ok) return badRequest(result.reason);

    return data({
      documentId: result.documentId,
      url: result.url,
      key: result.key,
      maxBytes: result.maxBytes,
    });
  });
}
