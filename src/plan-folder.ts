import type { StudyStore } from "./study-store";

// plans/ 目录里的 .js / .json 会在启动时自动合并进学习计划。
const planFiles = import.meta.glob("../plans/*.{js,json}") as Record<string, () => Promise<{ default?: unknown }>>;

export async function importFolderPlans(store: StudyStore, notify: (message: string) => void) {
  const entries = Object.entries(planFiles);
  if (!entries.length) return;

  let files = 0;
  let tasks = 0;
  let goals = 0;
  let custom = 0;

  for (const [path, loader] of entries) {
    try {
      const module = await loader();
      const payload = module.default ?? module;
      const result = store.importPlan(payload, false);
      files += 1;
      tasks += result.tasks;
      goals += result.goals;
      custom += result.custom;
    } catch (error) {
      console.warn("plan folder import failed", path, error);
      const name = path.split("/").pop() ?? path;
      notify(`plans/${name} 读取失败：${(error as Error).message}`);
    }
  }

  if (!files || (!tasks && !goals && !custom)) return;
  const message = `已从 plans/ 读取 ${files} 个文件：日计划 ${tasks} · 周计划 ${goals} · 自定义 ${custom}`;
  window.setTimeout(() => notify(message), 8000);
}
