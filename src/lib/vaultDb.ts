import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, CivicReport, ImuBumpEvent } from '../types';

export interface ReportBlobs {
  id: string;
  originalBlob: Blob;
  annotatedBlob?: Blob;
  closureBlob?: Blob;
}

interface MargVaultSchema extends DBSchema {
  reports: {
    key: string;
    value: CivicReport;
    indexes: { by_created: string; by_ward: string; by_status: string };
  };
  blobs: {
    key: string;
    value: ReportBlobs;
  };
  imu_events: {
    key: string;
    value: ImuBumpEvent;
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = 'mybmc-marg-ai-pro-vault';
const DB_VERSION = 1;
let dbPromise: Promise<IDBPDatabase<MargVaultSchema>> | null = null;

export const DEFAULT_SETTINGS: AppSettings = {
  aiProvider: 'hybrid_auto',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  openaiModel: 'gpt-5-mini',
  proxyUrl: '',
  enableLocalYolo: true,
  enablePrivacyBlur: true,
  enableImuBumpAssist: true,
  imuThresholdG: 1.55,
  defaultWardCode: 'KE',
  citizenName: '',
  citizenPhoneMasked: '',
  citizenEmail: '',
  dailyQuotaLimit: 250,
  rpmLimit: 12,
  languageMode: 'en_mr'
};

function getDb(): Promise<IDBPDatabase<MargVaultSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MargVaultSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('reports')) {
          const store = db.createObjectStore('reports', { keyPath: 'id' });
          store.createIndex('by_created', 'createdAtIso');
          store.createIndex('by_ward', 'wardCode');
          store.createIndex('by_status', 'status');
        }
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('imu_events')) {
          db.createObjectStore('imu_events', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      }
    });
  }
  return dbPromise;
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.get('meta', 'settings');
  return row ? { ...DEFAULT_SETTINGS, ...(row.value as Partial<AppSettings>) } : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'settings', value: settings });
}

export async function saveReport(report: CivicReport, blobs: ReportBlobs): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['reports', 'blobs'], 'readwrite');
  await Promise.all([
    tx.objectStore('reports').put(report),
    tx.objectStore('blobs').put(blobs),
    tx.done
  ]);
}

export async function updateReportOnly(report: CivicReport): Promise<void> {
  const db = await getDb();
  await db.put('reports', report);
}

export async function getAllReports(): Promise<CivicReport[]> {
  const db = await getDb();
  const all = await db.getAll('reports');
  return all.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}

export async function getReportWithBlobs(
  id: string
): Promise<{ report: CivicReport; blobs: ReportBlobs } | null> {
  const db = await getDb();
  const [report, blobs] = await Promise.all([db.get('reports', id), db.get('blobs', id)]);
  if (!report || !blobs) return null;
  return { report, blobs };
}

export async function deleteReport(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['reports', 'blobs'], 'readwrite');
  await Promise.all([
    tx.objectStore('reports').delete(id),
    tx.objectStore('blobs').delete(id),
    tx.done
  ]);
}

export async function saveImuEvent(ev: ImuBumpEvent): Promise<void> {
  const db = await getDb();
  await db.put('imu_events', ev);
}

export async function listImuEvents(): Promise<ImuBumpEvent[]> {
  const db = await getDb();
  const list = await db.getAll('imu_events');
  return list.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 100);
}

export async function clearImuEvents(): Promise<void> {
  const db = await getDb();
  await db.clear('imu_events');
}

export async function clearAllVaultData(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['reports', 'blobs', 'imu_events'], 'readwrite');
  await Promise.all([
    tx.objectStore('reports').clear(),
    tx.objectStore('blobs').clear(),
    tx.objectStore('imu_events').clear(),
    tx.done
  ]);
}
