var physics = require('./physics.js');

function roundRect(ctx, x, y, w, h, r) {
  var radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBoard(ctx, view) {
  var level = view.level;
  var cell = view.cell;
  var originX = view.originX;
  var originY = view.originY;

  for (var y = 0; y < level.rows; y += 1) {
    for (var x = 0; x < level.cols; x += 1) {
      var px = originX + x * cell;
      var py = originY + y * cell;
      var isWall = physics.isWall(level, x, y);
      ctx.fillStyle = isWall ? '#273449' : '#f7faff';
      roundRect(ctx, px + 0.5, py + 0.5, cell - 1, cell - 1, Math.min(5, cell * 0.16));
      ctx.fill();
      if (!isWall) {
        ctx.strokeStyle = '#dce6f6';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
}

function drawMarkers(ctx, view) {
  var level = view.level;
  var cell = view.cell;
  var originX = view.originX;
  var originY = view.originY;

  function centerOf(point) {
    return {
      x: originX + (point.x + 0.5) * cell,
      y: originY + (point.y + 0.5) * cell
    };
  }

  var start = centerOf(level.start);
  ctx.beginPath();
  ctx.arc(start.x, start.y, cell * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#94a3b8';
  ctx.fill();

  for (var i = 0; i < level.checkpoints.length; i += 1) {
    var cp = level.checkpoints[i];
    var c = centerOf(cp);
    var passed = i < view.checkpointIndex;
    var current = i === view.checkpointIndex;
    ctx.beginPath();
    ctx.arc(c.x, c.y, cell * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = passed ? '#16a34a' : current ? '#2563eb' : '#cbd5e1';
    ctx.fill();
    ctx.strokeStyle = passed ? '#15803d' : current ? '#1d4ed8' : '#94a3b8';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 ' + Math.max(9, Math.floor(cell * 0.32)) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cp.label, c.x, c.y + 0.5);
  }

  var finish = centerOf(level.finish);
  var ready = view.checkpointIndex >= level.checkpoints.length;
  ctx.beginPath();
  ctx.arc(finish.x, finish.y, cell * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = ready ? '#dc2626' : '#fbbf24';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 ' + Math.max(9, Math.floor(cell * 0.3)) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ready ? '终' : '锁', finish.x, finish.y + 0.5);
}

function drawBall(ctx, view) {
  var cell = view.cell;
  var x = view.originX + view.ball.x * cell;
  var y = view.originY + view.ball.y * cell;
  var r = physics.BALL_RADIUS * cell;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = r * 0.8;
  ctx.shadowOffsetX = r * 0.15;
  ctx.shadowOffsetY = r * 0.25;
  var gradient = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.35, '#93c5fd');
  gradient.addColorStop(1, '#1d4ed8');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.stroke();
}

function drawCompass(ctx, view) {
  var cx = view.width - 34;
  var cy = 34;
  var r = 22;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.fill();
  ctx.strokeStyle = '#c7d2fe';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  var tx = view.tilt.x;
  var ty = view.tilt.y;
  var len = Math.sqrt(tx * tx + ty * ty);
  if (len > 0.06) {
    var scale = Math.min(1, len) * (r - 6);
    var ex = cx + (tx / len) * scale;
    var ey = cy + (ty / len) * scale;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ex, ey, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#2563eb';
    ctx.fill();
  }

  ctx.fillStyle = '#64748b';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TILT', cx, cy + r + 10);
}

function drawDebug(ctx, view) {
  var raw = view.rawTilt || { x: 0, y: 0 };
  function signed(value) {
    var n = Number(value) || 0;
    return (n >= 0 ? '+' : '') + n.toFixed(2);
  }

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  roundRect(ctx, 10, 10, 176, 50, 10);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('RAW ' + signed(raw.x) + ' / ' + signed(raw.y), 18, 17);
  ctx.fillText(
    'MAP ' + signed(view.tilt.x) + ' / ' + signed(view.tilt.y) + (view.inverted ? '  INV-Y' : ''),
    18,
    33
  );
  ctx.restore();
}

function draw(ctx, view) {
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.fillStyle = '#eef3fb';
  roundRect(ctx, 0, 0, view.width, view.height, 18);
  ctx.fill();

  drawBoard(ctx, view);
  drawMarkers(ctx, view);
  drawBall(ctx, view);
  drawCompass(ctx, view);
  drawDebug(ctx, view);
}

module.exports = { draw: draw };
