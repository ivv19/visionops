import type { PhotoRegion } from './photoRegion';
import type { ManifestEntry } from './photoManifest';
import type { Followup } from './photoFollowup';
import type { Reading } from './photoReadings';
import { standalone } from './publicAsset';

export const maxBatchPhotos = 24;
export type ReviewDecision = 'pending' | 'usable' | 'retake';

type DraftPhoto = {
  file: File;
  history?: Followup[];
  readings?: Reading[];
  identifier?: string;
  decision: ReviewDecision;
  note: string;
  region?: PhotoRegion;
};

export type PhotoDraft = {
  manifest?: ManifestEntry[];
  photos: (DraftPhoto | { unreadableName: string })[];
  selectedIndex: number;
};

type DraftInfo = { savedAt: number; photoCount: number };

const storeName = 'drafts';
const draftKey = 'batch';
const infoKey = 'info';

function openDraftDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (standalone || !globalThis.indexedDB) {
      reject(new Error('Local draft storage is unavailable'));
      return;
    }
    const request = indexedDB.open('visionops-photo-workbench', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Local draft storage is busy'));
  });
}

async function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await openDraftDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      transaction.onabort = () =>
        reject(
          transaction.error ?? new Error('Local draft transaction aborted'),
        );
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}

export function getDraftInfo(): Promise<DraftInfo | undefined> {
  return runTransaction('readonly', (store) => store.get(infoKey));
}

export function getPhotoDraft(): Promise<PhotoDraft | undefined> {
  return runTransaction('readonly', (store) => store.get(draftKey));
}

export async function savePhotoDraft(draft: PhotoDraft): Promise<DraftInfo> {
  const info: DraftInfo = {
    savedAt: Date.now(),
    photoCount: draft.photos.length,
  };
  await runTransaction('readwrite', (store) => {
    store.put(draft, draftKey);
    return store.put(info, infoKey);
  });
  return info;
}

export async function deletePhotoDraft() {
  await runTransaction('readwrite', (store) => store.clear());
}
