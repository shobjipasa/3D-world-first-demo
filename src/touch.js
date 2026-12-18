// Phone/tablet controls: left joystick flies, dragging anywhere else looks around,
// hold-buttons climb/descend, and small buttons replace the T / number / quality keys.
export const isTouch = matchMedia('(pointer: coarse)').matches;

export function touchControls(drone, canvas, { onTime, onView, onQuality }) {
  document.body.classList.add('touch');
  const ui = document.createElement('div');
  ui.id = 'touch';
  ui.innerHTML = `
    <div id="stick"><div id="knob"></div></div>
    <div id="lift"><button data-u="1" aria-label="Fly up">▲</button><button data-u="-1" aria-label="Fly down">▼</button></div>
    <div id="tbar"><button id="tTime">☀ Time</button><button id="tView">⌖ Next view</button><button id="tQ">◐ Quality</button></div>`;
  document.body.appendChild(ui);

  // joystick: radius-normalised offset drives forward/strafe
  const stick = ui.querySelector('#stick'), knob = ui.querySelector('#knob');
  let sid = null, c = null;
  const R = 50;
  const move = (e) => {
    let dx = e.clientX - c.x, dy = e.clientY - c.y; const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    drone.axis.r = dx / R; drone.axis.f = -dy / R;
  };
  stick.addEventListener('pointerdown', (e) => {
    sid = e.pointerId; stick.setPointerCapture(sid);
    const b = stick.getBoundingClientRect(); c = { x: b.left + b.width / 2, y: b.top + b.height / 2 }; move(e);
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) move(e); });
  const release = (e) => { if (e.pointerId !== sid) return; sid = null; drone.axis.f = drone.axis.r = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', release); stick.addEventListener('pointercancel', release);

  // look: any touch on the canvas itself (several fingers are tracked separately)
  const last = new Map();
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { last.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', (e) => {
    const p = last.get(e.pointerId); if (!p) return;
    drone.look((e.clientX - p[0]) * 1.8, (e.clientY - p[1]) * 1.8); last.set(e.pointerId, [e.clientX, e.clientY]);
  });
  const lift = (e) => last.delete(e.pointerId);
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);

  // climb / descend while held
  for (const b of ui.querySelectorAll('#lift button')) {
    const u = +b.dataset.u;
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); drone.axis.u = u; });
    for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { if (drone.axis.u === u) drone.axis.u = 0; });
  }
  ui.querySelector('#tTime').addEventListener('click', onTime);
  ui.querySelector('#tView').addEventListener('click', onView);
  ui.querySelector('#tQ').addEventListener('click', onQuality);
}
