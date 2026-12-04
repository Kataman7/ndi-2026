// Minimal object pool to reduce allocation churn.
export class Pool {
  constructor(factory, reset) {
    this.factory = factory;
    this.reset = reset;
    this.free = [];
    this.active = [];
  }

  acquire(...args) {
    const item = this.free.pop() || this.factory(...args);
    this.reset(item, ...args);
    this.active.push(item);
    return item;
  }

  release(item) {
    const index = this.active.indexOf(item);
    if (index >= 0) this.active.splice(index, 1);
    if (item.destroy) item.destroy();
    this.free.push(item);
  }

  updateAndClean() {
    for (let i = this.active.length - 1; i >= 0; i--) {
      if (this.active[i].remove) this.release(this.active[i]);
    }
  }
}
