import { UndoHistory } from './undo-history';

describe('UndoHistory', () => {
  it('keeps only the latest 20 entries in reverse order', () => {
    const history = new UndoHistory<number>();

    for (let move = 1; move <= 21; move += 1) {
      history.push(move);
    }

    expect(history.pop()).toBe(21);
    expect(history.pop()).toBe(20);

    for (let move = 0; move < 18; move += 1) {
      history.pop();
    }

    expect(history.pop()).toBeUndefined();
  });
});
