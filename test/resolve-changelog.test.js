const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const RESOLVER = path.join(__dirname, '..', 'scripts', 'resolve-changelog.js');

// Runs the resolver on a changelog; returns its exit status and the file
// content afterwards. Each run gets a fresh temp dir.
function run(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resolve-changelog-'));
  const file = path.join(dir, 'CHANGELOG.md');
  fs.writeFileSync(file, content);
  try {
    const r = spawnSync(process.execPath, [RESOLVER, file], { encoding: 'utf8' });
    return { status: r.status, out: fs.readFileSync(file, 'utf8') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// The conflict shape the sync workflow hits on every upstream release:
// the fork added Unreleased entries, upstream added a new release section.
const CONFLICTED = `# Changelog

All notable changes are documented here.

## [Unreleased]

<<<<<<< HEAD
### Added
- Fork feature entry.
=======
## [9.9.9] - 2026-12-23

### Added
- Upstream device support.
>>>>>>> upstream/main

## [2.1.2] - 2026-12-19

### Added
- Older entry.
`;

const RESOLVED = `# Changelog

All notable changes are documented here.

## [Unreleased]

### Added
- Fork feature entry.

## [9.9.9] - 2026-12-23

### Added
- Upstream device support.

## [2.1.2] - 2026-12-19

### Added
- Older entry.
`;

test('a fork-Unreleased vs new-release conflict resolves with Unreleased on top', () => {
  const { status, out } = run(CONFLICTED);
  assert.equal(status, 0);
  assert.equal(out, RESOLVED);
  assert.ok(!out.includes('<<<<<<<'));
  assert.ok(!out.includes('>>>>>>>'));
});

test('a diff3-style conflict with a base section resolves the same way', () => {
  const diff3 = CONFLICTED.replace('<<<<<<< HEAD\n### Added', '<<<<<<< HEAD\n### Added').replace(
    '- Fork feature entry.\n=======',
    '- Fork feature entry.\n||||||| parent\n### Added\n- Fork feature entry.\n======='
  );
  const { status, out } = run(diff3);
  assert.equal(status, 0);
  assert.equal(out, RESOLVED);
});

test('a conflict-free changelog is left alone', () => {
  const { status, out } = run(RESOLVED);
  assert.equal(status, 0);
  assert.equal(out, RESOLVED);
});

test('an upstream edit that is not a new release section is refused', () => {
  const refused = CONFLICTED.replace('## [9.9.9] - 2026-12-23\n\n### Added\n- Upstream device support.', '- Upstream reworded something.');
  const { status, out } = run(refused);
  assert.equal(status, 1);
  assert.equal(out, refused); // untouched, markers still there
});

test('a conflict below the release sections is refused', () => {
  const deep = `## [Unreleased]

### Added
- Fork feature entry.

## [2.1.2] - 2026-12-19

<<<<<<< HEAD
### Fixed
- Fork fix.
=======
### Fixed
- Upstream fix.

>>>>>>> upstream/main
`;
  const { status, out } = run(deep);
  assert.equal(status, 1);
  assert.equal(out, deep);
});

test('a changelog without an Unreleased section is refused', () => {
  const noUnreleased = `# Changelog

<<<<<<< HEAD
### Added
- Fork entry.
=======
## [9.9.9] - 2026-12-23

### Added
- Upstream device support.

>>>>>>> upstream/main
`;
  const { status } = run(noUnreleased);
  assert.equal(status, 1);
});