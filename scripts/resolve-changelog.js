#!/usr/bin/env node
'use strict';
// Auto-resolve CHANGELOG.md merge conflicts produced by syncing upstream.
//
// The sync workflow conflicts on every upstream release that adds a section
// at the top of the changelog: upstream adds "## [x.y.z]" while the fork has
// entries under "## [Unreleased]". The correct resolution keeps both — the
// fork's Unreleased content on top, the upstream release below it.
//
// Usage: node scripts/resolve-changelog.js <changelog-file>
// Exit 0: the file is conflict-free afterwards (resolved or never conflicted).
// Exit 1: a conflict does not match the known pattern; the file is left
//         untouched so the caller can fall back to the manual PR flow.
//
// A conflict is only resolved when ALL of these hold:
//   - the changelog has a "## [Unreleased]" heading,
//   - no other "## [...]" release heading sits between that heading and the
//     conflict (the conflict must be the Unreleased block itself),
//   - the upstream side of the conflict starts with a "## [...]" release
//     heading (upstream added a new release section).
// Anything else — including diff3 base sections, which are ignored — is a
// hard exit 1.

const fs = require('fs');

const file = process.argv[2];
if (!file) {
  console.error('usage: resolve-changelog.js <changelog-file>');
  process.exit(1);
}

const text = fs.readFileSync(file, 'utf8');
const lines = text.split('\n');

// No conflict markers: nothing to do.
if (!lines.some((l) => l.startsWith('<<<<<<<'))) process.exit(0);

const RELEASE_HEADING = /^## \[[^\]]+\]/;
const unreleasedAt = lines.findIndex((l) => l.trim() === '## [Unreleased]');

const out = [];
let i = 0;
for (;;) {
  const line = lines[i];
  if (line === undefined) break;
  if (!line.startsWith('<<<<<<<')) {
    out.push(line);
    i++;
    continue;
  }
  // Parse one conflict block: <<<<<<< ours [||||||| base] ======= theirs >>>>>>>
  const blockStart = i;
  i++;
  let mode = 'ours';
  const ours = [];
  const theirs = [];
  while (i < lines.length && !lines[i].startsWith('>>>>>>>')) {
    const l = lines[i];
    if (l.startsWith('|||||||')) mode = 'base'; // base content is ignored
    else if (l.trim() === '=======') mode = 'theirs';
    else if (mode === 'ours') ours.push(l);
    else if (mode === 'theirs') theirs.push(l);
    i++;
  }
  i++; // skip the >>>>>>> line

  let ok =
    unreleasedAt !== -1 &&
    blockStart > unreleasedAt &&
    theirs.length > 0 &&
    RELEASE_HEADING.test(theirs[0]);
  // Nothing but blank lines and the fork's own Unreleased subsections may
  // sit between the Unreleased heading and this conflict.
  if (ok) {
    for (let j = unreleasedAt + 1; j < blockStart; j++) {
      if (RELEASE_HEADING.test(lines[j])) { ok = false; break; }
    }
  }
  if (!ok) {
    console.error(
      'resolve-changelog: conflict does not match the Unreleased-vs-release ' +
      'pattern; leaving the file untouched'
    );
    process.exit(1);
  }

  // Keep both sides: the fork's Unreleased content, then the upstream release.
  out.push(...ours);
  if (ours.length > 0 && ours[ours.length - 1] !== '') out.push('');
  out.push(...theirs);
}

fs.writeFileSync(file, out.join('\n'));
console.log('resolve-changelog: resolved CHANGELOG.md conflict (Unreleased kept on top)');