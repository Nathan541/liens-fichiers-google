"use strict";
// Environnement de test : faux Obsidian, vrai code de Drive View 0.1.1, module à tester.

const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const obsidian = require("./obsidian-mock");
const { FakeDrive } = require("./fake-drive");

// `require("obsidian")` renvoie le faux module, pour Drive View comme pour le module.
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "obsidian") return obsidian;
  return originalLoad.call(this, request, parent, isMain);
};

globalThis.window = globalThis;
if (typeof globalThis.document === "undefined") globalThis.document = new EventTarget();

const ROOT_DIR = path.resolve(__dirname, "..", "..");
const PLUGIN_PATH = path.join(ROOT_DIR, "plugin", "main.js");
const DRIVE_VIEW_REF = path.join(ROOT_DIR, "reference", "drive-view-0.1.1-main.js");
const DRIVE_VIEW_COPY = path.join(__dirname, "..", "drive-view", "main.js");

// Copie du main.js de Drive View avec ses classes exportées (section 9 de CLAUDE.md).
function loadDriveView() {
  const source = fs.readFileSync(DRIVE_VIEW_REF, "utf8");
  const exportLine = "module.exports.__t = { DriveClient, GoogleDriveDataAdapter, VirtualVaultCache, VaultMounter, GoogleDriveVaultPlugin };";
  const patched = `${source.trimEnd()}\n${exportLine}\n`;
  fs.mkdirSync(path.dirname(DRIVE_VIEW_COPY), { recursive: true });
  if (!fs.existsSync(DRIVE_VIEW_COPY) || fs.readFileSync(DRIVE_VIEW_COPY, "utf8") !== patched) {
    fs.writeFileSync(DRIVE_VIEW_COPY, patched);
  }
  return require(DRIVE_VIEW_COPY).__t;
}

const DV = loadDriveView();
const GFL = require(PLUGIN_PATH);
const internals = GFL.__internals;

// Adaptateur local en mémoire (dossier .obsidian).
class MemoryAdapter {
  constructor() {
    this.items = new Map();
  }
  getName() {
    return "test";
  }
  async exists(p) {
    return this.items.has(p);
  }
  async stat(p) {
    const it = this.items.get(p);
    if (!it) return null;
    return { type: it.type, ctime: 0, mtime: 0, size: it.data ? it.data.byteLength : 0 };
  }
  async list(dir) {
    const files = [];
    const folders = [];
    for (const [p, it] of this.items) {
      const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
      if (parent === dir) (it.type === "folder" ? folders : files).push(p);
    }
    return { files, folders };
  }
  async read(p) {
    return new TextDecoder().decode(this.items.get(p).data);
  }
  async readBinary(p) {
    return this.items.get(p).data.slice(0);
  }
  async write(p, text) {
    this.items.set(p, { type: "file", data: new TextEncoder().encode(text).buffer });
  }
  async writeBinary(p, data) {
    this.items.set(p, { type: "file", data: data.slice(0) });
  }
  async mkdir(p) {
    this.items.set(p, { type: "folder" });
  }
  async remove(p) {
    this.items.delete(p);
  }
  async rmdir(p) {
    for (const k of [...this.items.keys()]) if (k === p || k.startsWith(`${p}/`)) this.items.delete(k);
  }
  async rename(a, b) {
    const it = this.items.get(a);
    this.items.delete(a);
    this.items.set(b, it);
  }
  async copy(a, b) {
    this.items.set(b, { ...this.items.get(a) });
  }
  getResourcePath(p) {
    return `app://local/${p}`;
  }
}

// Faux `app` : coffre avec fileMap et onChange, espace de travail, registre des modules.
function createApp() {
  const layoutCallbacks = [];
  const app = {
    __pluginData: {},
    plugins: { plugins: {} },
    metadataCache: {},
    vault: {
      configDir: ".obsidian",
      adapter: new MemoryAdapter(),
      fileMap: { "/": new obsidian.TFolder("/") },
      events: [],
      getName() {
        return "test-vault";
      },
      getAbstractFileByPath(p) {
        return this.fileMap[p] || null;
      },
      onChange(type, p, oldPath) {
        this.events.push({ type, path: p, oldPath });
        if (type === "folder-created") this.fileMap[p] = new obsidian.TFolder(p);
        else if (type === "file-created") this.fileMap[p] = new obsidian.TFile(p);
        else if (type === "file-removed" || type === "folder-removed") delete this.fileMap[p];
        else if (type === "renamed") {
          const item = this.fileMap[oldPath];
          delete this.fileMap[oldPath];
          if (item) this.fileMap[p] = item instanceof obsidian.TFolder ? new obsidian.TFolder(p) : new obsidian.TFile(p);
        }
      },
      async read(file) {
        return this.adapter.read(file.path);
      }
    },
    workspace: {
      layoutReady: false,
      handlers: {},
      on(name, cb) {
        const list = (this.handlers[name] = this.handlers[name] || []);
        list.push(cb);
        return { off: () => list.splice(list.indexOf(cb), 1) };
      },
      trigger(name, ...args) {
        for (const cb of (this.handlers[name] || []).slice()) cb(...args);
      },
      onLayoutReady(cb) {
        if (this.layoutReady) {
          layoutCallbacks.push(Promise.resolve().then(cb));
        } else {
          layoutCallbacks.push(cb);
        }
      },
      async triggerLayoutReady() {
        this.layoutReady = true;
        const pending = layoutCallbacks.splice(0).map((cb) => (typeof cb === "function" ? cb() : cb));
        await Promise.all(pending);
      },
      getLeavesOfType() {
        return [];
      }
    }
  };
  return app;
}

function driveViewSettings(drive, overrides) {
  return Object.assign(
    {
      accessToken: "test-access",
      refreshToken: "test-refresh",
      tokenExpiresAt: Date.now() + 365 * 24 * 3600 * 1000,
      rootFolderId: drive.rootId,
      rootFolderName: "ObsidianDriveVault",
      pollIntervalSec: 3600,
      writeDebounceMs: 250,
      prefetchBinaries: true,
      syncConfigDir: false,
      useCustomCredentials: true
    },
    overrides || {}
  );
}

// Crée app + faux Drive + Drive View chargé (onload terminé, mise en page pas encore prête).
async function createEnv(options) {
  const opts = options || {};
  const drive = opts.drive || new FakeDrive();
  obsidian.__state.requestHandler = (params) => drive.handle(params);
  obsidian.__state.notices = [];
  const app = createApp();
  app.__pluginData["drive-view"] = driveViewSettings(drive, opts.settings);
  const dvManifest = { id: "drive-view", name: "Drive View", version: opts.driveViewVersion || "0.1.1" };
  const dv = new DV.GoogleDriveVaultPlugin(app, dvManifest);
  await dv.onload();
  app.plugins.plugins["drive-view"] = dv;
  const env = {
    app,
    drive,
    dv,
    gfl: null,
    async loadModule() {
      const gfl = new GFL(app, { id: "google-files-links", name: "Liens fichiers Google", version: "0.1.0" });
      await gfl.onload();
      app.plugins.plugins["google-files-links"] = gfl;
      env.gfl = gfl;
      return gfl;
    },
    async unloadModule() {
      if (!env.gfl) return;
      await env.gfl.unload();
      // Laisse finir la désactivation asynchrone.
      await new Promise((r) => setTimeout(r, 20));
      delete app.plugins.plugins["google-files-links"];
    },
    async dispose() {
      await env.unloadModule();
      await dv.onunload();
      for (const id of dv._intervals) clearInterval(id);
      for (const timer of dv.driveAdapter.writeTimers.values()) clearTimeout(timer);
      dv.driveAdapter.writeTimers.clear();
    },
    paths() {
      return dv.cache.getAllEntries().map((e) => e.path).sort();
    },
    entry(p) {
      return dv.cache.getEntry(p);
    }
  };
  return env;
}

// Démarrage normal : Drive View, puis le module, puis la mise en page.
async function startNormally(options) {
  const env = await createEnv(options);
  await env.loadModule();
  await env.app.workspace.triggerLayoutReady();
  return env;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { obsidian, DV, GFL, internals, FakeDrive, createEnv, startNormally, sleep, MemoryAdapter };
