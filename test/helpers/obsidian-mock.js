"use strict";
// Faux module « obsidian » : juste ce qu'utilisent Drive View 0.1.1 et le module.

const state = {
  requestHandler: null,
  notices: []
};

async function requestUrl(params) {
  if (!state.requestHandler) throw new Error("requestUrl : aucun faux Drive branché");
  return state.requestHandler(params);
}

class FakeEl {
  constructor(tag) {
    this.tag = tag || "div";
    this.children = [];
    this.attrs = {};
    this.text = "";
    this.cls = "";
    this.listeners = {};
    this.style = {};
    this.disabled = false;
  }
  empty() {
    this.children = [];
    this.text = "";
  }
  createEl(tag, opts) {
    const el = new FakeEl(tag);
    if (opts && opts.text) el.text = opts.text;
    if (opts && opts.cls) el.cls = opts.cls;
    this.children.push(el);
    return el;
  }
  createDiv(opts) {
    return this.createEl("div", opts);
  }
  setAttr(name, value) {
    this.attrs[name] = value;
  }
  setText(text) {
    this.text = text;
  }
  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }
  click() {
    for (const fn of this.listeners.click || []) fn({});
  }
  focus() {}
  select() {}
  get value() {
    return this._value === undefined ? "" : this._value;
  }
  set value(v) {
    this._value = String(v);
  }
  find(predicate) {
    for (const child of this.children) {
      if (predicate(child)) return child;
      const deep = child.find(predicate);
      if (deep) return deep;
    }
    return null;
  }
  allText() {
    return [this.text, ...this.children.map((c) => c.allText())].join(" ");
  }
}

class Component {
  constructor() {
    this._intervals = [];
    this._domEvents = [];
    this._events = [];
  }
  registerEvent(ref) {
    this._events.push(ref);
  }
  registerInterval(id) {
    this._intervals.push(id);
    return id;
  }
  registerDomEvent(el, type, callback, options) {
    el.addEventListener(type, callback, options);
    this._domEvents.push({ el, type, callback, options });
  }
}

class Plugin extends Component {
  constructor(app, manifest) {
    super();
    this.app = app;
    this.manifest = manifest;
    this._views = {};
    this._extensions = {};
  }
  async loadData() {
    return this.app.__pluginData ? this.app.__pluginData[this.manifest.id] : undefined;
  }
  async saveData(data) {
    this.app.__pluginData = this.app.__pluginData || {};
    this.app.__pluginData[this.manifest.id] = data;
  }
  addStatusBarItem() {
    return new FakeEl("div");
  }
  addRibbonIcon() {
    return new FakeEl("div");
  }
  addCommand(cmd) {
    (this._commands = this._commands || []).push(cmd);
  }
  addSettingTab() {}
  registerObsidianProtocolHandler() {}
  registerView(type, factory) {
    this._views[type] = factory;
  }
  registerExtensions(exts, type) {
    const registry = (this.app.__extensions = this.app.__extensions || {});
    for (const ext of exts) {
      if (registry[ext]) throw new Error(`Attempting to register an existing file extension "${ext}"`);
      registry[ext] = type;
    }
    for (const ext of exts) this._extensions[ext] = type;
  }
  // Imite le déchargement d'Obsidian : onunload, puis nettoyage des enregistrements.
  async unload() {
    const res = this.onunload && this.onunload();
    for (const id of this._intervals) clearInterval(id);
    this._intervals = [];
    for (const d of this._domEvents) d.el.removeEventListener(d.type, d.callback, d.options);
    this._domEvents = [];
    for (const ref of this._events) ref.off();
    this._events = [];
    const registry = this.app.__extensions || {};
    for (const ext of Object.keys(this._extensions)) delete registry[ext];
    return res;
  }
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
  }
}
class Modal {
  constructor(app) {
    this.app = app;
    this.contentEl = new FakeEl("div");
    this.titleEl = new FakeEl("div");
    this.isOpen = false;
  }
  open() {
    this.isOpen = true;
    if (this.onOpen) this.onOpen();
  }
  close() {
    this.isOpen = false;
    if (this.onClose) this.onClose();
  }
}
class Setting {
  constructor() {}
}
class ButtonComponent {}
class TextComponent {}

class Notice {
  constructor(message) {
    this.message = message;
    state.notices.push(String(message));
  }
}

class TAbstractFile {
  constructor(path) {
    this.path = path;
    const idx = path.lastIndexOf("/");
    this.name = idx === -1 ? path : path.slice(idx + 1);
  }
}
class TFile extends TAbstractFile {
  constructor(path) {
    super(path);
    const dot = this.name.lastIndexOf(".");
    this.basename = dot > 0 ? this.name.slice(0, dot) : this.name;
    this.extension = dot > 0 ? this.name.slice(dot + 1) : "";
  }
}
class TFolder extends TAbstractFile {}

class View extends Component {
  constructor(leaf) {
    super();
    this.leaf = leaf;
    this.app = leaf.app;
    this.containerEl = new FakeEl("div");
    this.contentEl = new FakeEl("div");
  }
}
class ItemView extends View {}
class FileView extends ItemView {
  constructor(leaf) {
    super(leaf);
    this.file = null;
  }
  async setState(state, result) {
    if (state && state.file) {
      const file = this.app.vault.getAbstractFileByPath(state.file);
      if (file instanceof TFile) {
        if (this.file) await this.onUnloadFile(this.file);
        this.file = file;
        await this.onLoadFile(file);
      }
    }
  }
  getState() {
    return this.file ? { file: this.file.path } : {};
  }
}
class MarkdownView extends FileView {}

class MenuItem {
  constructor() {
    this.title = "";
    this.icon = null;
    this.section = null;
    this.handler = null;
  }
  setTitle(t) {
    this.title = t;
    return this;
  }
  setIcon(i) {
    this.icon = i;
    return this;
  }
  setSection(s) {
    this.section = s;
    return this;
  }
  onClick(fn) {
    this.handler = fn;
    return this;
  }
  click() {
    if (this.handler) this.handler({});
  }
}
class Menu {
  constructor() {
    this.items = [];
  }
  addItem(cb) {
    const item = new MenuItem();
    cb(item);
    this.items.push(item);
    return this;
  }
  find(title) {
    return this.items.find((i) => i.title === title) || null;
  }
}

const Platform = { isDesktopApp: false, isMobile: false };

function setIcon() {}

module.exports = {
  __state: state,
  FakeEl,
  requestUrl,
  Component,
  Plugin,
  PluginSettingTab,
  Modal,
  Setting,
  ButtonComponent,
  TextComponent,
  Notice,
  TAbstractFile,
  TFile,
  TFolder,
  View,
  ItemView,
  FileView,
  MarkdownView,
  Menu,
  MenuItem,
  Platform,
  setIcon
};
