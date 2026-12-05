import { animate } from './vendor/anime-5.0.0.esm.min.js';

import './controls.js';

const tauri = window.__TAURI__;
const panelIds = ['drive', 'adv', 'eq'];
const params = new URLSearchParams(location.search);
const panel = params.get('panel');
const floating = panelIds.includes(panel);
const bands = ['low', 'mid', 'high', 'air', 'cut'];
const initialControls = { drive: 36, adv: true, eq: [43, 65, 43, 29, 50] };
const variants = ['simple', 'spun', 'synth', 'studio', 'analog', 'motion', 'lumen'];
const defaults = {
  ...initialControls,
  ...Object.fromEntries(variants.map(variant => [variant, structuredClone(initialControls)])),
  theme: 'black', language: 'en', revision: 0,
};
const messages = {
  en: { simple: 'Simple', spun: 'Spun Metal', theme: 'Switch finish', language: 'Language', drive: 'Drive', adv: 'Advanced', eq: 'Equalizer', low: 'Low', mid: 'Mid', high: 'High', air: 'Air', cut: 'Low cut', drag: 'Drag up or down. Hold Shift for fine adjustment.', error: 'Could not update the rack.' },
  ja: { simple: 'シンプル', spun: 'スピンメタル', theme: '仕上げを切り替え', language: '言語', drive: 'ドライブ', adv: '詳細モード', eq: 'イコライザー', low: '低域', mid: '中域', high: '高域', air: '超高域', cut: 'ローカット', drag: '上下にドラッグ。Shiftキーを押すと微調整できます。', error: 'ラックを更新できませんでした。' },
  'zh-CN': { simple: '简约', spun: '旋纹金属', theme: '切换表面风格', language: '语言', drive: '驱动', adv: '高级模式', eq: '均衡器', low: '低频', mid: '中频', high: '高频', air: '超高频', cut: '低切', drag: '上下拖动。按住 Shift 可微调。', error: '无法更新机架。' },
};

const rack = document.querySelector('#rack');
const theme = document.querySelector('#theme');
const language = document.querySelector('#language');
const error = document.querySelector('#error');
const controls = new Map();
const panelTitles = [];
const pushButtons = [];
const pending = new Map();
let current = structuredClone(defaults);

function makeControl(tag, key, axis, variant) {
  const control = document.createElement(tag);
  if (axis) control.dataset.axis = axis;
  const stateKey = variant ? `${variant}.${key}` : key;
  controls.set(stateKey, { control, key, variant });
  control.addEventListener('input', () => update(stateKey, control.value));
  return control;
}

const componentNames = {
  'volume-nano': ['Nano volume', '小型ボリューム', '微型音量旋钮'],
  'square-button': ['Square button', '角型ボタン', '方形按钮'],
  'round-button': ['Round button', '丸型ボタン', '圆形按钮'],
  form: ['Form', 'フォーム', '表单'],
  meter: ['Level meter', 'レベルメーター', '电平表'],
  progressbar: ['Progress bar', 'プログレスバー', '进度条'],
};

const progressBars = [];
const forms = [];
const formStrings = {
  en: ['Track name', 'Track 1', 'Mode', 'Stereo', 'Mono'],
  ja: ['トラック名', 'トラック1', 'モード', 'ステレオ', 'モノラル'],
  'zh-CN': ['轨道名称', '轨道 1', '模式', '立体声', '单声道'],
};

function populateForm(body, id) {
  body.classList.add('form-fields');
  const name = document.createElement('input');
  name.type = 'text';
  const label = document.createElement('label');
  const nameCaption = document.createElement('span');
  label.append(nameCaption, name);

  const mode = document.createElement('details');
  mode.className = 'form-select';
  const modeCaption = document.createElement('span');
  modeCaption.id = `${id}-mode`;
  const trigger = document.createElement('summary');
  const value = document.createElement('span');
  value.id = `${id}-value`;
  trigger.setAttribute('aria-labelledby', `${modeCaption.id} ${value.id}`);
  trigger.append(value);
  const options = document.createElement('div');
  options.className = 'form-options';
  options.setAttribute('role', 'radiogroup');
  options.setAttribute('aria-labelledby', modeCaption.id);
  const choices = ['stereo', 'mono'].map((choice, index) => {
    const row = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = id;
    radio.value = choice;
    radio.checked = index === 0;
    const caption = document.createElement('span');
    row.append(radio, caption);
    options.append(row);
    return { radio, caption };
  });

  const close = () => {
    mode.open = false;
    trigger.focus({ preventScroll: true });
  };
  mode.addEventListener('toggle', () => {
    if (mode.open && mode.contains(document.activeElement)) {
      options.querySelector('input:checked').focus({ preventScroll: true });
    }
  });
  mode.addEventListener('focusout', event => {
    if (event.relatedTarget && !mode.contains(event.relatedTarget)) mode.open = false;
  });
  document.addEventListener('pointerdown', event => {
    if (!mode.contains(event.target)) mode.open = false;
  });
  mode.addEventListener('keydown', event => {
    if (mode.open && (event.key === 'Escape' || (event.key === 'Enter' && options.contains(event.target)))) {
      event.preventDefault();
      close();
    }
  });
  options.addEventListener('change', () => {
    value.textContent = choices.find(({ radio }) => radio.checked).caption.textContent;
  });
  options.addEventListener('click', event => {
    if (!event.target.matches('input')) return;
    value.textContent = choices.find(({ radio }) => radio === event.target).caption.textContent;
    close();
  });
  mode.append(trigger, options);
  const field = document.createElement('div');
  field.className = 'form-mode';
  field.append(modeCaption, mode);
  body.append(label, field);
  forms.push({ name, nameCaption, modeCaption, choices, value });
}
const nanoKnobs = [];

function populateRack(target, ids) {
  const variant = target.dataset.variant;
  for (const id of ids) {
    const section = document.createElement('section');
    section.className = 'module';
    section.dataset.panel = id;
    const header = document.createElement('header');
    const title = document.createElement('h2');
    title.textContent = id.toUpperCase();
    title.id = `${target.id}-${id}`;
    section.setAttribute('aria-labelledby', title.id);
    header.append(title);
    section.append(header);
    target.append(section);
    panelTitles.push([id, title]);

    const body = document.createElement('div');
    body.className = 'module-body';
    section.append(body);
    if (id === 'form') {
      populateForm(body, title.id);
    } else if (id === 'meter') {
      const meter = document.createElement('alloy-level-meter');
      meter.setLevels(-4, -12);
      meter.setAttribute('role', 'group');
      meter.setAttribute('aria-labelledby', title.id);
      body.append(meter);
    } else if (id === 'progressbar') {
      const progress = document.createElement('alloy-progress');
      const demo = document.createElement('button');
      const reset = document.createElement('button');
      const actions = document.createElement('div');
      actions.className = 'progress-actions';
      const initial = 64;
      progress.setAttribute('value', initial);
      demo.type = reset.type = 'button';
      demo.addEventListener('click', () => {
        progress.value = 0;
        progress.animateTo(100, 2200);
      });
      reset.addEventListener('click', () => progress.animateTo(initial, 650));
      actions.append(demo, reset);
      body.append(progress, actions);
      progressBars.push({ progress, demo, reset });
    } else if (id === 'eq') {
      const bank = document.createElement('div');
      bank.className = 'bank';
      for (const key of bands.slice(0, 4)) bank.append(makeControl('alloy-fader', key, 'vertical', variant));
      body.append(bank, makeControl('alloy-fader', 'cut', 'horizontal', variant));
    } else if (id === 'adv') {
      const buttons = document.createElement('div');
      buttons.className = 'push-buttons';
      const advSwitch = makeControl('alloy-switch', id, undefined, variant);
      for (const shape of ['square', 'round']) {
        const button = document.createElement('alloy-push-button');
        button.dataset.shape = shape;
        button.setAttribute('toggle', '');
        pushButtons.push(button);
        buttons.append(button);
      }
      body.append(advSwitch);
      body.append(buttons);
    } else {
      const nano = document.createElement('alloy-knob');
      nano.dataset.size = 'nano';
      nano.setAttribute('value', '36');
      nanoKnobs.push(nano);
      body.append(makeControl('alloy-knob', id, undefined, variant), nano);
    }
  }
}

const fullLayout = [...panelIds, 'progressbar', 'meter', 'form'];
populateRack(rack, floating ? [panel] : fullLayout);
for (const variant of variants) {
  document.querySelector(`#${variant}`).hidden = floating;
  if (!floating) populateRack(document.querySelector(`#${variant}-rack`), fullLayout);
}

const showGallery = params.get('view') === 'samples';
const gallery = document.querySelector('#sample-gallery');
const sampleDesign = document.querySelector('#sample-design');
const preview = document.querySelector('#sample-preview');
const sampleVariants = [
  ['drive-knob', ['standard', 'small', 'nano']],
  ['adv-switch', ['standard', 'compact']],
  ['eq-sliders', ['standard']],
];
const sampleStrings = {
  en: ['Sample designs', 'Black', 'White', 'Standard', 'Small', 'Nano', 'Compact'],
  ja: ['サンプルデザイン', '黒', '白', '標準', '小', 'ナノ', 'コンパクト'],
  'zh-CN': ['示例设计', '黑色', '白色', '标准', '小号', '微型', '紧凑'],
};
const sizeKeys = ['standard', 'small', 'nano', 'compact'];

function renderSamples(strings) {
  const [label, ...variants] = sampleStrings[current.language];
  sampleDesign.setAttribute('aria-label', label);
  preview.title = label;
  if (sampleDesign.dataset.language === current.language) return;
  const selected = sampleDesign.value;
  sampleDesign.replaceChildren();
  sampleVariants.forEach(([component, sizes], index) => {
    const group = document.createElement('optgroup');
    group.label = strings[panelIds[index]];
    for (const [colorIndex, color] of ['black', 'white'].entries()) {
      for (const size of sizes) {
        const suffix = size === 'standard' ? '' : `-${size}`;
        const name = `${component}-${color}${suffix}`;
        group.append(new Option(`${variants[colorIndex]} · ${variants[2 + sizeKeys.indexOf(size)]}`, name));
      }
    }
    sampleDesign.append(group);
  });
  if (selected) sampleDesign.value = selected;
  sampleDesign.dataset.language = current.language;
}

function showSample() {
  preview.src = `sample/${sampleDesign.value}.html`;
}

gallery.hidden = !showGallery;
document.querySelector('#racks').hidden = showGallery;
sampleDesign.addEventListener('change', showSample);

function showError() {
  error.textContent = messages[current.language].error;
  error.hidden = false;
}

function render(documentState) {
  if (documentState.revision < current.revision) return;
  current = documentState;
  const strings = messages[current.language];
  document.documentElement.lang = current.language;
  document.documentElement.dataset.theme = current.theme;
  language.value = current.language;
  const localeIndex = ['en', 'ja', 'zh-CN'].indexOf(current.language);
  const [nameLabel, placeholder, modeLabel, stereo, mono] = formStrings[current.language];
  for (const { name, nameCaption, modeCaption, choices, value } of forms) {
    nameCaption.textContent = nameLabel;
    modeCaption.textContent = modeLabel;
    name.placeholder = placeholder;
    choices[0].caption.textContent = stereo;
    choices[1].caption.textContent = mono;
    value.textContent = choices.find(({ radio }) => radio.checked).caption.textContent;
  }
  for (const knob of nanoKnobs) knob.label = componentNames['volume-nano'][localeIndex];
  for (const { progress, demo, reset } of progressBars) {
    progress.label = componentNames.progressbar[localeIndex];
    demo.textContent = ['Play demo', 'デモ再生', '播放演示'][localeIndex];
    reset.textContent = ['Reset', 'リセット', '重置'][localeIndex];
  }
  if (showGallery) {
    renderSamples(strings);
    if (!preview.hasAttribute('src')) showSample();
  }
  for (const [element, key] of [[theme, 'theme'], [language, 'language']]) {
    element.title = strings[key];
    element.setAttribute('aria-label', strings[key]);
  }
  theme.setAttribute('aria-pressed', String(current.theme === 'white'));
  document.querySelector('#alloy-title').textContent = 'Alloy';
  document.querySelector('#simple-title').textContent = strings.simple;
  document.querySelector('#spun-title').textContent = strings.spun;
  for (const button of pushButtons) button.label = componentNames[`${button.dataset.shape}-button`][localeIndex];
  for (const [id, title] of panelTitles) {
    if (Object.hasOwn(componentNames, id)) title.textContent = componentNames[id][localeIndex];
    else title.title = strings[id];
  }
  for (const [stateKey, { control, key, variant }] of controls) {
    const values = variant ? current[variant] : current;
    const saved = key in values ? values[key] : values.eq[bands.indexOf(key)];
    const value = pending.get(stateKey)?.value ?? saved;
    control.label = strings[key];
    if (key === 'drive') control.title = strings.drag;
    if (control.value !== value) control.value = value;
  }
}

let queue = Promise.resolve();

function update(key, value) {
  error.hidden = true;
  if (!tauri) {
    const next = structuredClone(current);
    next.revision++;
    const entry = controls.get(key);
    const values = entry?.variant ? next[entry.variant] : next;
    const field = entry?.key ?? key;
    if (field in values) values[field] = value;
    else values.eq[bands.indexOf(field)] = value;
    render(next);
    return;
  }
  const existing = pending.get(key);
  if (existing) {
    existing.value = value;
    render(current);
    return;
  }
  const change = { value };
  pending.set(key, change);
  render(current);
  queue = queue.then(async () => {
    try {
      let sent;
      do {
        sent = change.value;
        render(await tauri.core.invoke('update', { key, value: String(sent) }));
      } while (sent !== change.value);
    } catch {
      showError();
    } finally {
      pending.delete(key);
      render(current);
    }
  });
}

theme.addEventListener('click', () => {
  update('theme', current.theme === 'black' ? 'white' : 'black');
  playFeedback(theme);
});
language.addEventListener('change', () => update('language', language.value));
render(current);

if (tauri) {
  try {
    await tauri.event.listen('rack-change', event => render(event.payload));
    render(await tauri.core.invoke('snapshot'));
  } catch {
    showError();
  }
}

// Animate each rack once as it enters view. Keep controls at full opacity
// when the system requests reduced motion.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rackReveal = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    rackReveal.unobserve(target);
    if (!reducedMotion.matches) {
      animate(target, {
        opacity: [.76, 1],
        duration: 320,
        ease: 'outCubic',
      });
    }
  }
});
for (const target of document.querySelectorAll('.rack')) rackReveal.observe(target);

// Feedback follows the existing input events without changing the hit areas.
const feedback = new WeakMap();
document.querySelector('#racks').addEventListener('change', event => {
  const field = event.target;
  if (!field.matches('.control-value')) return;
  playFeedback(field.closest('alloy-knob, alloy-fader')?.querySelector('.face'));
});
document.querySelector('#racks').addEventListener('buttonchange', event => {
  playFeedback(event.target.querySelector('button'));
});
function playFeedback(surface) {
  if (!surface || reducedMotion.matches) return;
  feedback.get(surface)?.revert();
  feedback.set(surface, animate(surface, {
    filter: ['brightness(1.22)', 'brightness(1)'],
    duration: 210,
    ease: 'outCubic',
    onComplete: () => { surface.style.removeProperty('filter'); },
  }));
}
