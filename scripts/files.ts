import { copyFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

export function replaceWith(temp: string, path: string): void {
  try {
    renameSync(temp, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    copyFileSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function writeAtomic(path: string, text: string, temp = `${path}.${process.pid}.tmp`): void {
  writeFileSync(temp, text);
  replaceWith(temp, path);
}
