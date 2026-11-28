import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAT_PERSONAS,
  LIVE_VOICE_MODEL,
  VIDEO_GENERATION_MODEL,
  getPersonaById,
  isValidChatModel,
  isValidLiveVoice,
  isValidVideoAspectRatio,
  sanitizeChatHistory,
  validateImageUpload,
  validateVideoPrompt,
} from './aiStudioConfig';

test('chat personas cover all four required Gemini models', () => {
  const models = new Set(CHAT_PERSONAS.map((p) => p.model));
  assert.equal(models.has('gemini-4-carbon'), true);
  assert.equal(models.has('gemini-4-neon'), true);
  assert.equal(models.has('gemini-4-hydrogen'), true);
  assert.equal(models.has('gemini-3.1-flash-lite'), true);
  assert.equal(LIVE_VOICE_MODEL, 'gemini-3.8-live');
  assert.equal(VIDEO_GENERATION_MODEL, 'gemini-omni-1.2-flash');
});

test('validators accept valid inputs and reject deprecated or invalid inputs', () => {
  assert.equal(isValidChatModel('gemini-4-carbon'), true);
  assert.equal(isValidChatModel('gemini-1.5-pro'), false);
  assert.equal(isValidVideoAspectRatio('16:9'), true);
  assert.equal(isValidVideoAspectRatio('9:16'), true);
  assert.equal(isValidVideoAspectRatio('1:1'), false);
  assert.equal(isValidLiveVoice('Zephyr'), true);
  assert.equal(isValidLiveVoice('UnknownVoice'), false);
  assert.equal(getPersonaById('mara').model, 'gemini-4-carbon');
  assert.equal(getPersonaById('missing').id, 'kit');
});

test('sanitizeChatHistory filters malformed turns and keeps valid multi-turn history', () => {
  const cleaned = sanitizeChatHistory([
    { role: 'user', text: '  Hello  ' },
    { role: 'system', text: 'ignored' },
    { role: 'model', text: '' },
    { role: 'model', text: 'Welcome to Acme GmbH.' },
  ]);
  assert.deepEqual(cleaned, [
    { role: 'user', text: 'Hello' },
    { role: 'model', text: 'Welcome to Acme GmbH.' },
  ]);
});

test('video prompt and image upload validation enforce non-empty valid data', () => {
  assert.equal(validateVideoPrompt('').ok, false);
  assert.equal(validateVideoPrompt('A glowing security gateway vault').ok, true);
  assert.equal(validateImageUpload('image/gif', 'abc').ok, false);
  assert.equal(validateImageUpload('image/png', 'short').ok, false);
  assert.equal(
    validateImageUpload('image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ').ok,
    true
  );
});
