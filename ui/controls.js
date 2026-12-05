import { animate } from './vendor/anime-5.0.0.esm.min.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let nextControlId = 0;

class AlloyControl extends HTMLElement {
  connectedCallback() {
    if (this.input) return;
    this.input = document.createElement('input');
    this.input.type = 'range';
    this.input.min = 0;
    this.input.max = 100;
    this.input.value = this.getAttribute('value') ?? 50;
    this.input.id = `alloy-${++nextControlId}`;

    this.caption = document.createElement('label');
    this.caption.htmlFor = this.input.id;
    this.label = this.getAttribute('label') ?? '';
    this.output = document.createElement('output');
    this.output.htmlFor = this.input.id;
    this.face = document.createElement('div');
    this.face.className = 'face';
    this.append(this.caption, this.face, this.output);
    this.face.append(this.input);
    this.input.addEventListener('input', () => this.paint());
    this.paint();
  }

  enableNumberInput() {
    const number = document.createElement('input');
    number.type = 'number';
    number.className = 'control-value';
    number.min = this.input.min;
    number.max = this.input.max;
    number.step = '1';
    number.setAttribute('aria-labelledby', this.caption.id = `${this.input.id}-label`);
    this.output.replaceWith(number);
    this.number = number;
    number.addEventListener('change', () => {
      const entered = number.valueAsNumber;
      if (Number.isFinite(entered)) {
        const value = Math.min(Number(number.max), Math.max(Number(number.min), Math.round(entered)));
        if (value !== this.value) {
          this.value = value;
          this.input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      number.value = String(this.value);
    });
    number.addEventListener('keydown', event => {
      if (event.key === 'Escape') number.value = String(this.value);
      else if (event.key !== 'Enter') return;
      event.preventDefault();
      number.blur();
    });
    this.paint();
  }

  set label(value) {
    this.caption.textContent = value;
  }

  set value(value) {
    this.input.value = value;
    this.paint();
  }

  get value() {
    return this.input.valueAsNumber;
  }

  paint() {
    this.style.setProperty('--level', this.value / 100);
    if (this.number) {
      if (this.number.valueAsNumber !== this.value) this.number.value = String(this.value);
    } else {
      this.output.value = String(this.value).padStart(2, '0');
    }
  }
}

class AlloyProgress extends AlloyControl {
  connectedCallback() {
    if (this.input) return;
    super.connectedCallback();
    this.input.addEventListener('input', () => this.animation?.cancel());
    this.input.addEventListener('pointerdown', () => this.animation?.cancel());
    this.input.addEventListener('keydown', event => {
      if (event.key === 'Home' || event.key === 'End') this.animation?.cancel();
      const increments = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2, PageDown: -10, PageUp: 10 };
      if (!Object.hasOwn(increments, event.key) || event.altKey || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      this.animation?.cancel();
      this.value += increments[event.key] * (event.shiftKey ? 5 : 1);
      this.input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  disconnectedCallback() {
    this.animation?.cancel();
  }

  paint() {
    super.paint();
    this.output.value = `${this.value}%`;
  }

  animateTo(target, duration) {
    this.animation?.cancel();
    if (reducedMotion.matches) {
      this.value = target;
      return;
    }
    const state = { level: this.value };
    this.animation = animate(state, {
      level: target,
      duration,
      ease: 'outCubic',
      onUpdate: () => { this.value = Math.round(state.level); },
      onComplete: () => { this.value = target; },
    });
  }
}

customElements.define('alloy-progress', AlloyProgress);

class AlloyKnob extends AlloyControl {
  connectedCallback() {
    if (this.input) return;
    super.connectedCallback();
    this.enableNumberInput();
    const ticks = document.createElement('div');
    ticks.className = 'ticks';
    ticks.setAttribute('aria-hidden', 'true');
    this.ticks = [];
    for (let index = 0; index <= 20; index++) {
      const tick = document.createElement('i');
      tick.style.setProperty('--angle', `${-135 + index * 13.5}deg`);
      ticks.append(tick);
      this.ticks.push(tick);
    }
    const dial = document.createElement('span');
    dial.className = 'dial';
    this.face.prepend(ticks, dial);
    this.paint();

    let drag;
    this.input.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      this.input.focus();
      this.input.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, y: event.clientY, value: this.value };
    });
    this.input.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const value = Math.min(100, Math.max(0, Math.round(drag.value + (drag.y - event.clientY) * (event.shiftKey ? .2 : .7))));
      if (value === this.value) return;
      this.value = value;
      this.input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    this.input.addEventListener('lostpointercapture', () => { drag = undefined; });
  }

  paint() {
    super.paint();
    this.ticks?.forEach((tick, index) => {
      tick.classList.toggle('lit', this.value > 0 && index * 5 <= this.value);
    });
  }
}

class AlloyFader extends AlloyControl {
  connectedCallback() {
    if (this.input) return;
    super.connectedCallback();

    this.enableNumberInput();
    const thumb = document.createElement('span');
    thumb.className = 'fader-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    this.face.append(thumb);

    let drag;
    thumb.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      event.preventDefault();
      this.input.focus();
      thumb.setPointerCapture(event.pointerId);
      const vertical = this.dataset.axis === 'vertical';
      const track = this.face.getBoundingClientRect();
      const grip = thumb.getBoundingClientRect();
      drag = {
        id: event.pointerId,
        vertical,
        position: vertical ? -event.clientY : event.clientX,
        travel: Math.max(1, vertical ? track.height - grip.height : track.width - grip.width),
        value: this.value,
      };
    });
    thumb.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) return;
      const position = drag.vertical ? -event.clientY : event.clientX;
      const value = Math.max(0, Math.min(100, Math.round(drag.value + (position - drag.position) / drag.travel * 100)));
      if (this.value === value) return;
      this.value = value;
      this.input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      thumb.addEventListener(type, event => {
        if (event.pointerId === drag?.id) drag = undefined;
      });
    }
  }
}

class AlloySwitch extends HTMLElement {
  connectedCallback() {
    if (this.button) return;
    this.caption = document.createElement('span');
    this.caption.id = `alloy-${++nextControlId}`;
    this.label = this.getAttribute('label') ?? '';
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.setAttribute('role', 'switch');
    this.button.setAttribute('aria-labelledby', this.caption.id);
    this.button.className = 'rocker';
    this.button.append(document.createElement('span'));
    this.append(this.caption, this.button);
    this.value = this.getAttribute('value') === 'true';
    this.button.addEventListener('click', () => {
      this.value = !this.value;
      this.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  set label(value) {
    this.caption.textContent = value;
  }

  set value(value) {
    const previous = this.button.getAttribute('aria-checked');
    if (previous !== null && !this.button.style.getPropertyValue('--switch-position')) {
      this.button.style.setProperty('--switch-position', previous === 'true' ? 1 : 0);
    }
    this.button.setAttribute('aria-checked', String(value));
    if (previous === null || previous === String(value)) return;
    this.motion?.cancel();
    if (reducedMotion.matches) {
      this.button.style.removeProperty('--switch-position');
      return;
    }
    this.motion = animate(this.button, {
      '--switch-position': value ? 1 : 0,
      duration: 150,
      ease: 'outCubic',
    });
  }

  get value() {
    return this.button.getAttribute('aria-checked') === 'true';
  }
}

class AlloyPushButton extends HTMLElement {
  connectedCallback() {
    if (this.button) return;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.label = this.getAttribute('label') ?? 'Push';
    if (this.hasAttribute('toggle')) {
      this.pressed = false;
      this.button.addEventListener('click', () => { this.pressed = !this.pressed; });
    }
    this.append(this.button);
  }

  get pressed() {
    return this.button?.getAttribute('aria-pressed') === 'true';
  }

  set pressed(value) {
    if (!this.button || !this.hasAttribute('toggle')) return;
    const changed = this.pressed !== Boolean(value);
    this.button.setAttribute('aria-pressed', String(Boolean(value)));
    if (changed) this.dispatchEvent(new CustomEvent('buttonchange', {
      bubbles: true,
      detail: { pressed: this.pressed },
    }));
  }

  set label(value) {
    if (this.dataset.shape) {
      this.button.setAttribute('aria-label', value);
      this.button.title = value;
    } else {
      this.button.textContent = value;
    }
  }
}

customElements.define('alloy-push-button', AlloyPushButton);
customElements.define('alloy-knob', AlloyKnob);
customElements.define('alloy-fader', AlloyFader);
customElements.define('alloy-switch', AlloySwitch);

const meterSteps = [0, -1, -2, -3, -4, -6, -9, -12, -15, -18, -24, -30, -36, -48, -60];

class AlloyLevelMeter extends HTMLElement {
  connectedCallback() {
    if (this.channels) return;
    const scale = document.createElement('div');
    scale.className = 'meter-scale';
    scale.setAttribute('aria-hidden', 'true');
    for (const step of meterSteps) {
      const tick = document.createElement('span');
      tick.textContent = step;
      scale.append(tick);
    }
    scale.append('dBFS');

    this.channels = ['L', 'R'].map(label => {
      const column = document.createElement('div');
      column.className = 'meter-channel';
      column.setAttribute('role', 'meter');
      column.setAttribute('aria-label', label);
      column.setAttribute('aria-valuemin', '-60');
      column.setAttribute('aria-valuemax', '0');
      const cells = meterSteps.map(step => {
        const cell = document.createElement('span');
        cell.className = 'meter-cell';
        cell.dataset.zone = step >= -1 ? 'peak' : step >= -6 ? 'warning' : 'signal';
        column.append(cell);
        return cell;
      });
      column.append(label);
      return { column, cells };
    });
    this.append(this.channels[0].column, scale, this.channels[1].column);
    this.setLevels(Number(this.getAttribute('left') ?? -Infinity), Number(this.getAttribute('right') ?? -Infinity));
  }

  setLevels(left, right) {
    if (!this.channels) {
      this.setAttribute('left', left);
      this.setAttribute('right', right);
      return;
    }
    this.channels.forEach(({ column, cells }, index) => {
      const input = index === 0 ? left : right;
      const level = Number.isFinite(input) ? Math.min(0, input) : -Infinity;
      column.setAttribute('aria-valuenow', String(Math.max(-60, level)));
      column.setAttribute('aria-valuetext', level < -60 ? '< −60 dBFS' : `${level} dBFS`);
      cells.forEach((cell, row) => cell.classList.toggle('lit', level >= meterSteps[row]));
    });
  }
}

customElements.define('alloy-level-meter', AlloyLevelMeter);
