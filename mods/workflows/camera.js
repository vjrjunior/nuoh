import { settings } from "herdr";
import { NODE_WIDTH } from "../../kit/kit.js";
import { clampZoom, fit, fromMinimap, tidy, toScreen, zoomAt } from "./canvas.js";
import { placeAll } from "./editor.js";
import { MAP_KEY, store } from "./state.js";

const WHEEL_ZOOM = 0.004;

function zoomOf() {
  return settings()?.zoom ?? 1;
}

export const withCamera = (Base) =>
  class extends Base {
    resized(size, cx) {
      const z = zoomOf();
      this.viewport = { width: size.width / z, height: size.height / z };
      if (!this.camera && this.lastScene) this.camera = this.cameras[this.lastScene.name] ?? fit(this.lastScene.box, this.viewport);
      cx.notify();
    }

    local(event) {
      if (event.bounds && !this.origin) this.origin = { x: event.bounds.x, y: event.bounds.y };
      const z = zoomOf();
      const origin = this.origin ?? { x: 0, y: 0 };
      return { x: (event.position.x - origin.x) / z, y: (event.position.y - origin.y) / z };
    }

    remember() {
      if (this.doc) this.cameras[this.doc.name] = this.camera;
    }

    glideTo(camera, cx = null) {
      const from = this.lastScene?.camera ?? this.camera ?? camera;
      this.camera = camera;
      this.remember();
      this.glide = { from, start: Date.now() };
      cx?.notify();
    }

    setCamera(camera, cx) {
      this.camera = camera;
      this.remember();
      cx.notify();
    }

    wheel(event, cx) {
      const z = zoomOf();
      const point = this.local(event);
      const camera = this.camera ?? this.lastScene?.camera;
      if (!camera) return;
      if (event.modifiers?.platform || event.modifiers?.control) {
        this.setCamera(zoomAt(camera, camera.z * Math.exp((event.delta.y / z) * WHEEL_ZOOM), point), cx);
        return;
      }
      this.setCamera({ ...camera, x: camera.x + event.delta.x / z, y: camera.y + event.delta.y / z }, cx);
    }

    pinch(event, cx) {
      const camera = this.camera ?? this.lastScene?.camera;
      if (!camera) return;
      this.setCamera(zoomAt(camera, camera.z * (1 + event.delta), this.local(event)), cx);
    }

    zoomBy(factor, cx) {
      const camera = this.camera ?? this.lastScene?.camera;
      if (!camera) return;
      this.setCamera(zoomAt(camera, clampZoom(camera.z * factor), { x: this.viewport.width / 2, y: this.viewport.height / 2 }), cx);
    }

    fitView(cx) {
      if (this.lastScene) this.glideTo(fit(this.lastScene.box, this.viewport), cx);
    }

    centerOn(id, scene) {
      const place = scene.places[id];
      const camera = this.camera ?? scene.camera;
      const z = Math.max(camera.z, 0.75);
      this.glideTo({ z, x: this.viewport.width / 2 - (place.x + NODE_WIDTH / 2) * z, y: this.viewport.height / 2 - (place.y + (scene.heights[id] ?? 0) / 2) * z });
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

    toggleMap(cx) {
      this.showMap = !this.showMap;
      store(MAP_KEY, this.showMap ? "1" : "0");
      cx.notify();
    }

    mapClick(event, map, cx) {
      const box = event.bounds;
      if (!box) return;
      const z = zoomOf();
      const point = { x: (event.position.x - box.x) / z, y: (event.position.y - box.y) / z };
      this.glideTo(fromMinimap(point, map, this.viewport, this.camera ?? this.lastScene.camera), cx);
    }

    setTool(tool, cx) {
      this.tool = tool;
      cx.notify();
    }

    nodeAnchor(id, scene) {
      const place = scene.places[id];
      if (!place) return { x: 16, y: 16 };
      const at = toScreen(place, this.camera ?? scene.camera);
      return { x: at.x + (NODE_WIDTH * (this.camera ?? scene.camera).z) / 2 - 130, y: at.y - 8 - 40 };
    }
  };
