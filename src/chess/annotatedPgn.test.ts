import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnnotatedPgn } from './annotatedPgn';
import { analyzeGamePgn, findTopLines } from './engine';

test('buildAnnotatedPgn exports valid headers, NAG glyphs, and best-move comments', () => {
  const pgn = '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#';
  const report = analyzeGamePgn(pgn, 3);
  const annotated = buildAnnotatedPgn(pgn, report.moves, {
    whiteName: 'Alice',
    blackName: 'Bob',
    result: '1-0',
    whiteAccuracy: report.whiteAccuracy,
    blackAccuracy: report.blackAccuracy,
  });

  assert.match(annotated, /\[White "Alice"\]/);
  assert.match(annotated, /\[Black "Bob"\]/);
  assert.match(annotated, /\[WhiteAccuracy "/);
  assert.match(annotated, /Nf6 \$4 \{/, 'Blunder 3...Nf6?? should carry $4 NAG glyph and comment');
  assert.match(annotated, /Best:/, 'Error comment should note the better move');
});

test('findTopLines returns top 3 ranked legal candidate lines sorted best-first', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const lines = findTopLines(fen, 3, 2, 700);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].rank, 1);
  assert.equal(lines[1].rank, 2);
  assert.equal(lines[2].rank, 3);
  assert.ok(lines[0].evalCpWhite >= lines[1].evalCpWhite);
  assert.ok(lines[1].evalCpWhite >= lines[2].evalCpWhite);
  assert.ok(lines[0].pvSan.length >= 1);
});
