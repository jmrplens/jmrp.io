/**
 * Unit tests for the page-date reminder (GEO audit #15): #763 changed only
 * strings of the projects pages and dated eight other URLs as revised.
 *
 * Run: node --test scripts/ci/warn-content-bump.test.mjs
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { changedKeys, needsMarker } from "./warn-content-bump.mjs";

const bundle = {
  nav: { home: "Home" },
  pages: {
    projects: { upstream: { heading: "Contributions" } },
    projectsContributions: { title: "Open source", kicker: "x" },
  },
};

/** The bundle with other strings for the projects pages. */
const edited = {
  ...bundle,
  pages: {
    projects: { upstream: { heading: "Contributions to others" } },
    projectsContributions: { title: "Open source", summary: "New" },
  },
};

const title = "feat(projects): open the contributions page with a summary";

test("changed, added and removed keys are listed by their full name", () => {
  assert.deepEqual(changedKeys(bundle, edited), [
    "pages.projects.upstream.heading",
    "pages.projectsContributions.kicker",
    "pages.projectsContributions.summary",
  ]);
  assert.deepEqual(changedKeys(bundle, structuredClone(bundle)), []);
});

test("only projects strings and no marker: reminds", () => {
  const keys = changedKeys(bundle, edited);
  assert.equal(needsMarker({ keys, title, body: "Text." }), true);
});

test("a string of any other page is a real revision of a dated page", () => {
  // /about/ prints pages.projects.hosted beside each hosted project.
  for (const key of ["nav.home", "pages.projects.hosted"]) {
    const keys = [...changedKeys(bundle, edited), key];
    assert.equal(needsMarker({ keys, title, body: "" }), false, key);
  }
  assert.equal(needsMarker({ keys: [], title, body: "" }), false);
});

test("a marker either way, or a type that dates nothing, is an answer", () => {
  const keys = ["pages.projectsContributions.title"];
  for (const body of [
    "Text.\n\nContent-Bump: skip",
    "Text.\r\n\r\ncontent-bump: force\r\n",
  ]) {
    assert.equal(needsMarker({ keys, title, body }), false, body);
  }
  for (const quiet of [`${title} [skip-bump]`, "chore(i18n): reword"]) {
    assert.equal(needsMarker({ keys, title: quiet, body: "" }), false, quiet);
  }
  // Mentioning the trailer in a sentence is not setting it.
  assert.equal(
    needsMarker({ keys, title, body: "No Content-Bump: skip here." }),
    true,
  );
});
