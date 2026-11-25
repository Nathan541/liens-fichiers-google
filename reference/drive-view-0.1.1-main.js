var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toCommonJS = (from) => {
  var entry = (__moduleCache ??= new WeakMap).get(from), desc;
  if (entry)
    return entry;
  entry = __defProp({}, "__esModule", { value: true });
  if (from && typeof from === "object" || typeof from === "function") {
    for (var key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(entry, key))
        __defProp(entry, key, {
          get: __accessProp.bind(from, key),
          enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
        });
  }
  __moduleCache.set(from, entry);
  return entry;
};
var __moduleCache;
var __returnValue = (v) => v;
function __exportSetter(name, newValue) {
  this[name] = __returnValue.bind(null, newValue);
}
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: __exportSetter.bind(all, name)
    });
};

// src/main.ts
var exports_main = {};
__export(exports_main, {
  default: () => GoogleDriveVaultPlugin
});
module.exports = __toCommonJS(exports_main);
var import_obsidian7 = require("obsidian");

// src/drive/DriveClient.ts
var import_obsidian = require("obsidian");

// src/utils/pathUtils.ts
function normalizeVaultPath(rawPath) {
  if (!rawPath)
    return "";
  let cleaned = rawPath.replace(/\\/g, "/").trim();
  cleaned = cleaned.replace(/\/+/g, "/");
  if (cleaned.startsWith("/")) {
    cleaned = cleaned.slice(1);
  }
  if (cleaned.length > 1 && cleaned.endsWith("/")) {
    cleaned = cleaned.slice(0, -1);
  }
  if (cleaned === "/" || cleaned === ".") {
    return "";
  }
  return cleaned;
}
function getParentPath(normalizedPath) {
  const clean = normalizeVaultPath(normalizedPath);
  const idx = clean.lastIndexOf("/");
  if (idx === -1)
    return "";
  return clean.slice(0, idx);
}
function getBaseName(normalizedPath) {
  const clean = normalizeVaultPath(normalizedPath);
  const idx = clean.lastIndexOf("/");
  if (idx === -1)
    return clean;
  return clean.slice(idx + 1);
}
function isConfigOrInternalPath(normalizedPath, configDir) {
  const clean = normalizeVaultPath(normalizedPath);
  const cleanConfig = normalizeVaultPath(configDir);
  return clean === cleanConfig || clean.startsWith(`${cleanConfig}/`);
}
function isSyncableConfigPath(normalizedPath, configDir, selfPluginIds = ["drive-view", "obsidian-drive-view", "obsidian-drive-sync"]) {
  const clean = normalizeVaultPath(normalizedPath);
  const cleanConfig = normalizeVaultPath(configDir);
  if (!isConfigOrInternalPath(clean, cleanConfig)) {
    return false;
  }
  if (clean === cleanConfig) {
    return true;
  }
  const relPath = clean.slice(cleanConfig.length + 1);
  if (relPath === "workspace.json" || relPath === "workspace-mobile.json" || relPath === "workspace" || relPath === "graph.json") {
    return false;
  }
  const baseName = getBaseName(relPath);
  if (baseName === ".DS_Store" || baseName === "Thumbs.db" || baseName === ".git") {
    return false;
  }
  if (selfPluginIds.some((id) => relPath === `plugins/${id}` || relPath.startsWith(`plugins/${id}/`))) {
    return false;
  }
  return true;
}
function isTextFilePath(normalizedPath) {
  const lower = normalizedPath.toLowerCase();
  const textExtensions = [
    ".md",
    ".txt",
    ".canvas",
    ".base",
    ".json",
    ".css",
    ".js",
    ".ts",
    ".csv",
    ".yaml",
    ".yml",
    ".xml",
    ".html",
    ".svg",
    ".org",
    ".tex"
  ];
  return textExtensions.some((ext) => lower.endsWith(ext));
}
var mimeTypes = {
  md: "text/markdown",
  txt: "text/plain",
  canvas: "application/json",
  json: "application/json",
  base: "text/yaml",
  yaml: "text/yaml",
  yml: "text/yaml",
  css: "text/css",
  js: "application/javascript",
  ts: "application/typescript",
  html: "text/html",
  csv: "text/csv",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  pdf: "application/pdf",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm"
};
function guessMimeType(normalizedPath) {
  const lower = normalizedPath.toLowerCase();
  const extension = lower.split(".").at(-1)?.toLowerCase();
  if (extension && mimeTypes[extension]) {
    return mimeTypes[extension];
  }
  return "application/octet-stream";
}
var textEncoder = new TextEncoder;
var textDecoder = new TextDecoder("utf-8");
function stringToArrayBuffer(str) {
  const uint8 = textEncoder.encode(str);
  return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength);
}
function arrayBufferToString(buffer) {
  return textDecoder.decode(buffer);
}
function concatArrayBuffers(a, b) {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(new Uint8Array(a), 0);
  out.set(new Uint8Array(b), a.byteLength);
  return out.buffer;
}
function arrayBuffersEqual(a, b) {
  if (a.byteLength !== b.byteLength)
    return false;
  const viewA = new Uint8Array(a);
  const viewB = new Uint8Array(b);
  for (let i = 0;i < viewA.length; i++) {
    if (viewA[i] !== viewB[i])
      return false;
  }
  return true;
}
function isMarkdownFilePath(normalizedPath) {
  return normalizedPath.toLowerCase().endsWith(".md");
}
function transformOutsideCodeBlocks(markdown, transform) {
  const codeBlockRegex = /^(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?^(?:`{3,}|~{3,})[ \t]*$/gm;
  let result = "";
  let lastIndex = 0;
  let match;
  while ((match = codeBlockRegex.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      result += transform(markdown.slice(lastIndex, match.index));
    }
    result += match[0];
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < markdown.length) {
    result += transform(markdown.slice(lastIndex));
  }
  return result;
}
function driveMarkdownToObsidian(text) {
  const normalized = text.replace(/\r\n?/g, `
`);
  return transformOutsideCodeBlocks(normalized, (segment) => {
    let out = segment.replace(/(^|\n)[ \t]*(?:&nbsp;|\u00A0)[ \t]*\n\n/g, `$1
`);
    out = out.replace(/^[ \t]*(?:&nbsp;|\u00A0)[ \t]*$/gm, "");
    return out;
  });
}
function obsidianMarkdownToDrive(text) {
  const cleanObsidian = driveMarkdownToObsidian(text);
  return transformOutsideCodeBlocks(cleanObsidian, (segment) => {
    return segment.replace(/\n{3,}/g, (match) => {
      const emptyParagraphCount = match.length - 2;
      const nbspBlocks = Array.from({ length: emptyParagraphCount }, () => "&nbsp;").join(`

`);
      return `

${nbspBlocks}

`;
    });
  });
}

// src/drive/DriveClient.ts
var DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
var DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
var DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
var FILE_FIELDS = "id,name,mimeType,parents,createdTime,modifiedTime,size,md5Checksum,trashed";

class DriveClient {
  auth;
  constructor(auth) {
    this.auth = auth;
  }
  async authorizedRequest(params) {
    const token = await this.auth.getValidAccessToken();
    const response = await import_obsidian.requestUrl({
      ...params,
      headers: {
        Authorization: `Bearer ${token}`,
        ...params.headers || {}
      },
      throw: false
    });
    if (response.status >= 400) {
      throw new Error(`Google Drive API error (${response.status}): ${response.text}`);
    }
    return response;
  }
  async ensureRootFolder(folderName, existingFolderId) {
    if (existingFolderId && existingFolderId.trim()) {
      try {
        const res = await this.authorizedRequest({
          url: `${DRIVE_API_BASE}/files/${encodeURIComponent(existingFolderId.trim())}?fields=${FILE_FIELDS}`,
          method: "GET"
        });
        const meta = res.json;
        if (meta && meta.id && !meta.trashed && meta.mimeType === DRIVE_FOLDER_MIME) {
          return meta;
        }
      } catch {}
    }
    const escapedName = folderName.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const q = `mimeType = '${DRIVE_FOLDER_MIME}' and name = '${escapedName}' and 'root' in parents and trashed = false`;
    const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(${FILE_FIELDS})&pageSize=10`;
    const searchRes = await this.authorizedRequest({ url: searchUrl, method: "GET" });
    const searchJson = searchRes.json;
    const files = searchJson?.files || [];
    if (files.length > 0) {
      return files[0];
    }
    return this.createFolder(folderName, "root");
  }
  async listFolders(parentId = "root") {
    const q = `mimeType = '${DRIVE_FOLDER_MIME}' and '${parentId}' in parents and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields: `files(${FILE_FIELDS})`,
      pageSize: "200",
      orderBy: "name",
      spaces: "drive"
    });
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files?${params.toString()}`,
      method: "GET"
    });
    const resJson = res.json;
    return resJson?.files || [];
  }
  async listChildrenForParents(parentIds) {
    if (parentIds.length === 0)
      return [];
    const results = [];
    const chunkSize = 25;
    for (let i = 0;i < parentIds.length; i += chunkSize) {
      const batch = parentIds.slice(i, i + chunkSize);
      const parentClause = batch.map((id) => `'${id}' in parents`).join(" or ");
      const q = `(${parentClause}) and trashed = false`;
      let pageToken = undefined;
      do {
        const params = new URLSearchParams({
          q,
          fields: `nextPageToken,files(${FILE_FIELDS})`,
          pageSize: "1000",
          spaces: "drive"
        });
        if (pageToken)
          params.set("pageToken", pageToken);
        const res = await this.authorizedRequest({
          url: `${DRIVE_API_BASE}/files?${params.toString()}`,
          method: "GET"
        });
        const data = res.json;
        if (data.files) {
          results.push(...data.files);
        }
        pageToken = data.nextPageToken;
      } while (pageToken);
    }
    return results;
  }
  async fetchFullVaultTree(rootFolderId) {
    const entries = [];
    const folderIdToPath = new Map;
    folderIdToPath.set(rootFolderId, "");
    let currentLevelFolderIds = [rootFolderId];
    while (currentLevelFolderIds.length > 0) {
      const children = await this.listChildrenForParents(currentLevelFolderIds);
      const nextLevelFolderIds = [];
      for (const item of children) {
        if (item.mimeType.startsWith("application/vnd.google-apps.") && item.mimeType !== DRIVE_FOLDER_MIME) {
          continue;
        }
        const parentId = item.parents?.find((pid) => folderIdToPath.has(pid));
        if (!parentId)
          continue;
        const parentPath = folderIdToPath.get(parentId) || "";
        const entryPath = normalizeVaultPath(parentPath ? `${parentPath}/${item.name}` : item.name);
        const ctime = item.createdTime ? Date.parse(item.createdTime) : Date.now();
        const mtime = item.modifiedTime ? Date.parse(item.modifiedTime) : ctime;
        const isFolder = item.mimeType === DRIVE_FOLDER_MIME;
        const entry = {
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
        };
        entries.push(entry);
        if (isFolder) {
          folderIdToPath.set(item.id, entryPath);
          nextLevelFolderIds.push(item.id);
        }
      }
      currentLevelFolderIds = nextLevelFolderIds;
    }
    return entries;
  }
  async downloadText(fileId) {
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      method: "GET"
    });
    return res.text;
  }
  async downloadBinary(fileId) {
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      method: "GET"
    });
    return res.arrayBuffer;
  }
  async createFolder(name, parentId) {
    const metadata = {
      name,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parentId]
    };
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files?fields=${FILE_FIELDS}`,
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8"
      },
      body: JSON.stringify(metadata)
    });
    return res.json;
  }
  async uploadFile(options) {
    const boundary = `-------ObsidianDriveBoundary${Date.now().toString(16)}`;
    const metadata = {
      name: options.name,
      mimeType: options.mimeType
    };
    if (!options.fileId) {
      metadata.parents = [options.parentId];
    }
    if (options.mtime) {
      metadata.modifiedTime = new Date(options.mtime).toISOString();
    }
    const contentBuffer = typeof options.data === "string" ? stringToArrayBuffer(options.data) : options.data;
    const preamble = stringToArrayBuffer(`--${boundary}\r
` + `Content-Type: application/json; charset=UTF-8\r
\r
` + `${JSON.stringify(metadata)}\r
` + `--${boundary}\r
` + `Content-Type: ${options.mimeType}\r
\r
`);
    const epilogue = stringToArrayBuffer(`\r
--${boundary}--`);
    const multipartBody = concatArrayBuffers(concatArrayBuffers(preamble, contentBuffer), epilogue);
    const isUpdate = Boolean(options.fileId);
    const url = isUpdate ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(options.fileId)}?uploadType=multipart&fields=${FILE_FIELDS}` : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=${FILE_FIELDS}`;
    const res = await this.authorizedRequest({
      url,
      method: isUpdate ? "PATCH" : "POST",
      headers: {
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body: multipartBody
    });
    return res.json;
  }
  async moveOrRename(fileId, newName, oldParentId, newParentId) {
    const params = new URLSearchParams({ fields: FILE_FIELDS });
    if (newParentId && oldParentId && newParentId !== oldParentId) {
      params.set("addParents", newParentId);
      params.set("removeParents", oldParentId);
    }
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
      method: "PATCH",
      headers: {
        "Content-Type": "application/json; charset=UTF-8"
      },
      body: JSON.stringify({ name: newName })
    });
    return res.json;
  }
  async copyFile(fileId, newName, parentId) {
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/copy?fields=${FILE_FIELDS}`,
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8"
      },
      body: JSON.stringify({
        name: newName,
        parents: [parentId]
      })
    });
    return res.json;
  }
  async trashFile(fileId) {
    await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
      method: "PATCH",
      headers: {
        "Content-Type": "application/json; charset=UTF-8"
      },
      body: JSON.stringify({ trashed: true })
    });
  }
  async deleteFile(fileId) {
    await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
      method: "DELETE"
    });
  }
  async getStartPageToken() {
    const res = await this.authorizedRequest({
      url: `${DRIVE_API_BASE}/changes/startPageToken`,
      method: "GET"
    });
    const json = res.json;
    return json?.startPageToken || "";
  }
  async listChanges(pageToken) {
    const changes = [];
    let currentToken = pageToken;
    let newStartPageToken = pageToken;
    while (currentToken) {
      const params = new URLSearchParams({
        pageToken: currentToken,
        fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FILE_FIELDS}))`,
        pageSize: "500",
        includeRemoved: "true"
      });
      const res = await this.authorizedRequest({
        url: `${DRIVE_API_BASE}/changes?${params.toString()}`,
        method: "GET"
      });
      const data = res.json;
      if (data.changes) {
        changes.push(...data.changes);
      }
      if (data.newStartPageToken) {
        newStartPageToken = data.newStartPageToken;
      }
      currentToken = data.nextPageToken;
    }
    return { changes, newStartPageToken };
  }
}

// src/adapter/GoogleDriveDataAdapter.ts
class GoogleDriveDataAdapter {
  baseAdapter;
  cache;
  driveClient;
  getSettings;
  configDir;
  onSyncStateChange;
  onVaultEvent;
  writeTimers = new Map;
  inFlightDownloads = new Map;
  folderCreationLocks = new Map;
  activeUploads = 0;
  files = {
    "/": { type: "folder", realpath: "/" }
  };
  constructor(baseAdapter, cache, driveClient, getSettings, configDir, onSyncStateChange, onVaultEvent) {
    this.baseAdapter = baseAdapter;
    this.cache = cache;
    this.driveClient = driveClient;
    this.getSettings = getSettings;
    this.configDir = configDir;
    this.onSyncStateChange = onSyncStateChange;
    this.onVaultEvent = onVaultEvent;
  }
  createProxiedAdapter() {
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop in target) {
          const val = Reflect.get(target, prop, receiver);
          return typeof val === "function" ? val.bind(target) : val;
        }
        const base = target.baseAdapter;
        const baseVal = base[prop];
        return typeof baseVal === "function" ? baseVal.bind(base) : baseVal;
      }
    });
  }
  shouldUseBaseAdapter(normalizedPath) {
    return isConfigOrInternalPath(normalizedPath, this.configDir);
  }
  shouldSyncConfigPath(normalizedPath) {
    return Boolean(this.getSettings().syncConfigDir) && isSyncableConfigPath(normalizedPath, this.configDir);
  }
  getName() {
    return this.baseAdapter.getName();
  }
  getBasePath() {
    const anyBase = this.baseAdapter;
    return typeof anyBase.getBasePath === "function" ? anyBase.getBasePath() : "";
  }
  getFullPath(normalizedPath) {
    const anyBase = this.baseAdapter;
    if (typeof anyBase.getFullPath === "function") {
      return anyBase.getFullPath(normalizedPath);
    }
    return normalizedPath;
  }
  getFilePath(normalizedPath) {
    const anyBase = this.baseAdapter;
    if (typeof anyBase.getFilePath === "function") {
      return anyBase.getFilePath(normalizedPath);
    }
    return normalizedPath;
  }
  getRealPath(normalizedPath) {
    return normalizeVaultPath(normalizedPath);
  }
  async reconcileInternalFile(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      const anyBase = this.baseAdapter;
      await anyBase.reconcileInternalFile?.(normalizedPath);
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    if (!clean)
      return;
    const entry = this.cache.getEntry(clean);
    if (!entry) {
      this.onVaultEvent?.({ type: "file-removed", path: clean });
      return;
    }
    if (entry.type === "folder") {
      this.onVaultEvent?.({ type: "folder-created", path: clean });
    } else {
      this.onVaultEvent?.({
        type: "file-created",
        path: clean,
        stat: { ctime: entry.ctime, mtime: entry.mtime, size: entry.size }
      });
    }
  }
  async watch() {}
  async stopWatch() {}
  async initializeFromDrive(rootFolderId, forceFullRefresh = false) {
    this.onSyncStateChange?.("indexing", "Fetching file tree from Google Drive...");
    const remoteEntries = await this.driveClient.fetchFullVaultTree(rootFolderId);
    const remotePaths = new Set;
    const existingEntries = new Map(this.cache.getAllEntries().map((e) => [e.path, e]));
    const mergedEntries = [];
    for (const remote of remoteEntries) {
      remotePaths.add(remote.path);
      const local = existingEntries.get(remote.path);
      if (local?.dirty) {
        mergedEntries.push(local);
        continue;
      }
      const unchanged = !forceFullRefresh && local && local.contentCached && (remote.md5Checksum && local.md5Checksum === remote.md5Checksum || !remote.md5Checksum && local.mtime === remote.mtime && local.size === remote.size);
      mergedEntries.push({
        ...remote,
        contentCached: Boolean(unchanged)
      });
    }
    for (const [path, local] of existingEntries.entries()) {
      if (!remotePaths.has(path)) {
        if (local.dirty) {
          mergedEntries.push(local);
        } else {
          await this.cache.deleteEntry(path);
          this.onVaultEvent?.({
            type: local.type === "folder" ? "folder-removed" : "file-removed",
            path
          });
        }
      }
    }
    await this.cache.setEntriesBulk(mergedEntries);
    const settings = this.getSettings();
    const maxBinaryBytes = (settings.maxPrefetchBinarySizeMB || 25) * 1024 * 1024;
    const toPrefetch = mergedEntries.filter((entry) => {
      if (entry.type !== "file" || entry.contentCached || !entry.driveId)
        return false;
      if (this.shouldUseBaseAdapter(entry.path)) {
        return this.shouldSyncConfigPath(entry.path);
      }
      if (isTextFilePath(entry.path))
        return true;
      if (settings.prefetchBinaries && entry.size > 0 && entry.size <= maxBinaryBytes) {
        return true;
      }
      return false;
    });
    if (toPrefetch.length > 0) {
      let completed = 0;
      const concurrency = 6;
      const queue = [...toPrefetch];
      const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (!item || !item.driveId)
            break;
          try {
            await this.ensureFileContentCached(item, true);
          } catch (err) {
            console.warn(`[GoogleDriveDataAdapter] Failed to prefetch ${item.path}:`, err);
          } finally {
            completed++;
            this.onSyncStateChange?.("indexing", `Caching vault files (${completed}/${toPrefetch.length})...`);
          }
        }
      });
      await Promise.all(workers);
    }
    if (settings.syncConfigDir) {
      await this.reconcileConfigDirWithDrive();
    }
    try {
      const startPageToken = await this.driveClient.getStartPageToken();
      await this.cache.setMeta("startPageToken", startPageToken);
    } catch (err) {
      console.warn("[GoogleDriveDataAdapter] Could not fetch startPageToken:", err);
    }
    this.onSyncStateChange?.("synced", "All files synced with Google Drive");
  }
  async pollRemoteChanges(rootFolderId) {
    const startPageToken = this.cache.getMeta("startPageToken");
    if (!startPageToken) {
      const token = await this.driveClient.getStartPageToken();
      await this.cache.setMeta("startPageToken", token);
      return 0;
    }
    const { changes, newStartPageToken } = await this.driveClient.listChanges(startPageToken);
    await this.cache.setMeta("startPageToken", newStartPageToken);
    if (changes.length === 0)
      return 0;
    const driveIdMap = new Map;
    for (const entry of this.cache.getAllEntries()) {
      if (entry.driveId) {
        driveIdMap.set(entry.driveId, entry);
      }
    }
    let appliedChanges = 0;
    for (const change of changes) {
      const existing = driveIdMap.get(change.fileId);
      if (change.removed || change.file?.trashed) {
        if (existing && !existing.dirty) {
          if (this.shouldSyncConfigPath(existing.path)) {
            await this.removeFromBaseAdapterIfExists(existing.path, existing.type === "folder");
          }
          await this.removeEntryAndDescendantsFromCache(existing.path, true);
          appliedChanges++;
        }
        continue;
      }
      const file = change.file;
      if (!file)
        continue;
      const parentId = file.parents?.[0];
      let parentPath = null;
      if (parentId === rootFolderId) {
        parentPath = "";
      } else if (parentId) {
        const parentEntry = driveIdMap.get(parentId);
        if (parentEntry && parentEntry.type === "folder") {
          parentPath = parentEntry.path;
        }
      }
      if (parentPath === null) {
        if (existing && !existing.dirty) {
          if (this.shouldSyncConfigPath(existing.path)) {
            await this.removeFromBaseAdapterIfExists(existing.path, existing.type === "folder");
          }
          await this.removeEntryAndDescendantsFromCache(existing.path, true);
          appliedChanges++;
        }
        continue;
      }
      const newPath = normalizeVaultPath(parentPath ? `${parentPath}/${file.name}` : file.name);
      const isFolder = file.mimeType === DRIVE_FOLDER_MIME;
      const ctime = file.createdTime ? Date.parse(file.createdTime) : Date.now();
      const mtime = file.modifiedTime ? Date.parse(file.modifiedTime) : ctime;
      if (existing) {
        if (existing.dirty)
          continue;
        const wasRenamed = existing.path !== newPath;
        const contentChanged = !isFolder && (file.md5Checksum && file.md5Checksum !== existing.md5Checksum || !file.md5Checksum && mtime > existing.mtime);
        if (!wasRenamed && !contentChanged)
          continue;
        const oldPath = existing.path;
        const updatedEntry = {
          ...existing,
          path: newPath,
          name: file.name,
          mtime,
          size: isFolder ? 0 : Number(file.size || 0),
          parentId,
          md5Checksum: file.md5Checksum,
          contentCached: !contentChanged && existing.contentCached
        };
        if (wasRenamed) {
          await this.renameInCacheAndNotify(oldPath, newPath);
          if (this.shouldSyncConfigPath(oldPath) && this.shouldSyncConfigPath(newPath)) {
            await this.renameOnBaseAdapterIfExists(oldPath, newPath);
          }
        }
        await this.cache.setEntry(updatedEntry);
        driveIdMap.set(file.id, updatedEntry);
        if (!isFolder && contentChanged) {
          const buf = await this.ensureFileContentCached(updatedEntry, true);
          if (this.shouldSyncConfigPath(newPath)) {
            await this.writeConfigFileToBaseAdapter(newPath, buf, updatedEntry.mtime, updatedEntry.ctime);
          } else {
            this.onVaultEvent?.({
              type: "modified",
              path: newPath,
              stat: {
                ctime: updatedEntry.ctime,
                mtime: updatedEntry.mtime,
                size: updatedEntry.size
              },
              remote: true
            });
          }
        }
        appliedChanges++;
      } else {
        await this.ensureLocalParentFoldersExist(newPath);
        const newEntry = {
          path: newPath,
          name: file.name,
          type: isFolder ? "folder" : "file",
          ctime,
          mtime,
          size: isFolder ? 0 : Number(file.size || 0),
          driveId: file.id,
          parentId,
          md5Checksum: file.md5Checksum,
          mimeType: file.mimeType,
          dirty: false,
          contentCached: false
        };
        await this.cache.setEntry(newEntry);
        driveIdMap.set(file.id, newEntry);
        if (this.shouldSyncConfigPath(newPath)) {
          if (isFolder) {
            await this.ensureBaseAdapterFolderExists(newPath);
          } else {
            const buf = await this.ensureFileContentCached(newEntry, true);
            await this.writeConfigFileToBaseAdapter(newPath, buf, newEntry.mtime, newEntry.ctime);
          }
        } else if (!this.shouldUseBaseAdapter(newPath)) {
          if (!isFolder && isTextFilePath(newPath)) {
            await this.ensureFileContentCached(newEntry, true);
          }
          if (isFolder) {
            this.onVaultEvent?.({ type: "folder-created", path: newPath });
          } else {
            this.onVaultEvent?.({
              type: "file-created",
              path: newPath,
              stat: { ctime: newEntry.ctime, mtime: newEntry.mtime, size: newEntry.size }
            });
          }
        }
        appliedChanges++;
      }
    }
    return appliedChanges;
  }
  async ensureFileContentCached(entry, forceDownload = false) {
    if (!forceDownload && entry.contentCached) {
      const cached = this.cache.getBinaryContent(entry.path);
      if (cached !== undefined)
        return cached;
    }
    if (!entry.driveId) {
      return new ArrayBuffer(0);
    }
    const existingPromise = this.inFlightDownloads.get(entry.path);
    if (existingPromise) {
      return existingPromise;
    }
    const downloadPromise = (async () => {
      let buffer = await this.driveClient.downloadBinary(entry.driveId);
      if (isMarkdownFilePath(entry.path)) {
        const cleaned = driveMarkdownToObsidian(arrayBufferToString(buffer));
        buffer = stringToArrayBuffer(cleaned);
      }
      await this.cache.setBinaryContent(entry.path, buffer);
      return buffer;
    })().finally(() => {
      this.inFlightDownloads.delete(entry.path);
    });
    this.inFlightDownloads.set(entry.path, downloadPromise);
    return downloadPromise;
  }
  async exists(normalizedPath, sensitive) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      return this.baseAdapter.exists(normalizedPath, sensitive);
    }
    const clean = normalizeVaultPath(normalizedPath);
    if (clean === "")
      return true;
    if (this.cache.getEntry(clean)) {
      return true;
    }
    if (sensitive === false) {
      const lower = clean.toLowerCase();
      return this.cache.getAllEntries().some((e) => e.path.toLowerCase() === lower);
    }
    return false;
  }
  async stat(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      return this.baseAdapter.stat(normalizedPath);
    }
    const clean = normalizeVaultPath(normalizedPath);
    if (clean === "") {
      const now = Date.now();
      return { type: "folder", ctime: now, mtime: now, size: 0 };
    }
    const entry = this.cache.getEntry(clean);
    if (!entry)
      return null;
    return {
      type: entry.type,
      ctime: entry.ctime,
      mtime: entry.mtime,
      size: entry.size
    };
  }
  async list(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      return this.baseAdapter.list(normalizedPath);
    }
    const clean = normalizeVaultPath(normalizedPath);
    const files = [];
    const folders = [];
    for (const entry of this.cache.getAllEntries()) {
      if (this.shouldUseBaseAdapter(entry.path))
        continue;
      if (getParentPath(entry.path) === clean) {
        if (entry.type === "folder") {
          folders.push(entry.path);
        } else {
          files.push(entry.path);
        }
      }
    }
    files.sort((a, b) => a.localeCompare(b));
    folders.sort((a, b) => a.localeCompare(b));
    return { files, folders };
  }
  async read(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      return this.baseAdapter.read(normalizedPath);
    }
    const clean = normalizeVaultPath(normalizedPath);
    const entry = this.cache.getEntry(clean);
    if (!entry || entry.type !== "file") {
      throw new Error(`ENOENT: no such file, open '${normalizedPath}'`);
    }
    const cachedText = this.cache.getTextContent(clean);
    if (cachedText !== undefined) {
      if (isMarkdownFilePath(clean)) {
        const cleaned = driveMarkdownToObsidian(cachedText);
        if (cleaned !== cachedText) {
          await this.cache.setTextContent(clean, cleaned);
        }
        return cleaned;
      }
      return cachedText;
    }
    const buffer = await this.ensureFileContentCached(entry);
    const text = arrayBufferToString(buffer);
    return isMarkdownFilePath(clean) ? driveMarkdownToObsidian(text) : text;
  }
  async readBinary(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      return this.baseAdapter.readBinary(normalizedPath);
    }
    const clean = normalizeVaultPath(normalizedPath);
    const entry = this.cache.getEntry(clean);
    if (!entry || entry.type !== "file") {
      throw new Error(`ENOENT: no such file, open '${normalizedPath}'`);
    }
    const cachedBin = this.cache.getBinaryContent(clean);
    if (cachedBin !== undefined) {
      return cachedBin;
    }
    return this.ensureFileContentCached(entry);
  }
  async write(normalizedPath, data, options) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.write(normalizedPath, data, options);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.mirrorLocalConfigWriteToDrive(normalizedPath, stringToArrayBuffer(data), options);
      }
      return;
    }
    const buffer = stringToArrayBuffer(data);
    await this.writeBinary(normalizedPath, buffer, options);
  }
  async writeBinary(normalizedPath, data, options) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.writeBinary(normalizedPath, data, options);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.mirrorLocalConfigWriteToDrive(normalizedPath, data, options);
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    if (isMarkdownFilePath(clean)) {
      const cleanedMd = driveMarkdownToObsidian(arrayBufferToString(data));
      data = stringToArrayBuffer(cleanedMd);
    }
    await this.ensureLocalParentFoldersExist(clean);
    const now = Date.now();
    const existing = this.cache.getEntry(clean);
    const isNewFile = !existing;
    const entry = {
      path: clean,
      name: getBaseName(clean),
      type: "file",
      ctime: options?.ctime ?? existing?.ctime ?? now,
      mtime: options?.mtime ?? now,
      size: data.byteLength,
      driveId: existing?.driveId,
      parentId: existing?.parentId,
      md5Checksum: existing?.md5Checksum,
      mimeType: existing?.mimeType || guessMimeType(clean),
      dirty: true,
      contentCached: true
    };
    await this.cache.setEntry(entry);
    await this.cache.setBinaryContent(clean, data);
    if (typeof options?.immediate === "function") {
      options.immediate();
    }
    const stat = { ctime: entry.ctime, mtime: entry.mtime, size: entry.size };
    if (isNewFile) {
      this.onVaultEvent?.({ type: "file-created", path: clean, stat });
    } else {
      this.onVaultEvent?.({ type: "modified", path: clean, stat });
    }
    this.scheduleDebouncedUpload(clean);
  }
  async append(normalizedPath, data, options) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.append(normalizedPath, data, options);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        const updatedBuf = await this.baseAdapter.readBinary(normalizedPath);
        await this.mirrorLocalConfigWriteToDrive(normalizedPath, updatedBuf, options);
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    const exists = await this.exists(clean);
    const current = exists ? await this.read(clean) : "";
    await this.write(clean, current + data, options);
  }
  async appendBinary(normalizedPath, data, options) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.appendBinary(normalizedPath, data, options);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        const updatedBuf = await this.baseAdapter.readBinary(normalizedPath);
        await this.mirrorLocalConfigWriteToDrive(normalizedPath, updatedBuf, options);
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    const exists = await this.exists(clean);
    const current = exists ? await this.readBinary(clean) : new ArrayBuffer(0);
    await this.writeBinary(clean, concatArrayBuffers(current, data), options);
  }
  async process(normalizedPath, fn, options) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      const updated = await this.baseAdapter.process(normalizedPath, fn, options);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.mirrorLocalConfigWriteToDrive(normalizedPath, stringToArrayBuffer(updated), options);
      }
      return updated;
    }
    const current = await this.read(normalizedPath);
    const updated = fn(current);
    await this.write(normalizedPath, updated, options);
    return updated;
  }
  getResourcePath(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      return this.baseAdapter.getResourcePath(normalizedPath);
    }
    const clean = normalizeVaultPath(normalizedPath);
    const blobUrl = this.cache.getBlobUrl(clean);
    if (blobUrl) {
      return `${blobUrl}#`;
    }
    const entry = this.cache.getEntry(clean);
    if (entry && entry.type === "file" && entry.driveId) {
      this.ensureFileContentCached(entry).then(() => {
        const latest = this.cache.getEntry(clean);
        if (!latest)
          return;
        this.onVaultEvent?.({
          type: "modified",
          path: clean,
          stat: { ctime: latest.ctime, mtime: latest.mtime, size: latest.size }
        });
      }).catch((err) => {
        console.warn(`[GoogleDriveDataAdapter] Failed to fetch resource ${clean}:`, err);
      });
    }
    return this.baseAdapter.getResourcePath(normalizedPath);
  }
  async mkdir(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.mkdir(normalizedPath);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        const cleanConfigFolder = normalizeVaultPath(normalizedPath);
        await this.ensureLocalFolderChain(cleanConfigFolder);
        if (this.isDriveReady()) {
          this.ensureDriveFolderChain(cleanConfigFolder).catch((err) => {
            console.warn(`[GoogleDriveDataAdapter] Background mkdir failed for ${cleanConfigFolder}:`, err);
          });
        }
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    if (!clean)
      return;
    await this.ensureLocalFolderChain(clean);
    if (this.isDriveReady()) {
      this.ensureDriveFolderChain(clean).catch((err) => {
        console.warn(`[GoogleDriveDataAdapter] Background mkdir failed for ${clean}:`, err);
      });
    }
  }
  async trashSystem(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      const res = await this.baseAdapter.trashSystem(normalizedPath);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.removeSyncedConfigFromDrive(normalizedPath, true);
      }
      return res;
    }
    await this.remove(normalizedPath, true);
    return true;
  }
  async trashLocal(normalizedPath) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.trashLocal(normalizedPath);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.removeSyncedConfigFromDrive(normalizedPath, true);
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    const trashFolder = ".trash";
    await this.mkdir(trashFolder);
    const baseName = getBaseName(clean);
    let destPath = `${trashFolder}/${baseName}`;
    let counter = 1;
    while (await this.exists(destPath)) {
      counter++;
      const dotIdx = baseName.lastIndexOf(".");
      if (dotIdx > 0) {
        destPath = `${trashFolder}/${baseName.slice(0, dotIdx)} ${counter}${baseName.slice(dotIdx)}`;
      } else {
        destPath = `${trashFolder}/${baseName} ${counter}`;
      }
    }
    await this.rename(clean, destPath);
  }
  async rmdir(normalizedPath, recursive) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.rmdir(normalizedPath, recursive);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.removeSyncedConfigFromDrive(normalizedPath, true);
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    const entry = this.cache.getEntry(clean);
    if (!entry)
      return;
    const children = this.cache.getAllEntries().filter((e) => e.path.startsWith(`${clean}/`));
    if (!recursive && children.length > 0) {
      throw new Error(`ENOTEMPTY: directory not empty, rmdir '${normalizedPath}'`);
    }
    await this.remove(clean, true);
  }
  async remove(normalizedPath, useTrash = true) {
    if (this.shouldUseBaseAdapter(normalizedPath)) {
      await this.baseAdapter.remove(normalizedPath);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.removeSyncedConfigFromDrive(normalizedPath, useTrash);
      }
      return;
    }
    const clean = normalizeVaultPath(normalizedPath);
    const entry = this.cache.getEntry(clean);
    if (!entry)
      return;
    await this.removeEntryAndDescendantsFromCache(clean, true);
    if (entry.driveId && this.isDriveReady()) {
      this.incrementActiveUploads();
      try {
        if (useTrash) {
          await this.driveClient.trashFile(entry.driveId);
        } else {
          await this.driveClient.deleteFile(entry.driveId);
        }
      } catch (err) {
        console.error(`[GoogleDriveDataAdapter] Failed to delete ${clean} on Drive:`, err);
      } finally {
        this.decrementActiveUploads();
      }
    }
  }
  async rename(normalizedPath, normalizedNewPath) {
    if (this.shouldUseBaseAdapter(normalizedPath) || this.shouldUseBaseAdapter(normalizedNewPath)) {
      await this.baseAdapter.rename(normalizedPath, normalizedNewPath);
      if (this.shouldSyncConfigPath(normalizedPath)) {
        await this.removeSyncedConfigFromDrive(normalizedPath, true);
      }
      if (this.shouldSyncConfigPath(normalizedNewPath)) {
        const stat = await this.baseAdapter.stat(normalizedNewPath);
        if (stat?.type === "file") {
          const buf = await this.baseAdapter.readBinary(normalizedNewPath);
          await this.mirrorLocalConfigWriteToDrive(normalizedNewPath, buf, {
            ctime: stat.ctime,
            mtime: stat.mtime
          });
        }
      }
      return;
    }
    const oldClean = normalizeVaultPath(normalizedPath);
    const newClean = normalizeVaultPath(normalizedNewPath);
    if (oldClean === newClean)
      return;
    const entry = this.cache.getEntry(oldClean);
    if (!entry) {
      throw new Error(`ENOENT: no such file or directory, rename '${normalizedPath}'`);
    }
    await this.ensureLocalParentFoldersExist(newClean);
    await this.renameInCacheAndNotify(oldClean, newClean);
    const existingRenameTimer = this.writeTimers.get(oldClean);
    if (existingRenameTimer) {
      window.clearTimeout(existingRenameTimer);
      this.writeTimers.delete(oldClean);
      this.scheduleDebouncedUpload(newClean);
      return;
    }
    const updatedEntry = this.cache.getEntry(newClean);
    if (updatedEntry?.driveId && this.isDriveReady()) {
      this.incrementActiveUploads();
      try {
        const newParentPath = getParentPath(newClean);
        const newParentId = await this.ensureDriveFolderChain(newParentPath);
        const meta = await this.driveClient.moveOrRename(updatedEntry.driveId, getBaseName(newClean), updatedEntry.parentId, newParentId);
        updatedEntry.parentId = newParentId;
        updatedEntry.mtime = meta.modifiedTime ? Date.parse(meta.modifiedTime) : Date.now();
        await this.cache.setEntry(updatedEntry);
      } catch (err) {
        console.error(`[GoogleDriveDataAdapter] Failed to rename ${oldClean} -> ${newClean} on Drive:`, err);
      } finally {
        this.decrementActiveUploads();
      }
    }
  }
  async copy(normalizedPath, normalizedNewPath) {
    if (this.shouldUseBaseAdapter(normalizedPath) || this.shouldUseBaseAdapter(normalizedNewPath)) {
      await this.baseAdapter.copy(normalizedPath, normalizedNewPath);
      if (this.shouldSyncConfigPath(normalizedNewPath)) {
        const buf = await this.baseAdapter.readBinary(normalizedNewPath);
        await this.mirrorLocalConfigWriteToDrive(normalizedNewPath, buf);
      }
      return;
    }
    const srcClean = normalizeVaultPath(normalizedPath);
    const destClean = normalizeVaultPath(normalizedNewPath);
    if (await this.exists(destClean)) {
      throw new Error(`EEXIST: file already exists, copyfile '${normalizedPath}' -> '${normalizedNewPath}'`);
    }
    const data = await this.readBinary(srcClean);
    await this.writeBinary(destClean, data);
  }
  isDriveReady() {
    const s = this.getSettings();
    return Boolean(s.rootFolderId && (s.refreshToken || s.accessToken));
  }
  async ensureLocalParentFoldersExist(filePath) {
    const parentPath = getParentPath(filePath);
    if (parentPath) {
      await this.ensureLocalFolderChain(parentPath);
    }
  }
  async ensureLocalFolderChain(folderPath) {
    const clean = normalizeVaultPath(folderPath);
    if (!clean)
      return;
    const parts = clean.split("/");
    let current = "";
    const now = Date.now();
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!this.cache.getEntry(current)) {
        await this.cache.setEntry({
          path: current,
          name: part,
          type: "folder",
          ctime: now,
          mtime: now,
          size: 0,
          dirty: true
        });
        this.onVaultEvent?.({ type: "folder-created", path: current });
      }
    }
  }
  async ensureDriveFolderChain(folderPath) {
    const clean = normalizeVaultPath(folderPath);
    const rootFolderId = this.getSettings().rootFolderId;
    if (!clean)
      return rootFolderId;
    const existing = this.cache.getEntry(clean);
    if (existing?.driveId)
      return existing.driveId;
    const inFlight = this.folderCreationLocks.get(clean);
    if (inFlight)
      return inFlight;
    const creationPromise = (async () => {
      const parentPath = getParentPath(clean);
      const parentDriveId = await this.ensureDriveFolderChain(parentPath);
      const recheck = this.cache.getEntry(clean);
      if (recheck?.driveId)
        return recheck.driveId;
      const folderName = getBaseName(clean);
      const created = await this.driveClient.createFolder(folderName, parentDriveId);
      const now = Date.now();
      const folderEntry = {
        path: clean,
        name: folderName,
        type: "folder",
        ctime: created.createdTime ? Date.parse(created.createdTime) : now,
        mtime: created.modifiedTime ? Date.parse(created.modifiedTime) : now,
        size: 0,
        driveId: created.id,
        parentId: parentDriveId,
        mimeType: DRIVE_FOLDER_MIME,
        dirty: false
      };
      await this.cache.setEntry(folderEntry);
      return created.id;
    })().finally(() => {
      this.folderCreationLocks.delete(clean);
    });
    this.folderCreationLocks.set(clean, creationPromise);
    return creationPromise;
  }
  scheduleDebouncedUpload(normalizedPath) {
    const existingTimer = this.writeTimers.get(normalizedPath);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    const delay = Math.max(250, this.getSettings().writeDebounceMs || 2500);
    this.onSyncStateChange?.("syncing", `Queued changes for ${getBaseName(normalizedPath)}...`);
    const timer = window.setTimeout(() => {
      this.writeTimers.delete(normalizedPath);
      this.flushFileUpload(normalizedPath);
    }, delay);
    this.writeTimers.set(normalizedPath, timer);
  }
  async flushAllPendingUploads() {
    const pendingPaths = Array.from(this.writeTimers.keys());
    for (const path of pendingPaths) {
      const timer = this.writeTimers.get(path);
      if (timer)
        window.clearTimeout(timer);
      this.writeTimers.delete(path);
    }
    const dirtyFiles = this.cache.getAllEntries().filter((e) => e.type === "file" && e.dirty).map((e) => e.path);
    const uniquePaths = Array.from(new Set([...pendingPaths, ...dirtyFiles]));
    for (const path of uniquePaths) {
      await this.flushFileUpload(path);
    }
  }
  async flushFileUpload(normalizedPath) {
    if (!this.isDriveReady())
      return;
    const entry = this.cache.getEntry(normalizedPath);
    if (!entry || entry.type !== "file" || !entry.dirty)
      return;
    const data = this.cache.getBinaryContent(normalizedPath);
    if (!data)
      return;
    this.incrementActiveUploads();
    try {
      const parentPath = getParentPath(normalizedPath);
      const parentDriveId = await this.ensureDriveFolderChain(parentPath);
      const uploadPayload = isMarkdownFilePath(normalizedPath) ? obsidianMarkdownToDrive(arrayBufferToString(data)) : data;
      const uploaded = await this.driveClient.uploadFile({
        fileId: entry.driveId,
        name: entry.name,
        parentId: parentDriveId,
        data: uploadPayload,
        mimeType: entry.mimeType || guessMimeType(normalizedPath),
        mtime: entry.mtime
      });
      const latestEntry = this.cache.getEntry(normalizedPath);
      if (latestEntry) {
        latestEntry.driveId = uploaded.id;
        latestEntry.parentId = parentDriveId;
        latestEntry.md5Checksum = uploaded.md5Checksum;
        if (latestEntry.mtime <= entry.mtime) {
          latestEntry.dirty = false;
          if (uploaded.modifiedTime) {
            latestEntry.mtime = Date.parse(uploaded.modifiedTime);
          }
        }
        await this.cache.setEntry(latestEntry);
      }
    } catch (err) {
      console.error(`[GoogleDriveDataAdapter] Failed to upload ${normalizedPath}:`, err);
      this.onSyncStateChange?.("error", `Upload failed for ${entry.name}`);
    } finally {
      this.decrementActiveUploads();
    }
  }
  async removeEntryAndDescendantsFromCache(normalizedPath, notifyVault) {
    const clean = normalizeVaultPath(normalizedPath);
    const toRemove = this.cache.getAllEntries().filter((e) => e.path === clean || e.path.startsWith(`${clean}/`));
    toRemove.sort((a, b) => b.path.length - a.path.length);
    for (const item of toRemove) {
      const timer = this.writeTimers.get(item.path);
      if (timer) {
        window.clearTimeout(timer);
        this.writeTimers.delete(item.path);
      }
      await this.cache.deleteEntry(item.path);
      if (notifyVault) {
        this.onVaultEvent?.({
          type: item.type === "folder" ? "folder-removed" : "file-removed",
          path: item.path
        });
      }
    }
  }
  async renameInCacheAndNotify(oldClean, newClean) {
    const affected = this.cache.getAllEntries().filter((e) => e.path === oldClean || e.path.startsWith(`${oldClean}/`));
    affected.sort((a, b) => a.path.length - b.path.length);
    for (const item of affected) {
      const oldItemPath = item.path;
      const suffix = oldItemPath.slice(oldClean.length);
      const targetPath = normalizeVaultPath(`${newClean}${suffix}`);
      const content = this.cache.getBinaryContent(oldItemPath);
      await this.cache.deleteEntry(oldItemPath);
      const updated = {
        ...item,
        path: targetPath,
        name: getBaseName(targetPath)
      };
      await this.cache.setEntry(updated);
      if (content !== undefined) {
        await this.cache.setBinaryContent(targetPath, content);
      }
      this.onVaultEvent?.({
        type: "renamed",
        newPath: targetPath,
        oldPath: oldItemPath
      });
    }
  }
  incrementActiveUploads() {
    this.activeUploads++;
    this.onSyncStateChange?.("syncing", `Syncing (${this.activeUploads} active)...`);
  }
  decrementActiveUploads() {
    this.activeUploads = Math.max(0, this.activeUploads - 1);
    if (this.activeUploads === 0 && this.writeTimers.size === 0) {
      this.onSyncStateChange?.("synced", "All changes saved to Google Drive");
    }
  }
  async reconcileConfigDirWithDrive() {
    if (!this.getSettings().syncConfigDir || !this.isDriveReady()) {
      return { pulled: 0, pushed: 0 };
    }
    let pulled = 0;
    let pushed = 0;
    const localScan = await this.scanLocalConfigDir(this.configDir);
    const remoteConfigEntries = this.cache.getAllEntries().filter((e) => this.shouldSyncConfigPath(e.path));
    const remoteMap = new Map(remoteConfigEntries.map((e) => [e.path, e]));
    const remoteFolders = remoteConfigEntries.filter((e) => e.type === "folder").sort((a, b) => a.path.length - b.path.length);
    for (const folder of remoteFolders) {
      if (!localScan.folders.has(folder.path)) {
        await this.ensureBaseAdapterFolderExists(folder.path);
      }
    }
    for (const remoteEntry of remoteConfigEntries) {
      if (remoteEntry.type !== "file" || !remoteEntry.driveId)
        continue;
      const localStat = localScan.files.get(remoteEntry.path);
      const remoteBuf = await this.ensureFileContentCached(remoteEntry);
      if (!localStat) {
        await this.writeConfigFileToBaseAdapter(remoteEntry.path, remoteBuf, remoteEntry.mtime, remoteEntry.ctime);
        pulled++;
      } else {
        const localBuf = await this.baseAdapter.readBinary(remoteEntry.path);
        if (arrayBuffersEqual(localBuf, remoteBuf)) {
          continue;
        }
        if (remoteEntry.mtime > localStat.mtime) {
          await this.writeConfigFileToBaseAdapter(remoteEntry.path, remoteBuf, remoteEntry.mtime, remoteEntry.ctime);
          pulled++;
        } else {
          await this.mirrorLocalConfigWriteToDrive(remoteEntry.path, localBuf, {
            ctime: localStat.ctime,
            mtime: localStat.mtime
          });
          pushed++;
        }
      }
    }
    for (const [localPath, localStat] of localScan.files.entries()) {
      if (!remoteMap.has(localPath)) {
        const localBuf = await this.baseAdapter.readBinary(localPath);
        await this.mirrorLocalConfigWriteToDrive(localPath, localBuf, {
          ctime: localStat.ctime,
          mtime: localStat.mtime
        });
        pushed++;
      }
    }
    if (pushed > 0) {
      await this.flushAllPendingUploads();
    }
    return { pulled, pushed };
  }
  async scanLocalConfigDir(rootConfigDir) {
    const files = new Map;
    const folders = new Set;
    const cleanRoot = normalizeVaultPath(rootConfigDir);
    if (!await this.baseAdapter.exists(cleanRoot)) {
      return { files, folders };
    }
    const queue = [cleanRoot];
    while (queue.length > 0) {
      const currentDir = queue.shift();
      if (!this.shouldSyncConfigPath(currentDir))
        continue;
      folders.add(currentDir);
      let listed;
      try {
        listed = await this.baseAdapter.list(currentDir);
      } catch {
        continue;
      }
      for (const subFolder of listed.folders) {
        const cleanSub = normalizeVaultPath(subFolder);
        if (this.shouldSyncConfigPath(cleanSub)) {
          queue.push(cleanSub);
        }
      }
      for (const filePath of listed.files) {
        const cleanFile = normalizeVaultPath(filePath);
        if (!this.shouldSyncConfigPath(cleanFile))
          continue;
        try {
          const st = await this.baseAdapter.stat(cleanFile);
          if (st && st.type === "file") {
            files.set(cleanFile, st);
          }
        } catch {}
      }
    }
    return { files, folders };
  }
  async mirrorLocalConfigWriteToDrive(normalizedPath, data, options) {
    const clean = normalizeVaultPath(normalizedPath);
    if (!this.shouldSyncConfigPath(clean))
      return;
    const existing = this.cache.getEntry(clean);
    const existingBuf = this.cache.getBinaryContent(clean);
    if (existing && !existing.dirty && existingBuf && arrayBuffersEqual(existingBuf, data)) {
      return;
    }
    await this.ensureLocalParentFoldersExist(clean);
    const now = Date.now();
    const entry = {
      path: clean,
      name: getBaseName(clean),
      type: "file",
      ctime: options?.ctime ?? existing?.ctime ?? now,
      mtime: options?.mtime ?? now,
      size: data.byteLength,
      driveId: existing?.driveId,
      parentId: existing?.parentId,
      md5Checksum: existing?.md5Checksum,
      mimeType: existing?.mimeType || guessMimeType(clean),
      dirty: true,
      contentCached: true
    };
    await this.cache.setEntry(entry);
    await this.cache.setBinaryContent(clean, data);
    this.scheduleDebouncedUpload(clean);
  }
  async removeSyncedConfigFromDrive(normalizedPath, useTrash = true) {
    const clean = normalizeVaultPath(normalizedPath);
    const entry = this.cache.getEntry(clean);
    if (!entry)
      return;
    await this.removeEntryAndDescendantsFromCache(clean, false);
    if (entry.driveId && this.isDriveReady()) {
      this.incrementActiveUploads();
      try {
        if (useTrash) {
          await this.driveClient.trashFile(entry.driveId);
        } else {
          await this.driveClient.deleteFile(entry.driveId);
        }
      } catch (err) {
        console.error(`[GoogleDriveDataAdapter] Failed to delete config ${clean} on Drive:`, err);
      } finally {
        this.decrementActiveUploads();
      }
    }
  }
  async ensureBaseAdapterFolderExists(folderPath) {
    const clean = normalizeVaultPath(folderPath);
    if (!clean)
      return;
    const parts = clean.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      try {
        if (!await this.baseAdapter.exists(current)) {
          await this.baseAdapter.mkdir(current);
        }
      } catch {}
    }
  }
  async writeConfigFileToBaseAdapter(filePath, data, mtime, ctime) {
    const clean = normalizeVaultPath(filePath);
    const parent = getParentPath(clean);
    if (parent) {
      await this.ensureBaseAdapterFolderExists(parent);
    }
    try {
      if (await this.baseAdapter.exists(clean)) {
        const currentBuf = await this.baseAdapter.readBinary(clean);
        if (arrayBuffersEqual(currentBuf, data)) {
          return;
        }
      }
    } catch {}
    await this.baseAdapter.writeBinary(clean, data, { mtime, ctime });
  }
  async removeFromBaseAdapterIfExists(targetPath, isFolder) {
    const clean = normalizeVaultPath(targetPath);
    try {
      if (await this.baseAdapter.exists(clean)) {
        if (isFolder) {
          await this.baseAdapter.rmdir(clean, true);
        } else {
          await this.baseAdapter.remove(clean);
        }
      }
    } catch {}
  }
  async renameOnBaseAdapterIfExists(oldPath, newPath) {
    const oldClean = normalizeVaultPath(oldPath);
    const newClean = normalizeVaultPath(newPath);
    try {
      if (await this.baseAdapter.exists(oldClean)) {
        const parent = getParentPath(newClean);
        if (parent) {
          await this.ensureBaseAdapterFolderExists(parent);
        }
        await this.baseAdapter.rename(oldClean, newClean);
      }
    } catch {}
  }
}

// src/adapter/VaultMounter.ts
var import_obsidian2 = require("obsidian");
class VaultMounter {
  app;
  mounted = false;
  originalAdapter = null;
  constructor(app) {
    this.app = app;
  }
  isMounted() {
    return this.mounted;
  }
  getOriginalAdapter() {
    return this.originalAdapter || this.app.vault.adapter;
  }
  async mount(driveAdapter) {
    if (!this.originalAdapter) {
      this.originalAdapter = this.app.vault.adapter;
    }
    const anyOriginal = this.originalAdapter;
    try {
      await anyOriginal.stopWatch?.();
    } catch {}
    this.app.vault.adapter = driveAdapter.createProxiedAdapter();
    this.mounted = true;
    await this.reconcileFullVault(driveAdapter);
  }
  async unmount(driveAdapter) {
    if (!this.mounted || !this.originalAdapter)
      return;
    try {
      await driveAdapter?.flushAllPendingUploads();
    } catch (err) {
      console.warn("[VaultMounter] Error flushing pending uploads on unmount:", err);
    }
    this.app.vault.adapter = this.originalAdapter;
    this.mounted = false;
  }
  applyVaultRawEvent(evt) {
    const internalVault = this.app.vault;
    if (typeof internalVault.onChange !== "function")
      return;
    const configDir = this.app.vault.configDir;
    if (evt.type === "renamed") {
      if (isConfigOrInternalPath(evt.newPath, configDir) || isConfigOrInternalPath(evt.oldPath, configDir)) {
        return;
      }
    } else if (isConfigOrInternalPath(evt.path, configDir)) {
      return;
    }
    if (evt.type === "folder-created") {
      this.ensureParentFoldersInVault(evt.path, internalVault);
      if (!this.app.vault.getAbstractFileByPath(evt.path)) {
        internalVault.onChange("folder-created", evt.path);
      }
      return;
    }
    if (evt.type === "file-created") {
      this.ensureParentFoldersInVault(evt.path, internalVault);
      internalVault.onChange("raw", evt.path, evt.path, evt.stat);
      if (!this.app.vault.getAbstractFileByPath(evt.path)) {
        internalVault.onChange("file-created", evt.path, evt.path, evt.stat);
      } else {
        this.syncOpenViewsAndNotifyModified(evt.path, evt.stat, internalVault);
      }
      return;
    }
    if (evt.type === "modified") {
      internalVault.onChange("raw", evt.path, evt.path, evt.stat);
      if (this.app.vault.getAbstractFileByPath(evt.path)) {
        if (evt.remote) {
          this.syncOpenViewsAndNotifyModified(evt.path, evt.stat, internalVault);
        } else {
          internalVault.onChange("modified", evt.path, evt.path, evt.stat);
        }
      } else {
        this.ensureParentFoldersInVault(evt.path, internalVault);
        internalVault.onChange("file-created", evt.path, evt.path, evt.stat);
      }
      return;
    }
    if (evt.type === "file-removed" || evt.type === "folder-removed") {
      if (this.app.vault.getAbstractFileByPath(evt.path)) {
        internalVault.onChange(evt.type, evt.path);
      }
      return;
    }
    if (evt.type === "renamed") {
      this.ensureParentFoldersInVault(evt.newPath, internalVault);
      if (this.app.vault.getAbstractFileByPath(evt.oldPath)) {
        internalVault.onChange("renamed", evt.newPath, evt.oldPath);
      }
      return;
    }
  }
  ensureParentFoldersInVault(path, internalVault) {
    const parentPath = getParentPath(path);
    if (!parentPath)
      return;
    const parts = parentPath.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(current)) {
        internalVault.onChange?.("folder-created", current);
      }
    }
  }
  async reconcileFullVault(driveAdapter) {
    const internalVault = this.app.vault;
    const configDir = this.app.vault.configDir;
    const entries = driveAdapter.cache.getAllEntries().filter((e) => !isConfigOrInternalPath(e.path, configDir));
    const virtualPaths = new Set(entries.map((e) => e.path));
    if (internalVault.fileMap) {
      const existingPaths = Object.keys(internalVault.fileMap).filter((p) => p !== "/");
      existingPaths.sort((a, b) => b.length - a.length);
      for (const path of existingPaths) {
        if (!virtualPaths.has(path) || isConfigOrInternalPath(path, configDir)) {
          const item = internalVault.fileMap[path];
          const isFolder = item instanceof import_obsidian2.TFolder;
          internalVault.onChange?.(isFolder ? "folder-removed" : "file-removed", path);
        }
      }
    }
    const sorted = [...entries].sort((a, b) => {
      if (a.type !== b.type)
        return a.type === "folder" ? -1 : 1;
      return a.path.split("/").length - b.path.split("/").length;
    });
    for (const entry of sorted) {
      if (entry.type === "folder") {
        this.applyVaultRawEvent({ type: "folder-created", path: entry.path });
      } else {
        this.applyVaultRawEvent({
          type: "file-created",
          path: entry.path,
          stat: { ctime: entry.ctime, mtime: entry.mtime, size: entry.size }
        });
      }
    }
    const internalMeta = this.app.metadataCache;
    try {
      internalMeta.initialize?.();
    } catch {}
    this.refreshFileExplorerViews();
  }
  async syncOpenViewsAndNotifyModified(normalizedPath, stat, internalVault) {
    try {
      const content = await this.app.vault.adapter.read(normalizedPath);
      const leaves = this.app.workspace.getLeavesOfType("markdown");
      for (const leaf of leaves) {
        const view = leaf.view;
        if (view instanceof import_obsidian2.MarkdownView && view.file?.path === normalizedPath) {
          const anyView = view;
          const currentViewData = view.getViewData();
          if (currentViewData !== content) {
            anyView.lastSavedData = content;
            anyView.data = content;
            anyView.dirty = false;
            view.setViewData(content, false);
            anyView.dirty = false;
            anyView.requestSave?.cancel?.();
          } else {
            anyView.lastSavedData = content;
            anyView.data = content;
          }
        }
      }
    } catch {}
    internalVault.onChange?.("modified", normalizedPath, normalizedPath, stat);
  }
  refreshFileExplorerViews() {
    const leaves = this.app.workspace.getLeavesOfType("file-explorer");
    for (const leaf of leaves) {
      const anyView = leaf.view;
      anyView.requestSort?.();
    }
  }
}

// src/auth/GoogleOAuth.ts
var import_obsidian3 = require("obsidian");
var USER_FACING_REDIRECT_URI = "https://asherman.io/drive-view/auth";
var GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
var GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
var FULL_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
var WORKER_BASE_URL = "https://drive-view-auth.alexgshm.workers.dev";
var WORKER_LOGIN_URL = `${WORKER_BASE_URL}/login`;
var WORKER_TOKEN_URL = `${WORKER_BASE_URL}/token`;
var WORKER_REFRESH_URL = `${WORKER_BASE_URL}/refresh`;
var PKCE_STORAGE_KEY = "drive_view_pkce_session";
function base64UrlEncode(bytes) {
  let binary = "";
  for (let i = 0;i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function generatePkcePair() {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const codeVerifier = base64UrlEncode(randomBytes);
  const encoder = new TextEncoder;
  const data = encoder.encode(codeVerifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const codeChallenge = base64UrlEncode(new Uint8Array(digest));
  return { codeVerifier, codeChallenge };
}

class GoogleOAuthManager {
  getSettings;
  saveSettings;
  refreshPromise = null;
  constructor(getSettings, saveSettings) {
    this.getSettings = getSettings;
    this.saveSettings = saveSettings;
  }
  isAuthenticated() {
    const s = this.getSettings();
    return Boolean(s.refreshToken || s.accessToken && s.tokenExpiresAt > Date.now() + 60000);
  }
  usesCustomCredentials() {
    const s = this.getSettings();
    if (!s.useCustomCredentials) {
      return false;
    }
    const clientId = (s.customClientId || "").trim();
    const clientSecret = (s.customClientSecret || "").trim();
    if (!clientId || !clientSecret) {
      throw new Error("Custom OAuth credentials enabled, but Client ID or Client Secret is empty. Please fill in both fields or disable Custom OAuth Credentials.");
    }
    return true;
  }
  buildLoginUrl(codeChallenge, state) {
    if (this.usesCustomCredentials()) {
      const s = this.getSettings();
      const params = new URLSearchParams({
        client_id: s.customClientId.trim(),
        redirect_uri: USER_FACING_REDIRECT_URI,
        response_type: "code",
        scope: FULL_DRIVE_SCOPE,
        access_type: "offline",
        prompt: "consent",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        state
      });
      return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
    }
    const params = new URLSearchParams({
      challenge: codeChallenge,
      state
    });
    return `${WORKER_LOGIN_URL}?${params.toString()}`;
  }
  async startLoginFlow(onOpenUrl) {
    const { codeVerifier, codeChallenge } = await generatePkcePair();
    const state = Math.random().toString(36).substring(2, 15);
    try {
      window.localStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify({ codeVerifier, state, timestamp: Date.now() }));
    } catch {}
    const authUrl = this.buildLoginUrl(codeChallenge, state);
    onOpenUrl(authUrl);
    return authUrl;
  }
  async handleDeepLinkCallback(params) {
    if (params.error) {
      throw new Error(`Google OAuth error: ${params.error}`);
    }
    const code = params.code;
    if (!code) {
      throw new Error("No authorization code received in callback.");
    }
    let codeVerifier = "";
    try {
      const stored = window.localStorage.getItem(PKCE_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.codeVerifier) {
          codeVerifier = parsed.codeVerifier;
        }
      }
    } catch {}
    if (!codeVerifier) {
      throw new Error("No pending sign-in session found. Please click 'Sign in with Google' again.");
    }
    try {
      window.localStorage.removeItem(PKCE_STORAGE_KEY);
    } catch {}
    return this.exchangeCodeForTokens(code, codeVerifier);
  }
  static extractAuthCodeFromInput(input) {
    const trimmed = input.trim();
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("obsidian://") || trimmed.includes("code=")) {
      try {
        const url = new URL(trimmed.startsWith("http") || trimmed.startsWith("obsidian") ? trimmed : `http://127.0.0.1/?${trimmed}`);
        const code = url.searchParams.get("code");
        if (code)
          return code;
      } catch {
        const match = trimmed.match(/[?&]code=([^&]+)/);
        if (match?.[1])
          return decodeURIComponent(match[1]);
      }
    }
    return trimmed;
  }
  async exchangeCodeForTokens(rawCodeOrUrl, codeVerifier) {
    const code = GoogleOAuthManager.extractAuthCodeFromInput(rawCodeOrUrl);
    const isCustom = this.usesCustomCredentials();
    const s = this.getSettings();
    const response = isCustom ? await import_obsidian3.requestUrl({
      url: GOOGLE_TOKEN_ENDPOINT,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: s.customClientId.trim(),
        client_secret: s.customClientSecret.trim(),
        code,
        code_verifier: codeVerifier,
        grant_type: "authorization_code",
        redirect_uri: USER_FACING_REDIRECT_URI
      }).toString(),
      throw: false
    }) : await import_obsidian3.requestUrl({
      url: WORKER_TOKEN_URL,
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        code,
        code_verifier: codeVerifier
      }),
      throw: false
    });
    if (response.status >= 400) {
      throw new Error(`Token exchange failed (${response.status}): ${response.text}`);
    }
    const data = response.json;
    const expiresAt = Date.now() + (data.expires_in - 60) * 1000;
    await this.saveSettings({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || this.getSettings().refreshToken,
      tokenExpiresAt: expiresAt
    });
    return data;
  }
  async getValidAccessToken() {
    const settings = this.getSettings();
    if (settings.accessToken && settings.tokenExpiresAt > Date.now() + 60000) {
      return settings.accessToken;
    }
    if (!settings.refreshToken) {
      throw new Error("Not authenticated with Google Drive (missing refresh token).");
    }
    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshAccessToken().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }
  async refreshAccessToken() {
    const s = this.getSettings();
    const { refreshToken } = s;
    if (!refreshToken) {
      throw new Error("Missing Google OAuth Refresh Token.");
    }
    const isCustom = this.usesCustomCredentials();
    const response = isCustom ? await import_obsidian3.requestUrl({
      url: GOOGLE_TOKEN_ENDPOINT,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: s.customClientId.trim(),
        client_secret: s.customClientSecret.trim(),
        refresh_token: refreshToken,
        grant_type: "refresh_token"
      }).toString(),
      throw: false
    }) : await import_obsidian3.requestUrl({
      url: WORKER_REFRESH_URL,
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        refresh_token: refreshToken
      }),
      throw: false
    });
    if (response.status >= 400) {
      throw new Error(`Failed to refresh Google access token (${response.status}): ${response.text}`);
    }
    const data = response.json;
    const expiresAt = Date.now() + (data.expires_in - 60) * 1000;
    await this.saveSettings({
      accessToken: data.access_token,
      tokenExpiresAt: expiresAt,
      ...data.refresh_token ? { refreshToken: data.refresh_token } : {}
    });
    return data.access_token;
  }
  async signOut() {
    try {
      window.localStorage.removeItem(PKCE_STORAGE_KEY);
    } catch {}
    await this.saveSettings({
      accessToken: "",
      refreshToken: "",
      tokenExpiresAt: 0,
      rootFolderId: ""
    });
  }
}

// src/cache/IndexedDbCache.ts
var DB_VERSION = 1;
var STORE_ENTRIES = "entries";
var STORE_CONTENTS = "contents";
var STORE_META = "meta";

class VirtualVaultCache {
  db = null;
  entries = new Map;
  contents = new Map;
  blobUrls = new Map;
  meta = new Map;
  dbName;
  constructor(vaultName) {
    const safeName = (vaultName || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
    this.dbName = `obsidian-gdrive-vault-cache-${safeName}`;
  }
  async open() {
    if (typeof indexedDB === "undefined") {
      return;
    }
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
          db.createObjectStore(STORE_ENTRIES, { keyPath: "path" });
        }
        if (!db.objectStoreNames.contains(STORE_CONTENTS)) {
          db.createObjectStore(STORE_CONTENTS);
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB database open failed"));
    });
    await this.loadFromIndexedDb();
  }
  async loadFromIndexedDb() {
    if (!this.db)
      return;
    const storedEntries = await this.idbGetAll(STORE_ENTRIES);
    for (const entry of storedEntries) {
      this.entries.set(entry.path, entry);
    }
    const storedContents = await this.idbGetAllWithKeys(STORE_CONTENTS);
    for (const { key, value } of storedContents) {
      if (value instanceof ArrayBuffer) {
        this.contents.set(key, value);
        this.refreshBlobUrl(key, value);
      }
    }
    const storedMeta = await this.idbGetAllWithKeys(STORE_META);
    for (const { key, value } of storedMeta) {
      this.meta.set(key, value);
    }
  }
  getEntry(path) {
    return this.entries.get(normalizeVaultPath(path));
  }
  getAllEntries() {
    return Array.from(this.entries.values());
  }
  hasEntries() {
    return this.entries.size > 0;
  }
  async setEntry(entry) {
    const normalized = normalizeVaultPath(entry.path);
    const normalizedEntry = { ...entry, path: normalized };
    this.entries.set(normalized, normalizedEntry);
    await this.idbPut(STORE_ENTRIES, normalizedEntry);
  }
  async setEntriesBulk(newEntries) {
    for (const entry of newEntries) {
      const normalized = normalizeVaultPath(entry.path);
      this.entries.set(normalized, { ...entry, path: normalized });
    }
    if (!this.db)
      return;
    await new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE_ENTRIES, "readwrite");
      const store = tx.objectStore(STORE_ENTRIES);
      for (const entry of newEntries) {
        const normalized = normalizeVaultPath(entry.path);
        store.put({ ...entry, path: normalized });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    });
  }
  async deleteEntry(path) {
    const normalized = normalizeVaultPath(path);
    this.entries.delete(normalized);
    this.contents.delete(normalized);
    this.revokeBlobUrl(normalized);
    await Promise.all([
      this.idbDelete(STORE_ENTRIES, normalized),
      this.idbDelete(STORE_CONTENTS, normalized)
    ]);
  }
  getTextContent(path) {
    const buf = this.contents.get(normalizeVaultPath(path));
    if (!buf)
      return;
    return arrayBufferToString(buf);
  }
  getBinaryContent(path) {
    const buf = this.contents.get(normalizeVaultPath(path));
    if (!buf)
      return;
    return buf.slice(0);
  }
  async setTextContent(path, text) {
    const buffer = stringToArrayBuffer(text);
    await this.setBinaryContent(path, buffer);
  }
  async setBinaryContent(path, data) {
    const normalized = normalizeVaultPath(path);
    const copy = data.slice(0);
    this.contents.set(normalized, copy);
    this.refreshBlobUrl(normalized, copy);
    const existing = this.entries.get(normalized);
    if (existing) {
      existing.size = copy.byteLength;
      existing.contentCached = true;
      await this.idbPut(STORE_ENTRIES, existing);
    }
    await this.idbPut(STORE_CONTENTS, copy, normalized);
  }
  getBlobUrl(path) {
    const normalized = normalizeVaultPath(path);
    const existingUrl = this.blobUrls.get(normalized);
    if (existingUrl)
      return existingUrl;
    const buf = this.contents.get(normalized);
    if (buf) {
      return this.refreshBlobUrl(normalized, buf);
    }
    return;
  }
  refreshBlobUrl(normalizedPath, buffer) {
    if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      return;
    }
    this.revokeBlobUrl(normalizedPath);
    const guessed = guessMimeType(normalizedPath);
    const mime = guessed !== "application/octet-stream" ? guessed : this.entries.get(normalizedPath)?.mimeType || guessed;
    const blob = new Blob([buffer], { type: mime });
    const url = URL.createObjectURL(blob);
    this.blobUrls.set(normalizedPath, url);
    return url;
  }
  revokeBlobUrl(normalizedPath) {
    const oldUrl = this.blobUrls.get(normalizedPath);
    if (oldUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(oldUrl);
    }
    this.blobUrls.delete(normalizedPath);
  }
  getMeta(key) {
    return this.meta.get(key);
  }
  async setMeta(key, value) {
    this.meta.set(key, value);
    await this.idbPut(STORE_META, value, key);
  }
  async clearAll() {
    for (const path of this.blobUrls.keys()) {
      this.revokeBlobUrl(path);
    }
    this.entries.clear();
    this.contents.clear();
    this.meta.clear();
    if (!this.db)
      return;
    await Promise.all([
      this.idbClear(STORE_ENTRIES),
      this.idbClear(STORE_CONTENTS),
      this.idbClear(STORE_META)
    ]);
  }
  close() {
    for (const path of this.blobUrls.keys()) {
      this.revokeBlobUrl(path);
    }
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
  idbPut(storeName, value, key) {
    if (!this.db)
      return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      if (key !== undefined) {
        store.put(value, key);
      } else {
        store.put(value);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    });
  }
  idbDelete(storeName, key) {
    if (!this.db)
      return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    });
  }
  idbClear(storeName) {
    if (!this.db)
      return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    });
  }
  idbGetAll(storeName) {
    if (!this.db)
      return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB getAll failed"));
    });
  }
  idbGetAllWithKeys(storeName) {
    if (!this.db)
      return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const results = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          results.push({ key: String(cursor.key), value: cursor.value });
          cursor.continue();
        } else {
          resolve(results);
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error ?? new Error("IndexedDB cursor failed"));
    });
  }
}

// src/types.ts
var DEFAULT_SETTINGS = {
  accessToken: "",
  refreshToken: "",
  tokenExpiresAt: 0,
  rootFolderId: "",
  rootFolderName: "ObsidianDriveVault",
  adapterEnabled: true,
  writeDebounceMs: 2500,
  pollIntervalSec: 30,
  prefetchBinaries: true,
  maxPrefetchBinarySizeMB: 25,
  syncConfigDir: false,
  useCustomCredentials: false,
  customClientId: "",
  customClientSecret: ""
};

// src/ui/SettingsTab.ts
var import_obsidian6 = require("obsidian");

// src/ui/FolderPickerModal.ts
var import_obsidian4 = require("obsidian");

class FolderPickerModal extends import_obsidian4.Modal {
  driveClient;
  onSelect;
  breadcrumbs = [{ id: "root", name: "My Drive" }];
  listContainerEl;
  breadcrumbEl;
  newFolderName = "";
  constructor(app, driveClient, onSelect) {
    super(app);
    this.driveClient = driveClient;
    this.onSelect = onSelect;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Choose Google Drive Vault Folder" });
    const headerRow = contentEl.createDiv({
      attr: {
        style: "display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; padding: 8px 10px; border-radius: 6px; background: var(--background-secondary);"
      }
    });
    this.breadcrumbEl = headerRow.createDiv({
      attr: { style: "font-size: 0.9em; font-weight: 500; overflow: hidden; text-overflow: ellipsis;" }
    });
    const selectCurrentBtn = new import_obsidian4.ButtonComponent(headerRow).setButtonText("Use Current Folder").setCta().onClick(async () => {
      const current = this.breadcrumbs[this.breadcrumbs.length - 1];
      if (current.id === "root") {
        new import_obsidian4.Notice("Please select or create a folder inside My Drive rather than mounting root.");
        return;
      }
      this.close();
      await this.onSelect({
        id: current.id,
        name: current.name,
        mimeType: "application/vnd.google-apps.folder"
      });
    });
    selectCurrentBtn.buttonEl.setCssStyles({ flexShrink: "0" });
    this.listContainerEl = contentEl.createDiv({
      attr: {
        style: "max-height: 280px; overflow-y: auto; border: 1px solid var(--background-modifier-border); border-radius: 6px; padding: 6px; margin-bottom: 12px;"
      }
    });
    const createRow = contentEl.createDiv({
      attr: {
        style: "display: flex; gap: 8px; align-items: center;"
      }
    });
    const nameInput = new import_obsidian4.TextComponent(createRow).setPlaceholder("New folder name (e.g. ObsidianVault)...").onChange((val) => {
      this.newFolderName = val.trim();
    });
    nameInput.inputEl.setCssStyles({ flex: "1" });
    new import_obsidian4.ButtonComponent(createRow).setButtonText("Create & Select").onClick(async () => {
      if (!this.newFolderName) {
        new import_obsidian4.Notice("Enter a folder name first.");
        return;
      }
      const parent = this.breadcrumbs[this.breadcrumbs.length - 1];
      try {
        new import_obsidian4.Notice(`Creating folder "${this.newFolderName}"...`);
        const created = await this.driveClient.createFolder(this.newFolderName, parent.id);
        this.close();
        await this.onSelect(created);
      } catch (err) {
        new import_obsidian4.Notice(`Failed to create folder: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    this.renderCurrentFolder();
  }
  async renderCurrentFolder() {
    this.breadcrumbEl.empty();
    this.breadcrumbs.forEach((crumb, idx) => {
      if (idx > 0) {
        this.breadcrumbEl.createSpan({
          text: " / ",
          attr: { style: "color: var(--text-muted);" }
        });
      }
      const link = this.breadcrumbEl.createSpan({
        text: crumb.name,
        attr: {
          style: idx === this.breadcrumbs.length - 1 ? "font-weight: 600;" : "cursor: pointer; text-decoration: underline; color: var(--text-accent);"
        }
      });
      if (idx < this.breadcrumbs.length - 1) {
        link.addEventListener("click", () => {
          this.breadcrumbs = this.breadcrumbs.slice(0, idx + 1);
          this.renderCurrentFolder();
        });
      }
    });
    this.listContainerEl.empty();
    this.listContainerEl.createDiv({
      text: "Loading folders from Google Drive...",
      attr: { style: "padding: 12px; color: var(--text-muted); font-size: 0.9em;" }
    });
    const currentParent = this.breadcrumbs[this.breadcrumbs.length - 1];
    try {
      const folders = await this.driveClient.listFolders(currentParent.id);
      this.listContainerEl.empty();
      if (folders.length === 0) {
        this.listContainerEl.createDiv({
          text: "No subfolders inside this folder. Click 'Use Current Folder' above or create a new folder below.",
          attr: { style: "padding: 12px; color: var(--text-muted); font-size: 0.9em;" }
        });
        return;
      }
      for (const folder of folders) {
        const row = this.listContainerEl.createDiv({
          attr: {
            style: "display: flex; align-items: center; justify-content: space-between; padding: 6px 8px; border-radius: 4px; gap: 8px;"
          }
        });
        const openFolderBtn = row.createDiv({
          text: `\uD83D\uDCC1 ${folder.name}`,
          attr: {
            style: "cursor: pointer; flex: 1; font-weight: 500;",
            title: "Click to open subfolder"
          }
        });
        openFolderBtn.addEventListener("click", () => {
          this.breadcrumbs.push({ id: folder.id, name: folder.name });
          this.renderCurrentFolder();
        });
        new import_obsidian4.ButtonComponent(row).setButtonText("Select").onClick(async () => {
          this.close();
          await this.onSelect(folder);
        });
      }
    } catch (err) {
      this.listContainerEl.empty();
      this.listContainerEl.createDiv({
        text: `Failed to list folders: ${err instanceof Error ? err.message : String(err)}`,
        attr: { style: "padding: 12px; color: var(--text-error);" }
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
}

// src/ui/MobileAuthModal.ts
var import_obsidian5 = require("obsidian");
class ManualOAuthModal extends import_obsidian5.Modal {
  oauth;
  onSuccess;
  codeVerifier = "";
  authUrl = "";
  constructor(app, oauth, onSuccess) {
    super(app);
    this.oauth = oauth;
    this.onSuccess = onSuccess;
  }
  onOpen() {
    this.renderModal();
  }
  async renderModal() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Sign in with Google Drive" });
    try {
      const pkce = await generatePkcePair();
      this.codeVerifier = pkce.codeVerifier;
      const state = Math.random().toString(36).substring(2, 12);
      this.authUrl = this.oauth.buildLoginUrl(pkce.codeChallenge, state);
    } catch (err) {
      contentEl.createEl("p", {
        text: err instanceof Error ? err.message : String(err)
      });
      return;
    }
    contentEl.createEl("p", {
      text: "1. Tap the button below to open Google Sign-In in your browser."
    });
    const openBtnDiv = contentEl.createDiv({ attr: { style: "margin-bottom: 1em;" } });
    new import_obsidian5.ButtonComponent(openBtnDiv).setButtonText("Open Google Sign-In").setCta().onClick(() => {
      window.open(this.authUrl, "_blank");
    });
    contentEl.createEl("p", {
      text: "2. After approving access, if Obsidian does not open automatically, copy the authorization code from the confirmation page (or the URL in your browser's address bar) and paste it below:"
    });
    let pastedInput = "";
    const inputDiv = contentEl.createDiv({ attr: { style: "margin-bottom: 1em;" } });
    const textInput = new import_obsidian5.TextComponent(inputDiv).setPlaceholder("Paste authorization code or URL here...").onChange((val) => {
      pastedInput = val;
    });
    textInput.inputEl.setCssStyles({ width: "100%" });
    const submitDiv = contentEl.createDiv({
      attr: { style: "display: flex; gap: 8px; justify-content: flex-end;" }
    });
    new import_obsidian5.ButtonComponent(submitDiv).setButtonText("Cancel").onClick(() => {
      this.close();
    });
    new import_obsidian5.ButtonComponent(submitDiv).setButtonText("Complete Sign-In").setCta().onClick(async () => {
      if (!pastedInput.trim()) {
        new import_obsidian5.Notice("Please paste the redirect URL or authorization code first.");
        return;
      }
      try {
        await this.oauth.exchangeCodeForTokens(pastedInput, this.codeVerifier);
        new import_obsidian5.Notice("Successfully authenticated with Google Drive!");
        this.close();
        await this.onSuccess();
      } catch (err) {
        new import_obsidian5.Notice(`Authentication failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  }
  onClose() {
    this.contentEl.empty();
  }
}

// src/ui/SettingsTab.ts
class GoogleDriveSettingTab extends import_obsidian6.PluginSettingTab {
  plugin;
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    const statusBanner = containerEl.createDiv({
      attr: {
        style: "padding: 12px; border-radius: 6px; margin-bottom: 16px; background: var(--background-secondary); border: 1px solid var(--background-modifier-border);"
      }
    });
    const isAuth = this.plugin.oauth.isAuthenticated();
    const isMounted = this.plugin.mounter.isMounted();
    statusBanner.createDiv({
      text: `Status: ${this.plugin.currentSyncState.toUpperCase()} — ${this.plugin.currentSyncDetail}`,
      attr: { style: "font-weight: 600; margin-bottom: 4px;" }
    });
    statusBanner.createDiv({
      text: `Adapter Mounted: ${isMounted ? "Yes (Google Drive Virtual Backend Active)" : "No (Local Stub Mode)"} | Cached Items: ${this.plugin.cache.getAllEntries().length}`,
      attr: { style: "font-size: 0.9em; color: var(--text-muted);" }
    });
    new import_obsidian6.Setting(containerEl).setName("1. Google Account").setHeading();
    const authSetting = new import_obsidian6.Setting(containerEl).setName("Google Drive Account").setDesc(isAuth ? "Connected to Google Drive." : "Sign in with your Google account to mount a Drive folder as your vault.");
    authSetting.addButton((btn) => btn.setButtonText(isAuth ? "Re-authenticate" : "Sign in with Google").setCta().onClick(async () => {
      try {
        new import_obsidian6.Notice("Opening browser for Google Sign-In...");
        await this.plugin.oauth.startLoginFlow((url) => {
          window.open(url, "_blank");
        });
      } catch (err) {
        new import_obsidian6.Notice(`Sign-in error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }));
    authSetting.addButton((btn) => btn.setButtonText("Manual Code").onClick(() => {
      new ManualOAuthModal(this.app, this.plugin.oauth, async () => {
        await this.plugin.connectAndMountDriveVault();
        this.display();
      }).open();
    }));
    if (isAuth) {
      authSetting.addButton((btn) => btn.setButtonText("Sign Out").setWarning().onClick(async () => {
        await this.plugin.unmountDriveVault();
        await this.plugin.oauth.signOut();
        new import_obsidian6.Notice("Signed out of Google Drive.");
        this.display();
      }));
    }
    new import_obsidian6.Setting(containerEl).setName("Use Custom OAuth Credentials (Full Drive & Shared Folders)").setDesc("By default, Drive View requests per-file access (drive.file) for folders created by this app. Enable this to provide your own Google Cloud Web Client ID & Secret for full Drive and shared folder access.").addToggle((toggle) => toggle.setValue(this.plugin.settings.useCustomCredentials).onChange(async (val) => {
      await this.plugin.updateSettings({ useCustomCredentials: val });
      this.display();
    }));
    if (this.plugin.settings.useCustomCredentials) {
      new import_obsidian6.Setting(containerEl).setName("Custom Google OAuth Client ID").setDesc("Your Google Cloud OAuth 2.0 Web Application Client ID.").addText((text) => text.setPlaceholder("123456789-abc...apps.googleusercontent.com").setValue(this.plugin.settings.customClientId).onChange(async (val) => {
        await this.plugin.updateSettings({ customClientId: val.trim() });
      }));
      new import_obsidian6.Setting(containerEl).setName("Custom Google OAuth Client Secret").setDesc("Your Web Client Secret. In Google Cloud Console, add https://asherman.io/drive-view/auth to Authorized redirect URIs.").addText((text) => {
        text.inputEl.type = "password";
        text.setPlaceholder("GOCSPX-...").setValue(this.plugin.settings.customClientSecret).onChange(async (val) => {
          await this.plugin.updateSettings({ customClientSecret: val.trim() });
        });
      });
    }
    new import_obsidian6.Setting(containerEl).setName("2. Google Drive Vault Folder").setHeading();
    const folderDesc = this.plugin.settings.rootFolderId ? `Active folder: "${this.plugin.settings.rootFolderName}"` : "No folder selected yet.";
    new import_obsidian6.Setting(containerEl).setName("Vault Folder in Google Drive").setDesc(folderDesc).addButton((btn) => btn.setButtonText("Browse / Create Folder...").setCta().onClick(() => {
      if (!this.plugin.oauth.isAuthenticated()) {
        new import_obsidian6.Notice("Please sign in with Google first.");
        return;
      }
      new FolderPickerModal(this.app, this.plugin.driveClient, async (selectedFolder) => {
        await this.plugin.updateSettings({
          rootFolderId: selectedFolder.id,
          rootFolderName: selectedFolder.name
        });
        await this.plugin.rebuildCacheFromDrive();
        this.display();
      }).open();
    }));
    const configFolder = this.app.vault.configDir;
    new import_obsidian6.Setting(containerEl).setName(`Sync Vault Settings & Plugins (${configFolder})`).setDesc(`Mirrors core settings, themes, snippets, and installed plugins between your local ${configFolder} folder and Google Drive (excludes workspace layout and this plugin's auth state).`).addToggle((toggle) => toggle.setValue(this.plugin.settings.syncConfigDir).onChange(async (val) => {
      await this.plugin.updateSettings({ syncConfigDir: val });
      if (val && this.plugin.oauth.isAuthenticated() && this.plugin.settings.rootFolderId) {
        new import_obsidian6.Notice(`Syncing ${configFolder} settings & plugins with Google Drive...`);
        const { pulled, pushed } = await this.plugin.driveAdapter.reconcileConfigDirWithDrive();
        new import_obsidian6.Notice(`${configFolder} sync complete (${pulled} pulled from Drive, ${pushed} uploaded to Drive).`);
        this.display();
      }
    }));
    const advancedDetails = containerEl.createEl("details", {
      attr: {
        style: "margin-top: 24px; padding-top: 12px; border-top: 1px solid var(--background-modifier-border);"
      }
    });
    advancedDetails.createEl("summary", {
      text: "Advanced",
      attr: {
        style: "cursor: pointer; font-weight: 600; font-size: 1.1em; margin-bottom: 12px;"
      }
    });
    const advancedContainer = advancedDetails.createDiv({
      attr: { style: "margin-top: 12px;" }
    });
    new import_obsidian6.Setting(advancedContainer).setName("Manual Sync & Cache Operations").setDesc("Pull remote changes now, flush pending uploads, or force a full re-index from Drive.").addButton((btn) => btn.setButtonText("Sync Now").onClick(async () => {
      await this.plugin.syncNow();
      this.display();
    })).addButton((btn) => btn.setButtonText("Rebuild Cache from Drive").setWarning().onClick(async () => {
      await this.plugin.rebuildCacheFromDrive();
      this.display();
    }));
    new import_obsidian6.Setting(advancedContainer).setName("Write Debounce Delay (ms)").setDesc("How long to wait after typing stops before uploading a modified note to Google Drive (default: 2500 ms).").addText((text) => text.setValue(String(this.plugin.settings.writeDebounceMs)).onChange(async (val) => {
      const num = parseInt(val, 10);
      if (!isNaN(num) && num >= 250) {
        await this.plugin.updateSettings({ writeDebounceMs: num });
      }
    }));
    new import_obsidian6.Setting(advancedContainer).setName("Remote Change Poll Interval (seconds)").setDesc("How often to check Google Drive changes.list for remote updates (default: 30s).").addText((text) => text.setValue(String(this.plugin.settings.pollIntervalSec)).onChange(async (val) => {
      const num = parseInt(val, 10);
      if (!isNaN(num) && num >= 10) {
        await this.plugin.updateSettings({ pollIntervalSec: num });
        this.plugin.restartPollingTimer();
      }
    }));
    new import_obsidian6.Setting(advancedContainer).setName("Prefetch Binary Attachments for Embeds").setDesc("Automatically caches images/PDFs in IndexedDB so embedded ![[image.png]] links render synchronously via blob: URLs.").addToggle((toggle) => toggle.setValue(this.plugin.settings.prefetchBinaries).onChange(async (val) => {
      await this.plugin.updateSettings({ prefetchBinaries: val });
    }));
  }
}

// src/main.ts
class GoogleDriveVaultPlugin extends import_obsidian7.Plugin {
  settings = { ...DEFAULT_SETTINGS };
  oauth;
  driveClient;
  cache;
  driveAdapter;
  mounter;
  currentSyncState = "disconnected";
  currentSyncDetail = "Not connected";
  statusBarItemEl = null;
  pollIntervalId = null;
  isPolling = false;
  async onload() {
    await this.loadSettings();
    this.oauth = new GoogleOAuthManager(() => this.settings, async (partial) => {
      await this.updateSettings(partial);
    });
    this.driveClient = new DriveClient(this.oauth);
    this.cache = new VirtualVaultCache(this.app.vault.getName());
    await this.cache.open();
    this.mounter = new VaultMounter(this.app);
    this.driveAdapter = new GoogleDriveDataAdapter(this.mounter.getOriginalAdapter(), this.cache, this.driveClient, () => this.settings, this.app.vault.configDir, (state, detail) => this.setSyncState(state, detail), (evt) => {
      this.mounter.applyVaultRawEvent(evt);
    });
    if (import_obsidian7.Platform.isDesktopApp) {
      this.statusBarItemEl = this.addStatusBarItem();
      this.updateStatusBarUi();
    }
    this.addRibbonIcon("cloud", "Drive View: Sync now", async () => {
      await this.syncNow();
    });
    this.addCommand({
      id: "sync-now",
      name: "Sync now with Google Drive",
      callback: async () => {
        await this.syncNow();
      }
    });
    this.addCommand({
      id: "flush-uploads",
      name: "Flush pending uploads immediately",
      callback: async () => {
        await this.driveAdapter.flushAllPendingUploads();
        new import_obsidian7.Notice("All pending uploads flushed to Google Drive.");
      }
    });
    this.addCommand({
      id: "rebuild-cache",
      name: "Rebuild local IndexedDB cache from Google Drive",
      callback: async () => {
        await this.rebuildCacheFromDrive();
      }
    });
    this.addSettingTab(new GoogleDriveSettingTab(this.app, this));
    this.registerObsidianProtocolHandler("drive-view-auth", async (params) => {
      try {
        new import_obsidian7.Notice("Connecting to Google Drive...");
        await this.oauth.handleDeepLinkCallback(params);
        new import_obsidian7.Notice("Connected to Google Drive!");
        await this.connectAndMountDriveVault();
      } catch (err) {
        console.error("[DriveView] Protocol handler error:", err);
        new import_obsidian7.Notice(`Google Sign-In failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    this.app.workspace.onLayoutReady(async () => {
      if (this.oauth.isAuthenticated()) {
        await this.connectAndMountDriveVault();
      } else {
        this.setSyncState("disconnected", "Sign in to Google Drive in plugin settings");
      }
    });
  }
  async onunload() {
    this.stopPollingTimer();
    await this.mounter.unmount(this.driveAdapter);
    this.cache.close();
  }
  async loadSettings() {
    const raw = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, raw);
  }
  async updateSettings(partial) {
    this.settings = Object.assign({}, this.settings, partial);
    await this.saveData(this.settings);
  }
  async connectAndMountDriveVault(forceFolderLookup = false) {
    if (!this.oauth.isAuthenticated()) {
      this.setSyncState("disconnected", "Not signed in to Google Drive");
      return;
    }
    try {
      if (this.cache.hasEntries() && !this.mounter.isMounted()) {
        await this.mounter.mount(this.driveAdapter);
      }
      this.setSyncState("indexing", "Connecting to Google Drive root folder...");
      const rootMeta = await this.driveClient.ensureRootFolder(this.settings.rootFolderName || "ObsidianDriveVault", forceFolderLookup ? this.settings.rootFolderId : this.settings.rootFolderId);
      if (rootMeta.id !== this.settings.rootFolderId) {
        await this.updateSettings({ rootFolderId: rootMeta.id, rootFolderName: rootMeta.name });
      }
      await this.driveAdapter.initializeFromDrive(rootMeta.id, false);
      if (!this.mounter.isMounted()) {
        await this.mounter.mount(this.driveAdapter);
      } else {
        await this.mounter.reconcileFullVault(this.driveAdapter);
      }
      this.restartPollingTimer();
      this.setSyncState("synced", `Connected to "${rootMeta.name}"`);
    } catch (err) {
      console.error("[GoogleDriveVaultPlugin] Failed to connect and mount Drive vault:", err);
      this.setSyncState("error", err instanceof Error ? err.message : "Failed to connect to Google Drive");
      new import_obsidian7.Notice(`Google Drive Vault error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  async unmountDriveVault() {
    this.stopPollingTimer();
    await this.mounter.unmount(this.driveAdapter);
    this.setSyncState("disconnected", "Google Drive adapter unmounted");
    new import_obsidian7.Notice("Unmounted Google Drive backend and restored local adapter.");
  }
  async syncNow() {
    if (!this.oauth.isAuthenticated() || !this.settings.rootFolderId) {
      new import_obsidian7.Notice("Google Drive Vault is not connected yet.");
      return;
    }
    if (this.isPolling)
      return;
    this.isPolling = true;
    try {
      this.setSyncState("syncing", "Syncing changes with Google Drive...");
      await this.driveAdapter.flushAllPendingUploads();
      const applied = await this.driveAdapter.pollRemoteChanges(this.settings.rootFolderId);
      if (this.settings.syncConfigDir) {
        await this.driveAdapter.reconcileConfigDirWithDrive();
      }
      this.setSyncState("synced", applied > 0 ? `Pulled ${applied} remote change(s)` : "Up to date");
    } catch (err) {
      console.error("[GoogleDriveVaultPlugin] Sync error:", err);
      this.setSyncState("error", err instanceof Error ? err.message : "Sync error");
    } finally {
      this.isPolling = false;
    }
  }
  async rebuildCacheFromDrive() {
    if (!this.oauth.isAuthenticated() || !this.settings.rootFolderId) {
      new import_obsidian7.Notice("Please sign in and connect a Google Drive folder first.");
      return;
    }
    try {
      new import_obsidian7.Notice("Rebuilding local cache from Google Drive...");
      await this.driveAdapter.flushAllPendingUploads();
      await this.cache.clearAll();
      await this.driveAdapter.initializeFromDrive(this.settings.rootFolderId, true);
      await this.mounter.reconcileFullVault(this.driveAdapter);
      new import_obsidian7.Notice("Successfully rebuilt vault cache from Google Drive!");
    } catch (err) {
      new import_obsidian7.Notice(`Failed to rebuild cache: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  restartPollingTimer() {
    this.stopPollingTimer();
    if (!this.oauth.isAuthenticated())
      return;
    const intervalMs = Math.max(10, this.settings.pollIntervalSec || 30) * 1000;
    this.pollIntervalId = window.setInterval(() => {
      if (!this.isPolling && this.mounter.isMounted() && this.settings.rootFolderId) {
        this.syncNow();
      }
    }, intervalMs);
    this.registerInterval(this.pollIntervalId);
  }
  stopPollingTimer() {
    if (this.pollIntervalId !== null) {
      window.clearInterval(this.pollIntervalId);
      this.pollIntervalId = null;
    }
  }
  setSyncState(state, detail) {
    this.currentSyncState = state;
    if (detail) {
      this.currentSyncDetail = detail;
    }
    this.updateStatusBarUi();
  }
  updateStatusBarUi() {
    if (!this.statusBarItemEl)
      return;
    const labels = {
      disconnected: "Drive: Disconnected",
      authenticating: "Drive: Signing in...",
      indexing: "Drive: Indexing...",
      synced: "Drive: Synced",
      syncing: "Drive: Syncing...",
      offline: "Drive: Offline",
      error: "Drive: Error"
    };
    this.statusBarItemEl.setText(labels[this.currentSyncState] || "Drive");
    this.statusBarItemEl.setAttr("title", this.currentSyncDetail);
  }
}

/* nosourcemap */