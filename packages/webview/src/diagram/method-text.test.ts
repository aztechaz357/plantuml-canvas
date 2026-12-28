import { describe, expect, it } from 'vitest';
import { methodText } from './method-text.ts';

// @verifies SPEC-EDIT-003
describe('UT-METHODTEXT メソッドとして足す文', () => {
  it.each([
    ['+logout', '+logout()'],
    [' +logout : void ', '+logout() : void'],
    ['+logout: void', '+logout(): void'],
    ['+{static} make : Job', '+{static} make() : Job'],
    ['+run {abstract}', '+run() {abstract}'],
    ['+run {abstract} : void', '+run() {abstract} : void'],
  ])('かっこがなければ、名前の後ろに補う: %s', (written, expected) => {
    expect(methodText(written)).toBe(expected);
  });

  it.each(['+find(id : int) : User', '{method} run', ''])('そのまま残す: %s', (written) => {
    expect(methodText(written)).toBe(written);
  });
});
