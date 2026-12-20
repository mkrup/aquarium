// Browser tests for the aquarium. Run them with `python3 tests/run.py` (headless Chrome),
// or start ./run.sh and open http://localhost:8000/tests/ to watch them in a normal browser.
//
// The page copies the markup of ../index.html, loads ../app.js and drives the real app through
// its buttons and through the hooks in window.Akvarium. Saved data lives under a separate
// localStorage prefix, so running the tests never touches the user's own fish or settings.
(async () => {
'use strict';

const out = document.getElementById('test-results');
const PREFIX = 'akvarium-test.';
window.AKVARIUM_STORAGE_PREFIX = PREFIX;
const clearStorage = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k));
clearStorage();

const uncaught = [];
window.addEventListener('error', e => uncaught.push(e.message));
window.addEventListener('unhandledrejection', e => uncaught.push(String(e.reason)));

// No real camera in tests: every request is refused, which is also what the fallback test needs.
try {
  if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(Object.assign(new Error('no camera in tests'), { name: 'NotAllowedError' }));
  }
} catch { /* the app then reports that the camera is unavailable, which is fine too */ }
window.confirm = () => true;
// The tests advance time and draw frames themselves. The app's own animation loop is switched
// off: left running, it sometimes makes headless Chrome grind through thousands of frames.
window.requestAnimationFrame = () => 0;

// ------------------------------------------------------------------ tiny test kit
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
function assert(cond, message) { if (!cond) throw new Error(message || 'условие не выполнено'); }
function near(actual, expected, tolerance, what) {
  assert(Math.abs(actual - expected) <= tolerance, `${what}: ожидалось ${expected}±${tolerance}, получено ${actual}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(cond, what, ms = 4000) {
  for (let waited = 0; waited < ms; waited += 20) { if (cond()) return; await sleep(20); }
  throw new Error('не дождались: ' + what);
}

// ------------------------------------------------------------------ boot the real app
async function boot() {
  const html = await (await fetch('../index.html')).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const node of [...doc.body.children]) {
    if (node.tagName !== 'SCRIPT') document.body.appendChild(document.importNode(node, true));
  }
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '../app.js'; s.onload = resolve; s.onerror = () => reject(new Error('app.js не загрузился'));
    document.body.appendChild(s);
  });
}

const $ = id => document.getElementById(id);
let A, canvas;
const W = () => window.innerWidth, H = () => window.innerHeight;
const choose = (key, val) => document.querySelector(`.seg[data-key="${key}"] button[data-val="${val}"]`).click();
const stored = name => JSON.parse(localStorage.getItem(PREFIX + name) || 'null');
function pixel(x, y) {          // colour of the tank at CSS coordinates
  const s = canvas.width / W();
  return canvas.getContext('2d').getImageData(Math.round(x * s), Math.round(y * s), 1, 1).data;
}
function movePointer(x, y) { window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse' })); }
function hidePointer() { window.dispatchEvent(new PointerEvent('pointercancel')); }
// advance the simulation without drawing; each(step) is called after every step
function simulate(seconds, each) {
  const dt = 1 / 60;
  for (let i = 0, t = 0; i < seconds * 60; i++, t += dt) {
    for (const f of A.fishes) f.update(dt);
    for (const j of A.jellies) j.update(dt, t);
    A.crab.update(dt);
    A.updateOcto(dt);
    if (each) each();
  }
}
// drawing of a fish on white paper with a small speck of dirt in the corner
function paperDrawing() {
  const c = document.createElement('canvas'); c.width = 300; c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 300, 200);
  g.fillStyle = '#e4572e';
  g.beginPath(); g.ellipse(160, 100, 90, 50, 0, 0, 7); g.fill();                              // body: x 70..250, y 50..150
  g.beginPath(); g.moveTo(80, 100); g.lineTo(30, 60); g.lineTo(30, 140); g.fill();          // tail: x from 30
  g.fillStyle = '#333'; g.fillRect(10, 10, 4, 4);                                            // speck
  return c;
}
const photoFish = () => A.fishes.filter(f => f.image);

// ------------------------------------------------------------------ tests
test('приложение загружается без ошибок', () => {
  assert(A, 'window.Akvarium не определён');
  assert(uncaught.length === 0, 'ошибки при загрузке: ' + uncaught.join('; '));
  assert(canvas.width > 0 && canvas.height > 0, 'холст нулевого размера');
});

test('по умолчанию: реалистичный вид и курсор-кошка', () => {
  assert(A.settings.style === 'real', 'вид = ' + A.settings.style);
  assert(A.settings.cursor === 'cat', 'курсор = ' + A.settings.cursor);
  assert(document.querySelector('.seg[data-key="style"] button.on').dataset.val === 'real', 'кнопка вида не подсвечена');
  assert(document.querySelector('.seg[data-key="cursor"] button.on').dataset.val === 'cat', 'кнопка курсора не подсвечена');
  assert(canvas.classList.contains('nocursor'), 'системный курсор не спрятан');
});

test('переключатели меняют настройки и запоминают их', () => {
  choose('style', 'cartoon'); choose('cursor', 'default');
  assert(A.settings.style === 'cartoon' && A.settings.cursor === 'default', 'настройки не изменились');
  assert(!canvas.classList.contains('nocursor'), 'системный курсор остался спрятан');
  assert(document.querySelectorAll('.seg button.on').length === 2, 'подсвечено не по одной кнопке');
  const saved = stored('settings.v2');
  assert(saved && saved.style === 'cartoon' && saved.cursor === 'default', 'настройки не сохранены');
  choose('style', 'real'); choose('cursor', 'cat');
  assert(stored('settings.v2').style === 'real' && stored('settings.v2').cursor === 'cat', 'обратное переключение не сохранено');
});

test('в аквариуме есть все типы рыб и морские существа', () => {
  const types = new Set(A.fishes.filter(f => !(f instanceof A.Turtle)).map(f => f.type));
  for (const name of Object.keys(A.SPECIES)) assert(types.has(name), 'нет рыбы типа ' + name);
  assert(Object.keys(A.SPECIES).length >= 5, 'типов рыб меньше пяти');
  assert(A.fishes.filter(f => f instanceof A.Turtle).length === 1, 'нет черепахи');
  assert(A.fishes.length >= 11, 'рыб меньше, чем ожидалось: ' + A.fishes.length);
  assert(A.jellies.length === 3, 'медуз: ' + A.jellies.length);
  assert(A.crab, 'нет краба');
});

test('кадр рисуется в обоих видах с любым курсором', () => {
  movePointer(W() * 0.3, H() * 0.3);
  const rows = {};
  for (const style of ['cartoon', 'real']) for (const cursor of ['default', 'cat']) {
    choose('style', style); choose('cursor', cursor);
    for (let i = 0; i < 3; i++) A.render(10 + i * 0.4, 0.016);
    const colours = new Set(), row = [];
    for (let i = 0; i < 40; i++) {
      const p = pixel(W() * (i + 0.5) / 40, H() * (0.1 + 0.8 * ((i * 7) % 40) / 40));
      colours.add(p.slice(0, 3).join(',')); row.push(p[0] + p[1] + p[2]);
    }
    assert(colours.size > 10, `${style}/${cursor}: картинка почти одноцветная (${colours.size} цветов)`);
    rows[style] = row;
  }
  const differ = rows.cartoon.filter((v, i) => Math.abs(v - rows.real[i]) > 12).length;
  assert(differ > 10, 'мультяшный и реалистичный вид почти не отличаются');
  assert(uncaught.length === 0, 'ошибки: ' + uncaught.join('; '));
});

test('кошка рисуется на месте курсора, обычный курсор ничего не рисует', () => {
  const x = W() * 0.5, y = H() * 0.2, r = 36 * A.unit();
  const fur = () => { const p = pixel(x - r * 0.5, y - r * 0.45); return p[0] > 215 && p[1] > 130 && p[2] < 190; };
  movePointer(x, y);
  for (const f of A.fishes) { f.x = 50; f.y = H() * 0.6; }      // nothing else near the pointer
  for (const j of A.jellies) { j.x = 50; j.y = H() * 0.6; }
  for (const style of ['cartoon', 'real']) {
    choose('style', style);
    choose('cursor', 'cat'); A.render(5, 0);
    assert(fur(), style + ': на месте курсора нет рыжей кошки');
    choose('cursor', 'default'); A.render(5, 0);
    assert(!fur(), style + ': кошка нарисована при обычном курсоре');
  }
  choose('cursor', 'cat'); hidePointer(); A.render(5, 0);
  assert(!fur(), 'кошка нарисована, хотя курсора нет в окне');
});

test('для каждого типа и узора рисуется реалистичная рыба', () => {
  for (const [type, sp] of Object.entries(A.SPECIES)) for (const pattern of sp.patterns) {
    const f = new A.Fish(null, type); f.pattern = pattern;
    const c = A.makeFishSprite(f);
    assert(c.width === 420 && c.height > 20, `${type}/${pattern}: размер ${c.width}x${c.height}`);
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let solid = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 200) solid++;
    assert(solid > c.width * c.height * 0.05, `${type}/${pattern}: рыба почти пустая`);
  }
});

test('рыбы плавают, не выходят за границы и не ломаются', () => {
  hidePointer();
  const start = A.fishes.map(f => [f.x, f.y]);
  simulate(20, () => {
    for (const f of A.fishes) {
      assert(Number.isFinite(f.x) && Number.isFinite(f.y), 'координаты рыбы не число');
      assert(f.x >= 0 && f.x <= W() && f.y >= 20 && f.y <= H() - A.sandH() * 0.6 + 0.01, `рыба вне аквариума: ${f.x}, ${f.y}`);
      assert(Math.abs(f.face) <= 1.0001, 'рыба растянута: face = ' + f.face);
    }
  });
  const moved = A.fishes.filter((f, i) => Math.hypot(f.x - start[i][0], f.y - start[i][1]) > 20).length;
  assert(moved >= A.fishes.length * 0.7, `сдвинулось только ${moved} из ${A.fishes.length}`);
});

test('рыбы и черепаха убегают от курсора', () => {
  const x = W() / 2, y = H() * 0.4, R = 180 * A.unit();
  movePointer(x, y);
  simulate(6);                                     // time to clear out
  let closest = Infinity;
  simulate(20, () => { for (const f of A.fishes) closest = Math.min(closest, Math.hypot(f.x - x, f.y - y)); });
  assert(closest > R * 0.6, `рыба подплыла к курсору на ${Math.round(closest)} px при радиусе ${Math.round(R)}`);
  hidePointer();
  closest = Infinity;
  simulate(40, () => { for (const f of A.fishes) closest = Math.min(closest, Math.hypot(f.x - x, f.y - y)); });
  assert(closest < R * 0.6, 'без курсора рыбы так и не вернулись в это место');
});

test('курсор не действует издалека, при открытом окне и после отпускания пальца', () => {
  movePointer(100, 100);
  const [px, py] = A.pointerPush(130, 100, 100);
  assert(px > 0 && py === 0, `толчок вправо ожидался, получено ${px}, ${py}`);
  assert(A.pointerPush(400, 100, 100).join() === '0,0', 'толчок издалека');
  $('modal').hidden = false;
  assert(A.pointerPush(130, 100, 100).join() === '0,0', 'толчок при открытом окне камеры');
  $('modal').hidden = true;
  window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse' }));
  assert(A.pointer.active, 'отпускание кнопки мыши не должно прятать курсор');
  window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch' }));
  assert(!A.pointer.active, 'после отпускания пальца курсор должен исчезнуть');
});

test('краб удирает от курсора и остаётся на дне', () => {
  const crab = A.crab;
  crab.x = crab.tx = W() / 2; crab.pause = 0;
  movePointer(crab.x + 60, A.sandY(crab.x));
  const x0 = crab.x;
  simulate(1.5);
  assert(crab.x < x0 - 30, `краб не убежал влево: было ${x0}, стало ${crab.x}`);
  hidePointer();
  simulate(60, () => assert(crab.x >= 0 && crab.x <= W(), 'краб ушёл за край: ' + crab.x));
});

test('медузы остаются в воде', () => {
  hidePointer();
  simulate(90, () => {
    for (const j of A.jellies) {
      assert(Number.isFinite(j.x) && Number.isFinite(j.y), 'координаты медузы не число');
      assert(j.x >= 0 && j.x <= W() && j.y >= 20 && j.y <= H() - A.sandH(), `медуза вне воды: ${j.x}, ${j.y}`);
    }
  });
});

// ---- octopus in the cave
function caveEyes() { const g = A.caveGeom(); return [g.x - g.hw * 0.05, g.y - g.hh * 0.3]; }
function clickTank(x, y) { canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true })); }
function resetOcto() { Object.assign(A.octo, { state: 'hidden', p: 0, timer: 0, clicks: [] }); }

test('осьминог: 4 быстрых клика по пещере выманивают его, через 15 секунд он прячется', () => {
  resetOcto();
  const [x, y] = caveEyes();
  for (let i = 0; i < 3; i++) clickTank(x, y);
  assert(A.octo.state === 'hidden', 'вылез раньше четвёртого клика');
  clickTank(x, y);
  assert(A.octo.state === 'out', 'не вылез после четырёх кликов');
  simulate(2);
  assert(A.octo.p === 1, 'не вылез полностью за 2 секунды: p = ' + A.octo.p);
  for (let i = 0; i < 6; i++) clickTank(x, y);                 // clicks while it is out change nothing
  simulate(12.5);
  assert(A.octo.state === 'out' && A.octo.p === 1, `спрятался раньше 15 секунд: ${A.octo.state}`);
  simulate(1);
  assert(A.octo.state === 'hiding', 'не начал прятаться после 15 секунд: ' + A.octo.state);
  simulate(2);
  assert(A.octo.state === 'hidden' && A.octo.p === 0, 'не спрятался обратно');
  clickTank(x, y);
  assert(A.octo.state === 'hidden', 'клики, сделанные пока он был снаружи, не должны засчитываться');
});

test('осьминог: медленные клики и клики мимо пещеры не считаются', () => {
  resetOcto();
  A.caveClick(0); A.caveClick(1.5); A.caveClick(3.2); A.caveClick(4.0);     // never 4 within 3 seconds
  assert(A.octo.state === 'hidden', 'вылез от медленных кликов');
  A.caveClick(4.4);                                                         // 1.5, 3.2, 4.0, 4.4 fit in 3 seconds
  assert(A.octo.state === 'out', 'четыре клика за 2.9 секунды должны сработать');
  resetOcto();
  const g = A.caveGeom();
  for (let i = 0; i < 6; i++) clickTank(g.x, g.y - g.hh * 1.3);             // above the rock
  for (let i = 0; i < 6; i++) clickTank(W() * 0.1, H() * 0.3);              // open water
  for (let i = 0; i < 6; i++) clickTank(g.x + g.hw * 0.85, g.y - g.hh * 0.2);   // on the rock, beside the entrance
  assert(A.octo.state === 'hidden', 'вылез от кликов мимо входа в пещеру');
});

test('осьминог рисуется в обоих видах, а глаза в пещере на это время пропадают', () => {
  const g = A.caveGeom(), [ex, ey] = caveEyes(), eyeX = ex + g.hw * 0.085;
  const yellow = p => p[0] > 200 && p[1] > 190 && p[2] < 200;
  hidePointer();
  for (const style of ['cartoon', 'real']) {
    choose('style', style);
    resetOcto();
    A.render(1, 0);                                   // t = 1: eyes open
    A.drawOcto(1, style === 'real');                  // hidden: draws nothing
    const before = pixel(g.x - g.hw * 0.1, g.y - g.hh * 0.62 - g.hw * 0.25);
    A.octo.state = 'out'; A.octo.p = 1;
    A.render(1, 0);
    A.drawOcto(1, style === 'real');                  // drawn again on top, so plants cannot cover it
    const head = pixel(g.x - g.hw * 0.1, g.y - g.hh * 0.62 - g.hw * 0.25);   // upper part of the head
    assert(head[0] > head[1] + 40 && head[0] > 120, `${style}: на месте головы нет осьминога: ${[...head]}`);
    assert(Math.abs(head[0] - before[0]) + Math.abs(head[1] - before[1]) > 40, style + ': картинка не изменилась');
    // drawCave alone, without the octopus on top: the eyes in the dark must be gone
    A.octo.p = 0.001; A.render(1, 0);
    assert(!yellow(pixel(eyeX - g.hw * 0.03, ey - g.hw * 0.02)), style + ': глаза остались в пещере, хотя осьминог снаружи');
  }
  resetOcto();
});

test('вырезание: фон убирается, рыба обрезается по контуру, соринка пропадает', () => {
  const cut = A.cutout(paperDrawing(), 70);
  assert(cut, 'ничего не вырезано');
  near(cut.width, 221, 3, 'ширина');             // x 30..250
  near(cut.height, 101, 3, 'высота');            // y 50..150
  const g = cut.getContext('2d');
  assert(g.getImageData(1, 1, 1, 1).data[3] === 0, 'угол должен быть прозрачным');
  const mid = g.getImageData(cut.width >> 1, cut.height >> 1, 1, 1).data;
  assert(mid[3] === 255 && mid[0] > 200 && mid[2] < 90, 'середина рыбы должна остаться оранжевой: ' + [...mid]);
});

test('вырезание: 0 оставляет фото целиком, пустой лист даёт «ничего»', () => {
  const whole = A.cutout(paperDrawing(), 0);
  assert(whole.width === 300 && whole.height === 200, `размер ${whole.width}x${whole.height}`);
  assert(whole.getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255, 'фон должен остаться');
  const blank = document.createElement('canvas'); blank.width = 120; blank.height = 80;
  const g = blank.getContext('2d'); g.fillStyle = '#eee'; g.fillRect(0, 0, 120, 80);
  assert(A.cutout(blank, 70) === null, 'на пустом листе что-то нашлось');
});

// ---- recognising the fish in a photo
// Drawings of differently shaped fish on paper, all with the head on the right;
// mirrored = true gives the same drawing looking left.
const SHAPES = {
  'обычная': g => {            // same as paperDrawing
    g.beginPath(); g.ellipse(160, 100, 90, 50, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(80, 100); g.lineTo(30, 60); g.lineTo(30, 140); g.fill();
  },
  'с большим хвостом': g => {  // the tail is bigger than the body
    g.beginPath(); g.ellipse(190, 100, 60, 35, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(140, 100); g.lineTo(40, 30); g.lineTo(40, 170); g.fill();
  },
  'с раздвоенным хвостом': g => {
    g.beginPath(); g.ellipse(170, 100, 85, 40, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(95, 100); g.lineTo(35, 50); g.lineTo(60, 100); g.lineTo(35, 150); g.fill();
  },
  'узкая': g => {
    g.beginPath(); g.ellipse(170, 100, 110, 22, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(70, 100); g.lineTo(30, 75); g.lineTo(30, 125); g.fill();
  },
  'круглая': g => {
    g.beginPath(); g.arc(180, 100, 70, 0, 7); g.fill();
    g.beginPath(); g.moveTo(115, 100); g.lineTo(70, 70); g.lineTo(70, 130); g.fill();
  },
};
function drawing(shape, mirrored) {
  const c = document.createElement('canvas'); c.width = 300; c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 300, 200);
  if (mirrored) { g.translate(300, 0); g.scale(-1, 1); }
  g.fillStyle = '#2f6fb5'; SHAPES[shape](g);
  g.fillStyle = '#111'; g.beginPath(); g.arc(225, 92, 5, 0, 7); g.fill();     // eye
  return c;
}
const alphaAt = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];
async function openFile(canvasWithPhoto) {      // goes through the real "choose a file" path
  const blob = await new Promise(r => canvasWithPhoto.toBlob(r, 'image/png'));
  $('addBtn').click();
  const dt = new DataTransfer(); dt.items.add(new File([blob], 'fish.png', { type: 'image/png' }));
  $('fileInput').files = dt.files;
  $('fileInput').dispatchEvent(new Event('change'));
  await waitFor(() => !$('stepPreview').hidden, 'предпросмотр');
}
function setCheck(id, on) { $(id).checked = on; $(id).dispatchEvent(new Event('change')); }

test('распознавание: рыбка находится, соринка в неё не попадает', () => {
  const seg = A.segment(paperDrawing(), 70);
  assert(seg, 'рыбка не найдена');
  near(seg.x0, 30, 2, 'левый край'); near(seg.x1, 250, 2, 'правый край');
  near(seg.y0, 50, 2, 'верхний край'); near(seg.y1, 150, 2, 'нижний край');
  assert(seg.mask[100 * 300 + 160] === 1, 'середина рыбы не отмечена');
  assert(seg.mask[11 * 300 + 11] === 0, 'соринка отмечена как рыба');
  assert(A.segment(paperDrawing(), 0) === null, 'при нулевой чувствительности поиск должен быть выключен');
});

test('направление головы определяется для рыб разной формы', () => {
  for (const shape of Object.keys(SHAPES)) {
    assert(A.detectFacing(A.segment(drawing(shape, false), 70)) === 1, `«${shape}», голова справа: определено неверно`);
    assert(A.detectFacing(A.segment(drawing(shape, true), 70)) === -1, `«${shape}», голова слева: определено неверно`);
  }
});

test('обрезка и прозрачность включаются по отдельности', () => {
  const src = paperDrawing(), seg = A.segment(src, 70);
  const both = A.buildFish(src, seg, { crop: true, transparent: true });
  near(both.width, 221, 3, 'обрезка+прозрачность: ширина');
  assert(alphaAt(both, 1, 1) === 0, 'обрезка+прозрачность: угол должен быть прозрачным');

  const onlyClear = A.buildFish(src, seg, { crop: false, transparent: true });
  assert(onlyClear.width === 300 && onlyClear.height === 200, 'только прозрачность: размер должен остаться');
  assert(alphaAt(onlyClear, 5, 5) === 0 && alphaAt(onlyClear, 11, 11) === 0, 'только прозрачность: фон и соринка должны исчезнуть');
  assert(alphaAt(onlyClear, 160, 100) === 255, 'только прозрачность: рыба должна остаться');

  const onlyCrop = A.buildFish(src, seg, { crop: true, transparent: false });
  assert(onlyCrop.width > 221 && onlyCrop.width < 250, 'только обрезка: ширина с небольшим запасом, получено ' + onlyCrop.width);
  assert(alphaAt(onlyCrop, 1, 1) === 255, 'только обрезка: фон должен остаться');

  const none = A.buildFish(src, seg, { crop: false, transparent: false });
  assert(none.width === 300 && alphaAt(none, 1, 1) === 255, 'ничего не выбрано: фото должно остаться целиком');
  assert(A.buildFish(src, null, { crop: true, transparent: true }).width === 300, 'без распознанной рыбки фото остаётся целиком');
  assert(alphaAt(src, 5, 5) === 255, 'исходное фото не должно меняться');
});

test('фото с рыбой, смотрящей влево: разворачивается само, галочки работают', async () => {
  await openFile(drawing('обычная', true));
  assert($('facingMsg').textContent.includes('слева'), 'сообщение: ' + $('facingMsg').textContent);
  assert($('optCrop').checked && $('optClear').checked && !$('optCrop').disabled, 'галочки должны быть включены и доступны');
  setCheck('optCrop', false);                                   // keep the whole sheet, only make it transparent
  $('goBtn').click();
  const img = photoFish()[0].image;
  assert(img.width === 300 && img.height === 200, `без обрезки размер должен остаться: ${img.width}x${img.height}`);
  assert(alphaAt(img, 5, 5) === 0, 'фон должен быть прозрачным');
  assert(alphaAt(img, 35, 75) > 0, 'хвост должен оказаться слева (рыба развёрнута носом вправо)');
  assert(alphaAt(img, 265, 75) === 0, 'справа должен быть нос, а не хвост');
  $('clearBtn').click();

  await openFile(drawing('обычная', true));
  assert(!$('optCrop').checked, 'выбор галочек должен сохраняться до следующего фото');
  setCheck('optCrop', true); setCheck('optClear', false);       // crop, but keep the paper
  $('flipBtn').click();                                         // the user disagrees with the guess
  $('goBtn').click();
  const img2 = photoFish()[0].image;
  assert(img2.width > 221 && img2.width < 250, 'обрезка с запасом, ширина ' + img2.width);
  assert(alphaAt(img2, 1, 1) === 255, 'бумага должна остаться');
  $('clearBtn').click(); setCheck('optClear', true);
});

test('фото, на котором рыбка не распознана, берётся целиком', async () => {
  const blank = document.createElement('canvas'); blank.width = 120; blank.height = 80;
  const g = blank.getContext('2d'); g.fillStyle = '#dde'; g.fillRect(0, 0, 120, 80);
  await openFile(blank);
  assert($('facingMsg').textContent.includes('не удалось'), 'сообщение: ' + $('facingMsg').textContent);
  assert($('optCrop').disabled && $('optClear').disabled, 'галочки должны быть недоступны');
  assert(!$('goBtn').disabled, 'запуск должен быть доступен');
  $('goBtn').click();
  const img = photoFish()[0].image;
  assert(img.width === 120 && img.height === 80 && alphaAt(img, 2, 2) === 255, 'фото должно попасть целиком');
  $('clearBtn').click();
});

test('окно камеры: без камеры показывает подсказку и закрывается', async () => {
  $('addBtn').click();
  assert(!$('modal').hidden && !$('stepCamera').hidden && $('stepPreview').hidden, 'окно камеры не открылось');
  await waitFor(() => !$('camMsg').hidden, 'сообщение о недоступной камере');
  assert($('camMsg').textContent.length > 10, 'пустое сообщение');
  assert($('shootBtn').disabled, 'кнопка съёмки должна быть выключена без камеры');
  $('cancelBtn').click();
  assert($('modal').hidden, 'окно не закрылось');
});

test('фото из файла: предпросмотр, отражение, запуск в аквариум, сохранение и удаление', async () => {
  assert(photoFish().length === 0 && $('clearBtn').hidden, 'до теста уже есть сфотографированные рыбы');
  const blob = await new Promise(r => paperDrawing().toBlob(r, 'image/png'));
  $('addBtn').click();
  const dt = new DataTransfer(); dt.items.add(new File([blob], 'fish.png', { type: 'image/png' }));
  $('fileInput').files = dt.files;
  $('fileInput').dispatchEvent(new Event('change'));
  await waitFor(() => !$('stepPreview').hidden, 'предпросмотр');
  assert(!$('goBtn').disabled, 'кнопка запуска выключена');

  // the slider is applied on the fly: 0 keeps the whole photo, 70 cuts the fish out (checked by its width below)
  $('tol').value = 0; $('tol').dispatchEvent(new Event('input'));
  $('tol').value = 70; $('tol').dispatchEvent(new Event('input'));
  assert(!$('goBtn').disabled, 'кнопка запуска выключилась после ползунка');

  $('flipBtn').click(); $('goBtn').click();
  assert($('modal').hidden, 'окно не закрылось после запуска');
  assert(photoFish().length === 1, 'рыба не добавилась');
  const img = photoFish()[0].image;
  near(img.width, 221, 3, 'ширина рыбы');
  // the drawn tail is a tall triangle on the left and the nose is a narrow tip on the right;
  // after flipping, a point a quarter of the way down near the right edge must hit the tail
  const g = img.getContext('2d'), quarter = Math.round(img.height * 0.25);
  assert(g.getImageData(img.width - 3, quarter, 1, 1).data[3] > 0, 'отражение не сработало: справа нет хвоста');
  assert(g.getImageData(2, quarter, 1, 1).data[3] === 0, 'отражение не сработало: слева остался хвост');
  assert(!$('clearBtn').hidden, 'кнопка удаления не появилась');
  assert(stored('myFish').length === 1 && stored('myFish')[0].startsWith('data:image/png'), 'рыба не сохранена');

  for (const style of ['cartoon', 'real']) { choose('style', style); A.render(3, 0.016); }   // draws with a photo fish too

  $('clearBtn').click();
  assert(photoFish().length === 0, 'рыба не удалилась');
  assert($('clearBtn').hidden, 'кнопка удаления осталась');
  assert(stored('myFish').length === 0, 'сохранённые рыбы не очищены');
});

test('за время тестов не было необработанных ошибок', () => {
  assert(uncaught.length === 0, uncaught.join('; '));
});

// ------------------------------------------------------------------ run
const lines = [];
let failed = 0;
try {
  await boot();
  A = window.Akvarium; canvas = $('tank');
  for (const [name, fn] of tests) {
    try { await fn(); lines.push('✓ ' + name); }
    catch (e) { failed++; lines.push('✗ ' + name + '\n    ' + (e && e.message || e)); }
    out.textContent = lines.join('\n');
  }
} catch (e) {
  failed++; lines.push('✗ запуск тестов: ' + (e && e.message || e));
}
clearStorage();
lines.push('', failed ? `ИТОГ: упало ${failed} из ${tests.length}` : `ИТОГ: все ${tests.length} тестов прошли`);
out.textContent = lines.join('\n');
out.dataset.status = failed ? 'fail' : 'pass';
document.title = failed ? '✗ Тесты упали' : '✓ Тесты прошли';
})();
