"use strict";
// Cas 1 et 2 du plan de test : fonctions pures et non-régression de la liste des fichiers.

const test = require("node:test");
const assert = require("node:assert/strict");
const { internals, DV, FakeDrive } = require("./helpers/env");
const { FOLDER, DOC, SHEET, SLIDES, FORM, DRAWING, SITE, SHORTCUT } = require("./helpers/fake-drive");

const I = internals;

test("noms : extensions par type", () => {
  assert.equal(I.plainVaultName("Budget", "gsheet"), "Budget.gsheet");
  assert.equal(I.nativeInfo(DOC).ext, "gdoc");
  assert.equal(I.nativeInfo(SHEET).ext, "gsheet");
  assert.equal(I.nativeInfo(SLIDES).ext, "gslides");
  assert.equal(I.nativeInfo(FORM).ext, "gform");
  assert.equal(I.nativeInfo(DRAWING).ext, "gdraw");
  assert.equal(I.nativeInfo(SITE), null);
  assert.equal(I.nativeInfo(SHORTCUT), null);
  assert.equal(I.nativeInfo(FOLDER), null);
  assert.equal(I.isNativeMime(FOLDER), false);
  assert.equal(I.isNativeMime(SITE), true);
  assert.equal(I.isNativeMime("text/markdown"), false);
  assert.equal(I.isNativeMime(undefined), false);
});

test("nettoyage des titres", () => {
  assert.equal(I.sanitizeTitle("a/b\\c"), "a-b-c");
  assert.equal(I.sanitizeTitle("  Notes  "), "Notes");
  assert.equal(I.sanitizeTitle(""), "Sans titre");
  assert.equal(I.sanitizeTitle(null), "Sans titre");
  assert.equal(I.sanitizeTitle("ligne1\nligne2"), "ligne1 ligne2");
  assert.equal(I.plainVaultName("2026/11 compte rendu", "gdoc"), "2026-11 compte rendu.gdoc");
});

test("doublons : 6 premiers caractères de l'id", () => {
  assert.equal(I.disambiguatedVaultName("Notes", "gdoc", "1AbC-dEf_GhIjK"), "Notes (1AbCdE).gdoc");
  assert.equal(I.idFragment(""), "x");
});

test("resolveDriveTitle", () => {
  // Déplacement sans changement de nom : le titre d'origine revient tel quel, même avec « / ».
  assert.equal(I.resolveDriveTitle("a-b.gdoc", "gdoc", "ID1234", ["a/b"]), "a/b");
  // Nom avec suffixe de doublon inchangé.
  assert.equal(I.resolveDriveTitle("Notes (ID1234).gdoc", "gdoc", "ID1234", ["Notes"]), "Notes");
  // Vrai renommage.
  assert.equal(I.resolveDriveTitle("Nouveau.gdoc", "gdoc", "ID1234", ["Ancien"]), "Nouveau");
  // Renommage qui garde le suffixe de doublon : le suffixe est retiré.
  assert.equal(I.resolveDriveTitle("Nouveau (ID1234).gdoc", "gdoc", "ID1234", ["Ancien"]), "Nouveau");
  // Titre inconnu.
  assert.equal(I.resolveDriveTitle("X.gsheet", "gsheet", "ID", [undefined, null]), "X");
});

test("hasNativeExtension", () => {
  assert.equal(I.hasNativeExtension("a.gdoc", "gdoc"), true);
  assert.equal(I.hasNativeExtension(".gdoc", "gdoc"), false);
  assert.equal(I.hasNativeExtension("a.md", "gdoc"), false);
  assert.equal(I.hasNativeExtension("a", "gdoc"), false);
});

test("urlFromStub et adresses", () => {
  const stub = I.stubText("abc_DEF-1", DOC);
  const data = JSON.parse(stub);
  assert.equal(data.doc_id, "abc_DEF-1");
  assert.equal(data.mime_type, DOC);
  assert.equal(data.url, "https://docs.google.com/document/d/abc_DEF-1/edit");
  assert.equal(I.urlFromStub(stub, "gdoc"), data.url);
  assert.equal(I.urlForNative(SHEET, "X1"), "https://docs.google.com/spreadsheets/d/X1/edit");
  assert.equal(I.urlForNative(SLIDES, "X1"), "https://docs.google.com/presentation/d/X1/edit");
  // Fichier .gdoc de Google Drive pour ordinateur (doc_id sans url).
  assert.equal(I.urlFromStub('{"doc_id":"Z9"}', "gdoc"), "https://docs.google.com/document/d/Z9/edit");
  // Adresse hors de Google refusée, id douteux refusé, JSON invalide.
  assert.equal(I.urlFromStub('{"url":"https://evil.example/x"}', "gdoc"), null);
  assert.equal(I.urlFromStub('{"url":"javascript:alert(1)"}', "gdoc"), null);
  assert.equal(I.urlFromStub('{"doc_id":"../x"}', "gdoc"), null);
  assert.equal(I.urlFromStub("pas du json", "gdoc"), null);
  assert.equal(I.urlFromStub('{"doc_id":"Z9"}', "md"), null);
  assert.equal(I.isAllowedGoogleUrl("https://docs.google.com.evil.com/"), false);
  assert.equal(I.isAllowedGoogleUrl("https://drive.google.com/file/d/x"), true);
  assert.equal(I.stubSize("abc", DOC), new TextEncoder().encode(I.stubText("abc", DOC)).byteLength);
  assert.equal(new TextDecoder().decode(I.stubBuffer("abc", DOC)), I.stubText("abc", DOC));
});

function makeTree() {
  const d = new FakeDrive();
  const projets = d.addFolder("1 Projets", d.rootId);
  const sous = d.addFolder("Sous", projets.id);
  d.addFolder(".obsidian", d.rootId);
  d.addFile("README.md", d.rootId, "# hello");
  d.addFile("note.md", projets.id, "texte");
  d.addFile("image.png", sous.id, "PNG", { mimeType: "image/png" });
  d.addNative("test doc", d.rootId, DOC);
  d.addNative("test sheet", projets.id, SHEET);
  d.addNative("site", d.rootId, SITE);
  d.addNative("raccourci", d.rootId, SHORTCUT);
  return d;
}

async function treeWith(drive, fn) {
  const { obsidian } = require("./helpers/env");
  obsidian.__state.requestHandler = (p) => drive.handle(p);
  const client = new DV.DriveClient({ getValidAccessToken: async () => "t" });
  return fn(client);
}

test("non-régression : mêmes entrées que fetchFullVaultTree pour fichiers et dossiers", async () => {
  const drive = makeTree();
  await treeWith(drive, async (client) => {
    const original = await client.fetchFullVaultTree(drive.rootId);
    const { entries } = await I.buildVaultTree((ids) => client.listChildrenForParents(ids), drive.rootId, ".obsidian");
    const ours = entries.filter((e) => !I.isNativeMime(e.mimeType));
    assert.deepEqual(ours, original);
    assert.ok(original.length >= 6);
  });
});

test("non-régression : dossier sans fichier Google, résultat strictement identique", async () => {
  const d = new FakeDrive();
  const a = d.addFolder("A", d.rootId);
  d.addFile("x.md", a.id, "x");
  d.addFile("y.pdf", d.rootId, "%PDF", { mimeType: "application/pdf" });
  await treeWith(d, async (client) => {
    const original = await client.fetchFullVaultTree(d.rootId);
    const { entries, natives } = await I.buildVaultTree((ids) => client.listChildrenForParents(ids), d.rootId, ".obsidian");
    assert.deepEqual(entries, original);
    assert.equal(natives.size, 0);
  });
});

test("buildVaultTree : fichiers Google, doublons, titre avec /, types ignorés, .obsidian ignoré", async () => {
  const d = new FakeDrive();
  const cfg = d.addFolder(".obsidian", d.rootId);
  d.addNative("caché", cfg.id, DOC);
  const recent = d.addNative("Notes", d.rootId, DOC, { createdTime: "2026-03-01T00:00:00Z" });
  const ancien = d.addNative("Notes", d.rootId, DOC, { createdTime: "2026-02-01T00:00:00Z" });
  d.addNative("2026/11 bilan", d.rootId, DOC);
  d.addNative("Chiffres", d.rootId, SHEET);
  d.addNative("Deck", d.rootId, SLIDES);
  d.addNative("site", d.rootId, SITE);
  d.addFile("Conflit.gdoc", d.rootId, "{}", { mimeType: "application/json" });
  const conflit = d.addNative("Conflit", d.rootId, DOC);
  await treeWith(d, async (client) => {
    const { entries, natives } = await I.buildVaultTree((ids) => client.listChildrenForParents(ids), d.rootId, ".obsidian");
    const paths = entries.map((e) => e.path).sort();
    assert.deepEqual(paths, [
      ".obsidian",
      "2026-11 bilan.gdoc",
      "Chiffres.gsheet",
      `Conflit (${I.idFragment(conflit.id)}).gdoc`,
      "Conflit.gdoc",
      "Deck.gslides",
      "Notes.gdoc",
      `Notes (${I.idFragment(recent.id)}).gdoc`
    ].sort());
    const plain = entries.find((e) => e.path === "Notes.gdoc");
    assert.equal(plain.driveId, ancien.id, "le plus ancien garde le nom simple");
    const slash = entries.find((e) => e.path === "2026-11 bilan.gdoc");
    assert.equal(slash.gflTitle, "2026/11 bilan");
    assert.equal(slash.size, I.stubSize(slash.driveId, DOC));
    assert.equal(slash.md5Checksum, undefined);
    assert.equal(natives.get(slash.driveId).title, "2026/11 bilan");
    assert.equal(natives.size, 6);
  });
});

test("transformChanges", () => {
  const entries = [
    { path: "Dossier", type: "folder", driveId: "FOLD" },
    { path: "Ancien.gdoc", type: "file", driveId: "G1", mimeType: DOC },
    { path: "Pris.gdoc", type: "file", driveId: "G2", mimeType: DOC },
    { path: "note.md", type: "file", driveId: "F1", mimeType: "text/markdown" }
  ];
  const ctx = { rootFolderId: "ROOT", configDir: ".obsidian", entries };
  const file = (id, name, mimeType, parent, extra) => ({ fileId: id, removed: false, file: { id, name, mimeType, parents: [parent || "ROOT"], md5Checksum: "zz", ...extra } });
  const { changes, updates } = I.transformChanges(
    [
      file("G3", "Nouveau", DOC, "FOLD"),
      file("G1", "Renommé", DOC),
      file("G4", "Pris", DOC),
      file("S1", "site", SITE),
      file("G2", "Pris", SITE),
      { fileId: "G9", removed: true },
      file("G5", "Corbeille", DOC, "ROOT", { trashed: true }),
      file("F2", "autre.md", "text/markdown"),
      file("GX", "Ailleurs", DOC, "INCONNU"),
      file("NF", "Neuf", FOLDER),
      file("G6", "Dedans", SHEET, "NF")
    ],
    ctx
  );
  const byId = (id) => changes.filter((c) => c.fileId === id);
  assert.equal(byId("G3")[0].file.name, "Nouveau.gdoc");
  assert.equal(byId("G3")[0].file.md5Checksum, undefined);
  assert.equal(byId("G3")[0].file.size, String(I.stubSize("G3", DOC)));
  assert.equal(byId("G1")[0].file.name, "Renommé.gdoc");
  // « Pris.gdoc » appartient à G2 quand G4 arrive : G4 reçoit le suffixe.
  assert.equal(byId("G4")[0].file.name, `Pris (${I.idFragment("G4")}).gdoc`);
  assert.equal(byId("S1").length, 0, "type non pris en charge écarté");
  assert.deepEqual(byId("G2"), [{ fileId: "G2", removed: true }], "type devenu non pris en charge : suppression");
  assert.deepEqual(byId("G9"), [{ fileId: "G9", removed: true }]);
  assert.equal(byId("G5")[0].file.trashed, true, "corbeille transmise telle quelle");
  assert.equal(byId("G5")[0].file.name, "Corbeille");
  assert.equal(byId("F2")[0].file.name, "autre.md");
  assert.equal(byId("GX")[0].file.name, "Ailleurs", "hors du coffre : transmis sans changement");
  assert.equal(byId("G6")[0].file.name, "Dedans.gsheet", "document créé dans un dossier du même lot");
  assert.deepEqual(updates.map((u) => u.id).sort(), ["G1", "G3", "G4", "G6"]);
  assert.equal(updates.find((u) => u.id === "G1").title, "Renommé");
});

test("transformChanges : fichier Google dans .obsidian écarté, nom avec suffixe conservé", () => {
  const entries = [
    { path: ".obsidian", type: "folder", driveId: "CFG" },
    { path: "Notes.gdoc", type: "file", driveId: "A", mimeType: DOC },
    { path: "Notes (Bxxxxx).gdoc", type: "file", driveId: "Bxxxxx", mimeType: DOC }
  ];
  const ctx = { rootFolderId: "ROOT", configDir: ".obsidian", entries };
  const { changes } = I.transformChanges(
    [
      { fileId: "C", file: { id: "C", name: "x", mimeType: DOC, parents: ["CFG"] } },
      // B est modifié : il garde son nom avec suffixe, même si A n'existait plus.
      { fileId: "Bxxxxx", file: { id: "Bxxxxx", name: "Notes", mimeType: DOC, parents: ["ROOT"] } }
    ],
    ctx
  );
  assert.equal(changes.filter((c) => c.fileId === "C").length, 0);
  assert.equal(changes.find((c) => c.fileId === "Bxxxxx").file.name, "Notes (Bxxxxx).gdoc");
});

test("inspectDriveView : version et méthodes", () => {
  assert.equal(I.inspectDriveView({}), "pending");
  const ok = {
    manifest: { version: "0.1.2" },
    driveClient: {},
    driveAdapter: {},
    cache: {},
    mounter: {},
    oauth: {}
  };
  assert.equal(I.inspectDriveView(ok), "version:0.1.2");
  ok.manifest.version = "0.1.1";
  assert.match(I.inspectDriveView(ok), /^missing:/);
});
