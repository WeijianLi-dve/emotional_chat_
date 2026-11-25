const DB_NAME = 'xinyu-attachment-drafts';
const STORE_NAME = 'attachments';
const DB_VERSION = 1;

type StoredAttachmentDraft = {
  id: string;
  userId: string;
  clientId: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  updatedAt: number;
};

const openDatabase = (): Promise<IDBDatabase | null> =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('userId', 'userId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const saveAttachmentDrafts = async (
  userId: string,
  attachments: any[],
) => {
  const db = await openDatabase().catch(() => null);
  if (!db) return;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('userId');
    index.openCursor(IDBKeyRange.only(userId)).onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    attachments.slice(0, 10).forEach((attachment) => {
      store.put({
        id: `${userId}:${attachment.id}`,
        userId,
        clientId: String(attachment.id),
        name: attachment.name,
        type: attachment.type,
        size: attachment.size,
        blob: attachment.file,
        updatedAt: Date.now(),
      });
    });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  }).catch(() => {});
  db.close();
};

export const loadAttachmentDrafts = async (
  userId: string,
): Promise<any[]> => {
  const db = await openDatabase().catch(() => null);
  if (!db) return [];
  const rows = await new Promise<StoredAttachmentDraft[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx
      .objectStore(STORE_NAME)
      .index('userId')
      .getAll(IDBKeyRange.only(userId));
    request.onsuccess = () =>
      resolve((request.result || []) as StoredAttachmentDraft[]);
    request.onerror = () => reject(request.error);
  }).catch(() => []);
  db.close();
  return rows.map((row) => {
    const file = new File([row.blob], row.name, {
      type: row.type,
      lastModified: row.updatedAt || Date.now(),
    });
    return {
      id: row.clientId,
      file,
      name: row.name,
      size: row.size,
      type: row.type,
      previewUrl:
        row.type?.startsWith('image/') ? URL.createObjectURL(file) : null,
      restored: true,
    };
  });
};

export const clearAttachmentDrafts = async (userId: string) => {
  await saveAttachmentDrafts(userId, []);
};
