"use strict";
// Option « Ouvrir dans Google Drive » : appui long dans l'explorateur et menu des trois points.

const test = require("node:test");
const assert = require("node:assert/strict");
const { obsidian, internals: I, FakeDrive, createEnv, startNormally } = require("./helpers/env");
const { DOC, SHEET } = require("./helpers/fake-drive");

const TITLE = "Ouvrir dans Google Drive";

function buildDrive() {
  const d = new FakeDrive();
  const projets = d.addFolder("1 Projets", d.rootId);
  const ids = {
    projets: projets.id,
    note: d.addFile("note.md", projets.id, "# note").id,
    pdf: d.addFile("plan.pdf", d.rootId, "%PDF", { mimeType: "application/pdf" }).id,
    doc: d.addNative("test doc", d.rootId, DOC).id,
    sheet: d.addNative("test sheet", projets.id, SHEET).id
  };
  return { d, ids };
}

// Ouvre le menu d'un fichier comme Obsidian : même événement pour les deux endroits.
function openMenu(env, path, source) {
  const menu = new obsidian.Menu();
  const file = env.app.vault.getAbstractFileByPath(path);
  env.app.workspace.trigger("file-menu", menu, file, source, undefined);
  return menu;
}

function withOpenSpy(fn) {
  const opened = [];
  const orig = globalThis.open;
  globalThis.open = (url, target) => opened.push({ url, target });
  return Promise.resolve(fn(opened)).finally(() => {
    globalThis.open = orig;
  });
}

test("driveUrlForEntry", () => {
  assert.equal(I.driveUrlForEntry({ type: "file", driveId: "abc_D-1", mimeType: "text/markdown" }), "https://drive.google.com/file/d/abc_D-1/view");
  assert.equal(I.driveUrlForEntry({ type: "file", driveId: "G1", mimeType: DOC }), "https://docs.google.com/document/d/G1/edit");
  assert.equal(I.driveUrlForEntry({ type: "file", driveId: "S1", mimeType: SHEET }), "https://docs.google.com/spreadsheets/d/S1/edit");
  assert.equal(I.driveUrlForEntry({ type: "file", mimeType: "text/markdown" }), null, "pas encore dans Drive");
  assert.equal(I.driveUrlForEntry({ type: "folder", driveId: "F1" }), null);
  assert.equal(I.driveUrlForEntry({ type: "file", driveId: "../x?y" }), null, "id douteux refusé");
  assert.equal(I.driveUrlForEntry(undefined), null);
});

test("menu de l'explorateur et des trois points : ouvre le bon fichier dans Drive", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    await withOpenSpy((opened) => {
      for (const source of ["file-explorer-context-menu", "more-options"]) {
        opened.length = 0;
        const cases = [
          ["1 Projets/note.md", `https://drive.google.com/file/d/${ids.note}/view`],
          ["plan.pdf", `https://drive.google.com/file/d/${ids.pdf}/view`],
          ["test doc.gdoc", `https://docs.google.com/document/d/${ids.doc}/edit`],
          ["1 Projets/test sheet.gsheet", `https://docs.google.com/spreadsheets/d/${ids.sheet}/edit`]
        ];
        for (const [path, url] of cases) {
          const menu = openMenu(env, path, source);
          const item = menu.find(TITLE);
          assert.ok(item, `option absente pour ${path} (${source})`);
          assert.equal(item.icon, "external-link");
          assert.equal(menu.items.filter((i) => i.title === TITLE).length, 1, "une seule option");
          item.click();
          assert.deepEqual(opened.at(-1), { url, target: "_blank" });
        }
        assert.equal(opened.length, 4);
      }
    });
    assert.equal(d.writes().length, 0, "aucune écriture vers Drive");
  } finally {
    await env.dispose();
  }
});

test("menu : l'adresse suit un renommage ou un déplacement", async () => {
  const { d, ids } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    await env.app.vault.adapter.rename("1 Projets/note.md", "note déplacée.md");
    await withOpenSpy((opened) => {
      openMenu(env, "note déplacée.md", "more-options").find(TITLE).click();
      assert.equal(opened[0].url, `https://drive.google.com/file/d/${ids.note}/view`);
    });
  } finally {
    await env.dispose();
  }
});

test("menu : fichier pas encore envoyé dans Drive, avis et rien d'ouvert", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    await env.app.vault.adapter.write("brouillon.md", "nouveau");
    // L'envoi vers Drive est différé : l'entrée n'a pas encore d'id.
    assert.equal(env.entry("brouillon.md").driveId, undefined);
    obsidian.__state.notices = [];
    await withOpenSpy((opened) => {
      const item = openMenu(env, "brouillon.md", "file-explorer-context-menu").find(TITLE);
      assert.ok(item);
      item.click();
      assert.equal(opened.length, 0);
    });
    assert.ok(obsidian.__state.notices.some((n) => n.includes("pas encore dans Google Drive")));
    // Après l'envoi, l'option fonctionne.
    await env.dv.driveAdapter.flushAllPendingUploads();
    const id = env.entry("brouillon.md").driveId;
    assert.ok(id);
    await withOpenSpy((opened) => {
      openMenu(env, "brouillon.md", "more-options").find(TITLE).click();
      assert.equal(opened[0].url, `https://drive.google.com/file/d/${id}/view`);
    });
  } finally {
    await env.dispose();
  }
});

test("menu : pas d'option sur un dossier", async () => {
  const { d } = buildDrive();
  const env = await startNormally({ drive: d });
  try {
    assert.equal(openMenu(env, "1 Projets", "file-explorer-context-menu").find(TITLE), null);
  } finally {
    await env.dispose();
  }
});

test("menu : pas d'option sans Drive View branché, ni après désactivation du module", async () => {
  const { d } = buildDrive();
  const env = await createEnv({ drive: d, driveViewVersion: "0.2.0" });
  try {
    await env.loadModule();
    await env.app.workspace.triggerLayoutReady();
    assert.ok(env.app.vault.fileMap["1 Projets/note.md"]);
    assert.equal(openMenu(env, "1 Projets/note.md", "more-options").find(TITLE), null);
  } finally {
    await env.dispose();
  }

  const { d: d2 } = buildDrive();
  const env2 = await startNormally({ drive: d2 });
  try {
    assert.ok(openMenu(env2, "1 Projets/note.md", "more-options").find(TITLE));
    await env2.unloadModule();
    assert.equal(openMenu(env2, "1 Projets/note.md", "more-options").find(TITLE), null);
    assert.equal((env2.app.workspace.handlers["file-menu"] || []).length, 0, "écouteur retiré");
  } finally {
    await env2.dispose();
  }
});
