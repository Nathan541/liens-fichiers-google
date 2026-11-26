"use strict";
// Création d'un Google Docs, Sheets ou Slides depuis Obsidian.

const test = require("node:test");
const assert = require("node:assert/strict");
const { obsidian, internals: I, FakeDrive, startNormally, sleep } = require("./helpers/env");
const { DOC, SHEET, SLIDES, UPLOAD } = require("./helpers/fake-drive");

function buildDrive() {
  const d = new FakeDrive();
  const projets = d.addFolder("1 Projets", d.rootId);
  d.addFolder(".obsidian", d.rootId);
  d.addFile("note.md", projets.id, "# note");
  d.addNative("Compte rendu", projets.id, DOC);
  return { d, projets };
}

test("création : fichier vide dans Drive, au bon endroit, visible aussitôt", async () => {
  const { d, projets } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    d.clearLog();
    const r = await env.gfl.bridge.createNative(SHEET, "1 Projets", "Budget 2027");
    // Une seule requête : création des métadonnées, aucun contenu envoyé.
    assert.equal(d.requests.length, 1);
    assert.equal(d.requests[0].method, "POST");
    assert.ok(!d.requests[0].url.startsWith(UPLOAD));
    assert.deepEqual(JSON.parse(d.requests[0].body), { name: "Budget 2027", mimeType: SHEET, parents: [projets.id] });
    const created = d.files.get(r.id);
    assert.equal(created.mimeType, SHEET);
    assert.equal(created.name, "Budget 2027");
    assert.equal(r.path, "1 Projets/Budget 2027.gsheet");
    assert.equal(r.url, `https://docs.google.com/spreadsheets/d/${r.id}/edit`);
    assert.equal(r.label, "Google Sheets");
    const entry = env.entry(r.path);
    assert.equal(entry.driveId, r.id);
    assert.equal(entry.mimeType, SHEET);
    assert.ok(env.app.vault.fileMap[r.path], "visible dans l'explorateur sans attendre");
    // Lecture : le petit JSON, jamais le contenu.
    assert.equal(JSON.parse(await env.app.vault.adapter.read(r.path)).doc_id, r.id);
    assert.equal(d.mediaReads().length, 0);
    // La synchronisation suivante ne crée pas de doublon.
    await env.dv.syncNow();
    assert.equal(env.paths().filter((p) => p.includes("Budget 2027")).length, 1);
    // Les garde-fous s'appliquent au nouveau fichier.
    await assert.rejects(env.app.vault.adapter.write(r.path, "écrasé"), /lien vers un fichier Google/);
  } finally {
    await env.dispose();
  }
});

test("création : racine, titre vide, doublon de nom", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const a = await env.gfl.bridge.createNative(SLIDES, "", "  ");
    assert.equal(a.path, "Sans titre.gslides");
    assert.deepEqual(d.files.get(a.id).parents, [d.rootId]);
    const b = await env.gfl.bridge.createNative(DOC, "1 Projets", "Compte rendu");
    assert.equal(b.path, `1 Projets/Compte rendu (${I.idFragment(b.id)}).gdoc`, "le nom existant reçoit le suffixe");
    assert.ok(env.entry("1 Projets/Compte rendu.gdoc"), "le fichier existant n'est pas touché");
    const c = await env.gfl.bridge.createNative(DOC, "/", "Depuis la racine");
    assert.equal(c.path, "Depuis la racine.gdoc");
  } finally {
    await env.dispose();
  }
});

test("création : refus propres", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    d.clearLog();
    await assert.rejects(env.gfl.bridge.createNative(DOC, "Inconnu", "x"), /pas encore dans Google Drive/);
    await assert.rejects(env.gfl.bridge.createNative(DOC, ".obsidian", "x"), /dossier de configuration/);
    await assert.rejects(env.gfl.bridge.createNative("application/vnd.google-apps.form", "", "x"), /ne peut pas être créé/);
    assert.equal(d.writes().length, 0, "aucune requête envoyée");
  } finally {
    await env.dispose();
  }
});

test("menu d'un dossier : trois créations, fenêtre de titre", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  const opened = [];
  const origOpen = globalThis.open;
  globalThis.open = (url) => opened.push(url);
  try {
    const menu = new obsidian.Menu();
    env.app.workspace.trigger("file-menu", menu, env.app.vault.fileMap["1 Projets"], "file-explorer-context-menu");
    assert.deepEqual(menu.items.map((i) => i.title), ["Nouveau Google Docs", "Nouveau Google Sheets", "Nouveau Google Slides"]);
    assert.deepEqual(menu.items.map((i) => i.icon), ["file-text", "table", "presentation"]);

    // Clic sur « Nouveau Google Docs » : la fenêtre s'ouvre, on saisit le titre et on valide.
    const origCreate = obsidian.Modal.prototype.open;
    let modal = null;
    obsidian.Modal.prototype.open = function () {
      modal = this;
      return origCreate.call(this);
    };
    menu.items[0].click();
    obsidian.Modal.prototype.open = origCreate;
    assert.ok(modal && modal.isOpen);
    assert.equal(modal.titleEl.text, "Nouveau Google Docs");
    const input = modal.contentEl.find((el) => el.tag === "input");
    assert.equal(input.value, "Sans titre");
    input.value = "Idées atelier";
    modal.contentEl.find((el) => el.tag === "button" && el.text === "Créer").click();
    await sleep(50);
    assert.ok(env.entry("1 Projets/Idées atelier.gdoc"));
    assert.equal(opened.length, 1, "ouverture dans Google sur ordinateur");
    assert.match(opened[0], /^https:\/\/docs\.google\.com\/document\/d\/.+\/edit$/);
    assert.equal(modal.isOpen, false);

    // Sur un fichier, pas d'option de création.
    const fileMenu = new obsidian.Menu();
    env.app.workspace.trigger("file-menu", fileMenu, env.app.vault.fileMap["1 Projets/note.md"], "more-options");
    assert.ok(!fileMenu.items.some((i) => i.title.startsWith("Nouveau")));
    // Dossier de configuration : rien.
    const cfg = new obsidian.Menu();
    env.app.workspace.trigger("file-menu", cfg, new obsidian.TFolder(".obsidian"), "file-explorer-context-menu");
    assert.equal(cfg.items.length, 0);
  } finally {
    globalThis.open = origOpen;
    await env.dispose();
  }
});

test("fenêtre sur mobile : bouton d'ouverture au lieu de l'ouverture automatique", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  const opened = [];
  const origOpen = globalThis.open;
  globalThis.open = (url) => opened.push(url);
  obsidian.Platform.isMobile = true;
  try {
    const modal = env.gfl.openCreateModal(SLIDES, "1 Projets");
    modal.contentEl.find((el) => el.tag === "button" && el.text === "Créer").click();
    await sleep(50);
    assert.equal(opened.length, 0, "pas d'ouverture hors d'un toucher");
    const openBtn = modal.contentEl.find((el) => el.tag === "button" && el.text === "Ouvrir dans Google Slides");
    assert.ok(openBtn);
    openBtn.click();
    assert.equal(opened.length, 1);
    assert.equal(modal.isOpen, false);
  } finally {
    obsidian.Platform.isMobile = false;
    globalThis.open = origOpen;
    await env.dispose();
  }
});

test("commandes de création", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const names = (env.gfl._commands || []).map((c) => c.name);
    assert.deepEqual(names, ["Nouveau Google Docs", "Nouveau Google Sheets", "Nouveau Google Slides"]);
  } finally {
    await env.dispose();
  }
});
