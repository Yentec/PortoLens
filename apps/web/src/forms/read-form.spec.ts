import { describe, expect, it } from 'vitest';

import { readForm } from './read-form';

function formOf(html: string): HTMLFormElement {
  const form = document.createElement('form');
  form.innerHTML = html;
  return form;
}
const readAll = (html: string, added?: object) =>
  readForm(
    { safeParse: (value) => ({ success: true, data: value }) as const },
    formOf(html),
    added,
  );

describe('readForm (ADR 0036)', () => {
  it('fills the properties inside of others, and the items of a list, in their order', () => {
    const { body } = expectValid(
      readAll(`
        <input name="label" value="Market">
        <input name="opening.date" value="2026-12-01">
        <input name="opening.balance" value="10">
        <input name="lines.0.amount" value="-5">
        <input name="lines.0.note" value="">
        <input name="lines.1.amount" value="-7">
      `),
    );

    expect(body).toEqual({
      label: 'Market',
      opening: { date: '2026-12-01', balance: '10' },
      lines: [{ amount: '-5', note: '' }, { amount: '-7' }],
    });
  });

  it('gives a checkbox as true or false, except the one that has no name', () => {
    const { body } = expectValid(
      readAll(`
        <input type="checkbox" name="isFixed">
        <input type="checkbox" name="isKept" checked>
        <input type="checkbox" checked>
      `),
    );

    expect(body).toEqual({ isFixed: false, isKept: true });
  });

  it('names the fields to correct after their place in the request', () => {
    const refused = readForm(
      {
        safeParse: () => ({
          success: false,
          error: { issues: [{ path: ['lines', 0, 'categoryId'] }, { path: ['label'] }] },
        }),
      },
      formOf(''),
    );

    expect(refused).toEqual({
      isValid: false,
      invalidFields: new Set(['lines.0.categoryId', 'label']),
    });
  });
});

function expectValid(values: ReturnType<typeof readAll>) {
  return values.isValid ? values : expect.fail('refused');
}
