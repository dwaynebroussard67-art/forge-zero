import { Firestore } from '@google-cloud/firestore';
import type { PipelineStore } from '../src/lib/autopilot.ts';
import type { PipelineItem } from '../src/lib/lifecycle.ts';

const COLLECTION = 'pipelineItems';

/**
 * Firestore-backed pipeline store for production (Cloud Run / any host with
 * Application Default Credentials). Selected automatically when
 * FIRESTORE_PROJECT_ID is set; otherwise the local FileStore is used.
 *
 * Auth: on Cloud Run the service account is used automatically. Locally,
 * point GOOGLE_APPLICATION_CREDENTIALS at a service-account key file.
 */
export class FirestoreStore implements PipelineStore {
  private db: Firestore;

  constructor(projectId: string) {
    this.db = new Firestore({ projectId });
  }

  private col() {
    return this.db.collection(COLLECTION);
  }

  all(): PipelineItem[] {
    // The autopilot cycle is synchronous, so this store keeps an in-memory
    // cache (loaded once at startup via loadAll()) and writes through to
    // Firestore on every save().
    return [...this.cache.values()];
  }

  get(id: string): PipelineItem | undefined {
    return this.cache.get(id);
  }

  save(item: PipelineItem): void {
    this.cache.set(item.id, item);
    // Fire-and-forget write-through; errors are logged, never swallowed silently.
    this.col()
      .doc(item.id)
      .set(item as unknown as Record<string, unknown>)
      .catch((e) => console.error(`[firestore] save failed for ${item.id}:`, e));
  }

  private cache = new Map<string, PipelineItem>();

  /** Load every item into the in-memory cache. Call once at startup. */
  async loadAll(): Promise<void> {
    const snap = await this.col().get();
    this.cache.clear();
    for (const doc of snap.docs) {
      this.cache.set(doc.id, doc.data() as unknown as PipelineItem);
    }
  }
}

/**
 * Pick the store: Firestore when FIRESTORE_PROJECT_ID is set, else the local
 * JSON file store. Returns the store plus an async initializer the server
 * must await before serving (no-op for the file store).
 */
export async function createPipelineStore(): Promise<PipelineStore> {
  const projectId = process.env.FIRESTORE_PROJECT_ID?.trim();
  if (projectId) {
    const store = new FirestoreStore(projectId);
    await store.loadAll();
    console.log(`Pipeline store: Firestore (project ${projectId}, collection ${COLLECTION})`);
    return store;
  }
  const { FileStore } = await import('./store.ts');
  console.log('Pipeline store: local JSON file (set FIRESTORE_PROJECT_ID for Firestore)');
  return new FileStore();
}
