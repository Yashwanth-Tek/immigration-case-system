/** Files uploaded in the sample app, kept in this browser's IndexedDB so the preview survives a reload.
 * Once ECM is connected, uploads go to the case's folder there instead. */
const DB_NAME = "immigration-sample-files";
const STORE = "files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = work(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export function saveFile(docId: string, file: Blob): Promise<void> {
  return run("readwrite", (store) => store.put(file, docId)).then(() => undefined);
}

export function loadFile(docId: string): Promise<Blob | undefined> {
  return run<Blob | undefined>("readonly", (store) => store.get(docId));
}

export function clearFiles(): Promise<void> {
  return run("readwrite", (store) => store.clear()).then(() => undefined);
}

/** File types and size the upload accepts. */
export const UPLOAD_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const UPLOAD_ACCEPT = ".pdf,.jpg,.jpeg,.png";
export const UPLOAD_MAX_MB = 10;

/** Why a file can't be uploaded, or "" if it can. */
export function uploadProblem(file: File): string {
  if (!UPLOAD_TYPES.includes(file.type)) return "Upload a PDF, JPG or PNG file.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > UPLOAD_MAX_MB * 1024 * 1024) return `That file is over ${UPLOAD_MAX_MB} MB.`;
  return "";
}
