"use strict";
// Faux Google Drive en mémoire, branché sur le faux requestUrl.
// Journal de toutes les requêtes dans `requests`.

const crypto = require("node:crypto");

const FOLDER = "application/vnd.google-apps.folder";
const DOC = "application/vnd.google-apps.document";
const SHEET = "application/vnd.google-apps.spreadsheet";
const SLIDES = "application/vnd.google-apps.presentation";
const FORM = "application/vnd.google-apps.form";
const DRAWING = "application/vnd.google-apps.drawing";
const SITE = "application/vnd.google-apps.site";
const SHORTCUT = "application/vnd.google-apps.shortcut";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBuffer(data) {
  if (typeof data === "string") {
    const u8 = enc.encode(data);
    return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  }
  if (data instanceof ArrayBuffer) return data.slice(0);
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  return new ArrayBuffer(0);
}

function response(status, body) {
  let text = "";
  let json = null;
  let arrayBuffer = new ArrayBuffer(0);
  if (body instanceof ArrayBuffer) {
    arrayBuffer = body;
    text = dec.decode(body);
  } else if (body !== undefined) {
    json = body;
    text = JSON.stringify(body);
    arrayBuffer = toBuffer(text);
  }
  return { status, text, json, arrayBuffer, headers: {} };
}

class FakeDrive {
  constructor() {
    this.files = new Map();
    this.contents = new Map();
    this.changes = [];
    this.requests = [];
    this.counter = 0;
    this.clock = Date.parse("2026-01-01T00:00:00Z");
    this.rootId = this.addFolder("ObsidianDriveVault", "root", { id: "ROOT" }).id;
  }

  nextTime() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  newId(prefix) {
    this.counter++;
    return `${prefix || "f"}${String(this.counter).padStart(4, "0")}xyz`;
  }

  // --- Préparation des données (comme si l'action venait d'ailleurs que d'Obsidian) ---

  addFolder(name, parentId, extra) {
    return this.insert({ name, mimeType: FOLDER, parents: [parentId] }, null, extra);
  }
  addFile(name, parentId, content, extra) {
    return this.insert({ name, mimeType: (extra && extra.mimeType) || "text/markdown", parents: [parentId] }, content, extra);
  }
  addNative(name, parentId, mimeType, extra) {
    return this.insert({ name, mimeType, parents: [parentId] }, null, extra);
  }

  insert(meta, content, extra) {
    const id = (extra && extra.id) || this.newId(meta.mimeType.startsWith("application/vnd.google-apps.") ? "g" : "f");
    const time = (extra && extra.createdTime) || this.nextTime();
    const file = {
      id,
      name: meta.name,
      mimeType: meta.mimeType,
      parents: meta.parents.slice(),
      createdTime: time,
      modifiedTime: time,
      trashed: false
    };
    this.files.set(id, file);
    if (content !== null && content !== undefined && !meta.mimeType.startsWith("application/vnd.google-apps.")) {
      this.setContent(id, content);
    }
    this.logChange(id);
    return file;
  }

  setContent(id, content) {
    const buf = toBuffer(content);
    const file = this.files.get(id);
    this.contents.set(id, buf);
    file.size = String(buf.byteLength);
    file.md5Checksum = crypto.createHash("md5").update(Buffer.from(buf)).digest("hex");
  }

  remoteUpdate(id, patch) {
    const file = this.files.get(id);
    Object.assign(file, patch);
    file.modifiedTime = this.nextTime();
    this.logChange(id);
    return file;
  }
  remoteTrash(id) {
    return this.remoteUpdate(id, { trashed: true });
  }
  remoteDelete(id) {
    this.files.delete(id);
    this.changes.push({ fileId: id, removed: true });
  }

  logChange(id) {
    const file = this.files.get(id);
    this.changes.push({ fileId: id, removed: false, file: JSON.parse(JSON.stringify(file)) });
  }

  childrenOf(parentId) {
    return [...this.files.values()].filter((f) => f.parents.includes(parentId) && !f.trashed);
  }

  // --- Lecture du journal ---

  writes() {
    return this.requests.filter((r) => r.method !== "GET");
  }
  mediaReads() {
    return this.requests.filter((r) => r.method === "GET" && r.url.includes("alt=media"));
  }
  clearLog() {
    this.requests = [];
  }

  // --- API ---

  handle(params) {
    const method = (params.method || "GET").toUpperCase();
    const url = new URL(params.url);
    const record = { method, url: params.url, body: params.body };
    this.requests.push(record);
    try {
      return this.route(method, url, params, record);
    } catch (err) {
      return response(500, { error: { message: String(err && err.message) } });
    }
  }

  route(method, url, params, record) {
    const path = url.href.startsWith(UPLOAD) ? url.pathname.replace("/upload/drive/v3", "") : url.pathname.replace("/drive/v3", "");
    const isUpload = url.href.startsWith(UPLOAD);
    const q = url.searchParams;

    if (method === "GET" && path === "/changes/startPageToken") {
      return response(200, { startPageToken: String(this.changes.length) });
    }
    if (method === "GET" && path === "/changes") {
      const start = Number(q.get("pageToken"));
      const list = this.changes.slice(start).map((c) => JSON.parse(JSON.stringify(c)));
      return response(200, { changes: list, newStartPageToken: String(this.changes.length) });
    }
    if (method === "GET" && path === "/files") {
      const query = q.get("q") || "";
      const parentIds = [...query.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
      const nameMatch = query.match(/name = '((?:[^'\\]|\\.)*)'/);
      let list = [...this.files.values()].filter((f) => !f.trashed && f.parents.some((p) => parentIds.includes(p)));
      if (nameMatch) list = list.filter((f) => f.name === nameMatch[1]);
      if (query.includes(`mimeType = '${FOLDER}'`)) list = list.filter((f) => f.mimeType === FOLDER);
      return response(200, { files: list.map((f) => ({ ...f })) });
    }
    if (method === "POST" && path === "/files" && !isUpload) {
      const meta = JSON.parse(params.body);
      const created = this.insert({ name: meta.name, mimeType: meta.mimeType, parents: meta.parents }, null);
      return response(200, { ...created });
    }
    if (method === "POST" && path === "/files" && isUpload) {
      const { meta, content } = this.parseMultipart(params);
      record.metadata = meta;
      const created = this.insert({ name: meta.name, mimeType: meta.mimeType, parents: meta.parents }, content);
      return response(200, { ...created });
    }
    const fileMatch = path.match(/^\/files\/([^/]+)(\/copy)?$/);
    if (!fileMatch) return response(404, { error: { message: `route inconnue ${method} ${path}` } });
    const id = decodeURIComponent(fileMatch[1]);
    record.fileId = id;
    const file = this.files.get(id);
    if (!file) return response(404, { error: { message: `fichier ${id} introuvable` } });

    if (fileMatch[2] && method === "POST") {
      const meta = JSON.parse(params.body);
      const copy = this.insert({ name: meta.name, mimeType: file.mimeType, parents: meta.parents }, this.contents.get(id) || null);
      return response(200, { ...copy });
    }
    if (method === "GET") {
      if (q.get("alt") === "media") {
        if (file.mimeType.startsWith("application/vnd.google-apps.")) {
          return response(403, { error: { message: "Only files with binary content can be downloaded. Use Export with Docs Editors files." } });
        }
        return response(200, (this.contents.get(id) || new ArrayBuffer(0)).slice(0));
      }
      return response(200, { ...file });
    }
    if (method === "PATCH" && isUpload) {
      const { meta, content } = this.parseMultipart(params);
      record.metadata = meta;
      if (meta.name) file.name = meta.name;
      this.setContent(id, content);
      file.modifiedTime = this.nextTime();
      this.logChange(id);
      return response(200, { ...file });
    }
    if (method === "PATCH") {
      const body = params.body ? JSON.parse(params.body) : {};
      record.json = body;
      if (Object.prototype.hasOwnProperty.call(body, "name")) file.name = body.name;
      if (body.trashed === true) file.trashed = true;
      const add = q.get("addParents");
      const remove = q.get("removeParents");
      if (add || remove) {
        file.parents = file.parents.filter((p) => p !== remove);
        if (add && !file.parents.includes(add)) file.parents.push(add);
      }
      file.modifiedTime = this.nextTime();
      this.logChange(id);
      return response(200, { ...file });
    }
    if (method === "DELETE") {
      this.remoteDelete(id);
      return response(204);
    }
    return response(405, { error: { message: "méthode non gérée" } });
  }

  parseMultipart(params) {
    const contentType = params.headers && params.headers["Content-Type"];
    const boundary = /boundary=(.*)$/.exec(contentType)[1];
    const raw = Buffer.from(toBuffer(params.body)).toString("latin1");
    const parts = raw.split(`--${boundary}`).slice(1, -1);
    const bodyOf = (part) => part.slice(part.indexOf("\r\n\r\n") + 4).replace(/\r\n$/, "");
    const meta = JSON.parse(Buffer.from(bodyOf(parts[0]), "latin1").toString("utf8"));
    const content = Buffer.from(bodyOf(parts[1]), "latin1");
    return { meta, content: toBuffer(new Uint8Array(content)) };
  }
}

module.exports = { FakeDrive, FOLDER, DOC, SHEET, SLIDES, FORM, DRAWING, SITE, SHORTCUT, API, UPLOAD };
