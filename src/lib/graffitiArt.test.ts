import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGraffitiComposition, GRAFFITI_PALETTE } from './graffitiArt.ts';

test('graffiti composition preserves exact slogan "Notepad on Steroids" with strict 3-color palette', () => {
  const comp = buildGraffitiComposition();
  const lettersJoined = comp.letters.map((l) => l.char).join('');
  assert.equal(lettersJoined, 'NotepadonSteroids');

  const allowedColors = new Set<string>([
    GRAFFITI_PALETTE.main,
    GRAFFITI_PALETTE.accent,
    GRAFFITI_PALETTE.shadow,
  ]);
  assert.equal(allowedColors.size, 3, 'Palette must contain exactly 3 distinct colors');

  // Verify every particle, splatter, speck, cloud, and drip strictly stays within the 3-color palette
  const observedColors = new Set<string>();
  for (const cloud of comp.undercoatClouds) {
    assert.ok(allowedColors.has(cloud.color), `Unexpected cloud color: ${cloud.color}`);
    observedColors.add(cloud.color);
  }
  for (const letter of comp.letters) {
    for (const speck of letter.edgeMist) {
      assert.ok(allowedColors.has(speck.color), `Unexpected edgeMist color: ${speck.color}`);
      observedColors.add(speck.color);
    }
    for (const splat of letter.splatters) {
      assert.ok(allowedColors.has(splat.color), `Unexpected splatter color: ${splat.color}`);
      observedColors.add(splat.color);
    }
    for (const fleck of letter.innerSpecks) {
      assert.ok(allowedColors.has(fleck.color), `Unexpected innerSpeck color: ${fleck.color}`);
      observedColors.add(fleck.color);
    }
    for (const drip of letter.drips) {
      assert.ok(allowedColors.has(drip.color), `Unexpected drip color: ${drip.color}`);
      observedColors.add(drip.color);
    }
  }
  for (const sp of comp.swooshSplatters) {
    assert.ok(allowedColors.has(sp.color), `Unexpected swoosh splatter color: ${sp.color}`);
    observedColors.add(sp.color);
  }

  assert.equal(observedColors.size, 3, 'All 3 colors (main, neon accent, shadow) must be actively used');
});

test('graffiti composition coordinates, stroke overlaps, and synchronized timeline are valid', () => {
  const comp = buildGraffitiComposition();

  assert.ok(comp.letters[0].startTime <= 0.05, 'First graffiti stroke starts alongside logo ignition');
  assert.ok(comp.swooshEnd <= 1.0, 'Final graffiti detail finishes within shared timeline');

  let totalOverlaps = 0;
  for (const letter of comp.letters) {
    assert.ok(letter.polylines.length >= 1, `Letter ${letter.char} must have vector strokes`);
    assert.ok(letter.edgeMist.length >= 20, `Letter ${letter.char} must have textured aerosol edge mist`);
    assert.ok(letter.bounds.minX >= 0 && letter.bounds.maxX <= comp.width, `Letter ${letter.char} fits horizontally`);
    assert.ok(letter.bounds.minY >= 0 && letter.bounds.maxY <= comp.height, `Letter ${letter.char} fits vertically`);
    totalOverlaps += letter.overlaps.length;
  }

  assert.ok(totalOverlaps >= 5, 'Multi-stroke letters must detect stroke overlaps for authentic paint darkening');
});
