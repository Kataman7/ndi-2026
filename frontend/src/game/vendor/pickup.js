import { ASSET_BASE_URL, SPRITES } from './config.js';

export class Pickup {
  constructor() {
    this.image = new Image();
    this.image.src = `${ASSET_BASE_URL}${SPRITES.iceCube}`;
    this.remove = false;
  }

  reset(spec) {
    this.x = spec.x;
    this.y = spec.y;
    this.width = spec.width;
    this.height = spec.height;
    this.remove = false;
  }

  update(speed, deltaTime) {
    this.x -= speed * deltaTime;
    if (this.x + this.width < 0) this.remove = true;
  }

  getHitbox() {
    const inset = 4;
    return {
      x: this.x + inset,
      y: this.y + inset,
      width: this.width - inset * 2,
      height: this.height - inset * 2
    };
  }

  draw(context) {
    if (this.image.complete && this.image.naturalWidth) {
      context.drawImage(this.image, this.x, this.y, this.width, this.height);
      return;
    }

    context.fillStyle = '#bfe9ff';
    context.strokeStyle = '#6ec6f5';
    context.lineWidth = 2;
    context.fillRect(this.x, this.y, this.width, this.height);
    context.strokeRect(this.x, this.y, this.width, this.height);
  }

}
