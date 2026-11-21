//! The screens' host (`mods/react-runtime/host.js`): snapshots read again share every unchanged part with the last
//! read, so a memoised row of the source sees a session that did not change as the same object.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { stubHostModules, repo } from "./support.mjs";

stubHostModules();

test("a snapshot read again keeps the objects of the parts that did not change, list items matched by id", async () => {
  const { share } = await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/react-runtime/host.js")).href);
  const session = (id, state) => ({ id, title: `Session ${id}`, state, tags: ["a"] });
  const old = { hostId: "local", sessions: [session("s1", "idle"), session("s2", "idle"), session("s3", "working")] };
  assert.equal(share(old, structuredClone(old)), old, "an equal read is the same snapshot");
  // s3 moves to the front and s2 changes.
  const next = { hostId: "local", sessions: [session("s3", "working"), session("s1", "idle"), session("s2", "done")] };
  const shared = share(old, next);
  assert.notEqual(shared, old);
  assert.equal(shared.sessions[0], old.sessions[2], "a moved session that did not change is the same object");
  assert.equal(shared.sessions[1], old.sessions[0]);
  assert.notEqual(shared.sessions[2], old.sessions[1], "a changed session is a new object");
  assert.equal(shared.sessions[2].tags, old.sessions[1].tags, "with its unchanged parts shared");
  assert.deepEqual(shared, next, "and the value is the new read's");
  assert.deepEqual(share({ a: 1 }, { a: 1, b: undefined }), { a: 1, b: undefined }, "a key that appears is a change");
});

test("a review's diff files load their lines once, when read, and a snapshot never walks into them", async () => {
  const { share, LazyDiffFile } = await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/react-runtime/host.js")).href);
  let loads = 0;
  const file = new LazyDiffFile({ newPath: "a.ts", status: "modified", additions: 1, deletions: 0 }, () => { loads += 1; return [{ header: "@@", lines: [] }]; });
  const old = { diff: { files: [file] } };
  assert.equal(share(old, { diff: { files: [file] } }), old, "the same file is no change");
  assert.equal(loads, 0, "comparing snapshots reads no lines");
  const other = new LazyDiffFile({ newPath: "a.ts", status: "modified", additions: 1, deletions: 0 }, () => null);
  assert.equal(share(old, { diff: { files: [other] } }).diff.files[0], other, "another file object is a change, not compared part by part");
  assert.equal(file.hunks, file.hunks);
  assert.equal(loads, 1, "lines are read once");
  assert.deepEqual(other.hunks, [], "a diff that moved on reads as no lines");
});
