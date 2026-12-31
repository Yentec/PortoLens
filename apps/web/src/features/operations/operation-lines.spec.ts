import { describe, expect, it } from 'vitest';

import { ONE_LINE, restOf, withNewLine } from './operation-lines';

describe('restOf (ADR 0048)', () => {
  it.each([
    ['nothing split yet', '84.20', [undefined, undefined], '84.20'],
    ['a part', '84.20', ['60', undefined], '24.20'],
    ['all of it, without the errors of floating point', '0.3', ['0.1', '0.2'], '0.00'],
    ['too much', '84.20', ['60', '30'], '-5.80'],
    ['a discount', '84.20', ['90', '-5.80'], '0.00'],
    ['amounts below zero, as they are sent', '-84.20', ['-60', '-24.20'], '0.00'],
    ['a line that the API would refuse', '84.20', ['60', '012'], '24.20'],
  ])('says what is left: %s', (_label, total, lines, rest) => {
    expect(restOf(total, lines)?.amount).toBe(rest);
  });

  it.each([undefined, '0', '0.00', '012'])('says nothing without a total (%s)', (total) => {
    expect(restOf(total, ['10'])).toBeUndefined();
  });
});

describe('withNewLine (ADR 0048)', () => {
  it('never gives a key again to another line that is there', () => {
    const three = withNewLine(withNewLine(ONE_LINE));
    const withoutTheSecond = three.filter((_line, index) => index !== 1);

    expect(withNewLine(withoutTheSecond).map(({ key }) => key)).toEqual([0, 2, 3]);
  });
});
