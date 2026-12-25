import assert from "node:assert/strict";
import test from "node:test";
import { postStatus } from "./postStatus";

test("B12 separates published, private and unconfirmed post states", () => {
  for (const state of ["pending", "APPROVED", "not_known", undefined]) assert.equal(postStatus(state), undefined);
  assert.equal(postStatus("active"), "Live");
  assert.equal(postStatus("REJECTED"), "Needs attention");
  assert.equal(postStatus("Draft"), "Drafts");
  assert.equal(postStatus("scheduled"), "Scheduled");
  assert.equal(postStatus("sold"), "Archived");
});
