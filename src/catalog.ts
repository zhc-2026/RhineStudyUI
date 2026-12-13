import { archiveColumns, columnFiles, records } from "./data";
import type { Journal, JournalEntry } from "./journal";

/** 3D 档案阵列里的一个文件：可能是档案，也可能是一条日志。 */
export interface CatalogFile {
  kind: "archive" | "journal";
  code: string;
  title: string;
  category: string;
  archiveIndex?: number;
  entry?: JournalEntry;
}

const STRIDE = 128;

let journal: Journal | null = null;

export const bindJournal = (value: Journal) => {
  journal = value;
};

export const journalColumns = () => journal?.categories.map((category) => category.name) ?? [];

/** 档案列在前，日志类别依次排在后面；新增类别会自动多出一列。 */
export const columnNames = () => [...archiveColumns, ...journalColumns()];
export const columnCount = () => columnNames().length;

const normalizeLane = (lane: number) => {
  const total = columnCount();
  return ((lane % total) + total) % total;
};

export function filesOfLane(lane: number): CatalogFile[] {
  const safe = normalizeLane(lane);
  if (safe < archiveColumns.length) {
    return columnFiles(safe).map((index) => ({
      kind: "archive" as const,
      code: records[index].id,
      title: records[index].title,
      category: records[index].category,
      archiveIndex: index,
    }));
  }
  const category = journal?.categories[safe - archiveColumns.length];
  if (!journal || !category) return [];
  return journal.categoryEntries(category.id).map((entry, index) => ({
    kind: "journal" as const,
    code: `J-${String(index + 1).padStart(2, "0")}`,
    title: entry.title,
    category: category.name,
    entry,
  }));
}

export const catalogIndex = (cell: { lane: number; row: number }) => cell.lane * STRIDE + (cell.row - 12);
export const catalogCell = (index: number) => {
  const lane = Math.floor(index / STRIDE);
  return { lane, row: 12 + (index - lane * STRIDE) };
};

export function fileAtIndex(index: number): CatalogFile | null {
  const cell = catalogCell(index);
  const list = filesOfLane(cell.lane);
  if (!list.length) return null;
  const slot = ((cell.row - 12) % list.length + list.length) % list.length;
  return list[slot];
}

/** 档案在阵列里的固定位置：类别决定列，同类别中的顺序决定行。 */
export function cellOfArchive(index: number) {
  const lane = archiveColumns.indexOf(records[index].category);
  return { lane, row: 12 + columnFiles(lane).indexOf(index) };
}

export function cellOfEntry(entry: JournalEntry) {
  const lane = archiveColumns.length + (journal?.categories.findIndex((category) => category.id === entry.categoryId) ?? 0);
  const list = journal?.categoryEntries(entry.categoryId) ?? [];
  return { lane, row: 12 + Math.max(0, list.findIndex((item) => item.id === entry.id)) };
}

/** 从编号里取出数字部分，供 3D 标签和滚动数字使用。 */
export const codeNumber = (code: string) => Number(code.replace(/[^0-9]/g, "")) || 1;
