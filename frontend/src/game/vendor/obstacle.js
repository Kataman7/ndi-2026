// DOM-cloned page obstacle.
import { ASSET_BASE_URL, SPRITES, RUNNER } from './config.js';

export class Obstacle {
  constructor() {
    this.active = true;
    this.remove = false;
    this.wrapper = null;
  }

  reset(spec) {
    this.active = true;
    this.remove = false;
    this.x = spec.x;
    this.y = spec.y;
    this.width = spec.width;
    this.height = spec.height;
    this.kind = spec.kind;
    this.element = spec.element || null;
    this.wrapper = document.createElement('div');
    this.wrapper.className = 'pingu-obstacle';
    this.wrapper.dataset.kind = this.kind;
    this.wrapper.setAttribute('aria-hidden', 'true');

    if (this.element) {
      const clone = this.element.cloneNode(true);
      clone.removeAttribute('id');
      clone.removeAttribute('name');
      clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
      clone.querySelectorAll('a').forEach((node) => node.setAttribute('tabindex', '-1'));
      clone.style.pointerEvents = 'none';
      clone.style.userSelect = 'none';
      clone.style.width = '100%';
      clone.style.height = '100%';
      clone.style.margin = '0';
      clone.style.overflow = 'hidden';
      clone.style.boxSizing = 'border-box';
      this.wrapper.appendChild(clone);
    } else {
      this.image = new Image();
      const sprite = spec.kind === 'flying' ? SPRITES.tumbleweed :
        spec.kind === 'scorpion' ? SPRITES.scorpion : SPRITES.cactus;
      this.image.src = `${ASSET_BASE_URL}${sprite}`;
      this.image.alt = '';
      this.image.draggable = false;
      this.image.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none;user-select:none;';
      this.wrapper.appendChild(this.image);
    }

    this.wrapper.style.cssText = `position:fixed;left:0;top:0;width:${this.width}px;height:${this.height}px;z-index:2147482999;pointer-events:none;user-select:none;overflow:hidden;transform:translate(${this.x}px,${this.y}px);`;
    document.querySelector('.pingu-root')?.appendChild(this.wrapper);
  }

  update(speed, deltaTime) {
    this.x -= speed * deltaTime;
    this.wrapper.style.transform = `translate(${this.x}px,${this.y}px)`;
    if (this.x + this.width < -20) this.remove = true;
  }

  getHitbox() {
    const inset = this.kind === 'flying' ? RUNNER.hitboxes.flyingInset : RUNNER.hitboxes.obstacleInset;
    const ix = this.width * inset;
    const iy = this.height * inset;
    return { x: this.x + ix, y: this.y + iy, width: this.width - ix * 2, height: this.height - iy * 2 };
  }

  destroy() {
    this.wrapper?.remove();
  }
}
