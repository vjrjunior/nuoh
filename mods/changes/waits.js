import * as fs from "fs/promises";
import { appHome, exec, readTextFile, watchFolder, writeTextFile } from "herdr";
import { doneFile, parseMarker, reviewsFolder, waitingOn } from "../../lib/review.js";
import { CHANGES } from "./open.js";

export class Waits {
  constructor() {
    this.dir = reviewsFolder(appHome(), CHANGES.name);
    this.markers = [];
    this.answered = new Set();
    this.closed = false;
  }

  async watch(onChange) {
    try {
      await fs.mkdir(this.dir, { recursive: true });
    } catch {}
    while (!this.closed) {
      const before = JSON.stringify(this.markers);
      this.markers = await this.read();
      if (this.closed) return;
      if (JSON.stringify(this.markers) !== before) await onChange();
      try {
        this.watching = watchFolder(this.dir);
        await this.watching;
      } catch {
        return;
      }
    }
  }

  async read() {
    let names = [];
    try {
      names = await fs.readdir(this.dir);
    } catch {}
    const markers = [];
    for (const name of names.filter((one) => one.endsWith(".json"))) {
      const text = await readTextFile(`${this.dir}/${name}`).catch(() => null);
      const marker = text == null ? null : parseMarker(name, text);
      if (marker) markers.push(marker);
    }
    return markers;
  }

  async alive(marker) {
    if (marker.pid == null) return false;
    const result = await exec("kill", ["-0", String(marker.pid)]).catch(() => null);
    return result?.code === 0;
  }

  on(root) {
    return waitingOn(this.markers, root, this.answered);
  }

  async answer(root, notes) {
    for (const marker of this.on(root)) {
      await writeTextFile(doneFile(this.dir, marker.id), `${JSON.stringify({ at: Date.now(), notes })}\n`, null);
      this.answered.add(marker.id);
    }
  }

  close() {
    this.closed = true;
    this.watching?.cancel();
  }
}
