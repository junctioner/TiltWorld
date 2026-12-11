var BALL_RADIUS = 0.28;

function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function applyDeadzone(value, dead) {
  var abs = Math.abs(value);
  if (abs <= dead) return 0;
  var scaled = (abs - dead) / (1 - dead);
  return value < 0 ? -scaled : scaled;
}

function cellAt(level, x, y) {
  if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) return '#';
  var row = level.grid[y];
  if (!row || x >= row.length) return '#';
  return row[x];
}

function isWall(level, x, y) {
  return cellAt(level, x, y) === '#';
}

function circleHitsCell(px, py, radius, cx, cy) {
  var nearestX = Math.max(cx, Math.min(px, cx + 1));
  var nearestY = Math.max(cy, Math.min(py, cy + 1));
  var dx = px - nearestX;
  var dy = py - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

function canOccupy(level, px, py, radius) {
  var minX = Math.floor(px - radius);
  var maxX = Math.floor(px + radius);
  var minY = Math.floor(py - radius);
  var maxY = Math.floor(py + radius);

  for (var y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (isWall(level, x, y) && circleHitsCell(px, py, radius, x, y)) {
        return false;
      }
    }
  }
  return true;
}

function stepBall(level, ball, input, dt) {
  // 倾角越大加速越快、最高速越高；平方映射让快慢差异更明显
  var tilt = Math.sqrt(input.x * input.x + input.y * input.y);
  if (tilt > 1) tilt = 1;
  var tiltSq = tilt * tilt;
  var accel = 10 + 20 * tiltSq;
  var damping = 3;
  var maxSpeed = 0.6 + 6.4 * tiltSq;
  var restitution = 0.18;

  var vx = ball.vx + input.x * accel * dt;
  var vy = ball.vy + input.y * accel * dt;
  var decay = Math.exp(-damping * dt);
  vx *= decay;
  vy *= decay;

  var speed = Math.sqrt(vx * vx + vy * vy);
  if (speed > maxSpeed) {
    vx = (vx / speed) * maxSpeed;
    vy = (vy / speed) * maxSpeed;
    speed = maxSpeed;
  }

  var steps = Math.max(1, Math.ceil((speed * dt) / 0.05));
  var x = ball.x;
  var y = ball.y;
  var dx = (vx * dt) / steps;
  var dy = (vy * dt) / steps;

  for (let i = 0; i < steps; i += 1) {
    if (canOccupy(level, x + dx, y, BALL_RADIUS)) {
      x += dx;
    } else {
      vx = -vx * restitution;
      dx = (vx * dt) / steps;
    }

    if (canOccupy(level, x, y + dy, BALL_RADIUS)) {
      y += dy;
    } else {
      vy = -vy * restitution;
      dy = (vy * dt) / steps;
    }
  }

  return { x: x, y: y, vx: vx, vy: vy };
}

function distanceToCell(ball, cell) {
  var dx = ball.x - (cell.x + 0.5);
  var dy = ball.y - (cell.y + 0.5);
  return Math.sqrt(dx * dx + dy * dy);
}

module.exports = {
  BALL_RADIUS: BALL_RADIUS,
  clamp: clamp,
  applyDeadzone: applyDeadzone,
  isWall: isWall,
  canOccupy: canOccupy,
  stepBall: stepBall,
  distanceToCell: distanceToCell
};
