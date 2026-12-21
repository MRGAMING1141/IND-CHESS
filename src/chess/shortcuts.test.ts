import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHORTCUTS,
  eventToShortcutBinding,
  findShortcutConflict,
  formatShortcutLabel,
  isEditableTarget,
  matchesShortcut,
  normalizeShortcutBinding,
  resolvePlayShortcutAction,
  sanitizeShortcuts,
} from './shortcuts';

describe('keyboard shortcuts helpers', () => {
  it('normalizes modifiers and casing cleanly and rejects reserved/meta keys', () => {
    assert.equal(normalizeShortcutBinding('f'), 'f');
    assert.equal(normalizeShortcutBinding('shift+ctrl+r'), 'Ctrl+Shift+R');
    assert.equal(normalizeShortcutBinding('alt + spacebar'), 'Alt+Space');
    assert.equal(normalizeShortcutBinding('Escape'), '');
    assert.equal(normalizeShortcutBinding('Tab'), '');
    assert.equal(normalizeShortcutBinding('Meta+F'), '');
    assert.equal(normalizeShortcutBinding('Shift'), '');
    assert.equal(normalizeShortcutBinding(''), '');
  });

  it('sanitizes partial or corrupt stored maps while preserving unbound actions', () => {
    const sanitized = sanitizeShortcuts({
      flipBoard: 'b',
      undoMove: '',
      resignGame: 'Meta+Q',
      newGame: 'shift+x',
      invalidKey: 'z',
    });
    assert.equal(sanitized.flipBoard, 'b');
    assert.equal(sanitized.undoMove, '');
    assert.equal(sanitized.resignGame, DEFAULT_SHORTCUTS.resignGame);
    assert.equal(sanitized.newGame, 'Shift+X');
    assert.equal(sanitized.requestHint, DEFAULT_SHORTCUTS.requestHint);
  });

  it('converts keyboard events including Shift/Code variants and Space', () => {
    assert.equal(eventToShortcutBinding({ key: 'f', code: 'KeyF' }), 'f');
    assert.equal(eventToShortcutBinding({ key: 'R', code: 'KeyR', shiftKey: true }), 'Shift+R');
    assert.equal(eventToShortcutBinding({ key: ' ', code: 'Space' }), 'Space');
    assert.equal(eventToShortcutBinding({ key: 'ß', code: 'KeyS', altKey: true }), 'Alt+s');
    assert.equal(eventToShortcutBinding({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }), null);
    assert.equal(eventToShortcutBinding({ key: 'f', code: 'KeyF', metaKey: true }), null);
  });

  it('detects conflicts ignoring self and unbound entries', () => {
    assert.equal(findShortcutConflict(DEFAULT_SHORTCUTS, 'undoMove', 'f'), 'flipBoard');
    assert.equal(findShortcutConflict(DEFAULT_SHORTCUTS, 'flipBoard', 'f'), null);
    assert.equal(findShortcutConflict(DEFAULT_SHORTCUTS, 'undoMove', ''), null);
    assert.equal(findShortcutConflict(DEFAULT_SHORTCUTS, 'undoMove', 'k'), null);
  });

  it('matches shortcuts and resolves PlayPage actions safely', () => {
    assert.equal(matchesShortcut({ key: 'f', code: 'KeyF' }, 'f'), true);
    assert.equal(matchesShortcut({ key: 'F', code: 'KeyF', shiftKey: true }, 'f'), false);
    assert.equal(matchesShortcut({ key: 'R', code: 'KeyR', shiftKey: true }, 'Shift+R'), true);

    assert.equal(
      resolvePlayShortcutAction({ key: 'f', code: 'KeyF' }, DEFAULT_SHORTCUTS, true),
      'flipBoard',
    );
    assert.equal(
      resolvePlayShortcutAction({ key: 'f', code: 'KeyF', repeat: true }, DEFAULT_SHORTCUTS, true),
      null,
    );
    assert.equal(
      resolvePlayShortcutAction({ key: 'f', code: 'KeyF' }, DEFAULT_SHORTCUTS, false),
      null,
    );
    assert.equal(
      resolvePlayShortcutAction(
        { key: 'f', code: 'KeyF', target: { tagName: 'INPUT' } },
        DEFAULT_SHORTCUTS,
        true,
      ),
      null,
    );
    assert.equal(isEditableTarget({ tagName: 'textarea' }), true);
    assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
    assert.equal(isEditableTarget({ isContentEditable: true }), true);
    assert.equal(isEditableTarget({ tagName: 'DIV' }), false);
  });

  it('formats readable shortcut keycap labels', () => {
    assert.equal(formatShortcutLabel('f'), 'F');
    assert.equal(formatShortcutLabel('Shift+R'), 'Shift + R');
    assert.equal(formatShortcutLabel('ArrowLeft'), '←');
    assert.equal(formatShortcutLabel('Space'), 'Space');
    assert.equal(formatShortcutLabel(''), 'Unbound');
  });
});
