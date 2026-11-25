"use strict";
// Cas 3 à 8 du plan de test : vrai Drive View 0.1.1 + module, sur un faux Drive.

const test = require("node:test");
const assert = require("node:assert/strict");
const { obsidian, DV, internals: I, FakeDrive, createEnv, startNormally, sleep } = require("./helpers/env");
const { FOLDER, DOC, SHEET, SLIDES, SITE, SHORTCUT, UPLOAD } = require("./helpers/fake-drive");

function buildDrive() {
  const d = new FakeDrive();
  const projets = d.addFolder("1 Projets", d.rootId);
  d.addFolder(".obsidian", d.rootId);
  d.addFile("note.md", projets.id, "# note");
  d.addFile("README.md", d.rootId, "bonjour");
  const ids = {
    projets: projets.id,
    doc: d.addNative("test doc", d.rootId, DOC).id,
    sheet: d.addNative("test sheet", projets.id, SHEET).id,
    slides: d.addNative("deck", d.rootId, SLIDES).id,
    site: d.addNative("site", d.rootId, SITE).id,
    shortcut: d.addNative("raccourci", d.rootId, SHORTCUT).id,
    notesOld: d.addNative("Notes", d.rootId, DOC, { createdTime: "2025-01-01T00:00:00Z" }).id,
    notesNew: d.addNative("Notes", d.rootId, DOC, { createdTime: "2025-06-01T00:00:00Z" }).id,
    slash: d.addNative("a/b", d.rootId, DOC).id
  };
  return { d, ids };
}

function nativeMediaReads(drive) {
  return drive.mediaReads().filter((r) => {
    const file = drive.files.get(r.fileId);
    return !file || file.mimeType.startsWith("application/vnd.google-apps.");
  });
}
function uploads(drive) {
  return drive.requests.filter((r) => r.url.startsWith(UPLOAD));
}

test("3. initialisation complète : Docs, Sheets, Slides, doublons, titre avec /, types ignorés", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const paths = env.paths();
    const dup = `Notes (${I.idFragment(ids.notesNew)}).gdoc`;
    for (const p of ["test doc.gdoc", "1 Projets/test sheet.gsheet", "deck.gslides", "Notes.gdoc", dup, "a-b.gdoc", "1 Projets/note.md", "README.md"]) {
      assert.ok(paths.includes(p), `${p} manquant dans ${paths.join(", ")}`);
      assert.ok(env.app.vault.fileMap[p], `${p} absent de l'explorateur`);
    }
    assert.equal(env.entry("Notes.gdoc").driveId, ids.notesOld);
    assert.equal(env.entry(dup).driveId, ids.notesNew);
    assert.ok(!paths.some((p) => p === "site" || p === "raccourci" || p.startsWith("site") || p.startsWith("raccourci")), "types non pris en charge ignorés");
    assert.equal(env.entry("a-b.gdoc").gflTitle, "a/b");

    const adapter = env.app.vault.adapter;
    const text = await adapter.read("test doc.gdoc");
    const data = JSON.parse(text);
    assert.equal(data.doc_id, ids.doc);
    assert.equal(data.url, `https://docs.google.com/document/d/${ids.doc}/edit`);
    const bin = await adapter.readBinary("1 Projets/test sheet.gsheet");
    assert.equal(JSON.parse(new TextDecoder().decode(bin)).mime_type, SHEET);
    assert.equal(nativeMediaReads(d).length, 0, "aucune requête alt=media sur un fichier Google");
    assert.equal(d.writes().length, 0, "aucune écriture vers Drive pendant l'initialisation");
    assert.equal(env.gfl.bridge.fetchCalls, 1);
  } finally {
    await env.dispose();
  }
});

test("3b. lecture directe par downloadBinary et downloadText : aucun appel à Drive", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    d.clearLog();
    const text = await env.dv.driveClient.downloadText(ids.slides);
    assert.equal(JSON.parse(text).mime_type, SLIDES);
    await env.dv.driveClient.downloadBinary(ids.doc);
    assert.equal(d.requests.length, 0);
    // Un fichier classique est toujours téléchargé normalement.
    const readme = [...d.files.values()].find((f) => f.name === "README.md");
    assert.equal(await env.dv.driveClient.downloadText(readme.id), "bonjour");
  } finally {
    await env.dispose();
  }
});

test("4. écriture sur une entrée Google refusée, rien n'est envoyé", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const adapter = env.app.vault.adapter;
    d.clearLog();
    await assert.rejects(adapter.write("test doc.gdoc", "écrasé"), /lien vers un fichier Google/);
    await assert.rejects(adapter.writeBinary("deck.gslides", new ArrayBuffer(3)), /lien vers un fichier Google/);
    await assert.rejects(adapter.append("test doc.gdoc", "plus"), /lien vers un fichier Google/);
    await assert.rejects(adapter.process("test doc.gdoc", (t) => t + "x"), /lien vers un fichier Google/);
    const entry = env.entry("test doc.gdoc");
    assert.equal(entry.dirty, false, "entrée non marquée modifiée");
    assert.equal(JSON.parse(await adapter.read("test doc.gdoc")).doc_id, ids.doc, "contenu servi inchangé");
    await env.dv.driveAdapter.flushAllPendingUploads();
    await sleep(300);
    assert.equal(uploads(d).length, 0);
    assert.equal(d.writes().length, 0);

    // Appel direct à uploadFile : refusé par id et par type.
    await assert.rejects(env.dv.driveClient.uploadFile({ fileId: ids.doc, name: "x", parentId: d.rootId, data: "x", mimeType: "text/plain" }), /envoi bloqué/);
    await assert.rejects(env.dv.driveClient.uploadFile({ name: "x", parentId: d.rootId, data: "x", mimeType: DOC }), /envoi bloqué/);
    // Même si la table en mémoire est vide, l'entrée du cache suffit à bloquer.
    env.gfl.bridge.nativeIds.clear();
    await assert.rejects(env.dv.driveClient.uploadFile({ fileId: ids.doc, name: "x", parentId: d.rootId, data: "x", mimeType: "text/plain" }), /envoi bloqué/);
    await assert.rejects(adapter.write("test doc.gdoc", "écrasé"), /lien vers un fichier Google/);
    assert.equal(JSON.parse(new TextDecoder().decode(await env.dv.driveClient.downloadBinary(ids.doc))).doc_id, ids.doc);
    assert.equal(uploads(d).length, 0);
    assert.equal(nativeMediaReads(d).length, 0);

    // Défense en profondeur : même une entrée Google marquée modifiée par erreur n'est pas envoyée.
    const forced = { ...env.entry("deck.gslides"), dirty: true };
    await env.dv.cache.setEntry(forced);
    await env.dv.cache.setBinaryContent("deck.gslides", new TextEncoder().encode("pirate").buffer);
    const origError = console.error;
    console.error = () => {};
    try {
      await env.dv.driveAdapter.flushAllPendingUploads();
    } finally {
      console.error = origError;
    }
    assert.equal(uploads(d).length, 0);

    // Copie refusée.
    await assert.rejects(adapter.copy("test doc.gdoc", "copie.gdoc"), /se duplique dans Google Drive/);
    assert.equal(env.entry("copie.gdoc"), undefined);

    // Un fichier classique est toujours envoyé.
    await adapter.write("README.md", "modifié");
    await env.dv.driveAdapter.flushAllPendingUploads();
    const readme = [...d.files.values()].find((f) => f.name === "README.md");
    assert.equal(new TextDecoder().decode(d.contents.get(readme.id)), "modifié");
    assert.equal(d.files.get(ids.doc).name, "test doc");
  } finally {
    await env.dispose();
  }
});

test("5. renommage et déplacement", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const adapter = env.app.vault.adapter;
    d.clearLog();

    // Renommage : PATCH avec le titre sans extension.
    await adapter.rename("test doc.gdoc", "Compte rendu.gdoc");
    let patches = d.requests.filter((r) => r.method === "PATCH" && r.fileId === ids.doc);
    assert.equal(patches.length, 1);
    assert.deepEqual(patches[0].json, { name: "Compte rendu" });
    assert.equal(d.files.get(ids.doc).name, "Compte rendu");
    assert.ok(env.entry("Compte rendu.gdoc"));
    assert.equal(env.entry("test doc.gdoc"), undefined);

    // Déplacement d'un titre contenant « / » : titre conservé.
    d.clearLog();
    await adapter.rename("a-b.gdoc", "1 Projets/a-b.gdoc");
    patches = d.requests.filter((r) => r.method === "PATCH" && r.fileId === ids.slash);
    assert.equal(patches.length, 1);
    assert.deepEqual(patches[0].json, { name: "a/b" });
    assert.match(patches[0].url, new RegExp(`addParents=${ids.projets}`));
    assert.equal(d.files.get(ids.slash).name, "a/b");
    assert.deepEqual(d.files.get(ids.slash).parents, [ids.projets]);

    // Déplacement d'un doublon : titre sans suffixe.
    const dup = `Notes (${I.idFragment(ids.notesNew)}).gdoc`;
    d.clearLog();
    await adapter.rename(dup, `1 Projets/${dup}`);
    assert.equal(d.files.get(ids.notesNew).name, "Notes");

    // Renommage sans extension refusé, cache inchangé, rien d'envoyé.
    d.clearLog();
    const before = env.paths();
    await assert.rejects(adapter.rename("deck.gslides", "deck"), /extension \.gslides/);
    await assert.rejects(adapter.rename("deck.gslides", "deck.md"), /extension \.gslides/);
    await assert.rejects(adapter.rename("deck.gslides", ".obsidian/deck.gslides"), /dossier de configuration/);
    assert.deepEqual(env.paths(), before);
    assert.equal(d.writes().length, 0);
    // Appel direct à moveOrRename sans extension : refusé aussi.
    await assert.rejects(env.dv.driveClient.moveOrRename(ids.slides, "deck", d.rootId, d.rootId), /renommage refusé/);
    assert.equal(d.writes().length, 0);
    assert.equal(d.files.get(ids.slides).name, "deck");

    // Après synchronisation, pas de doublon ni de retour en arrière.
    await env.dv.syncNow();
    const after = env.paths();
    assert.ok(after.includes("Compte rendu.gdoc"));
    assert.ok(after.includes("1 Projets/a-b.gdoc"));
    assert.ok(after.includes(`1 Projets/${dup}`));
    assert.ok(!after.includes("a-b.gdoc"));
    assert.equal(after.filter((p) => p.endsWith(".gdoc")).length, before.filter((p) => p.endsWith(".gdoc")).length);
    assert.equal(d.files.get(ids.slash).name, "a/b");

    // Dossier renommé avec un fichier Google dedans : le fichier suit, son titre ne change pas.
    await adapter.rename("1 Projets", "Projets");
    assert.ok(env.entry("Projets/test sheet.gsheet"));
    assert.equal(d.files.get(ids.sheet).name, "test sheet");
    await env.dv.syncNow();
    assert.ok(env.entry("Projets/test sheet.gsheet"));
  } finally {
    await env.dispose();
  }
});

test("6. suppression : mise à la corbeille, jamais de DELETE", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const adapter = env.app.vault.adapter;
    d.clearLog();
    await adapter.remove("test doc.gdoc");
    await adapter.remove("deck.gslides", false);
    await adapter.trashSystem("Notes.gdoc");
    await env.dv.driveClient.deleteFile(ids.sheet);
    const deletes = d.requests.filter((r) => r.method === "DELETE");
    assert.equal(deletes.length, 0);
    for (const id of [ids.doc, ids.slides, ids.notesOld, ids.sheet]) {
      const trash = d.requests.filter((r) => r.method === "PATCH" && r.fileId === id);
      assert.equal(trash.length, 1, `corbeille attendue pour ${id}`);
      assert.deepEqual(trash[0].json, { trashed: true });
      assert.equal(d.files.get(id).trashed, true);
    }
    assert.equal(env.entry("test doc.gdoc"), undefined);
    assert.equal(env.entry("deck.gslides"), undefined);
    // Les autres fichiers ne sont pas touchés.
    assert.equal(d.files.get(ids.notesNew).trashed, false);
    assert.equal(d.files.get(ids.slash).trashed, false);
  } finally {
    await env.dispose();
  }
});

test("7. changements à chaud", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    d.clearLog();
    // Création.
    const created = d.addNative("Nouveau", ids.projets, DOC);
    await env.dv.syncNow();
    let entry = env.entry("1 Projets/Nouveau.gdoc");
    assert.ok(entry, `création non vue : ${env.paths().join(", ")}`);
    assert.equal(entry.mimeType, DOC);
    assert.ok(env.app.vault.fileMap["1 Projets/Nouveau.gdoc"]);
    assert.equal(JSON.parse(await env.app.vault.adapter.read("1 Projets/Nouveau.gdoc")).doc_id, created.id);

    // Modification du contenu dans Google.
    d.remoteUpdate(created.id, {});
    await env.dv.syncNow();
    assert.ok(env.entry("1 Projets/Nouveau.gdoc"));
    assert.equal(env.paths().filter((p) => p.includes("Nouveau")).length, 1);

    // Renommage dans Google, y compris avec « / ».
    d.remoteUpdate(created.id, { name: "Bilan 2026/11" });
    await env.dv.syncNow();
    assert.equal(env.entry("1 Projets/Nouveau.gdoc"), undefined);
    assert.ok(env.entry("1 Projets/Bilan 2026-11.gdoc"));
    // Puis déplacement depuis Obsidian : le titre avec « / » est gardé.
    await env.app.vault.adapter.rename("1 Projets/Bilan 2026-11.gdoc", "Bilan 2026-11.gdoc");
    assert.equal(d.files.get(created.id).name, "Bilan 2026/11");

    // Mise à la corbeille dans Google.
    d.remoteTrash(created.id);
    await env.dv.syncNow();
    assert.ok(!env.paths().some((p) => p.includes("Bilan")));

    // Suppression définitive dans Google.
    d.remoteDelete(ids.slides);
    await env.dv.syncNow();
    assert.equal(env.entry("deck.gslides"), undefined);

    // Type non pris en charge : aucune entrée fantôme sans extension.
    const before = env.paths();
    d.addNative("Mon site", d.rootId, SITE);
    d.addNative("lien", d.rootId, SHORTCUT);
    await env.dv.syncNow();
    assert.deepEqual(env.paths(), before);

    // Dossier et document créés dans le même lot.
    const neuf = d.addFolder("Neuf", d.rootId);
    d.addNative("Dedans", neuf.id, SHEET);
    await env.dv.syncNow();
    assert.ok(env.entry("Neuf"));
    assert.ok(env.entry("Neuf/Dedans.gsheet"));

    // Doublon créé à chaud.
    const twin = d.addNative("test doc", d.rootId, DOC);
    await env.dv.syncNow();
    assert.equal(env.entry("test doc.gdoc").driveId, ids.doc);
    assert.equal(env.entry(`test doc (${I.idFragment(twin.id)}).gdoc`).driveId, twin.id);

    // Fichier Google créé hors du coffre : ignoré.
    const outside = d.addFolder("Ailleurs", "root");
    d.addNative("externe", outside.id, DOC);
    await env.dv.syncNow();
    assert.ok(!env.paths().some((p) => p.includes("externe")));

    assert.equal(nativeMediaReads(d).length, 0);
    assert.equal(uploads(d).length, 0);
  } finally {
    await env.dispose();
  }
});

test("8a. démarrage normal : branché avant la première liste, pas de rattrapage", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    assert.equal(env.gfl.bridge.fetchCalls, 1);
    assert.equal(await env.gfl.bridge.catchUpIfNeeded(env.dv, { pollMs: 5 }), false);
    assert.equal(env.gfl.bridge.fetchCalls, 1);
  } finally {
    await env.dispose();
  }
});

test("8b. Drive View pas prêt au chargement du module : branché à onLayoutReady", async () => {
  const { d } = buildDrive();
  const env = await createEnv({ drive: d });
  try {
    const dv = env.app.plugins.plugins["drive-view"];
    delete env.app.plugins.plugins["drive-view"];
    await env.loadModule();
    assert.equal(env.gfl.bridge.dv, null);
    env.app.plugins.plugins["drive-view"] = dv;
    await env.app.workspace.triggerLayoutReady();
    assert.equal(env.gfl.bridge.dv, dv);
    assert.equal(env.gfl.bridge.fetchCalls, 1);
    assert.ok(env.entry("test doc.gdoc"));
  } finally {
    await env.dispose();
  }
});

test("8c. branchement tardif : rattrapage exécuté une seule fois", async () => {
  const { d } = buildDrive();
  const env = await createEnv({ drive: d });
  try {
    await env.app.workspace.triggerLayoutReady();
    assert.equal(env.entry("test doc.gdoc"), undefined, "sans le module, pas de fichier Google");
    await env.loadModule();
    assert.equal(env.gfl.bridge.dv, env.dv);
    assert.equal(await env.gfl.bridge.catchUpIfNeeded(env.dv, { pollMs: 5 }), true);
    assert.ok(env.entry("test doc.gdoc"));
    assert.ok(env.app.vault.fileMap["test doc.gdoc"]);
    assert.equal(env.dv.isPolling, false);
    assert.equal(await env.gfl.bridge.catchUpIfNeeded(env.dv, { pollMs: 5 }), false);
    assert.equal(env.gfl.bridge.fetchCalls, 1);
  } finally {
    await env.dispose();
  }
});

test("8d. rattrapage : attend la fin d'une synchronisation en cours", async () => {
  const { d } = buildDrive();
  const env = await createEnv({ drive: d });
  try {
    await env.app.workspace.triggerLayoutReady();
    await env.loadModule();
    env.dv.isPolling = true;
    const pending = env.gfl.bridge.catchUpIfNeeded(env.dv, { pollMs: 5 });
    await sleep(40);
    assert.equal(env.gfl.bridge.fetchCalls, 0);
    env.dv.isPolling = false;
    assert.equal(await pending, true);
    assert.equal(env.gfl.bridge.fetchCalls, 1);
  } finally {
    await env.dispose();
  }
});

test("8e. désactivation : entrées Google retirées, méthodes d'origine rétablies", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const dv = env.dv;
    assert.ok(Object.prototype.hasOwnProperty.call(dv.driveClient, "fetchFullVaultTree"));
    d.clearLog();
    await env.unloadModule();
    assert.equal(d.writes().length, 0, "rien n'est supprimé dans Drive");
    assert.ok(!env.paths().some((p) => /\.g(doc|sheet|slides|form|draw)$/.test(p)));
    assert.equal(env.app.vault.fileMap["test doc.gdoc"], undefined);
    assert.ok(env.entry("README.md"));
    for (const name of ["fetchFullVaultTree", "listChanges", "downloadBinary", "downloadText", "uploadFile", "deleteFile", "moveOrRename"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(dv.driveClient, name), false, name);
      assert.equal(dv.driveClient[name], DV.DriveClient.prototype[name]);
    }
    for (const name of ["writeBinary", "rename", "copy"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(dv.driveAdapter, name), false, name);
      assert.equal(dv.driveAdapter[name], DV.GoogleDriveDataAdapter.prototype[name]);
    }
    assert.equal(Object.prototype.hasOwnProperty.call(dv, "connectAndMountDriveVault"), false);
    assert.equal(d.files.get(ids.doc).trashed, false);
    // Drive View fonctionne comme avant.
    await dv.connectAndMountDriveVault();
    assert.equal(env.entry("test doc.gdoc"), undefined);
    assert.ok(env.entry("1 Projets/note.md"));
    await env.app.vault.adapter.write("README.md", "après");
    await dv.driveAdapter.flushAllPendingUploads();
    assert.equal(d.writes().filter((r) => r.method === "DELETE").length, 0);
  } finally {
    await env.dispose();
  }
});

test("8f. réactivation après désactivation", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    await env.unloadModule();
    await env.loadModule();
    assert.equal(env.gfl.bridge.dv, env.dv);
    await env.gfl.bridge.catchUpIfNeeded(env.dv, { pollMs: 5 });
    assert.ok(env.entry("test doc.gdoc"));
  } finally {
    await env.dispose();
  }
});

test("8g. version de Drive View non prise en charge : aucun branchement", async () => {
  const { d } = buildDrive();
  const env = await createEnv({ drive: d, driveViewVersion: "0.2.0" });
  try {
    await env.loadModule();
    await env.app.workspace.triggerLayoutReady();
    assert.equal(env.gfl.bridge.dv, null);
    assert.equal(Object.prototype.hasOwnProperty.call(env.dv.driveClient, "fetchFullVaultTree"), false);
    assert.equal(env.entry("test doc.gdoc"), undefined);
    assert.ok(obsidian.__state.notices.some((n) => n.includes("0.2.0")));
    env.gfl.bridge.tryAttach();
    assert.equal(obsidian.__state.notices.filter((n) => n.includes("0.2.0")).length, 1, "avis affiché une seule fois");
  } finally {
    await env.dispose();
  }
});

test("8h. Drive View rechargé : le module se rebranche sur la nouvelle instance", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    const old = env.dv;
    const fresh = new DV.GoogleDriveVaultPlugin(env.app, old.manifest);
    await fresh.onload();
    // Laisse finir la connexion que la nouvelle instance lance à onLayoutReady.
    await sleep(30);
    env.app.plugins.plugins["drive-view"] = fresh;
    assert.equal(env.gfl.bridge.tryAttach(), true);
    assert.equal(env.gfl.bridge.dv, fresh);
    assert.equal(Object.prototype.hasOwnProperty.call(old.driveClient, "fetchFullVaultTree"), false);
    assert.ok(Object.prototype.hasOwnProperty.call(fresh.driveClient, "fetchFullVaultTree"));
    await fresh.onunload();
    for (const id of fresh._intervals) clearInterval(id);
    env.app.plugins.plugins["drive-view"] = old;
  } finally {
    await env.dispose();
  }
});

test("vue et clic : ouverture dans Google", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  const opened = [];
  const origOpen = globalThis.open;
  globalThis.open = (url) => opened.push(url);
  try {
    const url = `https://docs.google.com/document/d/${ids.doc}/edit`;
    // Clic dans l'explorateur.
    let prevented = false;
    const titleEl = { classList: { contains: () => false }, getAttribute: (n) => (n === "data-path" ? "test doc.gdoc" : null) };
    const evt = (el) => ({
      button: 0,
      target: { closest: (sel) => (sel === ".nav-file-title" ? el : null) },
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {}
    });
    env.gfl.onDocumentClick(evt(titleEl));
    assert.deepEqual(opened, [url]);
    assert.equal(prevented, true);
    // Clic sur une note : non intercepté.
    prevented = false;
    env.gfl.onDocumentClick(evt({ classList: { contains: () => false }, getAttribute: () => "README.md" }));
    assert.equal(prevented, false);
    assert.equal(opened.length, 1);
    // Clic avec Cmd : non intercepté.
    env.gfl.onDocumentClick({ ...evt(titleEl), metaKey: true });
    assert.equal(opened.length, 1);

    // Vue ouverte par un lien : ouverture automatique et bouton.
    const factory = env.gfl._views[I.VIEW_TYPE];
    const view = factory({ app: env.app });
    await view.setState({ file: "test doc.gdoc" }, {});
    assert.equal(opened.length, 2);
    assert.equal(opened[1], url);
    const button = view.contentEl.find((el) => el.tag === "button");
    assert.ok(button && button.text.includes("Google Docs"));
    button.click();
    assert.equal(opened.length, 3);
    assert.equal(view.getState().gflOpened, true);

    // Onglet restauré : pas d'ouverture automatique.
    const restored = factory({ app: env.app });
    await restored.setState({ file: "test doc.gdoc", gflOpened: true }, {});
    assert.equal(opened.length, 3);
    assert.ok(restored.contentEl.find((el) => el.tag === "button"));

    // Extensions enregistrées.
    for (const ext of ["gdoc", "gsheet", "gslides", "gform", "gdraw"]) assert.equal(env.app.__extensions[ext], I.VIEW_TYPE);
  } finally {
    globalThis.open = origOpen;
    await env.dispose();
  }
});
