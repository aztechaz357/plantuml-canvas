import { describe, expect, it } from 'vitest';
import { notesOf } from './notes.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');

// @verifies SPEC-CHECK-003
describe('UT-CHECKNOTE PlantUML の図に付ける説明', () => {
  it('ふつうの本文には、何も付けない', () => {
    expect(notesOf(uml('class A', "' !include や @canvas-pos の話", 'A : !include'))).toEqual([]);
  });

  it('動かした位置があれば、反映されないことを知らせる', () => {
    expect(notesOf(`${uml('class A')}' @canvas-pos A 10 -20.5\n`)).toEqual([
      expect.objectContaining({ ja: expect.stringContaining('動かした位置は反映されず') }),
    ]);
  });

  it.each(['!include a.puml', '  !include <C4/C4_Context>', '!include_many a', '!includesub a!B'])(
    '%s があれば、読まないことを知らせる',
    (line) => {
      expect(notesOf(uml(line, 'class A'))).toEqual([
        expect.objectContaining({ en: expect.stringContaining('!include') }),
      ]);
    },
  );
});
