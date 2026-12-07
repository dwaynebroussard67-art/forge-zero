import fs from 'node:fs';
import path from 'node:path';
import type { PipelineStore } from '../src/lib/autopilot.ts';
import type { PipelineItem } from '../src/lib/lifecycle.ts';

/**
 * JSON-file store. NOTE: on Cloud Run the disk is wiped on every restart.
 * Point DATA_DIR at a mounted volume (or swap this for Firestore) before real money.
 */
export class FileStore implements PipelineStore {
  private file: string;
  private items = new Map<string, PipelineItem>();

  constructor(dir = process.env.DATA_DIR ?? path.resolve('data')) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'pipeline.json');
    if (fs.existsSync(this.file)) {
      for (const it of JSON.parse(fs.readFileSync(this.file, 'utf8')) as PipelineItem[]) {
        this.items.set(it.id, it);
      }
    }
  }

  all(): PipelineItem[] {
    return [...this.items.values()];
  }

  get(id: string): PipelineItem | undefined {
    return this.items.get(id);
  }

  save(item: PipelineItem): void {
    this.items.set(item.id, item);
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.all(), null, 2));
    fs.renameSync(tmp, this.file);
  }
}
