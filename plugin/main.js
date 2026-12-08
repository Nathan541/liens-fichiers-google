/*
 * Liens fichiers Google : module complémentaire pour le plugin « Drive View » d'Obsidian.
 *
 * Rôle : afficher les Google Docs, Sheets, Slides, Forms et Drawings du dossier Drive dans
 * l'explorateur d'Obsidian (nom.gdoc, nom.gsheet, etc.) et les ouvrir dans Google au clic.
 * Ce module ne lit ni ne modifie jamais le contenu d'un fichier Google.
 *
 * Fonctionnement : il se branche à l'exécution sur l'instance de Drive View (versions testées
 * uniquement), sans toucher à ses fichiers. Une fois désactivé, Drive View retrouve son
 * comportement d'origine.
 *
 * La construction de l'arborescence reprend la logique de Drive View (licence MIT,
 * (c) Alex Sherman, https://github.com/alex-sherman/obsidian-drive-view).
 */
"use strict";

const obsidian = require("obsidian");

const LOG = "[Liens fichiers Google]";
const DRIVE_VIEW_ID = "drive-view";
const SUPPORTED_DRIVE_VIEW_VERSIONS = ["0.1.1"];
const VIEW_TYPE = "google-file-link";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const NATIVE_PREFIX = "application/vnd.google-apps.";

const NATIVE_TYPES = {
  "application/vnd.google-apps.document": { ext: "gdoc", label: "Google Docs", icon: "file-text", base: "https://docs.google.com/document/d/" },
  "application/vnd.google-apps.spreadsheet": { ext: "gsheet", label: "Google Sheets", icon: "table", base: "https://docs.google.com/spreadsheets/d/" },
  "application/vnd.google-apps.presentation": { ext: "gslides", label: "Google Slides", icon: "presentation", base: "https://docs.google.com/presentation/d/" },
  "application/vnd.google-apps.form": { ext: "gform", label: "Google Forms", icon: "list-checks", base: "https://docs.google.com/forms/d/" },
  "application/vnd.google-apps.drawing": { ext: "gdraw", label: "Google Drawings", icon: "pencil", base: "https://docs.google.com/drawings/d/" }
};
const EXTENSIONS = Object.keys(NATIVE_TYPES).map((mime) => NATIVE_TYPES[mime].ext);
const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_FILE_FIELDS = "id,name,mimeType,parents,createdTime,modifiedTime,size,md5Checksum,trashed";
// Types que l'on peut créer depuis Obsidian, dans l'ordre des menus.
const CREATABLE = [
  ["application/vnd.google-apps.document", "file-text"],
  ["application/vnd.google-apps.spreadsheet", "table"],
  ["application/vnd.google-apps.presentation", "presentation"]
];

// ---------------------------------------------------------------------------
// Fonctions pures (testables hors d'Obsidian)
// ---------------------------------------------------------------------------

// Mêmes règles que Drive View pour les chemins du coffre.
function normalizeVaultPath(rawPath) {
  if (!rawPath) return "";
  let cleaned = String(rawPath).replace(/\\/g, "/").trim();
  cleaned = cleaned.replace(/\/+/g, "/");
  if (cleaned.startsWith("/")) cleaned = cleaned.slice(1);
  if (cleaned.length > 1 && cleaned.endsWith("/")) cleaned = cleaned.slice(0, -1);
  if (cleaned === "/" || cleaned === ".") return "";
  return cleaned;
}
function getBaseName(normalizedPath) {
  const clean = normalizeVaultPath(normalizedPath);
  const idx = clean.lastIndexOf("/");
  return idx === -1 ? clean : clean.slice(idx + 1);
}
function isConfigOrInternalPath(normalizedPath, configDir) {
  const clean = normalizeVaultPath(normalizedPath);
  const cleanConfig = normalizeVaultPath(configDir);
  if (!cleanConfig) return false;
  return clean === cleanConfig || clean.startsWith(`${cleanConfig}/`);
}
function joinPath(parentPath, name) {
  return normalizeVaultPath(parentPath ? `${parentPath}/${name}` : name);
}

function isNativeMime(mimeType) {
  return typeof mimeType === "string" && mimeType.startsWith(NATIVE_PREFIX) && mimeType !== FOLDER_MIME;
}
function nativeInfo(mimeType) {
  return Object.prototype.hasOwnProperty.call(NATIVE_TYPES, mimeType) ? NATIVE_TYPES[mimeType] : null;
}
function infoForExtension(extension) {
  const ext = String(extension || "").toLowerCase();
  for (const mime of Object.keys(NATIVE_TYPES)) {
    if (NATIVE_TYPES[mime].ext === ext) return NATIVE_TYPES[mime];
  }
  return null;
}
function nativeUrl(info, id) {
  return `${info.base}${encodeURIComponent(id)}/edit`;
}
function urlForNative(mimeType, id) {
  const info = nativeInfo(mimeType);
  return info && id ? nativeUrl(info, id) : null;
}

// Un titre Google peut contenir une barre oblique, interdite dans un nom de fichier du coffre.
const CONTROL_CHARS = new RegExp("[\\u0000-\\u001f]", "g");
function sanitizeTitle(title) {
  let clean = String(title === undefined || title === null ? "" : title)
    .replace(/[\\/]/g, "-")
    .replace(CONTROL_CHARS, " ")
    .trim();
  if (!clean) clean = "Sans titre";
  return clean;
}
function idFragment(id) {
  return String(id || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 6) || "x";
}
function plainVaultName(title, ext) {
  return `${sanitizeTitle(title)}.${ext}`;
}
// Nom utilisé quand deux fichiers Google du même dossier portent le même titre.
function disambiguatedVaultName(title, ext, id) {
  return `${sanitizeTitle(title)} (${idFragment(id)}).${ext}`;
}

// Contenu factice servi à Obsidian pour un fichier Google : un simple pointeur, jamais envoyé à Drive.
function stubText(id, mimeType) {
  return JSON.stringify({
    "": "Lien vers un fichier Google, géré par le module Liens fichiers Google. Ne pas modifier.",
    doc_id: id,
    mime_type: mimeType,
    url: urlForNative(mimeType, id) || ""
  });
}
function stubBuffer(id, mimeType) {
  const bytes = new TextEncoder().encode(stubText(id, mimeType));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
function stubSize(id, mimeType) {
  return new TextEncoder().encode(stubText(id, mimeType)).byteLength;
}

function isAllowedGoogleUrl(url) {
  return typeof url === "string" && /^https:\/\/(docs|drive)\.google\.com\//.test(url);
}
// Retrouve l'adresse Google à partir du contenu d'un fichier .gdoc ou .gsheet
// (le nôtre, ou celui que crée Google Drive pour ordinateur).
function urlFromStub(text, extension) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  if (isAllowedGoogleUrl(data.url)) return data.url;
  const info = infoForExtension(extension);
  const id = typeof data.doc_id === "string" ? data.doc_id : null;
  if (info && id && /^[A-Za-z0-9_-]+$/.test(id)) return nativeUrl(info, id);
  return null;
}

// Adresse Google Drive d'une entrée du cache de Drive View : l'éditeur Google pour un fichier Google,
// la page du fichier dans Drive pour les autres. Null si le fichier n'est pas encore dans Drive.
function driveUrlForEntry(entry) {
  if (!entry || entry.type !== "file" || typeof entry.driveId !== "string") return null;
  if (!/^[A-Za-z0-9_-]+$/.test(entry.driveId)) return null;
  const native = urlForNative(entry.mimeType, entry.driveId);
  if (native) return native;
  return `https://drive.google.com/file/d/${entry.driveId}/view`;
}

// Titre à envoyer à Drive quand un fichier Google est renommé ou déplacé depuis Obsidian.
// Si le nom dans le coffre n'a pas changé, on renvoie le titre d'origine tel quel :
// un simple déplacement ne doit jamais modifier un titre.
function resolveDriveTitle(newVaultName, ext, id, knownTitles) {
  const suffix = `.${ext}`;
  for (const title of knownTitles || []) {
    if (typeof title !== "string") continue;
    if (plainVaultName(title, ext) === newVaultName || disambiguatedVaultName(title, ext, id) === newVaultName) {
      return title;
    }
  }
  let base = newVaultName.slice(0, -suffix.length);
  const idSuffix = ` (${idFragment(id)})`;
  if (base.endsWith(idSuffix) && base.length > idSuffix.length) {
    base = base.slice(0, -idSuffix.length);
  }
  return base;
}
function hasNativeExtension(vaultName, ext) {
  const suffix = `.${ext}`;
  return typeof vaultName === "string" && vaultName.endsWith(suffix) && vaultName.length > suffix.length;
}

function compareByCreation(a, b) {
  const ta = a.createdTime ? Date.parse(a.createdTime) : 0;
  const tb = b.createdTime ? Date.parse(b.createdTime) : 0;
  if (ta !== tb) return ta - tb;
  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
}

// Reprend DriveClient.fetchFullVaultTree de Drive View 0.1.1 : résultat identique pour les fichiers
// classiques et les dossiers, avec en plus les fichiers Google pris en charge.
async function buildVaultTree(listChildrenForParents, rootFolderId, configDir) {
  const entries = [];
  const natives = new Map();
  const usedPaths = new Set();
  const folderIdToPath = new Map();
  folderIdToPath.set(rootFolderId, "");
  let currentLevelFolderIds = [rootFolderId];
  while (currentLevelFolderIds.length > 0) {
    const children = await listChildrenForParents(currentLevelFolderIds);
    const nextLevelFolderIds = [];
    const nativeItems = [];
    for (const item of children) {
      if (isNativeMime(item.mimeType)) {
        if (nativeInfo(item.mimeType)) nativeItems.push(item);
        continue;
      }
      const parentId = item.parents && item.parents.find((pid) => folderIdToPath.has(pid));
      if (!parentId) continue;
      const parentPath = folderIdToPath.get(parentId) || "";
      const entryPath = normalizeVaultPath(parentPath ? `${parentPath}/${item.name}` : item.name);
      const ctime = item.createdTime ? Date.parse(item.createdTime) : Date.now();
      const mtime = item.modifiedTime ? Date.parse(item.modifiedTime) : ctime;
      const isFolder = item.mimeType === FOLDER_MIME;
      entries.push({
        path: entryPath,
        name: item.name,
        type: isFolder ? "folder" : "file",
        ctime,
        mtime,
        size: isFolder ? 0 : Number(item.size || 0),
        driveId: item.id,
        parentId,
        md5Checksum: item.md5Checksum,
        mimeType: item.mimeType,
        dirty: false,
        contentCached: false
      });
      usedPaths.add(entryPath);
      if (isFolder) {
        folderIdToPath.set(item.id, entryPath);
        nextLevelFolderIds.push(item.id);
      }
    }
    // Le plus ancien garde le nom simple : l'ordre ne dépend pas de la réponse de l'API.
    nativeItems.sort(compareByCreation);
    for (const item of nativeItems) {
      const parentId = item.parents && item.parents.find((pid) => folderIdToPath.has(pid));
      if (!parentId) continue;
      const parentPath = folderIdToPath.get(parentId) || "";
      if (isConfigOrInternalPath(parentPath, configDir)) continue;
      const info = nativeInfo(item.mimeType);
      let name = plainVaultName(item.name, info.ext);
      let entryPath = joinPath(parentPath, name);
      if (usedPaths.has(entryPath)) {
        name = disambiguatedVaultName(item.name, info.ext, item.id);
        entryPath = joinPath(parentPath, name);
        if (usedPaths.has(entryPath)) continue;
      }
      usedPaths.add(entryPath);
      const ctime = item.createdTime ? Date.parse(item.createdTime) : Date.now();
      const mtime = item.modifiedTime ? Date.parse(item.modifiedTime) : ctime;
      entries.push({
        path: entryPath,
        name,
        type: "file",
        ctime,
        mtime,
        size: stubSize(item.id, item.mimeType),
        driveId: item.id,
        parentId,
        md5Checksum: undefined,
        mimeType: item.mimeType,
        dirty: false,
        contentCached: false,
        gflTitle: item.name
      });
      natives.set(item.id, { mimeType: item.mimeType, title: item.name, vaultName: name });
    }
    currentLevelFolderIds = nextLevelFolderIds;
  }
  return { entries, natives };
}

// Prépare la liste des changements Drive avant que Drive View ne la traite : les fichiers Google
// pris en charge reçoivent leur nom du coffre, les autres types Google sont écartés.
function transformChanges(changes, context) {
  const rootFolderId = context.rootFolderId;
  const configDir = context.configDir;
  const byId = new Map();
  const pathOwner = new Map();
  for (const entry of context.entries || []) {
    if (entry.driveId) byId.set(entry.driveId, { path: entry.path, type: entry.type });
    pathOwner.set(entry.path, entry.driveId || "");
  }
  const forget = (fileId) => {
    const known = byId.get(fileId);
    if (!known) return;
    if (pathOwner.get(known.path) === fileId) pathOwner.delete(known.path);
    byId.delete(fileId);
  };
  const out = [];
  const updates = [];
  for (const change of changes || []) {
    try {
      const file = change && change.file;
      if (!change || change.removed || !file || file.trashed) {
        if (change && change.fileId) forget(change.fileId);
        out.push(change);
        continue;
      }
      const parentId = file.parents && file.parents[0];
      let parentPath = null;
      if (parentId === rootFolderId) {
        parentPath = "";
      } else if (parentId) {
        const parent = byId.get(parentId);
        if (parent && parent.type === "folder") parentPath = parent.path;
      }
      const known = byId.get(file.id);
      if (!isNativeMime(file.mimeType)) {
        if (parentPath === null) {
          forget(file.id);
        } else {
          const newPath = normalizeVaultPath(parentPath ? `${parentPath}/${file.name}` : file.name);
          if (known && known.path !== newPath && pathOwner.get(known.path) === file.id) pathOwner.delete(known.path);
          byId.set(file.id, { path: newPath, type: file.mimeType === FOLDER_MIME ? "folder" : "file" });
          pathOwner.set(newPath, file.id);
        }
        out.push(change);
        continue;
      }
      const info = nativeInfo(file.mimeType);
      if (parentPath === null) {
        // Hors du coffre : Drive View retire lui-même l'entrée éventuelle.
        forget(file.id);
        out.push(change);
        continue;
      }
      if (!info || isConfigOrInternalPath(parentPath, configDir)) {
        if (known) out.push({ fileId: change.fileId || file.id, removed: true });
        forget(file.id);
        continue;
      }
      const plain = plainVaultName(file.name, info.ext);
      const plainPath = joinPath(parentPath, plain);
      const alt = disambiguatedVaultName(file.name, info.ext, file.id);
      const altPath = joinPath(parentPath, alt);
      let name = plain;
      let newPath = plainPath;
      const plainOwner = pathOwner.get(plainPath);
      if ((known && known.path === altPath) || (plainOwner !== undefined && plainOwner !== file.id)) {
        name = alt;
        newPath = altPath;
        const altOwner = pathOwner.get(altPath);
        if (altOwner !== undefined && altOwner !== file.id) continue;
      }
      if (known && known.path !== newPath && pathOwner.get(known.path) === file.id) pathOwner.delete(known.path);
      byId.set(file.id, { path: newPath, type: "file" });
      pathOwner.set(newPath, file.id);
      const rewritten = Object.assign({}, file, { name, size: String(stubSize(file.id, file.mimeType)) });
      delete rewritten.md5Checksum;
      out.push(Object.assign({}, change, { file: rewritten }));
      updates.push({ id: file.id, mimeType: file.mimeType, title: file.name, vaultName: name });
    } catch (err) {
      console.error(LOG, "changement ignoré", err);
      const file = change && change.file;
      if (!file || !isNativeMime(file.mimeType)) out.push(change);
    }
  }
  return { changes: out, updates };
}

// ---------------------------------------------------------------------------
// Branchement sur Drive View
// ---------------------------------------------------------------------------

function inspectDriveView(dv) {
  if (!dv.driveClient || !dv.driveAdapter || !dv.cache || !dv.mounter || !dv.oauth) return "pending";
  const version = dv.manifest && dv.manifest.version;
  if (!SUPPORTED_DRIVE_VIEW_VERSIONS.includes(version)) return `version:${version}`;
  const missing = [];
  const need = (obj, names, label) => {
    for (const name of names) {
      if (typeof obj[name] !== "function") missing.push(`${label}.${name}`);
    }
  };
  need(dv.driveClient, ["fetchFullVaultTree", "listChildrenForParents", "listChanges", "downloadBinary", "downloadText", "uploadFile", "moveOrRename", "deleteFile", "trashFile"], "driveClient");
  need(dv.driveAdapter, ["writeBinary", "rename", "copy", "shouldUseBaseAdapter", "removeEntryAndDescendantsFromCache"], "driveAdapter");
  need(dv.cache, ["getEntry", "getAllEntries"], "cache");
  need(dv.mounter, ["isMounted"], "mounter");
  need(dv.oauth, ["isAuthenticated"], "oauth");
  need(dv, ["connectAndMountDriveVault"], "plugin");
  if (!dv.settings || typeof dv.settings !== "object") missing.push("settings");
  return missing.length > 0 ? `missing:${missing.join(",")}` : "ok";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Base locale de Drive View (IndexedDB)
// Sur iPhone, iOS ferme la connexion quand Obsidian passe en arrière-plan. Drive View ne la rouvre
// pas, et chaque écriture échoue ensuite avec « The database connection is closing ».
// Le module rouvre la base et relance l'écriture une fois.
// ---------------------------------------------------------------------------

const IDB_METHODS = ["idbPut", "idbDelete", "idbClear", "idbGetAll", "idbGetAllWithKeys", "setEntriesBulk"];
const IDB_STORES = ["entries", "contents", "meta"];

function isIdbClosedError(err) {
  if (!err) return false;
  const name = err.name || "";
  const message = String(err.message || err);
  return name === "InvalidStateError" || /connection is clos|database connection|closing/i.test(message);
}

function openIdb(dbName) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      // Sans numéro de version : on rouvre la base telle que Drive View l'a créée.
      req = indexedDB.open(dbName);
    } catch (err) {
      reject(err);
      return;
    }
    req.onsuccess = () => {
      const db = req.result;
      const missing = IDB_STORES.filter((store) => !db.objectStoreNames.contains(store));
      if (missing.length > 0) {
        try {
          db.close();
        } catch (err) {}
        reject(new Error(`base locale incomplète (${missing.join(", ")})`));
        return;
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error("ouverture de la base locale impossible"));
    req.onblocked = () => reject(new Error("ouverture de la base locale bloquée"));
  });
}

class DriveViewBridge {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.dv = null;
    this.installed = [];
    this.natives = new Map();
    this.nativeIds = new Map();
    this.fetchCalls = 0;
    this.connectsInFlight = 0;
    this.catchUpDone = false;
    this.warned = new Set();
    this.timers = new Set();
    this.closedDbs = new WeakSet();
    this.watchedDbs = new WeakSet();
    this.reopening = null;
    // Protection de la base locale : installée à part, dès que Drive View a créé son cache,
    // sans attendre le branchement complet ni dépendre de la version de Drive View.
    this.guardInstalled = [];
    this.guardedCache = null;
  }

  ensureIdbGuard(dv) {
    try {
      const cache = dv && dv.cache;
      if (!cache) {
        if (!dv && this.guardedCache) this.unguardIdb();
        return false;
      }
      if (cache === this.guardedCache) return true;
      if (this.guardedCache) this.unguardIdb();
      this.guardedCache = cache;
      this.guardIdb(cache);
      return true;
    } catch (err) {
      console.error(LOG, "protection de la base locale impossible", err);
      return false;
    }
  }

  unguardIdb() {
    this.uninstall(this.guardInstalled);
    this.guardInstalled = [];
    this.guardedCache = null;
  }

  // Au retour au premier plan, rouvre tout de suite la base si iOS l'a fermée.
  checkIdbOnResume() {
    const cache = this.guardedCache;
    if (!cache || !cache.db || !this.closedDbs.has(cache.db)) return;
    this.reopenIdb(cache).catch((err) => console.error(LOG, "réouverture de la base locale impossible", err));
  }

  // Note les connexions fermées par le système, pour les rouvrir avant la prochaine écriture.
  watchIdb(db) {
    if (!db || typeof db.addEventListener !== "function" || this.watchedDbs.has(db)) return;
    this.watchedDbs.add(db);
    db.addEventListener("close", () => {
      this.closedDbs.add(db);
      console.warn(LOG, "base locale de Drive View fermée par le système");
    });
  }

  reopenIdb(cache) {
    if (this.reopening) return this.reopening;
    const old = cache.db;
    this.reopening = openIdb(cache.dbName)
      .then((db) => {
        if (old && old !== db) {
          this.closedDbs.add(old);
          try {
            old.close();
          } catch (err) {}
        }
        this.watchIdb(db);
        cache.db = db;
        console.log(LOG, "base locale de Drive View rouverte");
      })
      .finally(() => {
        this.reopening = null;
      });
    return this.reopening;
  }

  // Protège les accès de Drive View à sa base locale. Sans effet si Drive View change.
  guardIdb(cache) {
    if (typeof indexedDB === "undefined") return;
    if (typeof cache.dbName !== "string" || !("db" in cache)) {
      console.warn(LOG, "base locale de Drive View non reconnue, protection non installée");
      return;
    }
    const bridge = this;
    this.watchIdb(cache.db);
    for (const name of IDB_METHODS) {
      if (typeof cache[name] !== "function") continue;
      const orig = this.install(cache, name, this.guardInstalled, async function () {
        const args = arguments;
        // La base peut ne pas encore être ouverte quand la protection s'installe.
        bridge.watchIdb(cache.db);
        if (cache.db && bridge.closedDbs.has(cache.db)) {
          try {
            await bridge.reopenIdb(cache);
          } catch (err) {
            console.error(LOG, "réouverture de la base locale impossible", err);
          }
        }
        try {
          return await orig.apply(cache, args);
        } catch (err) {
          if (!isIdbClosedError(err)) throw err;
          console.warn(LOG, `base locale fermée pendant ${name}, nouvelle tentative`);
          await bridge.reopenIdb(cache);
          return orig.apply(cache, args);
        }
      });
    }
  }

  getDriveView() {
    const plugins = this.app && this.app.plugins && this.app.plugins.plugins;
    return (plugins && plugins[DRIVE_VIEW_ID]) || null;
  }

  warnOnce(key, message) {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(LOG, message);
    try {
      new obsidian.Notice(`Liens fichiers Google : ${message}`, 12000);
    } catch (err) {}
  }

  tryAttach() {
    try {
      const dv = this.getDriveView();
      this.ensureIdbGuard(dv);
      if (!dv) {
        if (this.dv) this.restore();
        return false;
      }
      if (dv === this.dv) return true;
      if (this.dv) this.restore();
      const state = inspectDriveView(dv);
      if (state === "pending") return false;
      if (state.startsWith("version:")) {
        this.warnOnce(state, `la version ${state.slice(8)} de Drive View n'a pas été testée. Les fichiers Google ne sont pas affichés.`);
        return false;
      }
      if (state !== "ok") {
        this.warnOnce(state, "Drive View a changé, les fichiers Google ne sont pas affichés.");
        console.warn(LOG, state);
        return false;
      }
      this.attach(dv);
      return true;
    } catch (err) {
      console.error(LOG, "branchement impossible", err);
      return false;
    }
  }

  // Remplace une méthode sur l'instance et renvoie la méthode d'origine.
  // Forme courte install(target, name, wrapper) : liste du branchement principal.
  install(target, name, listOrWrapper, maybeWrapper) {
    const list = typeof listOrWrapper === "function" ? this.installed : listOrWrapper;
    const wrapper = typeof listOrWrapper === "function" ? listOrWrapper : maybeWrapper;
    const own = Object.prototype.hasOwnProperty.call(target, name);
    let previous = target[name];
    if (own && previous && previous.__gfl === true) {
      // Reste d'un ancien branchement : on repart de la méthode d'origine.
      delete target[name];
      previous = target[name];
    }
    const hadOwn = Object.prototype.hasOwnProperty.call(target, name);
    wrapper.__gfl = true;
    target[name] = wrapper;
    list.push({ target, name, wrapper, hadOwn, previous });
    return previous;
  }

  attach(dv) {
    const bridge = this;
    const client = dv.driveClient;
    const adapter = dv.driveAdapter;
    const cache = dv.cache;
    this.installed = [];
    this.natives = new Map();
    this.nativeIds = new Map();
    this.fetchCalls = 0;
    this.connectsInFlight = 0;
    this.catchUpDone = false;
    for (const entry of cache.getAllEntries()) {
      if (entry.driveId && isNativeMime(entry.mimeType)) this.nativeIds.set(entry.driveId, entry.mimeType);
    }
    // Table en mémoire d'abord, puis le cache de Drive View : un id Google n'échappe jamais aux garde-fous.
    const nativeMimeOf = (fileId) => {
      if (!fileId) return null;
      const known = bridge.nativeIds.get(fileId);
      if (known) return known;
      for (const entry of cache.getAllEntries()) {
        if (entry.driveId === fileId && isNativeMime(entry.mimeType)) {
          bridge.nativeIds.set(fileId, entry.mimeType);
          return entry.mimeType;
        }
      }
      return null;
    };
    const nativeEntryAt = (path) => {
      const entry = cache.getEntry(normalizeVaultPath(path));
      return entry && entry.type === "file" && isNativeMime(entry.mimeType) ? entry : null;
    };

    const origFetch = this.install(client, "fetchFullVaultTree", async function (rootFolderId) {
      bridge.fetchCalls++;
      let result;
      try {
        result = await buildVaultTree((ids) => client.listChildrenForParents(ids), rootFolderId, bridge.app.vault.configDir);
      } catch (err) {
        console.error(LOG, "liste des fichiers Google impossible, retour au comportement de Drive View", err);
        return origFetch.call(client, rootFolderId);
      }
      bridge.natives = result.natives;
      for (const [id, record] of result.natives) bridge.nativeIds.set(id, record.mimeType);
      return result.entries;
    });

    const origListChanges = this.install(client, "listChanges", async function (pageToken) {
      const response = await origListChanges.call(client, pageToken);
      const raw = (response && response.changes) || [];
      try {
        const transformed = transformChanges(raw, {
          rootFolderId: dv.settings.rootFolderId,
          configDir: bridge.app.vault.configDir,
          entries: cache.getAllEntries()
        });
        for (const update of transformed.updates) {
          bridge.natives.set(update.id, { mimeType: update.mimeType, title: update.title, vaultName: update.vaultName });
          bridge.nativeIds.set(update.id, update.mimeType);
        }
        return Object.assign({}, response, { changes: transformed.changes });
      } catch (err) {
        console.error(LOG, "changements Google ignorés", err);
        const safe = raw.filter((change) => !change || change.removed || !change.file || change.file.trashed || !isNativeMime(change.file.mimeType));
        return Object.assign({}, response, { changes: safe });
      }
    });

    const origDownloadBinary = this.install(client, "downloadBinary", async function (fileId) {
      const mime = nativeMimeOf(fileId);
      if (mime) return stubBuffer(fileId, mime);
      return origDownloadBinary.call(client, fileId);
    });
    const origDownloadText = this.install(client, "downloadText", async function (fileId) {
      const mime = nativeMimeOf(fileId);
      if (mime) return stubText(fileId, mime);
      return origDownloadText.call(client, fileId);
    });

    // Garde-fou principal : aucun envoi de contenu vers un fichier Google.
    const origUpload = this.install(client, "uploadFile", async function (options) {
      const mime = options && options.mimeType;
      if ((typeof mime === "string" && mime.startsWith(NATIVE_PREFIX)) || (options && nativeMimeOf(options.fileId))) {
        throw new Error("Liens fichiers Google : envoi bloqué, un fichier Google ne peut pas être écrasé depuis Obsidian.");
      }
      return origUpload.call(client, options);
    });

    // Un fichier Google part à la corbeille de Drive, jamais en suppression définitive.
    const origDelete = this.install(client, "deleteFile", async function (fileId) {
      if (nativeMimeOf(fileId)) return client.trashFile(fileId);
      return origDelete.call(client, fileId);
    });

    const origMove = this.install(client, "moveOrRename", async function (fileId, newName, oldParentId, newParentId) {
      const mime = nativeMimeOf(fileId);
      if (!mime) return origMove.call(client, fileId, newName, oldParentId, newParentId);
      const info = nativeInfo(mime);
      if (!info || !hasNativeExtension(newName, info.ext)) {
        throw new Error("Liens fichiers Google : renommage refusé pour ce fichier Google.");
      }
      const record = bridge.natives.get(fileId);
      let entryTitle;
      for (const entry of cache.getAllEntries()) {
        if (entry.driveId === fileId) {
          entryTitle = entry.gflTitle;
          break;
        }
      }
      const title = resolveDriveTitle(newName, info.ext, fileId, [record && record.title, entryTitle]);
      const meta = await origMove.call(client, fileId, title, oldParentId, newParentId);
      bridge.natives.set(fileId, { mimeType: mime, title, vaultName: newName });
      return meta;
    });

    const origWriteBinary = this.install(adapter, "writeBinary", async function (normalizedPath, data, options) {
      if (!adapter.shouldUseBaseAdapter(normalizedPath) && nativeEntryAt(normalizedPath)) {
        throw new Error("Ce fichier est un lien vers un fichier Google : il se modifie dans Google, pas dans Obsidian.");
      }
      return origWriteBinary.call(adapter, normalizedPath, data, options);
    });

    const origRename = this.install(adapter, "rename", async function (normalizedPath, normalizedNewPath) {
      if (!adapter.shouldUseBaseAdapter(normalizedPath)) {
        const entry = nativeEntryAt(normalizedPath);
        if (entry) {
          const info = nativeInfo(entry.mimeType);
          if (!info) throw new Error("Ce type de fichier Google ne peut pas être renommé depuis Obsidian.");
          if (adapter.shouldUseBaseAdapter(normalizedNewPath)) {
            throw new Error("Un fichier Google ne peut pas être déplacé dans le dossier de configuration d'Obsidian.");
          }
          if (!hasNativeExtension(getBaseName(normalizedNewPath), info.ext)) {
            throw new Error(`Garde l'extension .${info.ext} à la fin du nom : elle indique à Obsidian que c'est un fichier Google.`);
          }
        }
      }
      return origRename.call(adapter, normalizedPath, normalizedNewPath);
    });

    const origCopy = this.install(adapter, "copy", async function (normalizedPath, normalizedNewPath) {
      if (!adapter.shouldUseBaseAdapter(normalizedPath) && nativeEntryAt(normalizedPath)) {
        throw new Error("Un fichier Google se duplique dans Google Drive, pas dans Obsidian.");
      }
      return origCopy.call(adapter, normalizedPath, normalizedNewPath);
    });

    const origConnect = this.install(dv, "connectAndMountDriveVault", async function () {
      bridge.connectsInFlight++;
      try {
        return await origConnect.apply(dv, arguments);
      } finally {
        bridge.connectsInFlight--;
      }
    });

    this.ensureIdbGuard(dv);

    this.dv = dv;
    console.log(LOG, `branché sur Drive View ${dv.manifest.version}`);
    this.scheduleCatchUp(dv, 4000);
  }

  scheduleCatchUp(dv, delayMs) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      this.catchUpIfNeeded(dv).catch((err) => console.error(LOG, "rattrapage impossible", err));
    }, delayMs);
    this.timers.add(id);
  }

  // Si Drive View avait déjà listé le dossier avant le branchement, on relance une synchronisation
  // complète pour faire apparaître les fichiers Google.
  async catchUpIfNeeded(dv, options) {
    const pollMs = (options && options.pollMs) || 500;
    const maxWaitMs = (options && options.maxWaitMs) || 180000;
    const busy = () => dv.currentSyncState === "indexing" || dv.isPolling === true || this.connectsInFlight > 0;
    const started = Date.now();
    for (;;) {
      if (this.dv !== dv || this.catchUpDone) return false;
      while (busy()) {
        if (Date.now() - started > maxWaitMs) return false;
        await sleep(pollMs);
        if (this.dv !== dv) return false;
      }
      await sleep(pollMs);
      if (!busy()) break;
    }
    if (this.dv !== dv || this.catchUpDone) return false;
    if (this.fetchCalls > 0) return false;
    if (!dv.mounter.isMounted()) return false;
    if (!dv.oauth.isAuthenticated() || !dv.settings.rootFolderId) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    this.catchUpDone = true;
    dv.isPolling = true;
    try {
      await dv.connectAndMountDriveVault();
    } finally {
      dv.isPolling = false;
    }
    return true;
  }

  uninstall(list) {
    for (const item of list.slice().reverse()) {
      try {
        if (Object.prototype.hasOwnProperty.call(item.target, item.name) && item.target[item.name] === item.wrapper) {
          if (item.hadOwn) item.target[item.name] = item.previous;
          else delete item.target[item.name];
        }
      } catch (err) {
        console.error(LOG, err);
      }
    }
  }

  // Retire le branchement principal. La protection de la base locale reste en place.
  restore() {
    this.uninstall(this.installed);
    this.installed = [];
    this.dv = null;
  }

  // Crée un fichier Google vide dans Drive (aucun contenu envoyé), puis l'ajoute aussitôt au coffre.
  async createNative(mimeType, folderPath, title) {
    const dv = this.dv;
    if (!dv) throw new Error("Drive View n'est pas branché : impossible de créer le fichier.");
    const info = nativeInfo(mimeType);
    if (!info || !CREATABLE.some((c) => c[0] === mimeType)) throw new Error("Ce type de fichier Google ne peut pas être créé ici.");
    if (typeof dv.driveClient.authorizedRequest !== "function") throw new Error("Cette version de Drive View ne permet pas la création.");
    const folder = normalizeVaultPath(folderPath);
    if (isConfigOrInternalPath(folder, this.app.vault.configDir)) {
      throw new Error("Un fichier Google ne peut pas être créé dans le dossier de configuration d'Obsidian.");
    }
    let parentId;
    if (!folder) {
      parentId = dv.settings.rootFolderId;
    } else {
      const parent = dv.cache.getEntry(folder);
      if (!parent || parent.type !== "folder" || !parent.driveId) {
        throw new Error("Ce dossier n'est pas encore dans Google Drive. Réessaie après la synchronisation.");
      }
      parentId = parent.driveId;
    }
    if (!parentId) throw new Error("Dossier Google Drive du coffre introuvable.");
    const cleanTitle = String(title === undefined || title === null ? "" : title).trim() || "Sans titre";
    const res = await dv.driveClient.authorizedRequest({
      url: `${DRIVE_API}/files?fields=${DRIVE_FILE_FIELDS}`,
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ name: cleanTitle, mimeType, parents: [parentId] })
    });
    const meta = res && res.json;
    if (!meta || !meta.id) throw new Error("Réponse inattendue de Google Drive.");
    const driveTitle = typeof meta.name === "string" ? meta.name : cleanTitle;
    let name = plainVaultName(driveTitle, info.ext);
    let path = joinPath(folder, name);
    if (dv.cache.getEntry(path)) {
      name = disambiguatedVaultName(driveTitle, info.ext, meta.id);
      path = joinPath(folder, name);
    }
    const ctime = meta.createdTime ? Date.parse(meta.createdTime) : Date.now();
    const mtime = meta.modifiedTime ? Date.parse(meta.modifiedTime) : ctime;
    this.natives.set(meta.id, { mimeType, title: driveTitle, vaultName: name });
    this.nativeIds.set(meta.id, mimeType);
    if (!dv.cache.getEntry(path)) {
      const entry = {
        path,
        name,
        type: "file",
        ctime,
        mtime,
        size: stubSize(meta.id, mimeType),
        driveId: meta.id,
        parentId,
        md5Checksum: undefined,
        mimeType,
        dirty: false,
        contentCached: false,
        gflTitle: driveTitle
      };
      await dv.cache.setEntry(entry);
      if (dv.mounter && typeof dv.mounter.applyVaultRawEvent === "function") {
        dv.mounter.applyVaultRawEvent({ type: "file-created", path, stat: { ctime, mtime, size: entry.size } });
      }
    }
    return { id: meta.id, path, url: nativeUrl(info, meta.id), label: info.label };
  }

  // À la désactivation : on retire d'abord les fichiers Google du coffre (les garde-fous sont encore
  // actifs), puis on rend à Drive View ses méthodes d'origine. Rien n'est supprimé dans Drive.
  async detach() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    const dv = this.dv;
    if (!dv) return;
    try {
      const natives = dv.cache.getAllEntries().filter((entry) => entry.type === "file" && isNativeMime(entry.mimeType));
      for (const entry of natives) {
        try {
          await dv.driveAdapter.removeEntryAndDescendantsFromCache(entry.path, true);
        } catch (err) {
          console.error(LOG, err);
        }
      }
    } finally {
      this.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Vue affichée quand un fichier Google est ouvert dans un onglet (lien, recherche, etc.)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Mode « Google Drive pour ordinateur » (sans Drive View)
// Le coffre est ouvert directement dans le dossier Google Drive du Mac. Les identifiants Drive
// sont lus dans les attributs étendus que Google Drive pour ordinateur pose sur chaque fichier.
// ---------------------------------------------------------------------------

const DRIVEFS_ID_ATTR = "com.google.drivefs.item-id#S";
const CREATE_URLS = {
  "application/vnd.google-apps.document": "https://docs.google.com/document/create",
  "application/vnd.google-apps.spreadsheet": "https://docs.google.com/spreadsheets/create",
  "application/vnd.google-apps.presentation": "https://docs.google.com/presentation/create"
};
function isDriveId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{10,}$/.test(id);
}
function createUrl(mimeType, folderId, title) {
  const base = CREATE_URLS[mimeType];
  if (!base || !isDriveId(folderId)) return null;
  const params = `usp=drive_web&folder=${encodeURIComponent(folderId)}`;
  const t = String(title === undefined || title === null ? "" : title).trim();
  return `${base}?${params}${t ? `&title=${encodeURIComponent(t)}` : ""}`;
}

class LocalDrive {
  constructor(plugin) {
    this.plugin = plugin;
  }
  // Actif seulement sur ordinateur, quand Drive View n'est pas branché et que le coffre est
  // dans le dossier de Google Drive pour ordinateur.
  isActive() {
    try {
      if (!obsidian.Platform.isDesktopApp) return false;
      if (this.plugin.bridge && this.plugin.bridge.dv) return false;
      const adapter = this.plugin.app.vault.adapter;
      if (!adapter || typeof adapter.getBasePath !== "function") return false;
      const base = String(adapter.getBasePath());
      return base.includes("/CloudStorage/GoogleDrive-") || base.startsWith("/Volumes/GoogleDrive");
    } catch (err) {
      return false;
    }
  }
  fullPath(path) {
    const adapter = this.plugin.app.vault.adapter;
    const p = normalizeVaultPath(path);
    return p ? adapter.getFullPath(p) : adapter.getBasePath();
  }
  itemId(path) {
    const full = this.fullPath(path);
    return new Promise((resolve, reject) => {
      let cp;
      try {
        cp = require("child_process");
      } catch (err) {
        reject(new Error("Lecture de l'identifiant Google Drive impossible sur cet appareil."));
        return;
      }
      cp.execFile("/usr/bin/xattr", ["-p", DRIVEFS_ID_ATTR, full], { timeout: 5000 }, (err, stdout) => {
        const id = String(stdout || "").trim();
        if (err || !isDriveId(id)) {
          reject(new Error("Ce fichier n'est pas encore dans Google Drive. Réessaie après la synchronisation."));
          return;
        }
        resolve(id);
      });
    });
  }
  async urlForFile(file) {
    if (EXTENSIONS.includes(String(file.extension || "").toLowerCase())) {
      const url = urlFromStub(await this.plugin.app.vault.read(file), file.extension);
      if (url) return url;
    }
    const id = await this.itemId(file.path);
    return `https://drive.google.com/file/d/${id}/view`;
  }
  async create(mimeType, folderPath, title) {
    const info = nativeInfo(mimeType);
    if (!info || !CREATE_URLS[mimeType]) throw new Error("Ce type de fichier Google ne peut pas être créé ici.");
    const folder = normalizeVaultPath(folderPath);
    if (isConfigOrInternalPath(folder, this.plugin.app.vault.configDir)) {
      throw new Error("Un fichier Google ne peut pas être créé dans le dossier de configuration d'Obsidian.");
    }
    const folderId = await this.itemId(folder);
    const url = createUrl(mimeType, folderId, title);
    if (!url) throw new Error("Adresse de création Google introuvable.");
    return { local: true, url, path: folder || "racine du coffre", label: info.label };
  }
}

class GoogleFileView extends obsidian.FileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.restored = false;
    this.openedFor = null;
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return this.file ? this.file.basename : "Fichier Google";
  }
  getIcon() {
    const info = this.file ? infoForExtension(this.file.extension) : null;
    return info ? info.icon : "external-link";
  }
  canAcceptExtension(extension) {
    return EXTENSIONS.includes(String(extension || "").toLowerCase());
  }
  // Un onglet restauré (redémarrage, retour arrière) ne rouvre pas le navigateur tout seul.
  async setState(state, result) {
    this.restored = !!(state && state.gflOpened);
    return super.setState(state, result);
  }
  getState() {
    const state = super.getState() || {};
    if (this.file && this.openedFor === this.file.path) state.gflOpened = true;
    return state;
  }
  async onLoadFile(file) {
    const auto = !this.restored;
    this.restored = false;
    this.openedFor = file.path;
    let url = this.plugin.resolveUrlForPath(file.path);
    if (url && auto) this.openExternal(url);
    this.render(file, url);
    if (!url) {
      try {
        url = urlFromStub(await this.app.vault.read(file), file.extension);
      } catch (err) {
        url = null;
      }
      if (this.file !== file) return;
      if (url && auto) this.openExternal(url);
      this.render(file, url);
    }
  }
  async onUnloadFile(file) {
    this.contentEl.empty();
  }
  openExternal(url) {
    try {
      if (isAllowedGoogleUrl(url)) window.open(url, "_blank");
    } catch (err) {
      console.error(LOG, err);
    }
  }
  render(file, url) {
    const info = infoForExtension(file.extension);
    const label = info ? info.label : "Google";
    const root = this.contentEl;
    root.empty();
    const box = root.createDiv({ cls: "google-file-link-view" });
    box.setAttr("style", "max-width: 460px; margin: 12vh auto 0; padding: 24px; text-align: center;");
    const iconEl = box.createDiv();
    iconEl.setAttr("style", "display: flex; justify-content: center; margin-bottom: 12px; --icon-size: 40px;");
    try {
      obsidian.setIcon(iconEl, info ? info.icon : "external-link");
    } catch (err) {}
    box.createEl("h3", { text: file.basename });
    box.createEl("p", { text: `Fichier ${label}. Son contenu s'ouvre et se modifie dans Google.` });
    if (url) {
      const button = box.createEl("button", { text: `Ouvrir dans ${label}`, cls: "mod-cta" });
      button.addEventListener("click", () => this.openExternal(url));
    } else {
      box.createEl("p", { text: "Adresse Google introuvable pour ce fichier." });
    }
  }
}

// ---------------------------------------------------------------------------
// Fenêtre « Nouveau Google Docs / Sheets / Slides »
// ---------------------------------------------------------------------------

class CreateGoogleFileModal extends obsidian.Modal {
  constructor(app, plugin, mimeType, folderPath) {
    super(app);
    this.plugin = plugin;
    this.mimeType = mimeType;
    this.folderPath = normalizeVaultPath(folderPath);
  }
  onOpen() {
    const info = nativeInfo(this.mimeType);
    const el = this.contentEl;
    el.empty();
    this.titleEl.setText(`Nouveau ${info.label}`);
    el.createEl("p", { text: this.folderPath ? `Dans « ${this.folderPath} »` : "À la racine du coffre", cls: "setting-item-description" });
    const input = el.createEl("input", { type: "text" });
    input.value = "Sans titre";
    input.style.width = "100%";
    const status = el.createEl("p", { cls: "setting-item-description" });
    const buttons = el.createDiv({ cls: "modal-button-container" });
    const create = buttons.createEl("button", { text: "Créer", cls: "mod-cta" });
    const submit = async () => {
      if (create.disabled) return;
      create.disabled = true;
      status.setText("Création dans Google Drive…");
      try {
        const result = await this.plugin.createGoogleFile(this.mimeType, this.folderPath, input.value);
        this.showDone(result);
      } catch (err) {
        status.setText(err && err.message ? err.message : String(err));
        create.disabled = false;
      }
    };
    create.addEventListener("click", submit);
    input.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter") {
        evt.preventDefault();
        submit();
      }
    });
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  }
  showDone(result) {
    // Sur ordinateur, ouverture directe. Sur iPhone, l'ouverture doit venir d'un toucher : bouton.
    if (!obsidian.Platform.isMobile) {
      window.open(result.url, "_blank");
      new obsidian.Notice(result.local ? `${result.label} créé dans Google. Il apparaîtra dans « ${result.path} » après la synchronisation de Google Drive.` : `${result.label} créé : ${result.path}`);
      this.close();
      return;
    }
    const el = this.contentEl;
    el.empty();
    el.createEl("p", { text: `Créé : ${result.path}` });
    const buttons = el.createDiv({ cls: "modal-button-container" });
    const open = buttons.createEl("button", { text: `Ouvrir dans ${result.label}`, cls: "mod-cta" });
    open.addEventListener("click", () => {
      window.open(result.url, "_blank");
      this.close();
    });
    const later = buttons.createEl("button", { text: "Plus tard" });
    later.addEventListener("click", () => this.close());
  }
  onClose() {
    this.contentEl.empty();
  }
}

// ---------------------------------------------------------------------------
// Le module
// ---------------------------------------------------------------------------

class GoogleFilesLinksPlugin extends obsidian.Plugin {
  async onload() {
    this.bridge = new DriveViewBridge(this);
    this.local = new LocalDrive(this);
    this.registerView(VIEW_TYPE, (leaf) => new GoogleFileView(leaf, this));
    for (const ext of EXTENSIONS) {
      try {
        this.registerExtensions([ext], VIEW_TYPE);
      } catch (err) {
        console.warn(LOG, `l'extension .${ext} est déjà gérée par un autre module`, err);
      }
    }
    if (typeof document !== "undefined") {
      // Phase de capture : un clic simple dans l'explorateur ouvre directement Google, sans onglet.
      this.registerDomEvent(document, "click", (evt) => this.onDocumentClick(evt), true);
    }
    // Protection de la base locale de Drive View au plus tôt : avant que Drive View ne
    // se connecte à Google Drive au démarrage (vérification toutes les 100 ms pendant 60 s).
    const guardStarted = Date.now();
    const guardPoll = window.setInterval(() => {
      const done = this.bridge.ensureIdbGuard(this.bridge.getDriveView());
      if (done || Date.now() - guardStarted > 60000) window.clearInterval(guardPoll);
    }, 100);
    this.registerInterval(guardPoll);
    if (typeof document !== "undefined") {
      this.registerDomEvent(document, "visibilitychange", () => {
        if (document.visibilityState === "visible") this.bridge.checkIdbOnResume();
      });
    }
    this.bridge.tryAttach();
    this.app.workspace.onLayoutReady(() => {
      this.bridge.tryAttach();
    });
    // Même événement pour l'appui long dans l'explorateur et le menu des trois points d'un fichier ouvert.
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => this.onFileMenu(menu, file)));
    // Commandes : créer dans le dossier de la note ouverte (ou à la racine).
    for (const [mime] of CREATABLE) {
      const info = nativeInfo(mime);
      this.addCommand({
        id: `nouveau-${info.ext}`,
        name: `Nouveau ${info.label}`,
        callback: () => this.openCreateModal(mime, this.activeFolderPath())
      });
    }
    this.registerInterval(window.setInterval(() => {
      this.bridge.tryAttach();
    }, 5000));
  }

  onunload() {
    if (this.bridge) {
      const bridge = this.bridge;
      bridge
        .detach()
        .catch((err) => console.error(LOG, err))
        .finally(() => bridge.unguardIdb());
    }
  }

  // Adresse Google d'un fichier du coffre, d'après le cache de Drive View (réponse immédiate).
  resolveUrlForPath(path) {
    try {
      const dv = this.bridge && this.bridge.dv;
      if (!dv) return null;
      const entry = dv.cache.getEntry(normalizeVaultPath(path));
      if (!entry || entry.type !== "file" || !entry.driveId) return null;
      return urlForNative(entry.mimeType, entry.driveId);
    } catch (err) {
      return null;
    }
  }

  driveUrlForPath(path) {
    try {
      const dv = this.bridge && this.bridge.dv;
      if (!dv) return null;
      return driveUrlForEntry(dv.cache.getEntry(normalizeVaultPath(path)));
    } catch (err) {
      return null;
    }
  }

  // Option « Ouvrir dans Google Drive » pour tout fichier du coffre monté par Drive View.
  activeFolderPath() {
    const file = this.app.workspace.getActiveFile && this.app.workspace.getActiveFile();
    const parent = file && file.parent ? file.parent.path : "";
    return parent === "/" ? "" : parent;
  }

  // Création : par Drive View s'il est branché, sinon par Google Drive pour ordinateur.
  createGoogleFile(mimeType, folderPath, title) {
    if (this.bridge && this.bridge.dv) return this.bridge.createNative(mimeType, folderPath, title);
    if (this.local.isActive()) return this.local.create(mimeType, folderPath, title);
    return Promise.reject(new Error("Drive View n'est pas branché et le coffre n'est pas dans Google Drive pour ordinateur."));
  }

  canUseGoogle() {
    return !!(this.bridge && this.bridge.dv) || this.local.isActive();
  }

  openCreateModal(mimeType, folderPath) {
    if (!this.canUseGoogle()) {
      new obsidian.Notice("Liens fichiers Google : Drive View n'est pas encore prêt.");
      return null;
    }
    const modal = new CreateGoogleFileModal(this.app, this, mimeType, folderPath);
    modal.open();
    return modal;
  }

  onFileMenu(menu, file) {
    try {
      // Dossier : créer un Google Docs, Sheets ou Slides dedans.
      if (menu && file instanceof obsidian.TFolder) {
        if (!this.canUseGoogle()) return;
        if (isConfigOrInternalPath(file.path, this.app.vault.configDir)) return;
        for (const [mime, icon] of CREATABLE) {
          const info = nativeInfo(mime);
          menu.addItem((item) => {
            item.setTitle(`Nouveau ${info.label}`).setIcon(icon);
            if (typeof item.setSection === "function") item.setSection("action");
            item.onClick(() => this.openCreateModal(mime, file.path));
          });
        }
        return;
      }
      if (!menu || !(file instanceof obsidian.TFile)) return;
      if (isConfigOrInternalPath(file.path, this.app.vault.configDir)) return;
      if (!(this.bridge && this.bridge.dv)) {
        if (!this.local.isActive()) return;
        menu.addItem((item) => {
          item.setTitle("Ouvrir dans Google Drive").setIcon("external-link");
          if (typeof item.setSection === "function") item.setSection("open");
          item.onClick(() => {
            this.local
              .urlForFile(file)
              .then((url) => window.open(url, "_blank"))
              .catch((err) => new obsidian.Notice(err && err.message ? err.message : String(err)));
          });
        });
        return;
      }
      menu.addItem((item) => {
        item.setTitle("Ouvrir dans Google Drive").setIcon("external-link");
        if (typeof item.setSection === "function") item.setSection("open");
        // Ouverture synchrone dans le gestionnaire du toucher : seule façon fiable sur iOS.
        item.onClick(() => {
          const url = this.driveUrlForPath(file.path);
          if (!url) {
            new obsidian.Notice("Ce fichier n'est pas encore dans Google Drive. Réessaie après la synchronisation.");
            return;
          }
          window.open(url, "_blank");
        });
      });
    } catch (err) {
      console.error(LOG, err);
    }
  }

  onDocumentClick(evt) {
    try {
      if (!evt || evt.defaultPrevented || evt.button !== 0) return;
      if (evt.metaKey || evt.ctrlKey || evt.shiftKey || evt.altKey) return;
      const target = evt.target;
      if (!target || typeof target.closest !== "function") return;
      if (target.isContentEditable || target.closest("input, textarea, [contenteditable='true']")) return;
      const titleEl = target.closest(".nav-file-title");
      if (!titleEl) return;
      if (titleEl.classList && titleEl.classList.contains("is-being-renamed")) return;
      const path = titleEl.getAttribute("data-path");
      if (!path) return;
      let url = this.resolveUrlForPath(path);
      if (!url && this.local.isActive()) {
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof obsidian.TFile) || !EXTENSIONS.includes(String(file.extension || "").toLowerCase())) return;
        evt.preventDefault();
        evt.stopPropagation();
        this.app.vault
          .read(file)
          .then((text) => {
            const u = urlFromStub(text, file.extension);
            if (u) window.open(u, "_blank");
            else new obsidian.Notice("Adresse Google introuvable pour ce fichier.");
          })
          .catch((err) => console.error(LOG, err));
        return;
      }
      if (!url) return;
      evt.preventDefault();
      evt.stopPropagation();
      window.open(url, "_blank");
    } catch (err) {
      console.error(LOG, err);
    }
  }
}

module.exports = GoogleFilesLinksPlugin;
module.exports.default = GoogleFilesLinksPlugin;
module.exports.__internals = {
  SUPPORTED_DRIVE_VIEW_VERSIONS,
  VIEW_TYPE,
  EXTENSIONS,
  NATIVE_TYPES,
  normalizeVaultPath,
  getBaseName,
  isConfigOrInternalPath,
  isNativeMime,
  nativeInfo,
  infoForExtension,
  urlForNative,
  sanitizeTitle,
  idFragment,
  plainVaultName,
  disambiguatedVaultName,
  stubText,
  stubBuffer,
  stubSize,
  isAllowedGoogleUrl,
  urlFromStub,
  driveUrlForEntry,
  resolveDriveTitle,
  hasNativeExtension,
  buildVaultTree,
  transformChanges,
  inspectDriveView,
  isIdbClosedError,
  openIdb,
  DriveViewBridge,
  GoogleFileView,
  CreateGoogleFileModal,
  CREATABLE,
  createUrl,
  isDriveId,
  LocalDrive
};
