// Role: keyboard + touch input (T-11)

// T-11: clean keyboard and touch state API.
export class Input {
  constructor(target = window) {
    this.target = target;
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.handledKeys = new Set([
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
      'Space', 'KeyA', 'KeyD', 'KeyR', 'KeyP', 'KeyS', 'Escape', 'KeyW', 'F2'
    ]);

    this.onKeyDown = (event) => {
      if (this.handledKeys.has(event.code)) event.preventDefault();
      this.press(event.code);
    };
    this.onKeyUp = (event) => {
      this.release(event.code);
      if (['ArrowUp','Space','KeyW'].includes(event.code)) this.released.add(event.code);
    };

    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
  }

  press(code) {
    if (!this.down.has(code)) this.pressed.add(code);
    this.down.add(code);
  }

  release(code) {
    this.down.delete(code);
  }

  isDown(...codes) { return codes.some((code) => this.down.has(code)); }
  wasPressed(...codes) { return codes.some((code) => this.pressed.has(code)); }
  wasReleased(...codes) { return codes.some((code) => this.released.has(code)); }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
  }

  destroy() {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
  }
}
