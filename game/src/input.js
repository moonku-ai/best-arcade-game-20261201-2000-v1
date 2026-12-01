// Input is state, not events: handlers write into one object, the simulation
// reads it once per step. Keyboard, mouse and touch all feed the same fields,
// so no scheme is retrofitted onto another.
export function createInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    dashPressed: false,
    // Aim in field coordinates; mouse position is converted by main.js.
    aimX: 480,
    aimY: 200,
    // Touch: virtual stick vector + firing flag, set by the touch handlers.
    stickX: 0,
    stickY: 0,
    touchFire: false,
  };
}

export function bindKeyboard(input, onPause, onMute, onRestart, onAnyKey) {
  const down = (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'w' || key === 'arrowup') input.up = true;
    else if (key === 's' || key === 'arrowdown') input.down = true;
    else if (key === 'a' || key === 'arrowleft') input.left = true;
    else if (key === 'd' || key === 'arrowright') input.right = true;
    else if (key === ' ') {
      input.fire = true;
      event.preventDefault();
    } else if (key === 'shift') {
      input.dashPressed = true;
    } else if (key === 'p' || key === 'escape') {
      onPause();
    } else if (key === 'm') {
      onMute();
    } else if (key === 'r') {
      onRestart();
    }
    if (onAnyKey) onAnyKey();
  };
  const up = (event) => {
    const key = event.key.toLowerCase();
    if (key === 'w' || key === 'arrowup') input.up = false;
    else if (key === 's' || key === 'arrowdown') input.down = false;
    else if (key === 'a' || key === 'arrowleft') input.left = false;
    else if (key === 'd' || key === 'arrowright') input.right = false;
    else if (key === ' ') input.fire = false;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = false;
    input.fire = false;
  });
}

export function bindPointer(canvas, input, toField) {
  canvas.addEventListener('mousemove', (event) => {
    const point = toField(event.clientX, event.clientY);
    input.aimX = point.x;
    input.aimY = point.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) {
      input.fire = true;
      const point = toField(event.clientX, event.clientY);
      input.aimX = point.x;
      input.aimY = point.y;
    }
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) input.fire = false;
  });
  // Touch: left half is a virtual stick, right half aims and fires.
  canvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    handleTouch(canvas, input, event, toField);
  }, { passive: false });
  canvas.addEventListener('touchmove', (event) => {
    event.preventDefault();
    handleTouch(canvas, input, event, toField);
  }, { passive: false });
  canvas.addEventListener('touchend', (event) => {
    event.preventDefault();
    if (event.touches.length === 0) {
      input.stickX = 0;
      input.stickY = 0;
      input.touchFire = false;
    }
  }, { passive: false });
}

let stickOrigin = null;

function handleTouch(canvas, input, event, toField) {
  const rect = canvas.getBoundingClientRect();
  for (const touch of event.touches) {
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;
    if (x < rect.width / 2) {
      if (stickOrigin === null) stickOrigin = { x, y };
      const dx = (x - stickOrigin.x) / 48;
      const dy = (y - stickOrigin.y) / 48;
      const len = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, len);
      input.stickX = (dx / len) * mag;
      input.stickY = (dy / len) * mag;
    } else {
      const point = toField(touch.clientX, touch.clientY);
      input.aimX = point.x;
      input.aimY = point.y;
      input.touchFire = true;
    }
  }
}

// Movement vector for this step: keyboard or touch stick, normalised.
export function moveVector(input) {
  let x = (input.right ? 1 : 0) - (input.left ? 1 : 0) + input.stickX;
  let y = (input.down ? 1 : 0) - (input.up ? 1 : 0) + input.stickY;
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y };
}
