import { model } from "../config/experimentConfig";
import type { Config } from "../engine/physics";
import type { Results } from "../components/ResearchMode";
import type { Snapshot } from "./oceanApi";
const memory = new Map<string, Results>();
function remember(key: string, result: Results) {
  memory.delete(key);
  memory.set(key, result);
  while (memory.size > 2) memory.delete(memory.keys().next().value!);
}
export function trainingKey(snapshot: Snapshot, cfg: Config) {
  return JSON.stringify(["checkpoint-v3-compensated-direct", snapshot.saved, cfg, model]);
}
function database(): Promise<IDBDatabase | undefined> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(undefined);
      return;
    }
    const request = indexedDB.open("vortex-learning-cache", 1);
    let expired = false;
    const timeout = setTimeout(() => {
      expired = true;
      resolve(undefined);
    }, 1500);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("results"))
        request.result
          .createObjectStore("results", { keyPath: "key" })
          .createIndex("saved", "saved");
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (expired) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timeout);
      resolve(undefined);
    };
    request.onblocked = () => {
      clearTimeout(timeout);
      resolve(undefined);
    };
  });
}
export async function readTraining(key: string): Promise<Results | undefined> {
  const cached = memory.get(key);
  if (cached) return cached;
  try {
    const db = await database();
    if (!db) return;
    const result = await new Promise<Results | undefined>((resolve) => {
      const tx = db.transaction("results", "readonly"),
        request = tx.objectStore("results").get(key);
      request.onsuccess = () => resolve(request.result?.result);
      request.onerror = () => resolve(undefined);
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        resolve(undefined);
      };
    });
    if (result?.history instanceof Float64Array) {
      remember(key, result);
      return result;
    }
  } catch {}
}
export async function writeTraining(key: string, result: Results) {
  remember(key, result);
  try {
    const db = await database();
    if (!db) return;
    const tx = db.transaction("results", "readwrite"),
      store = tx.objectStore("results");
    store.put({ key, saved: Date.now(), result });
    const cursor = store.index("saved").openKeyCursor(null, "prev");
    let kept = 0;
    cursor.onsuccess = () => {
      const item = cursor.result;
      if (!item) return;
      if (++kept > 2) store.delete(item.primaryKey);
      item.continue();
    };
    tx.oncomplete = () => db.close();
    tx.onabort = () => db.close();
    tx.onerror = () => db.close();
  } catch {}
}
