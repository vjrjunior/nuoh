import { FRAME_MS, withCamera as withBoardCamera } from "../../lib/canvas/camera.js";
import { centerCamera, COMET_MS, menuAnchor, tidy } from "./canvas.js";
import { placeAll } from "./editor.js";

export const withCamera = (Base) =>
  class extends withBoardCamera(Base) {
    centerOn(id, scene) {
      this.glideTo(centerCamera(scene.places[id], scene.heights[id] ?? 0, this.viewport, this.camera ?? scene.camera));
      this.select([id]);
    }

    tidyUp(cx) {
      if (!this.lastScene) return;
      const from = this.lastScene.places;
      this.commit(placeAll(this.doc.workflow, tidy(this.doc.workflow, this.lastScene.heights)), cx);
      if (this.doc.workflow !== this.lastScene.workflow) this.tidying = { from, start: Date.now(), workflow: this.doc.workflow };
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        this.fitView(cx);
      });
    }

    nodeAnchor(id, scene) {
      return menuAnchor(scene.places[id], this.camera ?? scene.camera);
    }

    frameMs() {
      return this.glide || this.tidying ? FRAME_MS : this.comets ? COMET_MS : null;
    }
  };
