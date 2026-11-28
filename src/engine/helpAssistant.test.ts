import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHelpSystemInstruction,
  getContextualQuickPrompts,
  getHelpContextLabel,
  parseSseBuffer,
  sanitizeHelpContext,
} from './helpAssistant';

test('sanitizeHelpContext validates screens, clamps progress numbers, and trims mission fields', () => {
  const invalid = sanitizeHelpContext({ screen: 'hacked', trustScore: 999, completedMissions: -5 });
  assert.equal(invalid.screen, 'map');
  assert.equal(invalid.trustScore, 100);
  assert.equal(invalid.completedMissions, 0);

  const valid = sanitizeHelpContext({
    screen: 'mission',
    trustScore: 72.4,
    completedMissions: 3,
    totalMissions: 21,
    mission: {
      id: 'admin-4-the-rulebook',
      numberLabel: 'CR-04',
      title: 'The Rulebook',
      objectives: ['Build policy', 'Publish version'],
    },
  });
  assert.equal(valid.screen, 'mission');
  assert.equal(valid.trustScore, 72);
  assert.equal(valid.mission?.numberLabel, 'CR-04');
  assert.equal(valid.mission?.objectives?.length, 2);
});

test('getContextualQuickPrompts and buildHelpSystemInstruction adapt to mission and language', () => {
  const missionCtx = sanitizeHelpContext({
    screen: 'mission',
    trustScore: 64,
    completedMissions: 2,
    totalMissions: 21,
    mission: {
      id: 'admin-1-first-light',
      numberLabel: 'CR-01',
      title: 'First Light',
      objectives: ['Register CRM server'],
    },
  });

  const labelEn = getHelpContextLabel(missionCtx, 'en');
  assert.equal(labelEn, 'CR-01 · First Light');

  const promptsDe = getContextualQuickPrompts(missionCtx, 'de');
  assert.equal(promptsDe.length, 3);
  assert.ok(promptsDe[0].includes('CR-01'));

  const instruction = buildHelpSystemInstruction(missionCtx, 'en');
  assert.ok(instruction.includes('CR-01 - First Light'));
  assert.ok(instruction.includes('Register CRM server'));
  assert.ok(instruction.includes('2/21 missions completed'));
});

test('parseSseBuffer handles multi-frame chunks, split frames, and completion/error events', () => {
  const firstPart =
    'data: {"chunk":"Hello "}\n\ndata: {"chunk":"Gateway"}\n\ndata: {"chunk":" Acad';
  const step1 = parseSseBuffer(firstPart);
  assert.equal(step1.events.length, 2);
  assert.equal(step1.events[0].chunk, 'Hello ');
  assert.equal(step1.events[1].chunk, 'Gateway');
  assert.equal(step1.remainder, 'data: {"chunk":" Acad');

  const secondPart = `${step1.remainder}emy!"}\n\ndata: {"done":true,"model":"gemini-4-hydrogen"}\n\n`;
  const step2 = parseSseBuffer(secondPart);
  assert.equal(step2.events.length, 2);
  assert.equal(step2.events[0].chunk, ' Academy!');
  assert.equal(step2.events[1].done, true);
  assert.equal(step2.events[1].model, 'gemini-4-hydrogen');
  assert.equal(step2.remainder, '');
});
