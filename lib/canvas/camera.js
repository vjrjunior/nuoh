import { settings, window } from "herdr";
import { clampZoom, ease, fit, fromMinimap, lerpCamera, zoomAt } from "./geometry.js";

const WHEEL_ZOOM = 0.004;
export const GLIDE_MS = 280;
export const FRAME_MS = 16;

function zoomOf() {
  return settings()?.zoom ?? 1;
}

function storedMap(key) {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function storeMap(key, on) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {}
}

export const withCamera = (Base) =>
  class extends Base {
    initCamera(mapKey) {
      this.mapKey = mapKey;
      this.cameras = {};
      this.camera = null;
      this.viewport = { width: 0, height: 0 };
      this.origin = null;
      this.tool = "select";
      this.showMap = storedMap(mapKey);
    }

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

    shownCamera(now) {
      const camera = this.camera ?? { x: 64, y: 64, z: 1 };
      if (!this.glide) return camera;
      const p = (now - this.glide.start) / GLIDE_MS;
      if (p < 1) return lerpCamera(this.glide.from, camera, ease(p));
      this.glide = null;
      return camera;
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

    toggleMap(cx) {
      this.showMap = !this.showMap;
      storeMap(this.mapKey, this.showMap);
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

    frameMs() {
      return this.glide ? FRAME_MS : null;
    }

    animate(cx) {
      const ms = this.frameMs();
      if (ms === this.tickMs) return;
      this.ticker?.cancel?.();
      this.ticker = null;
      this.tickMs = ms;
      if (ms) this.ticker = cx.timer.every(ms, (cx) => window()?.visible !== false && cx.notify());
    }
  };
