const MAX_UNDO_MOVES = 20;

export class UndoHistory<T> {
  private readonly entries: T[] = [];

  push(entry: T): void {
    this.entries.push(entry);
    if (this.entries.length > MAX_UNDO_MOVES) {
      this.entries.shift();
    }
  }

  pop(): T | undefined {
    return this.entries.pop();
  }

  clear(): void {
    this.entries.length = 0;
  }
}
