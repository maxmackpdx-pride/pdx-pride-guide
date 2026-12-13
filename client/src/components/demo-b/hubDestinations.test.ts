import assert from "node:assert/strict";
import test from "node:test";
import { getTuckerHostedArchiveRows } from "@shared/tuckerHostedArchive";
import { assignmentTool, profileEventHref, workAssignment } from "./hubDestinations";

test("only current assignments open tools, with door-only access for non-editors", () => {
  const events = [
    {id: 17, canManageList: false, canManageTeam: false},
    {id: 21, canManageList: true, canManageTeam: false},
    {id: 24, canManageList: false, canManageTeam: true},
  ];
  assert.equal(workAssignment(events, null), events[0]);
  assert.equal(assignmentTool(workAssignment(events, "17")!), "door");
  assert.equal(assignmentTool(workAssignment(events, "21")!), "team");
  assert.equal(assignmentTool(workAssignment(events, "24")!), "team");
  for (const invalid of ["", "999", "2.1e1", "bad"]) assert.equal(workAssignment(events, invalid), undefined);
});

test("hosted event links preserve the exact signed archive ID and do not redirect to a profile", () => {
  const archive = getTuckerHostedArchiveRows()[0];
  assert.ok(archive.id < 0);
  const events = [archive, {id: -archive.id, title:"Live"}];
  assert.ok(profileEventHref(events, archive.id)?.startsWith("/events/"+archive.id+"/"));
  assert.equal(profileEventHref(events, -archive.id), "/events/"+(-archive.id)+"/live");
  assert.equal(profileEventHref(events, 0), undefined);
});
