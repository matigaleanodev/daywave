import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The identity lives in CSS, which jsdom does not lay out. These checks read the sources and pin
// the rules the design depends on; the visual result is covered by the browser captures.
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const launch = source('app/shared/launch-art.ts');
const sleeve = source('app/shared/record-sleeve.ts');
const vinyl = source('app/shared/vinyl-record.ts');
const tokens = source('tailwind.css');
const feature = source('app/shared/track-feature.scss');

test('the prelaunch record stops before 5 seconds and never loops (WCAG 2.2.2)', () => {
  const turn = /turn (\d+)ms (\d+)ms ease-out forwards/.exec(launch);
  assert.ok(turn);
  assert.ok(Number(turn[1]) + Number(turn[2]) <= 4450);
  assert.ok(!launch.includes('infinite'));
});

test('every motion of the sleeve and the prelaunch is behind prefers-reduced-motion', () => {
  for (const css of [launch, sleeve]) {
    const motion = css.indexOf('prefers-reduced-motion: no-preference');
    assert.ok(motion > 0);
    assert.doesNotMatch(css.slice(0, motion), /animation:|animation-name/);
  }
});

test('the edition record spins only while it is playing', () => {
  assert.match(sleeve, /animation: spin 1\.8s linear infinite paused/);
  assert.match(sleeve, /:host\(\.playing\) app-vinyl-record\s*\{\s*animation-play-state: running/);
  assert.equal(sleeve.match(/animation-play-state: running/g).length, 1);
});

test('the record label is marino with an ámbar ring', () => {
  assert.match(vinyl, /\.label \{\s*fill: var\(--brand-label\);\s*stroke: var\(--brand-ring\)/);
  assert.ok(tokens.includes('--brand-label: var(--marino)'));
  assert.ok(tokens.includes('--brand-ring: var(--ambar)'));
});

test('the palette is lino, marino and ámbar, with no violet left', () => {
  assert.ok(tokens.includes('--lino: #f3e8d5'));
  assert.ok(tokens.includes('--marino: #192a42'));
  assert.ok(tokens.includes('--ambar: #eca126'));
  assert.doesNotMatch(tokens, /violet|lilac|lila/i);
});

test('the title is the protagonist and long titles step down', () => {
  assert.match(tokens, /@utility edition-headline[\s\S]*?clamp\(3\.4rem, 15vw, 8\.75rem\)/);
  assert.match(feature, /h1\.mid-title\s*\{\s*font-size: clamp\(2\.9rem, 10\.5vw, 6\.5rem\)/);
  assert.match(feature, /h1\.long-title\s*\{\s*font-size: clamp\(2\.25rem, 6\.4vw, 4\.6rem\)/);
  assert.match(feature, /h1\.non-latin\s*\{\s*letter-spacing: 0/);
});

test('the reading column holds up to 64 characters', () => {
  assert.match(feature, /max-width: 64ch/);
});
