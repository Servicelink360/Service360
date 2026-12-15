import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { callAPIUploadAsync } from '@app/library/helpers/api';
import {
  AttachmentKind,
  assertCredentialFile,
  attachmentKindFromName,
  readFileAsDataUrl,
} from './types';

export type CredentialUploadResult = {
  attachmentName: string;
  attachmentUrl: string;
  attachmentKind: AttachmentKind;
  /** True when URL is a data: URL that must be sent as attachmentDataUrl */
  isDataUrl: boolean;
};

/**
 * Prefer multipart uploadFile (S3/local URL). Fall back to data URL if upload fails.
 */
export async function uploadCredentialFile(file: File): Promise<CredentialUploadResult> {
  const err = assertCredentialFile(file);
  if (err) throw new Error(err);

  const kind = attachmentKindFromName(file.name, file.type);
  const formData = new FormData();
  formData.append('file', file, file.name || 'credential.bin');

  try {
    const res: any = await callAPIUploadAsync(
      serviceType.COMMON,
      endPoint.UPLOAD_FILE,
      'POST',
      formData,
    );
    const url =
      typeof res?.data === 'string'
        ? res.data
        : res?.data?.url ||
          res?.data?.Location ||
          res?.data?.fileUrl ||
          (res?.data?.path ? String(res.data.path) : null);
    if (res?.code === 1 && url) {
      return {
        attachmentName: file.name,
        attachmentUrl: String(url),
        attachmentKind: kind,
        isDataUrl: false,
      };
    }
  } catch {
    /* fall through to data URL */
  }

  const dataUrl = await readFileAsDataUrl(file);
  return {
    attachmentName: file.name,
    attachmentUrl: dataUrl,
    attachmentKind: kind,
    isDataUrl: true,
  };
}
