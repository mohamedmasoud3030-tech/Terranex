'use client';

/**
 * The farm app's own store: everything lives on the device.
 *
 * The owner's rule for this version is that the barns work with no network, so
 * nothing here calls the server. IndexedDB holds the records, and a JSON backup
 * (export/import in the settings screen) is the only copy that leaves the phone.
 */

export type BarnCategory = 'CATTLE' | 'SHEEP';

export type Barn = Readonly<{
  id: string;
  name: string;
  category: BarnCategory;
  capacity: number;
  createdAt: string;
}>;

export type WeightEntry = Readonly<{ id: string; date: string; kg: number; note: string | null }>;

export type Animal = Readonly<{
  id: string;
  tag: string;
  barnId: string;
  breed: string;
  sex: 'MALE' | 'FEMALE';
  purchasePrice: number;
  entryDate: string;
  initialWeight: number;
  status: 'ACTIVE' | 'SOLD';
  salePrice: number | null;
  saleDate: string | null;
  weights: WeightEntry[];
  createdAt: string;
}>;

export type InspectionRound = Readonly<{
  id: string;
  barnId: string;
  supervisor: string;
  date: string;
  scores: Record<string, number>;
  notes: string | null;
  createdAt: string;
}>;

export type Breeding = Readonly<{
  id: string;
  motherId: string;
  date: string;
  gestationDays: number;
  dueDate: string;
  notes: string | null;
  createdAt: string;
}>;

export type Birth = Readonly<{
  id: string;
  motherId: string;
  calfTag: string;
  sex: 'MALE' | 'FEMALE';
  birthWeight: number;
  date: string;
  createdAt: string;
}>;

export type FarmBackup = Readonly<{
  version: 1;
  exportedAt: string;
  barns: Barn[];
  animals: Animal[];
  rounds: InspectionRound[];
  breedings: Breeding[];
  births: Birth[];
}>;

const DB_NAME = 'terranex-farm';
const DB_VERSION = 1;
const BARNS = 'barns';
const ANIMALS = 'animals';
const ROUNDS = 'rounds';
const BREEDINGS = 'breedings';
const BIRTHS = 'births';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BARNS)) db.createObjectStore(BARNS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ANIMALS)) db.createObjectStore(ANIMALS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ROUNDS)) db.createObjectStore(ROUNDS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(BREEDINGS)) db.createObjectStore(BREEDINGS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(BIRTHS)) db.createObjectStore(BIRTHS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb unavailable'));
  });
}

async function readAll<T>(store: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => resolve((request.result ?? []) as T[]);
    request.onerror = () => reject(request.error ?? new Error('read failed'));
    tx.oncomplete = () => db.close();
  });
}

async function writeOne<T>(store: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('write failed'));
  });
}

async function clearStore(store: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('clear failed'));
  });
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const listBarns = () => readAll<Barn>(BARNS);
export const listAnimals = () => readAll<Animal>(ANIMALS);
export const saveBarn = (barn: Barn) => writeOne(BARNS, barn);
export const saveAnimal = (animal: Animal) => writeOne(ANIMALS, animal);

export const listRounds = () => readAll<InspectionRound>(ROUNDS);
export const listBreedings = () => readAll<Breeding>(BREEDINGS);
export const listBirths = () => readAll<Birth>(BIRTHS);
export const saveRound = (round: InspectionRound) => writeOne(ROUNDS, round);
export const saveBreeding = (breeding: Breeding) => writeOne(BREEDINGS, breeding);
export const saveBirth = (birth: Birth) => writeOne(BIRTHS, birth);

export async function exportBackup(): Promise<FarmBackup> {
  const [barns, animals, rounds, breedings, births] = await Promise.all([
    listBarns(),
    listAnimals(),
    listRounds(),
    listBreedings(),
    listBirths(),
  ]);
  return { version: 1, exportedAt: new Date().toISOString(), barns, animals, rounds, breedings, births };
}

/** Replaces everything with the file's content; the caller confirms first. */
export async function importBackup(backup: FarmBackup): Promise<void> {
  await clearStore(BIRTHS);
  await clearStore(BREEDINGS);
  await clearStore(ROUNDS);
  await clearStore(ANIMALS);
  await clearStore(BARNS);
  for (const barn of backup.barns ?? []) await saveBarn(barn);
  for (const animal of backup.animals ?? []) await saveAnimal(animal);
  for (const round of backup.rounds ?? []) await saveRound(round);
  for (const breeding of backup.breedings ?? []) await saveBreeding(breeding);
  for (const birth of backup.births ?? []) await saveBirth(birth);
}

/** Profit for one sold head: what it sold for minus what it cost to buy. */
export function headProfit(animal: Animal): number | null {
  if (animal.status !== 'SOLD' || animal.salePrice === null) return null;
  return animal.salePrice - animal.purchasePrice;
}

/** The money tab's figures, from the heads the device holds. */
export function moneySummary(animals: Animal[]) {
  const active = animals.filter((animal) => animal.status === 'ACTIVE');
  const sold = animals.filter((animal) => animal.status === 'SOLD' && animal.salePrice !== null);
  const invested = active.reduce((sum, animal) => sum + animal.purchasePrice, 0);
  const revenue = sold.reduce((sum, animal) => sum + (animal.salePrice ?? 0), 0);
  const profit = sold.reduce((sum, animal) => sum + ((animal.salePrice ?? 0) - animal.purchasePrice), 0);
  const costOfSold = sold.reduce((sum, animal) => sum + animal.purchasePrice, 0);
  return {
    invested,
    revenue,
    profit,
    activeCount: active.length,
    soldCount: sold.length,
    roi: costOfSold === 0 ? null : (profit / costOfSold) * 100,
    averageProfit: sold.length === 0 ? null : profit / sold.length,
  };
}

/** Active headcount by kind, from the barn's own category. */
export function herdCounts(barns: Barn[], animals: Animal[]) {
  const categoryOf = new Map(barns.map((barn) => [barn.id, barn.category]));
  const active = animals.filter((animal) => animal.status === 'ACTIVE');
  return {
    cattle: active.filter((animal) => categoryOf.get(animal.barnId) === 'CATTLE').length,
    sheep: active.filter((animal) => categoryOf.get(animal.barnId) === 'SHEEP').length,
    total: active.length,
    females: active.filter((animal) => animal.sex === 'FEMALE').length,
    males: active.filter((animal) => animal.sex === 'MALE').length,
    sold: animals.filter((animal) => animal.status === 'SOLD').length,
  };
}

export const BREEDS = [
  'أبقار هولشتاين',
  'عجول تسمين خليط',
  'عجول جاموسي',
  'أغنام برقي',
  'أغنام رحماني',
  'ماعز شامي',
] as const;
